// Reads the staff availability sheet. One row per stay: room, check-in, check-out (any extra columns are ignored).
// The sheet is the truth for which nights are taken, so every room's dates here close that room for guests.
import type { Repository } from './repository'
import { masterOn } from './master'

export interface SheetConfig {
  url: string; dateOrder: 'mdy' | 'dmy'; names: Record<string, string>
  // choices for the calendar script (sent with each request, so nobody edits code)
  checkout: 'night' | 'leave'   // night: the last coloured row is the last night; leave: it is the leaving day
  textCounts: boolean           // writing without colour also means booked
  tabs: string                  // comma separated tab names; empty = every tab with a year in its name
  colors: string                // comma separated hex colours that mean booked; empty = any colour
  parking: string               // comma separated sheet names that are only parking spots (e.g. Spare): never a guest room, never block anything
}
export interface SheetStatus {
  /** stays waiting under a parking name such as Spare */ parked?: number; at: number; ok: boolean; rows: number; applied: number; /** stays that came with guest details written in the sheet, out of all upcoming stays (for the calendar) */ detailed?: { withDetails: number; stays: number }; unmatched: string[]; bad: { line: number; reason: string }[]; error: string | null
  /** every room the sheet lists, and the system room it matched (null = no room in the system yet) */
  sheetRooms: { name: string; roomId: string | null; also?: string[] }[]
  /** system rooms the sheet never mentions, so their dates are never closed. Only set when the sheet lists all its rooms. */
  missingInSheet: { id: string; name: string }[]
  listsAllRooms: boolean
  /** dates the calendar has been prepared for (script feed only); anything outside is not in the sheet yet */
  coverage: { from: string; to: string }[]
}
/** One stay as written in the staff sheet, kept apart per family. Staff only: it carries the guest details written in the cells. */
export interface SheetStay { roomId: string; checkIn: string; checkOut: string; note: string }
export interface ParsedSheet { /** stays that already finished, kept for the owners' books only */ past: SheetStay[]; blocks: { roomId: string; checkIn: string; checkOut: string }[]; stays: SheetStay[]; /** stays written under a parking name (Spare...) */ parked: number; rows: number; unmatched: string[]; bad: { line: number; reason: string }[]; seen: { name: string; roomId: string | null; also: string[] }[]; coverage: { from: string; to: string }[] }

const rawKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** "RM 2", "Rm2", "ROOM2", "Rooms 2" and "Room 2" are all the same room: "room 2". */
export const canonRoom = (k: string) => k.replace(/\b(?:rms?|rooms?)\s*(?=\d)/g, 'room ').replace(/\b(?:rms?|rooms)\b/g, 'room').replace(/\s+/g, ' ').trim()
const key = (s: string) => canonRoom(rawKey(s))

// The same room is written a little differently from month to month: "ROOM 1", "ROOM 1 (2nd floor)",
// "B1(2-3pax) (2ND FLOOR(building 2))". Building notes never matter; a floor note only matters to tell apart rooms that share a name.
const BUILDING = /\(\s*building\s*\d+\s*\)|\bbuilding\s*\d+\b/gi
const FLOOR = /\([^()]*\b(?:floor|flr)\b[^()]*\)/gi
const norm = (label: string) => key(label.replace(BUILDING, ' '))
export const baseOf = (label: string) => key(label.replace(BUILDING, ' ').replace(FLOOR, ' '))
const hasFloor = (label: string) => new RegExp(FLOOR.source, 'i').test(label.replace(BUILDING, ' '))

/** Finds the system room for a sheet label: the exact name (or the id, or a name set for it), else the same name without its floor note when only one room has it. */
export function makeMatcher(rooms: { id: string; name: string }[], names: Record<string, string>, alsoLinked: Set<string> = new Set()) {
  const exact = new Map<string, string>(), base = new Map<string, Set<string>>()
  const add = (label: string, id: string) => { exact.set(norm(label), id); const b = baseOf(label); if (!base.has(b)) base.set(b, new Set()); base.get(b)!.add(id) }
  // A room linked to the spreadsheet is matched only by the names it is linked to, never by its own name, so a copy
  // (or the original it was copied from) can't take over what the other one is linked to.
  // A room is matched by its own name only when no other room has the same name.
  const linkedOf = (id: string) => (names[id] ?? '').split(';').filter((a) => key(a))
  const byName = new Map<string, string[]>()
  for (const r of rooms) {
    add(r.id, r.id)
    const links = linkedOf(r.id)
    for (const a of links) add(a, r.id)
    const n = norm(r.name); byName.set(n, [...(byName.get(n) ?? []), r.id])
  }
  // a name shared by several rooms (a copy keeps the name) points at none of them: the sheet can't mean one in particular
  for (const [, ids] of byName) if (ids.length === 1) { const r = rooms.find((x) => x.id === ids[0])!; if (!exact.has(norm(r.name))) add(r.name, r.id) }
  return (label: string): string | null => {
    const e = exact.get(norm(label)); if (e) return e
    const ids = base.get(baseOf(label)); return ids && ids.size === 1 ? [...ids][0] : null
  }
}

/** One entry per room: labels that match the same system room are listed together, and a label with no floor note joins the one floor-noted label it could be. */
function groupLabels(labels: string[], match: (l: string) => string | null) {
  type G = { name: string; roomId: string | null; also: string[] }
  const out: G[] = [], byNorm = new Map<string, G>(), byRoom = new Map<string, G>()
  for (const l of labels) {
    const id = match(l), n = norm(l)
    const existing = byNorm.get(n) ?? (id ? byRoom.get(id) : undefined)
    if (existing) { if (existing.name !== l && !existing.also.includes(l)) existing.also.push(l); byNorm.set(n, existing); continue }
    const g: G = { name: l, roomId: id, also: [] }; out.push(g); byNorm.set(n, g); if (id) byRoom.set(id, g)
  }
  for (const g of [...out]) {
    if (g.roomId || hasFloor(g.name)) continue
    const sibs = out.filter((o) => o !== g && !o.roomId && hasFloor(o.name) && baseOf(o.name) === baseOf(g.name))
    if (sibs.length === 1) { sibs[0].also.push(g.name, ...g.also); out.splice(out.indexOf(g), 1) }
  }
  return out
}

/** Plain CSV reader: quoted cells, escaped quotes, commas and line breaks inside quotes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false
  const t = text.replace(/^﻿/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null
}
/** 2026-12-05, 12/5/2026 or 5/12/2026 (by the chosen order), "Dec 5, 2026", "5 Dec 2026". */
export function parseDate(raw: string, order: 'mdy' | 'dmy'): string | null {
  const s = raw.trim(); let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3])
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; let a = +m[1], b = +m[2]
    if (a > 12 && b <= 12) return iso(y, b, a)   // 25/12/2026 can only be day first
    if (b > 12 && a <= 12) return iso(y, a, b)   // 12/25/2026 can only be month first
    return order === 'mdy' ? iso(y, a, b) : iso(y, b, a)
  }
  if ((m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/))) { const mo = MONTHS.indexOf(m[1].toLowerCase()); return mo < 0 ? null : iso(+m[3], mo + 1, +m[2]) }
  if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})$/))) { const mo = MONTHS.indexOf(m[2].toLowerCase()); return mo < 0 ? null : iso(+m[3], mo + 1, +m[1]) }
  return null
}

const HEAD = {
  room: ['room', 'rooms', 'unit', 'room name', 'room no', 'room number'],
  in: ['check in', 'checkin', 'check in date', 'arrival', 'arrive', 'from', 'start'],
  details: ['details', 'detail', 'note', 'notes', 'guest', 'guests'],
  out: ['check out', 'checkout', 'check out date', 'departure', 'depart', 'to', 'end'],
}

/** rooms: id and display name of every room; cfg.names maps a room id to the name used in the sheet. */
export function parseSheet(csv: string, rooms: { id: string; name: string }[], cfg: Pick<SheetConfig, 'dateOrder' | 'names'> & { parking?: string }, today: string): ParsedSheet {
  const rows = csvRows(csv)
  const hi = rows.findIndex((r) => { const k = r.map(key); return HEAD.room.some((h) => k.includes(h)) && HEAD.in.some((h) => k.includes(h)) && HEAD.out.some((h) => k.includes(h)) })
  if (hi < 0) throw new Error('The first rows need the column names Room, Check-in and Check-out.')
  const head = rows[hi].map(key)
  const col = (names: string[]) => head.findIndex((h) => names.includes(h))
  const cRoom = col(HEAD.room), cIn = col(HEAD.in), cOut = col(HEAD.out), cNote = col(HEAD.details)
  const match = makeMatcher(rooms, cfg.names)
  const parkSet = new Set((cfg.parking ?? '').split(',').map((x) => norm(x)).filter(Boolean))
  const out: ParsedSheet = { past: [], blocks: [], stays: [], parked: 0, rows: 0, unmatched: [], bad: [], seen: [], coverage: [] }
  const labels: string[] = [], seenKeys = new Set<string>()
  const register = (name: string) => { const k = norm(name); if (!seenKeys.has(k)) { seenKeys.add(k); labels.push(name) } }
  const per: Record<string, [string, string][]> = {}
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i]; const name = (r[cRoom] ?? '').trim(), a = (r[cIn] ?? '').trim(), b = (r[cOut] ?? '').trim()
    if (!name && !a && !b) continue
    if (name === '@covered') { const f = parseDate(a, cfg.dateOrder), t = parseDate(b, cfg.dateOrder); if (f && t && t > f) out.coverage.push({ from: f, to: t }); continue }
    if (name && parkSet.has(norm(name))) { if (a || b) out.parked++; continue } // a parking spot (Spare...): the stay waits there, no guest room is blocked and nothing is flagged
    if (name && !a && !b) { register(name); continue } // a room listed with no dates: it exists in the sheet, nothing is booked
    out.rows++
    if (!name) { out.bad.push({ line: i + 1, reason: 'no room name' }); continue }
    const ci = parseDate(a, cfg.dateOrder), co = parseDate(b, cfg.dateOrder)
    if (!ci || !co) { register(name); out.bad.push({ line: i + 1, reason: `cannot read the date "${!ci ? a : b}"` }); continue }
    if (co <= ci) { register(name); out.bad.push({ line: i + 1, reason: 'check-out is not after check-in' }); continue }
    if (co < today) { const pid = match(name); if (pid) out.past.push({ roomId: pid, checkIn: ci, checkOut: co, note: cNote >= 0 ? (r[cNote] ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) : '' }); continue } // finished stays do not matter to guests, and their room names are not checked; the books keep them
    register(name)
    const id = match(name); if (!id) continue
    ;(per[id] ??= []).push([ci, co])
    out.stays.push({ roomId: id, checkIn: ci, checkOut: co, note: cNote >= 0 ? (r[cNote] ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) : '' })
  }
  // one clean list per room: overlapping or touching stays become a single block (the database allows no overlaps from the sheet)
  for (const [roomId, list] of Object.entries(per)) {
    list.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
    let [s, e] = list[0]
    for (const [a, b] of list.slice(1)) { if (a <= e) { if (b > e) e = b } else { out.blocks.push({ roomId, checkIn: s, checkOut: e }); s = a; e = b } }
    out.blocks.push({ roomId, checkIn: s, checkOut: e })
  }
  // touching or overlapping covered months become one range
  out.coverage.sort((x, y) => (x.from < y.from ? -1 : x.from > y.from ? 1 : 0))
  out.coverage = out.coverage.reduce<{ from: string; to: string }[]>((acc, c) => { const l = acc[acc.length - 1]; if (l && c.from <= l.to) { if (c.to > l.to) l.to = c.to } else acc.push({ ...c }); return acc }, [])
  out.seen = groupLabels(labels, match)
  out.unmatched = out.seen.filter((x) => !x.roomId).map((x) => x.name).sort()
  return out
}

/** Finished stays are kept for good (oldest dropped past the cap), so the books keep the months the sheets stop listing. */
export async function keepPast<T extends { roomId: string; checkIn: string; checkOut: string }>(repo: Repository, key: string, found: T[], cap = 4000) {
  if (!found.length) return
  const have = await repo.setting<T[]>(key, []), id = (x: T) => `${x.roomId}|${x.checkIn}|${x.checkOut}|${JSON.stringify((x as { note?: string; name?: string }).note ?? (x as { name?: string }).name ?? '')}`
  const m = new Map(have.map((x) => [id(x), x])); let grew = false
  for (const x of found) if (!m.has(id(x))) { m.set(id(x), x); grew = true }
  if (grew) await repo.putSetting(key, [...m.values()].sort((a, b) => (a.checkOut < b.checkOut ? -1 : 1)).slice(-cap), null)
}

export const DEFAULT_SHEET: SheetConfig = { url: '', dateOrder: 'mdy', names: {}, checkout: 'night', textCounts: false, tabs: '', colors: '', parking: 'Spare' }
// a published sheet tab, or the Apps Script web app that reads the staff calendar (docs/apps-script/availability-feed.gs)
const GOOGLE = /^https:\/\/(docs\.google\.com\/(spreadsheets\/d\/e\/|spreadsheets\/d\/[A-Za-z0-9_-]+\/(pub|export|gviz))|script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(\?[A-Za-z0-9_=&%.-]*)?$)/

export const sheetUrlOk = (u: string) => u.length <= 600 && GOOGLE.test(u)
const isScript = (u: string) => u.startsWith('https://script.google.com/')

/** The link the Worker fetches: for the calendar script, the site's choices ride along as parameters. */
export function feedUrl(cfg: SheetConfig): string {
  if (!isScript(cfg.url)) return cfg.url
  const u = new URL(cfg.url)
  u.searchParams.set('past', '1'); u.searchParams.set('checkout', cfg.checkout); u.searchParams.set('text', cfg.textCounts ? '1' : '0')
  if (cfg.tabs.trim()) u.searchParams.set('tabs', cfg.tabs.trim()); else u.searchParams.delete('tabs')
  if (cfg.colors.trim()) u.searchParams.set('colors', cfg.colors.trim()); else u.searchParams.delete('colors')
  return u.toString()
}

export interface SheetColor { hex: string; count: number; room: string; date: string; text: string }

/** Ask the calendar script which colours its room cells use (so a super admin can tick the ones that mean booked). */
export async function scanColors(cfg: SheetConfig, fetcher: typeof fetch): Promise<{ colors: SheetColor[] } | { error: string }> {
  if (!cfg.url || !sheetUrlOk(cfg.url) || !isScript(cfg.url)) return { error: 'Connect the calendar script first (the link must be your Apps Script web app).' }
  const u = new URL(cfg.url); u.searchParams.set('scan', 'colors'); u.searchParams.delete('colors')
  if (cfg.tabs.trim()) u.searchParams.set('tabs', cfg.tabs.trim()); else u.searchParams.delete('tabs')
  try {
    const res = await fetcher(u.toString(), { redirect: 'follow', signal: AbortSignal.timeout(20000) })
    const text = await res.text()
    if (/^\s*forbidden\s*$/i.test(text)) return { error: 'The script refused the key. Check the key in the link.' }
    let j: { colors?: unknown }
    try { j = JSON.parse(text) } catch { return { error: 'The script is an older version and cannot list colours. Paste the newest availability-feed.gs, deploy a new version, then try again.' } }
    if (!Array.isArray(j.colors)) return { error: 'The script did not send a colour list.' }
    const colors = (j.colors as Partial<SheetColor>[]).filter((c) => typeof c.hex === 'string' && /^#[0-9a-f]{6}$/.test(c.hex)).map((c) => ({ hex: c.hex as string, count: Number(c.count) || 0, room: String(c.room ?? '').slice(0, 80), date: String(c.date ?? '').slice(0, 10), text: String(c.text ?? '').slice(0, 60) }))
    return { colors }
  } catch { return { error: 'Could not reach the script. Try again in a moment.' } }
}

/** Fetch the sheet and replace the closed nights. On any failure the last good dates stay in place. */
/** Overlapping blocks of one room become one (a source may not double-cover a room). */
export function mergeBlocks(blocks: { roomId: string; checkIn: string; checkOut: string }[]) {
  const out: { roomId: string; checkIn: string; checkOut: string }[] = []
  for (const b of [...blocks].sort((a, c) => (a.roomId < c.roomId ? -1 : a.roomId > c.roomId ? 1 : a.checkIn < c.checkIn ? -1 : a.checkIn > c.checkIn ? 1 : 0))) {
    const last = out[out.length - 1]
    if (last && last.roomId === b.roomId && b.checkIn < last.checkOut) { if (b.checkOut > last.checkOut) last.checkOut = b.checkOut } else out.push({ ...b })
  }
  return out
}

export async function syncSheet(repo: Repository, fetcher: typeof fetch, nowMs: number, todayIso: string): Promise<SheetStatus | null> {
  const cfg = { ...DEFAULT_SHEET, ...(await repo.setting<Partial<SheetConfig>>('sheet', {})) }
  if (!cfg.url) return null
  if (await masterOn(repo)) return null // the site is the final truth: the sheet is not read any more
  const status: SheetStatus = { at: nowMs, ok: false, rows: 0, applied: 0, unmatched: [], bad: [], error: null, sheetRooms: [], missingInSheet: [], listsAllRooms: isScript(cfg.url), coverage: [] }
  try {
    if (!sheetUrlOk(cfg.url)) throw new Error('The link must be a Google Sheets "Publish to web" link or your Apps Script web app link.')
    const res = await fetcher(feedUrl(cfg), { redirect: 'follow', headers: { accept: 'text/csv' }, signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(`Google answered ${res.status}. Check that the sheet is published or the script is deployed for Anyone.`)
    if (/^\s*forbidden\s*$/i.test(await res.clone().text())) throw new Error('The script refused the key. Check the key in the link matches the SECRET in the script.')
    const text = await res.text()
    if (text.length > 2_000_000) throw new Error('The sheet is too large.')
    if (/^\s*error:/i.test(text)) throw new Error(`The script could not open the calendar: ${text.replace(/^\s*error:\s*/i, '').slice(0, 200)}`)
    if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Google sent a web page, not the data. Publish the tab as CSV, or check the script link and key.')
    const rooms = await repo.roomNames()
    const parsed = parseSheet(text, rooms, cfg, todayIso)
    status.rows = parsed.rows; status.parked = parsed.parked; status.unmatched = parsed.unmatched; status.bad = parsed.bad.slice(0, 20); status.sheetRooms = parsed.seen.slice(0, 200); status.coverage = parsed.coverage.slice(0, 40)
    if (status.listsAllRooms) { const used = new Set(parsed.seen.map((x) => x.roomId)); status.missingInSheet = rooms.filter((r) => !used.has(r.id)) }
    // when switched on, the second spreadsheet's stays close dates for guests too (they join the sheet's blocks, merged per room)
    let blocks = parsed.blocks
    const gs = await repo.settingsOf(['grid', 'grid_stays'])
    if (((gs.grid ?? {}) as { close?: boolean }).close) {
      const g = ((gs.grid_stays ?? []) as { roomId: string; checkIn: string; checkOut: string }[]).filter((x) => x.checkOut > todayIso)
      blocks = mergeBlocks([...blocks, ...g.map((x) => ({ roomId: x.roomId, checkIn: x.checkIn, checkOut: x.checkOut }))])
    }
    status.applied = await repo.replaceSheetBlocks(blocks)
    status.detailed = { withDetails: parsed.stays.filter((x) => x.note).length, stays: parsed.stays.length }
    const before = await repo.setting<SheetStay[]>('sheet_stays', [])
    await repo.putSetting('sheet_stays', parsed.stays, null) // per family, for the staff calendar only
    await keepPast(repo, 'sheet_past', [...parsed.past, ...before.filter((x) => x.checkOut < todayIso)])
    status.ok = true
  } catch (e) { status.error = e instanceof Error ? e.message : 'The sheet could not be read.' }
  await repo.putSetting('sheet_status', status, null)
  return status
}
