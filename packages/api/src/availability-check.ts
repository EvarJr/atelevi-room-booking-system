// What guests see as taken, and the reason for each night, so staff can double-check a room against the sheet.
import type { ClosedNight, Repository } from './repository'
import { closureNights, type Closure } from './closures'
import { masterOn } from './master'
import { closedNightsFor, type BoardOverlay } from './overlay'
import type { SheetStatus, SheetStay } from './sheet'

/** What guests see as closed: bookings, the staff spreadsheet, the board's changes, and any closed dates the super admin has switched on. */
export async function guestClosed(repo: Repository, from: string, to: string): Promise<ClosedNight[]> {
  const [nights, closures, meta] = await Promise.all([closedNightsFor(repo, from, to), repo.setting<Closure[]>('closures', []), repo.setting<Record<string, { off?: boolean }>>('room_meta', {})])
  // a room staff turned off is never offered to guests: it counts as taken on every night asked about
  const off = Object.keys(meta).filter((id) => meta[id]?.off).map((roomId) => ({ roomId, checkIn: from, checkOut: to }))
  const all = off.length ? [...nights, ...off] : nights
  if (!closures.some((c) => c.on)) return all
  return [...all, ...closureNights(closures, (await repo.rooms()).map((r) => r.id), from, to)]
}

export interface RoomCheck {
  roomId: string; name: string
  /** what a guest searching these dates is told */
  verdict: 'free' | 'partly' | 'taken'
  /** the nights guests see as taken, merged */
  takenNights: string[]
  /** the sheet's stays that touch these dates, as staff wrote them */
  sheetStays: { checkIn: string; checkOut: string; note: string }[]
  /** nights the database holds (booked inquiries, sheet copy) */
  database: { checkIn: string; checkOut: string }[]
  /** what the board's own changes free or take */
  boardFreed: { from: string; to: string }[]; boardTaken: { from: string; to: string }[]
  closedByDates: boolean; turnedOff: boolean
}
export interface HealthNote { level: 'ok' | 'warn' | 'bad'; text: string }
export interface AvailabilityCheck { from: string; to: string; rooms: RoomCheck[]; health: HealthNote[] }

const ago = (ms: number) => { const m = Math.round(ms / 60000); return m < 1 ? 'less than a minute ago' : m < 90 ? `${m} minute${m === 1 ? '' : 's'} ago` : `${Math.round(m / 60)} hours ago` }
const nightList = (list: { checkIn: string; checkOut: string }[]) => list.map((n) => `${n.checkIn} → ${n.checkOut}`)

export async function checkAvailability(repo: Repository, from: string, to: string, nowMs: number, roomId?: string): Promise<AvailabilityCheck> {
  const [rooms, closed, base, stays, overlay, closures, meta, status, master, sheetCfg] = await Promise.all([
    repo.roomNames(), guestClosed(repo, from, to), repo.closedNights(from, to), repo.setting<SheetStay[]>('sheet_stays', []), repo.setting<BoardOverlay | null>('board_overlay', null),
    repo.setting<Closure[]>('closures', []), repo.setting<Record<string, { off?: boolean }>>('room_meta', {}), repo.setting<SheetStatus | null>('sheet_status', null), masterOn(repo), repo.setting<{ url?: string; checkout?: 'night' | 'leave' }>('sheet', {}),
  ])
  const touches = (a: string, b: string) => a < to && from < b
  const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
  const out: RoomCheck[] = []
  for (const r of rooms.filter((x) => !roomId || x.id === roomId)) {
    const mine = closed.filter((n) => n.roomId === r.id)
    // how many of the asked nights are taken
    const taken = new Set<string>()
    for (const n of mine) for (let d = Date.parse(n.checkIn); d < Date.parse(n.checkOut); d += 86400000) { const day = new Date(d).toISOString().slice(0, 10); if (day >= from && day < to) taken.add(day) }
    const total = days(from, to)
    out.push({
      roomId: r.id, name: r.name, verdict: taken.size === 0 ? 'free' : taken.size >= total ? 'taken' : 'partly',
      takenNights: nightList(mine), sheetStays: stays.filter((s) => s.roomId === r.id && touches(s.checkIn, s.checkOut)).map((s) => ({ checkIn: s.checkIn, checkOut: s.checkOut, note: s.note })),
      database: base.filter((n) => n.roomId === r.id).map((n) => ({ checkIn: n.checkIn, checkOut: n.checkOut })),
      boardFreed: (overlay?.freed ?? []).filter((x) => x.roomId === r.id && touches(x.from, x.to)).map(({ from: f, to: t }) => ({ from: f, to: t })),
      boardTaken: (overlay?.taken ?? []).filter((x) => x.roomId === r.id && touches(x.from, x.to)).map(({ from: f, to: t }) => ({ from: f, to: t })),
      closedByDates: closures.some((c) => c.on) && closureNights(closures, [r.id], from, to).length > 0, turnedOff: meta[r.id]?.off === true,
    })
  }
  const health: HealthNote[] = []
  if (master) health.push({ level: 'warn', text: 'The site is the final truth (master switch is on), so the spreadsheet is NOT read any more. Changes made in Sheet 1 will not close rooms for guests. Book or move stays on the site instead.' })
  else if (!sheetCfg.url) health.push({ level: 'warn', text: 'No sheet link is set, so Sheet 1 is not read at all. Only bookings made on the site close rooms.' })
  else if (!status) health.push({ level: 'warn', text: 'The sheet has not been read yet.' })
  else {
    health.push(status.ok
      ? { level: nowMs - status.at > 10 * 60000 ? 'warn' : 'ok', text: `The sheet was last read ${ago(nowMs - status.at)}.` }
      : { level: 'bad', text: `The last sheet read failed (${status.error ?? 'unknown reason'}). Guests are seeing the last good copy, so newer sheet bookings are missing.` })
    if (status.unmatched?.length) health.push({ level: 'bad', text: `These sheet rooms match no room in the system, so their bookings close nothing: ${status.unmatched.join(', ')}. Link them in Maintenance, under the sheet settings.` })
    if (status.missingInSheet?.length) health.push({ level: 'warn', text: `The sheet never mentions: ${status.missingInSheet.map((x) => x.name).join(', ')}. Their dates are never closed from the sheet.` })
    if (status.bad?.length) health.push({ level: 'warn', text: `${status.bad.length} sheet row${status.bad.length === 1 ? '' : 's'} could not be read, for example line ${status.bad[0].line}: ${status.bad[0].reason}. Those stays close nothing.` })
    if (status.coverage?.length && !status.coverage.some((c) => c.from <= from && to <= c.to)) health.push({ level: 'warn', text: `The sheet's calendar has not been prepared for all of ${from} → ${to}. Dates outside it are not in the sheet yet.` })
  }
  if (sheetCfg.url && !master && sheetCfg.checkout === 'leave') health.unshift({ level: 'bad', text: 'The sheet is being read as "the last coloured row is the day the guest LEAVES". If your last coloured row is the guest\'s last NIGHT, every stay is one night too short here, so the room looks free for the night it is really taken. Set "The last coloured row of a stay is" to "The last night" in Maintenance, under the sheet settings.' })
  const freed = out.filter((r) => r.boardFreed.length)
  if (freed.length) health.push({ level: 'warn', text: `Board edits freed nights in ${freed.map((r) => r.name).join(', ')}. If the sheet still shows a booking there, the board change is why guests see it free.` })
  return { from, to, rooms: out, health }
}
