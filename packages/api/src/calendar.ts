// Booked rooms in Google Calendar, through a small Google Apps Script web app (docs/apps-script/calendar-sync.gs).
// Staff see one calendar per room and one "All rooms" calendar. The site is the source of truth: the script makes the calendars match
// the list sent here, so a booking that is changed or cancelled moves or disappears, and nothing is ever read back.
// A third calendar lists each day's check-outs and check-ins for housekeeping and the front office.
// The calendars are for staff only, so an event shows the lead guest, the pax and the rooms, like the booking sheet.
import type { Repository } from './repository'
import { findCollisions, sameBooking, type Item, type Source } from './conflicts'
import { freeRoomsFor, paxOf, suggestionFor, type RoomInfo } from './suggest'
import { editFloor, monthStart } from '@atelevi/domain/dates'
import { histOid, layer, layerOf, type BoardEdit, type StayMove } from './moves'
import type { GridStay } from './grid'

export interface CalendarTarget { url: string; secret: string }
export interface CalendarEvent { key: string; roomId: string; title: string; description?: string; from: string; to: string; color?: 'in' | 'out' }
export interface CalendarStatus {
  at: number; ok: boolean; events: number; created: number; updated: number; removed: number; pending: number; error: string | null; hash: string | null
  /** Unfinished or failed runs in a row: each one gives the next more time. */
  tries?: number
  /** How long this run was allowed to work, in milliseconds. */
  budget?: number
  /** `changes`: only what changed was sent. `full`: every calendar was compared. */
  mode?: 'changes' | 'full'
}

/** How long the site waits for the calendar script (it stops its own work a little sooner and says how much is left). */
export const CALL_TIMEOUT_MS = 50_000
/** The time a run may work. It starts short and, while an update keeps not finishing, doubles each time up to what Google allows a script (6 minutes), until it succeeds. */
export const BUDGET_START_MS = 30_000, BUDGET_MAX_MS = 240_000, MANUAL_MAX_MS = 60_000
export const budgetFor = (tries: number, interactive = false): number => Math.min(interactive ? MANUAL_MAX_MS : BUDGET_MAX_MS, BUDGET_START_MS * 2 ** Math.max(0, Math.min(tries, 6)))
/** Google's own limit on calendar calls for one day. Trying again before it resets only wastes calls, so the site waits an hour. */
export const isQuotaError = (e: string | null | undefined) => !!e && /too many times|quota|rate limit|daily limit/i.test(e)
export const QUOTA_WAIT_MS = 3600_000
const MAX_OPS = 150 // changes sent in one go; the rest follow a minute later

/** A short fingerprint of what was sent, to skip the call when nothing changed. */
export function fingerprint(v: unknown): string {
  const s = JSON.stringify(v); let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36) + ':' + s.length
}

import { inSavedOrder, staffRoomName } from './roomname'
export { staffRoomName }

/** One event per booked room, for stays that have not finished: the three places bookings live (the site's Booked inquiries, the booking sheet, the second spreadsheet), merged: a booking written in more than one place is one event, and different guests in one room are marked as a collision. */
/** A stay the staff board sheet lets staff move: its name for the move, and the rooms empty for all its nights. */
export interface MovableStay { id: string; room: string; label: string; from: string; to: string; src: Source; clash: boolean; options: { id: string; name: string }[] }
type Collected = { rooms: { id: string; name: string }[]; events: CalendarEvent[]; moves: CalendarEvent[]; board: BoardStay[]; movable: MovableStay[] }
/** One run of the same worker reads the merged picture once for both every-minute jobs (the Google Calendar and the staff board). */
export function sharedCollector(repo: Repository): (todayIso: string) => Promise<Collected> {
  let run: { today: string; p: Promise<Collected> } | null = null
  return (todayIso) => (run && run.today === todayIso ? run.p : (run = { today: todayIso, p: collectEvents(repo, todayIso) }).p)
}

export async function collectEvents(repo: Repository, todayIso: string): Promise<{ rooms: { id: string; name: string }[]; events: CalendarEvent[]; moves: CalendarEvent[]; board: BoardStay[]; movable: MovableStay[] }> {
  const cfg = await repo.settingsOf(['room_content', 'room_meta', 'sheet', 'sheet_stays', 'grid_status', 'grid_stays', 'stay_moves', 'board_edits', 'board_hist'])
  const moves = (cfg.stay_moves ?? []) as StayMove[], edits = (cfg.board_edits ?? []) as BoardEdit[]
  const content = (cfg.room_content ?? []) as { id: string; name?: string; floor?: string; floorNote?: string }[]
  const meta = (cfg.room_meta ?? {}) as Record<string, { label?: string; category?: string }>
  const sheetNames = ((cfg.sheet ?? null) as { names?: Record<string, string> } | null)?.names ?? {}
  const rooms = inSavedOrder(await repo.roomNames(), content).map((r) => { const c = content.find((x) => x.id === r.id); return { id: r.id, name: staffRoomName(meta[r.id]?.label, c?.name || r.name, c?.floorNote || c?.floor, sheetNames[r.id]) } })
  const name = new Map(rooms.map((r) => [r.id, r.name]))
  const events: CalendarEvent[] = [], stays: Stay[] = [], items: Item[] = [], board: BoardStay[] = []
  const floor = monthStart(editFloor(todayIso)) // the staff board shows the whole month, so finished stays are read too
  const edge = editFloor(todayIso) // the calendar keeps a stay until it is this old, so a change staff make to a stay that just finished shows there too
  const same = (it: Item) => items.some((x) => x.roomId === it.roomId && x.from < it.to && it.from < x.to && sameBooking(x, it)) // the same booking written in another place
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      if (i.checkOut < floor) continue
      const guest = (i.contact?.name || i.messengerName || '').trim().toUpperCase().slice(0, 60)
      const pax = i.adults + i.kids.length
      for (const r of i.rooms) {
        const from = r.from ?? i.checkIn, to0 = r.to ?? i.checkOut; if (to0 < floor) continue
        const kidsNote = i.kids.length ? `, ${i.kids.length} kid${i.kids.length > 1 ? 's' : ''} (age ${i.kids.join(', ')})` : ''
        const key = `${i.id}:${r.roomId}${r.from ? ':' + r.from : ''}`
        const mv = layer(moves, edits, 'site', r.roomId, from, to0, i.refCode); if (mv.hidden) continue
        const to = mv.to, rid = mv.roomId, gname = mv.text ? mv.text.split('\n')[0].toUpperCase().slice(0, 60) : guest, shift = mv.was ? `↪ moved from ${name.get(mv.was) ?? mv.was}` : ''
        stays.push({ room: name.get(rid) ?? rid, order: rooms.findIndex((x) => x.id === rid), from, to, who: gname, pax: `${pax} PAX${kidsNote}`, ref: i.refCode, key })
        items.push({ src: 'site', roomId: rid, from, to, label: `${gname} ${i.refCode}`.trim(), ref: i.refCode, key, pax, ident: i.refCode, was: mv.was, oid: mv.oid, first: gname })
        board.push({ key, roomId: rid, from, to, src: 'site', text: mv.text ?? [gname, `${pax} PAX${kidsNote}`, i.refCode, shift].filter(Boolean).join('\n'), who: gname, pax: `${pax} PAX${kidsNote}`, ref: i.refCode, oid: mv.oid })
        if (to <= edge) continue // finished long ago: only the books need it
        // a normal booking lists all its rooms, like the staff sheet ("10 PAX, RM 1 & 2"); a room by room piece lists its own room
        const roomsText = (r.from ? [r.roomId] : [...new Set(i.rooms.map((x) => x.roomId))]).map((id) => name.get(id === r.roomId ? rid : id) ?? id).join(' & ')
        const nights = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
        const kids = i.kids.length ? `, ${i.kids.length} kid${i.kids.length > 1 ? 's' : ''} (age ${i.kids.join(', ')})` : ''
        events.push({
          key, roomId: rid, from, to,
          title: gname ? `${gname} · ${pax} PAX · ${roomsText}` : `${roomsText} · ${pax} PAX · ${i.refCode}`,
          description: numbered([gname ? `Guest: ${gname}` : '', `Pax: ${i.adults} adult${i.adults > 1 ? 's' : ''}${kids}`, `Room: ${roomsText}`, `Stay: ${from} to ${to} (${nights} night${nights > 1 ? 's' : ''})`, `Ref: ${i.refCode}`, shift]),
        })
      }
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  // the stays kept in the booking sheet, one event per family and room, with the details written in its cells
  const sheetStays = (cfg.sheet_stays ?? []) as { roomId: string; checkIn: string; checkOut: string; note?: string }[]
  sheetStays.forEach((b, n) => {
    if (b.checkOut < floor) return
    const mv = layer(moves, edits, 'sheet', b.roomId, b.checkIn, b.checkOut, b.note ?? ''); if (mv.hidden) return
    const co = mv.to, ci = mv.from
    const rid = mv.roomId, shift = mv.was ? `↪ moved from ${name.get(mv.was) ?? mv.was}` : '', room = name.get(rid) ?? rid, note = (mv.text ?? b.note ?? '').trim(), key = `sheet:${b.roomId}:${ci}:${co}:${n}`
    const item: Item = { src: 'sheet', roomId: rid, ident: b.note ?? '', was: mv.was, oid: mv.oid, first: note.split('\n')[0], from: ci, to: co, label: note, key }
    if (same(item)) return // already on the calendar from the site (it has its own event)
    stays.push({ room, order: rooms.findIndex((x) => x.id === rid), from: ci, to: co, who: note, pax: '', ref: '', key })
    items.push(item)
    board.push({ key, roomId: rid, from: ci, to: co, src: 'sheet', text: [note, shift].filter(Boolean).join('\n'), who: note, pax: '', ref: '', oid: mv.oid })
    if (co <= edge) return
    events.push({
      key, roomId: rid, from: ci, to: co,
      title: note ? `${note} · ${room}` : `${room} · Sheet`,
      description: numbered([note ? `Details: ${note}` : '', `Room: ${room}`, `Stay: ${ci} to ${co}`, shift, 'From the booking sheet']),
    })
  })
  // the second spreadsheet (month grid): what it lists that the site and the first sheet do not already have
  const gridStays = ((cfg.grid_status ?? null) as { ok?: boolean } | null)?.ok ? ((cfg.grid_stays ?? []) as GridStay[]) : []
  gridStays.forEach((g, n) => {
    if (g.checkOut < floor) return
    const mv = layer(moves, edits, 'grid', g.roomId, g.checkIn, g.checkOut, g.name); if (mv.hidden) return
    const co = mv.to, ci = mv.from
    const rid = mv.roomId, shift = mv.was ? `↪ moved from ${name.get(mv.was) ?? mv.was}` : '', room = name.get(rid) ?? rid, who = mv.text ? mv.text.split('\n')[0] : g.name, pax = g.pax ? `${g.pax} PAX` : '', key = `grid:${g.roomId}:${ci}:${co}:${n}`
    const item: Item = { src: 'grid', roomId: rid, ident: g.name, was: mv.was, oid: mv.oid, first: who, from: ci, to: co, label: `${who}${pax ? ' ' + pax : ''}`, key }
    if (same(item)) return
    stays.push({ room, order: rooms.findIndex((x) => x.id === rid), from: ci, to: co, who, pax, ref: '', key })
    items.push(item)
    board.push({ key, roomId: rid, from: ci, to: co, src: 'grid', text: [who, pax, shift].filter(Boolean).join('\n'), who, pax, ref: '', oid: mv.oid })
    if (co <= edge) return
    events.push({
      key, roomId: rid, from: ci, to: co,
      title: `${who}${pax ? ' · ' + pax : ''} · ${room}`,
      description: numbered([`Guest: ${who}`, pax ? `Pax: ${pax.replace(' PAX', '')}` : '', `Room: ${room}`, `Stay: ${ci} to ${co}`, shift, 'From the second spreadsheet']),
    })
  })
  // stays staff typed on the board itself
  for (const a of edits) {
    if (a.kind !== 'add' || a.to < floor) continue
    const mv = layer(moves, edits, 'board', a.roomId, a.from, a.to, a.id), rid = mv.roomId, room = name.get(rid) ?? rid, key = `board:${a.id}`, who = a.text.split('\n')[0].trim(), shift = mv.was ? `↪ moved from ${name.get(mv.was) ?? mv.was}` : ''
    const item: Item = { src: 'board', roomId: rid, from: a.from, to: a.to, label: a.text.replace(/\n/g, ' ').trim(), key, ident: a.id, was: mv.was, oid: mv.oid, first: who }
    stays.push({ room, order: rooms.findIndex((x) => x.id === rid), from: a.from, to: a.to, who, pax: '', ref: '', key })
    items.push(item)
    board.push({ key, roomId: rid, from: a.from, to: a.to, src: 'board', text: [a.text, shift].filter(Boolean).join('\n'), who, pax: '', ref: '', oid: mv.oid })
    if (a.to <= edge) continue
    events.push({ key, roomId: rid, from: a.from, to: a.to, title: `${who} · ${room}`, description: numbered([`Details: ${a.text}`, `Room: ${room}`, `Stay: ${a.from} to ${a.to}`, shift, `Added on the staff board by ${a.by}`]) })
  }
  // finished stays the sources stopped listing: kept on the calendar for a few days, with what staff changed on them
  const listed = new Set(board.map((b) => b.oid))
  for (const b of (cfg.board_hist ?? []) as BoardStay[]) {
    const oid = histOid(b)
    if (b.src === 'board' || listed.has(oid) || b.to > todayIso) continue
    const mv = layerOf(moves, edits, oid, b.roomId, b.from, b.to); if (mv.hidden || mv.to <= edge) continue
    const room = name.get(mv.roomId) ?? mv.roomId, text = (mv.text ?? b.text).trim(), who = text.split('\n')[0].trim()
    events.push({ key: `hist:${oid}`, roomId: mv.roomId, from: mv.from, to: mv.to, title: `${who} · ${room}`, description: numbered([`Details: ${text.replace(/\n/g, ' / ')}`, `Room: ${room}`, `Stay: ${mv.from} to ${mv.to}`, mv.was ? `↪ moved from ${name.get(mv.was) ?? mv.was}` : '', 'Finished stay, kept for the last few days']) })
  }
  // two different guests in one room on the same night: both events (and the check-in and check-out lists) say so
  const fits = new Map<string, number>()
  try { for (const r of await repo.rooms()) fits.set(r.id, r.capacity + r.maxExtra) } catch { /* sizes are only used to skip rooms that are too small */ }
  const roomInfo: RoomInfo[] = rooms.map((r) => ({ id: r.id, name: r.name, category: meta[r.id]?.category, fits: fits.get(r.id) }))
  const where: Record<Source, string> = { site: 'the site', sheet: 'the booking sheet', grid: 'the second sheet', board: 'the staff board' }
  const hit = new Map<string, string[]>()
  for (const c of findCollisions(items, (id) => name.get(id) ?? id)) {
    for (const [me, other] of [[c.a, c.b], [c.b, c.a]] as const) {
      const it = items.find((x) => x.src === me.src && x.label === me.label && x.from === me.from && x.to === me.to && x.roomId === c.roomId)
      if (it?.key) {
        const l = hit.get(it.key) ?? []
        l.push(`${where[other.src]} has ${other.label || 'another stay'} in this room (${other.from} to ${other.to})`)
        l.push(suggestionFor(items, roomInfo, it, c))
        hit.set(it.key, l)
      }
    }
  }
  for (const e of events) { const h = hit.get(e.key); if (h) { e.title = `⚠ COLLISION · ${e.title}`; e.description = `⚠ COLLISION: ${h.filter((x) => !x.startsWith('To fix')).join('; ')}.\n${h.filter((x) => x.startsWith('To fix')).join('\n')}\n\n${e.description ?? ''}` } }
  for (const st of stays) if (st.key && hit.has(st.key)) st.warn = true
  events.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.key < b.key ? -1 : 1))
  const movable: MovableStay[] = items.filter((x) => x.ident !== undefined && x.to > todayIso).map((x) => ({
    id: x.oid ?? '', room: name.get(x.roomId) ?? x.roomId, label: x.label, from: x.from, to: x.to, src: x.src, clash: !!(x.key && hit.has(x.key)),
    options: freeRoomsFor(items, roomInfo, x.from, x.to, x.roomId, paxOf(x), roomInfo.find((r) => r.id === x.roomId)?.category).slice(0, 12).map((r) => ({ id: r.id, name: r.name })),
  })).sort((a, b) => Number(b.clash) - Number(a.clash) || (a.from < b.from ? -1 : a.from > b.from ? 1 : a.room < b.room ? -1 : 1)).slice(0, 300)
  return { rooms, events, moves: movesOf(stays, todayIso), board: board.map((b) => ({ ...b, notes: hit.get(b.key) ?? [] })), movable }
}

/** One booking as the staff board shows it: where it is written, the text for its cell, and what collides with it. */
export interface BoardStay { key: string; roomId: string; from: string; to: string; src: Source; text: string; who: string; pax: string; ref: string; notes?: string[]; /** names the stay for edits, as in moves.ts; stays remembered before this existed lack it */ oid?: string }
interface Stay { room: string; order: number; from: string; to: string; who: string; pax: string; ref: string; key?: string; warn?: boolean }
/** Lines as a numbered list with a blank line between them. */
const numbered = (lines: string[]) => lines.filter(Boolean).map((x, n) => `${n + 1}. ${x}`).join('\n\n')
const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10)

/** For housekeeping and the front office: one "Check-out" and one "Check-in" event on each day, listing the rooms, whoever is still staying in other rooms. A room that is left and filled again the same day is marked. */
export function movesOf(stays: Stay[], todayIso: string): CalendarEvent[] {
  const days = new Map<string, { ins: Stay[]; outs: Stay[] }>()
  const at = (d: string) => { let v = days.get(d); if (!v) days.set(d, (v = { ins: [], outs: [] })); return v }
  for (const s of stays) { if (s.from >= todayIso) at(s.from).ins.push(s); if (s.to >= todayIso) at(s.to).outs.push(s) }
  const out: CalendarEvent[] = []
  const line = (s: Stay) => [s.room, s.who, s.pax, s.ref].filter(Boolean).join(' · ') + (s.warn ? '  ⚠ COLLISION: another guest is also booked in this room' : '')
  for (const [d, v] of [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const sort = (l: Stay[]) => l.slice().sort((a, b) => a.order - b.order || a.room.localeCompare(b.room))
    const group = (kind: 'in' | 'out', list: Stay[], other: Stay[]) => {
      if (!list.length) return
      const again = new Set(other.map((x) => x.room)), hot = (x: Stay) => again.has(x.room)
      const l = sort(list).sort((x, y) => Number(hot(y)) - Number(hot(x))) // rooms with a same-day turnover first
      const rooms = [...new Set(l.map((x) => x.room))], urgent = [...new Set(l.filter(hot).map((x) => x.room))]
      const first = kind === 'out'
        ? (urgent.length ? `URGENT, clean first (new guest arrives today): ${urgent.join(', ')}` : 'No rush: no new guest arrives in these rooms today.')
        : (urgent.length ? `Rooms still being cleaned (guest leaves today): ${urgent.join(', ')}` : 'All rooms are free: nobody is leaving them today.')
      const bullet = (x: Stay, n: number) => `${n + 1}. ${line(x)}` + (hot(x) ? (kind === 'out' ? '\n    ⚠ URGENT: new guest arrives today' : '\n    ⚠ Guest leaves this room today') : '')
      out.push({
        key: `move:${kind}:${d}`, roomId: '', from: d, to: nextDay(d), color: kind,
        title: `${kind === 'out' ? '🔴 Check-out' : '🔵 Check-in'} (${rooms.length}) · ${rooms.join(', ')}${l.some((x) => x.warn) ? ' ⚠' : ''}`,
        description: [first, `${kind === 'out' ? 'Rooms to clean' : 'Guests arriving'} on ${d}:`, ...l.map(bullet)].join('\n\n'),
      })
    }
    group('out', v.outs, v.ins); group('in', v.ins, v.outs)
  }
  return out
}

/** One event as the calendars last received it, so the next update sends only what differs. */
interface SentEvent { h: string; roomId: string; from: string; to: string }
interface SentRecord { rooms: string; events: Record<string, SentEvent> }
export type CalendarOp =
  | { op: 'put'; event: CalendarEvent; search: { from: string; to: string } }
  | { op: 'del'; key: string; roomId: string; from: string; to: string; all: boolean }

/** What has to be sent to bring the calendars from `sent` to `want`. Finished stays are left on the calendars as history, as before. */
export function diffOps(sent: Record<string, SentEvent>, want: CalendarEvent[], todayIso: string): CalendarOp[] {
  const dels: CalendarOp[] = [], puts: CalendarOp[] = [], now = new Map(want.map((e) => [e.key, e]))
  for (const [key, o] of Object.entries(sent)) {
    const e = now.get(key)
    if (!e) { if (o.to >= todayIso) dels.push({ op: 'del', key, roomId: o.roomId, from: o.from, to: o.to, all: true }) }
    else if (e.roomId !== o.roomId && o.to >= todayIso) dels.push({ op: 'del', key, roomId: o.roomId, from: o.from, to: o.to, all: false })   // moved to another room: gone from the old room's calendar
  }
  for (const e of want) {
    const o = sent[e.key]
    if (o && o.h === fingerprint(e)) continue
    puts.push({ op: 'put', event: e, search: { from: o && o.from < e.from ? o.from : e.from, to: o && o.to > e.to ? o.to : e.to } })
  }
  return [...dels, ...puts]
}
const sentOf = (e: CalendarEvent): SentEvent => ({ h: fingerprint(e), roomId: e.roomId, from: e.from, to: e.to })

export interface SyncOptions {
  /** Compare every calendar with the list instead of sending only changes. Uses much more of Google's daily limit. */
  full?: boolean
  /** Someone pressed the button and is waiting. */
  interactive?: boolean
}

/** Send the booked rooms and remember how it went. The old calendars stay as they were if this fails.
 *  Only what changed is sent, so Google's daily limit on calendar calls lasts; nothing is sent when nothing changed. */
export async function syncCalendar(repo: Repository, target: CalendarTarget | undefined, nowMs: number, todayIso: string, f: typeof fetch = (i, n) => fetch(i, n), force = false, collect: (todayIso: string) => Promise<Collected> = (t) => collectEvents(repo, t), opts: SyncOptions = {}): Promise<CalendarStatus | null> {
  if (!target?.url || !target.secret) return null
  const { rooms, events, moves } = await collect(todayIso)
  const hash = fingerprint({ rooms, events, moves })
  const last = await repo.setting<CalendarStatus | null>('calendar_status', null)
  const sent = await repo.setting<SentRecord | null>('calendar_sent', null)
  const roomsHash = fingerprint(rooms), want = [...events, ...moves]
  // changes only: possible once the script has said it understands them and every calendar was matched once
  const delta = !!sent && sent.rooms === roomsHash && !opts.full
  const ops = delta ? diffOps(sent!.events, want, todayIso) : []
  if (!force && !opts.full) {
    if (delta && ops.length === 0) return null
    if (!delta && last?.ok && last.hash === hash) return null
  }
  const tries = last && (!last.ok || last.pending > 0) ? (last.tries ?? 0) + 1 : 0
  const budget = budgetFor(tries, opts.interactive)
  const status: CalendarStatus = { at: nowMs, ok: false, events: events.length, created: 0, updated: 0, removed: 0, pending: 0, error: null, hash: last?.hash ?? null, tries, budget, mode: delta ? 'changes' : 'full' }
  if (delta && ops.length === 0) { Object.assign(status, { ok: true, tries: 0, hash }); await repo.putSetting('calendar_status', status, null); return status }   // asked for, but nothing differs
  const batch = ops.slice(0, MAX_OPS)
  try {
    const payload = delta ? { mode: 'changes', secret: target.secret.trim(), from: todayIso, rooms, ops: batch, budgetMs: budget } : { secret: target.secret.trim(), from: todayIso, rooms, events, moves, budgetMs: budget }
    const res = await f(target.url.trim(), { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow', signal: AbortSignal.timeout(budget + 15_000) })
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; created?: number; updated?: number; removed?: number; pending?: number; v?: number; applied?: number }
    const applied = delta ? Math.max(0, Math.min(batch.length, out.applied ?? (out.ok === true && !out.pending ? batch.length : 0))) : 0
    if (delta && applied > 0) {   // what was done stays done, even when the run stopped early
      const next = { ...sent!.events }
      for (const o of batch.slice(0, applied)) { if (o.op === 'put') next[o.event.key] = sentOf(o.event); else if (o.all) delete next[o.key] }
      await repo.putSetting('calendar_sent', { rooms: roomsHash, events: next } satisfies SentRecord, null)
    }
    if (!res.ok || out.ok !== true) throw new Error(out.error ? String(out.error).slice(0, 200) : `the calendar script did not accept it (${res.status})`)
    Object.assign(status, { ok: true, created: out.created ?? 0, updated: out.updated ?? 0, removed: out.removed ?? 0 })
    if (delta) {
      status.pending = Math.max(0, ops.length - applied)
      status.hash = status.pending > 0 ? null : hash
    } else {
      status.pending = out.pending ?? 0
      status.hash = status.pending > 0 ? null : hash // a big first run is finished over the next minutes
      // a script that understands changes (v 2) has now matched every calendar, so from here on only changes are sent
      if (out.v === 2 && status.pending === 0) await repo.putSetting('calendar_sent', { rooms: roomsHash, events: Object.fromEntries(want.map((e) => [e.key, sentOf(e)])) } satisfies SentRecord, null)
    }
    if (status.pending === 0 || (delta && applied > 0)) status.tries = 0   // progress was made: no need for more time
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : 'The calendar could not be updated.'
    status.error = isQuotaError(msg) ? `${msg} Google limits how many calendar calls a script may make in a day. The site now waits an hour, then sends only what changed.` : msg
  }
  await repo.putSetting('calendar_status', status, null)
  return status
}

/** After a failed or unfinished update, try again: a minute later (after the run's own time), or an hour later when Google's daily limit was reached. */
export async function calendarNeedsRetry(repo: Repository, nowMs: number = Date.now()): Promise<boolean> {
  const last = await repo.setting<CalendarStatus | null>('calendar_status', null)
  if (!last || (last.ok && last.pending === 0)) return false
  const wait = !last.ok && isQuotaError(last.error) ? QUOTA_WAIT_MS : (last.budget ?? 0) + 20_000
  return nowMs - last.at >= Math.max(55_000, wait)
}
