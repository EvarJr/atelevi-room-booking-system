// Room collisions and differences between the three places bookings live: the site (Booked inquiries), the first booking sheet and the
// second spreadsheet (grid.ts). A collision is two different guests in one room on the same night. A difference is a booking one place
// has and another does not (or with other dates). Staff are told on the dashboard; the Google Calendar stays the place they look at.
import { editFloor, monthStart, nightsOverlap } from '@atelevi/domain/dates'
import type { Repository } from './repository'
import { inSavedOrder, staffRoomName } from './roomname'
import type { SheetStatus } from './sheet'
import type { GridStay, GridStatus } from './grid'
import { subtractRanges, type BoardOverlay, type Range } from './overlay'
import type { BoardStay } from './calendar'
import { histOid, layer, layerOf, moveId, addLog, type BoardEdit, type MoveLogEntry, type StayMove } from './moves'
import { freeRoomsFor, paxOf, type RoomInfo } from './suggest'

export type Source = 'site' | 'sheet' | 'grid' | 'board'
export interface Item { src: Source; roomId: string; from: string; to: string; label: string; ref?: string; /** the calendar event this entry became */ key?: string; /** guests, when the place says */ pax?: number; /** what names this stay in its source (booking code or written details) */ ident?: string; /** the stay's name for moves and edits, from the source's own room and dates */ oid?: string; /** the first line the board shows for it */ first?: string; /** the room the source says, when staff moved the stay */ was?: string }
export interface RoomOption { id: string; name: string }
/** id names the stay for a move; options are other rooms empty for the whole stay */
export interface Side { src: Source; label: string; from: string; to: string; id?: string; roomId?: string; moved?: boolean; options?: RoomOption[] }
export interface Collision { roomId: string; room: string; from: string; to: string; a: Side; b: Side }
export interface Difference { kind: 'missing' | 'dates'; /** where it was found */ found: Source; /** where it is missing or differs */ other: Source; roomId: string; room: string; label: string; from: string; to: string; otherFrom?: string; otherTo?: string }
export interface ConflictReport { at: number; collisions: Collision[]; differences: Difference[]; sources: { site: number; sheet: number; grid: number | null } }

const STOP = new Set(['pax', 'room', 'rooms', 'rm', 'the', 'and', 'family', 'sheet', 'guest', 'kid', 'kids', 'adult', 'adults', 'night', 'nights'])
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const nameWords = (label: string) => new Set(key(label.replace(/\bBQ-[A-Z0-9]+\b/g, ' ')).split(' ').filter((w) => w.length >= 3 && !STOP.has(w) && !/\d/.test(w)))
const refOf = (label: string) => label.match(/\bBQ-[A-Z0-9]+\b/)?.[0]
const overlaps = nightsOverlap

/** Are these two entries one booking written in two places? By reference code, by a shared name, or (when one has no name) by the same dates. */
export function sameBooking(a: Item, b: Item): boolean {
  const ra = a.ref ?? refOf(a.label), rb = b.ref ?? refOf(b.label)
  if (ra && rb) return ra === rb
  if ((ra && b.label.includes(ra)) || (rb && a.label.includes(rb))) return true
  const wa = nameWords(a.label), wb = nameWords(b.label)
  if (wa.size && wb.size) return [...wa].some((w) => wb.has(w))
  return a.from === b.from && a.to === b.to
}

const sideOf = (i: Item): Side => ({ src: i.src, label: i.label, from: i.from, to: i.to, ...(i.oid !== undefined ? { id: i.oid, roomId: i.roomId, moved: !!i.was } : {}) })

export function findCollisions(items: Item[], roomName: (id: string) => string): Collision[] {
  const out: Collision[] = [], by = new Map<string, Item[]>()
  for (const i of items) { const l = by.get(i.roomId) ?? []; l.push(i); by.set(i.roomId, l) }
  for (const [roomId, list] of by) {
    list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const a = list[x], b = list[y]; if (b.from >= a.to) break // sorted by check-in: nothing later can overlap a
      if (!overlaps(a, b) || sameBooking(a, b)) continue
      out.push({ roomId, room: roomName(roomId), from: a.from > b.from ? a.from : b.from, to: a.to < b.to ? a.to : b.to, a: sideOf(a), b: sideOf(b) })
    }
  }
  return out.sort((p, q) => (p.from < q.from ? -1 : p.from > q.from ? 1 : p.room < q.room ? -1 : 1))
}

const covered = (c: { from: string; to: string }[] | undefined, day: string) => !c || !c.length || c.some((r) => day >= r.from && day < r.to)

/** What one place lacks compared with another: only for dates the other place has pages for. */
export function findDifferences(pairs: { from: Item[]; to: Item[]; other: Source; found: Source; coverage?: { from: string; to: string }[] }[], roomName: (id: string) => string): Difference[] {
  const out: Difference[] = []
  for (const p of pairs) {
    for (const s of p.from) {
      if (!covered(p.coverage, s.from)) continue
      const hits = p.to.filter((t) => t.roomId === s.roomId && overlaps(s, t) && sameBooking(s, t))
      const base = { found: p.found, other: p.other, roomId: s.roomId, room: roomName(s.roomId), label: s.label, from: s.from, to: s.to }
      if (!hits.length) out.push({ kind: 'missing', ...base })
      else if (!hits.some((t) => t.from === s.from && t.to === s.to)) out.push({ kind: 'dates', ...base, otherFrom: hits[0].from, otherTo: hits[0].to })
    }
  }
  return out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.room < b.room ? -1 : 1))
}

/** Every stay the three places list from today on, in the room staff see it in (moves applied), plus what the moves need. */
export async function gatherStays(repo: Repository, todayIso: string, withPast = false) {
  // The staff board shows the whole current month, finished stays too. Those are known (so an edit on one is found, kept and not retired) but only listed when asked for: collisions and guest availability look ahead.
  const floor = monthStart(editFloor(todayIso)) // the planner can still change stays that ended in the last few days, which may be in last month
  const cfg = await repo.settingsOf(['room_content', 'room_meta', 'sheet', 'sheet_stays', 'sheet_status', 'grid', 'grid_status', 'grid_stays', 'stay_moves', 'board_edits', 'board_hist'])
  const content = (cfg.room_content ?? []) as { id: string; name?: string; floor?: string; floorNote?: string }[]
  const rooms = inSavedOrder(await repo.roomNames(), content), names = new Map(rooms.map((r) => [r.id, r.name]))
  const meta = (cfg.room_meta ?? {}) as Record<string, { label?: string; category?: string }>, sheetNames = ((cfg.sheet ?? null) as { names?: Record<string, string> } | null)?.names ?? {}
  // the same full name staff see on the calendars: sheet name, admin label, room name, floor
  const label = new Map(content.map((c) => [c.id, staffRoomName(meta[c.id]?.label, c.name || names.get(c.id) || c.id, c.floorNote || c.floor, (sheetNames[c.id] ?? '').split(';')[0])]))
  const roomName = (id: string) => label.get(id) || staffRoomName(meta[id]?.label, names.get(id) || id, undefined, (sheetNames[id] ?? '').split(';')[0])
  const moves = (cfg.stay_moves ?? []) as StayMove[], edits = (cfg.board_edits ?? []) as BoardEdit[]
  const raw = new Set<string>() // every stay the sources list, even one staff hid
  const gridClose = !!((cfg.grid ?? {}) as { close?: boolean }).close
  const freed: Range[] = [], took: Range[] = [] // what staff changed on the board, in nights: for guest availability (overlay.ts)
  const track = (src: Source, r0: string, f: string, t0: string, ly: { roomId: string; was?: string; from?: string; to: string; hidden: boolean }) => {
    if (src === 'grid' && !gridClose) return // the second sheet closes nothing for guests unless it is switched on
    if (ly.hidden) freed.push({ roomId: r0, from: f, to: t0 })
    else if (ly.was || (ly.from && ly.from !== f)) { freed.push({ roomId: r0, from: f, to: t0 }); took.push({ roomId: ly.roomId, from: ly.from ?? f, to: ly.to }) }
    else if (ly.to > t0) took.push({ roomId: r0, from: t0, to: ly.to })
    else if (ly.to < t0) freed.push({ roomId: r0, from: ly.to, to: t0 })
  }
  const site: Item[] = []
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      if (i.checkOut < floor) continue
      const who = (i.contact?.name || i.messengerName || '').trim()
      for (const r of i.rooms) {
        const from = r.from ?? i.checkIn, to = r.to ?? i.checkOut; if (to < floor) continue
        const ly = layer(moves, edits, 'site', r.roomId, from, to, i.refCode); raw.add(ly.oid); if (to > todayIso) track('site', r.roomId, from, to, ly); if (ly.hidden || (to <= todayIso && !withPast)) continue
        site.push({ src: 'site', roomId: ly.roomId, was: ly.was, oid: ly.oid, from, to: ly.to, label: ly.text ?? `${who} ${i.refCode}`.trim(), first: (ly.text ?? who).split('\n')[0], ref: i.refCode, ident: i.refCode, pax: i.adults + i.kids.length })
      }
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  const sheetStays = (cfg.sheet_stays ?? []) as { roomId: string; checkIn: string; checkOut: string; note?: string }[]
  const sheet: Item[] = []
  for (const s of sheetStays) {
    if (s.checkOut < floor) continue
    const ly = layer(moves, edits, 'sheet', s.roomId, s.checkIn, s.checkOut, s.note ?? ''); raw.add(ly.oid); if (s.checkOut > todayIso) track('sheet', s.roomId, s.checkIn, s.checkOut, ly); if (ly.hidden || (s.checkOut <= todayIso && !withPast)) continue
    sheet.push({ src: 'sheet', roomId: ly.roomId, was: ly.was, oid: ly.oid, from: ly.from, to: ly.to, label: (ly.text ?? s.note ?? '').trim(), first: (ly.text ?? s.note ?? '').split('\n')[0].trim(), ident: s.note ?? '' })
  }
  const sheetStatus = (cfg.sheet_status ?? null) as SheetStatus | null
  const gridStatus = (cfg.grid_status ?? null) as GridStatus | null
  const gridOn = !!gridStatus?.ok
  const grid: Item[] = []
  if (gridOn) for (const s of (cfg.grid_stays ?? []) as GridStay[]) {
    if (s.checkOut < floor) continue
    const ly = layer(moves, edits, 'grid', s.roomId, s.checkIn, s.checkOut, s.name); raw.add(ly.oid); if (s.checkOut > todayIso) track('grid', s.roomId, s.checkIn, s.checkOut, ly); if (ly.hidden || (s.checkOut <= todayIso && !withPast)) continue
    grid.push({ src: 'grid', roomId: ly.roomId, was: ly.was, oid: ly.oid, from: ly.from, to: ly.to, label: ly.text ?? `${s.name}${s.pax ? ` ${s.pax} PAX` : ''}`.trim(), first: (ly.text ?? s.name).split('\n')[0], ident: s.name })
  }
  // stays staff typed on the board itself
  const typed: Item[] = []
  for (const a of edits) {
    if (a.kind !== 'add' || a.to < floor) continue
    const ly = layer(moves, edits, 'board', a.roomId, a.from, a.to, a.id); raw.add(ly.oid); if (a.to <= todayIso && !withPast) continue; if (a.to > todayIso) took.push({ roomId: ly.roomId, from: a.from, to: a.to })
    typed.push({ src: 'board', roomId: ly.roomId, was: ly.was, oid: ly.oid, from: a.from, to: a.to, label: a.text.replace(/\n/g, ' ').trim(), first: a.text.split('\n')[0].trim(), ident: a.id })
  }
  // Finished stays of this month are remembered by the board (the sources stop listing them). They are not lists to check for collisions, but staff can edit them on the board, so they are known here.
  const past: Item[] = []
  const gone = new Set(edits.filter((e) => e.kind === 'remove').map((e) => e.target)), have = new Set([...site, ...sheet, ...grid, ...typed].map((x) => x.oid))
  for (const b of (cfg.board_hist ?? []) as BoardStay[]) {
    const oid = histOid(b); raw.add(oid)
    if (!withPast || gone.has(oid) || have.has(oid) || b.to > todayIso || b.src === 'board') continue
    const ly = layerOf(moves, edits, oid, b.roomId, b.from, b.to) // what staff changed on a finished stay applies to it like any other
    const text = (ly.text ?? b.text).trim()
    past.push({ src: b.src, roomId: ly.roomId, ...(ly.was ? { was: ly.was } : {}), oid, from: ly.from, to: ly.to, label: text.replace(/\n/g, ' ').trim(), first: text.split('\n')[0].trim(), ident: b.who, ref: b.ref || undefined })
  }
  const sheetOn = !!sheetStatus?.ok
  // rooms in their usual order, with the kind of room and how many guests they take
  const fits = new Map<string, number>()
  try { for (const r of await repo.rooms()) fits.set(r.id, r.capacity + r.maxExtra) } catch { /* sizes only skip rooms that are too small */ }
  const roomInfo: RoomInfo[] = rooms.map((r) => ({ id: r.id, name: roomName(r.id), category: meta[r.id]?.category, fits: fits.get(r.id) }))
  const held = [...site, ...sheet, ...(gridClose ? grid : []), ...typed] // what is closed for guests after the changes: a freed night stays closed if another stay holds it
  const freedNet = freed.flatMap((f) => subtractRanges(f, held.filter((x) => x.roomId === f.roomId).map((x) => ({ from: x.from, to: x.to }))).map((p) => ({ roomId: f.roomId, from: p.from, to: p.to })))
  return { site, sheet, grid, typed, past, edits, raw, overlay: { freed: freedNet, taken: took }, sheetOn, gridOn, sheetStatus, gridStatus, roomName, roomInfo, moves }
}

/** A move or edit whose stay now shows in its new room, or is no longer listed, is finished. */
export async function retireMoves(repo: Repository, g: Awaited<ReturnType<typeof gatherStays>>, nowMs: number): Promise<void> {
  const readable = { site: true, sheet: g.sheetOn, grid: g.gridOn, board: true }
  const dead = g.edits.filter((e) => (e.kind === 'edit' || e.kind === 'remove') && readable[e.target.split('|')[0] as Source] && !g.raw.has(e.target))
  if (!g.moves.length && !dead.length) return
  const keep: StayMove[] = []
  let log = await repo.setting<MoveLogEntry[]>('stay_moves_log', [])
  for (const m of g.moves) {
    if (!readable[m.src] || g.raw.has(m.id)) { keep.push(m); continue }
    const done = g.raw.has(moveId(m.src, m.toRoom, m.from, m.to, m.ident))
    log = addLog(log, { at: nowMs, by: 'system', text: done ? `${m.label || 'A stay'} (${m.from} to ${m.to}): ${SOURCE_NAME[m.src]} now shows it in ${g.roomName(m.toRoom)}, so the move is finished.` : `${m.label || 'A stay'} (${m.from} to ${m.to}) is no longer listed in ${SOURCE_NAME[m.src]}, so its move to ${g.roomName(m.toRoom)} was dropped.` })
  }
  for (const e of dead) log = addLog(log, { at: nowMs, by: 'system', text: `${(e as { label: string }).label || 'A stay'} is no longer listed in ${SOURCE_NAME[e.id ? (e as { target: string }).target.split('|')[0] as Source : 'site']}, so the board ${e.kind === 'remove' ? 'removal' : 'edit'} was dropped.` })
  if (keep.length !== g.moves.length) await repo.putSetting('stay_moves', keep, null)
  if (dead.length) await repo.putSetting('board_edits', g.edits.filter((e) => !dead.includes(e)), null)
  await repo.putSetting('stay_moves_log', log, null)
}
const SOURCE_NAME: Record<Source, string> = { site: 'the site', sheet: 'the booking sheet', grid: 'the second sheet', board: 'the staff board' }

/** Everything the dashboard needs: collisions across the three places, and what each place is missing. */
export async function computeConflicts(repo: Repository, nowMs: number, todayIso: string): Promise<ConflictReport> {
  const g = await gatherStays(repo, todayIso)
  await retireMoves(repo, g, nowMs)
  const { site, sheet, grid, sheetOn, gridOn, sheetStatus, gridStatus, roomName, roomInfo } = g
  const prevOv = await repo.setting<BoardOverlay | null>('board_overlay', null)
  if (!prevOv || JSON.stringify({ freed: prevOv.freed, taken: prevOv.taken }) !== JSON.stringify(g.overlay)) await repo.putSetting('board_overlay', { at: nowMs, ...g.overlay }, null)
  const named = (l: Item[]) => l.filter((x) => nameWords(x.label).size > 0)
  const all = [...site, ...sheet, ...grid, ...g.typed]
  const collisions = findCollisions(all, roomName)
  for (const c of collisions) for (const side of [c.a, c.b]) {
    const me = all.find((x) => x.src === side.src && x.roomId === c.roomId && x.from === side.from && x.to === side.to && x.label === side.label)
    if (me) side.options = freeRoomsFor(all, roomInfo, me.from, me.to, me.roomId, paxOf(me), roomInfo.find((r) => r.id === me.roomId)?.category).slice(0, 8).map((r) => ({ id: r.id, name: r.name }))
  }
  const pairs: Parameters<typeof findDifferences>[0] = []
  if (sheetOn) pairs.push({ from: site, to: sheet, found: 'site', other: 'sheet', coverage: sheetStatus?.coverage })
  if (gridOn) pairs.push({ from: site, to: grid, found: 'site', other: 'grid', coverage: gridStatus?.coverage })
  if (sheetOn && gridOn) pairs.push({ from: named(sheet), to: grid, found: 'sheet', other: 'grid', coverage: gridStatus?.coverage }, { from: grid, to: sheet, found: 'grid', other: 'sheet', coverage: sheetStatus?.coverage })
  return { at: nowMs, collisions: collisions.slice(0, 100), differences: findDifferences(pairs, roomName).slice(0, 150), sources: { site: site.length, sheet: sheet.length, grid: gridOn ? grid.length : null } }
}

const GAP_MS = 50_000 // the job runs every minute
/** Recompute and keep the report for the dashboard; at most every few minutes unless forced. */
export async function refreshConflicts(repo: Repository, nowMs: number, todayIso: string, force = false): Promise<ConflictReport | null> {
  const last = await repo.setting<ConflictReport | null>('conflicts', null)
  if (!force && last && nowMs - last.at < GAP_MS) return null
  const report = await computeConflicts(repo, nowMs, todayIso)
  await repo.putSetting('conflicts', report, null)
  return report
}
