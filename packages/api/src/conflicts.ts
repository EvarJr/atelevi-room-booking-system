// Room collisions and differences between the three places bookings live: the site (Booked inquiries), the first booking sheet and the
// second spreadsheet (grid.ts). A collision is two different guests in one room on the same night. A difference is a booking one place
// has and another does not (or with other dates). Staff are told on the dashboard; the Google Calendar stays the place they look at.
import type { Repository } from './repository'
import { staffRoomName } from './roomname'
import type { SheetStatus } from './sheet'
import type { GridStay, GridStatus } from './grid'

export type Source = 'site' | 'sheet' | 'grid'
export interface Item { src: Source; roomId: string; from: string; to: string; label: string; ref?: string; /** the calendar event this entry became */ key?: string; /** guests, when the place says */ pax?: number }
export interface Side { src: Source; label: string; from: string; to: string }
export interface Collision { roomId: string; room: string; from: string; to: string; a: Side; b: Side }
export interface Difference { kind: 'missing' | 'dates'; /** where it was found */ found: Source; /** where it is missing or differs */ other: Source; roomId: string; room: string; label: string; from: string; to: string; otherFrom?: string; otherTo?: string }
export interface ConflictReport { at: number; collisions: Collision[]; differences: Difference[]; sources: { site: number; sheet: number; grid: number | null } }

const STOP = new Set(['pax', 'room', 'rooms', 'rm', 'the', 'and', 'family', 'sheet', 'guest', 'kid', 'kids', 'adult', 'adults', 'night', 'nights'])
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const nameWords = (label: string) => new Set(key(label.replace(/\bBQ-[A-Z0-9]+\b/g, ' ')).split(' ').filter((w) => w.length >= 3 && !STOP.has(w) && !/\d/.test(w)))
const refOf = (label: string) => label.match(/\bBQ-[A-Z0-9]+\b/)?.[0]
const overlaps = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from < b.to && b.from < a.to

/** Are these two entries one booking written in two places? By reference code, by a shared name, or (when one has no name) by the same dates. */
export function sameBooking(a: Item, b: Item): boolean {
  const ra = a.ref ?? refOf(a.label), rb = b.ref ?? refOf(b.label)
  if (ra && rb) return ra === rb
  if ((ra && b.label.includes(ra)) || (rb && a.label.includes(rb))) return true
  const wa = nameWords(a.label), wb = nameWords(b.label)
  if (wa.size && wb.size) return [...wa].some((w) => wb.has(w))
  return a.from === b.from && a.to === b.to
}

export function findCollisions(items: Item[], roomName: (id: string) => string): Collision[] {
  const out: Collision[] = [], by = new Map<string, Item[]>()
  for (const i of items) { const l = by.get(i.roomId) ?? []; l.push(i); by.set(i.roomId, l) }
  for (const [roomId, list] of by) {
    list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const a = list[x], b = list[y]; if (b.from >= a.to) break // sorted by check-in: nothing later can overlap a
      if (!overlaps(a, b) || sameBooking(a, b)) continue
      out.push({ roomId, room: roomName(roomId), from: a.from > b.from ? a.from : b.from, to: a.to < b.to ? a.to : b.to, a: { src: a.src, label: a.label, from: a.from, to: a.to }, b: { src: b.src, label: b.label, from: b.from, to: b.to } })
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

/** Everything the dashboard needs: collisions across the three places, and what each place is missing. */
export async function computeConflicts(repo: Repository, nowMs: number, todayIso: string): Promise<ConflictReport> {
  const cfg = await repo.settingsOf(['room_content', 'room_meta', 'sheet', 'sheet_stays', 'sheet_status', 'grid_status', 'grid_stays'])
  const rooms = await repo.roomNames(), names = new Map(rooms.map((r) => [r.id, r.name]))
  const content = (cfg.room_content ?? []) as { id: string; name?: string; floor?: string; floorNote?: string }[]
  const meta = (cfg.room_meta ?? {}) as Record<string, { label?: string }>, sheetNames = ((cfg.sheet ?? null) as { names?: Record<string, string> } | null)?.names ?? {}
  // the same full name staff see on the calendars: sheet name, admin label, room name, floor
  const label = new Map(content.map((c) => [c.id, staffRoomName(meta[c.id]?.label, c.name || names.get(c.id) || c.id, c.floorNote || c.floor, (sheetNames[c.id] ?? '').split(';')[0])]))
  const roomName = (id: string) => label.get(id) || staffRoomName(meta[id]?.label, names.get(id) || id, undefined, (sheetNames[id] ?? '').split(';')[0])
  const site: Item[] = []
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      if (i.checkOut <= todayIso) continue
      const who = (i.contact?.name || i.messengerName || '').trim()
      for (const r of i.rooms) {
        const from = r.from ?? i.checkIn, to = r.to ?? i.checkOut; if (to <= todayIso) continue
        site.push({ src: 'site', roomId: r.roomId, from, to, label: `${who} ${i.refCode}`.trim(), ref: i.refCode })
      }
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  const sheetStays = (cfg.sheet_stays ?? []) as { roomId: string; checkIn: string; checkOut: string; note?: string }[]
  const sheet: Item[] = sheetStays.filter((s) => s.checkOut > todayIso).map((s) => ({ src: 'sheet', roomId: s.roomId, from: s.checkIn, to: s.checkOut, label: (s.note ?? '').trim() }))
  const sheetStatus = (cfg.sheet_status ?? null) as SheetStatus | null
  const gridStatus = (cfg.grid_status ?? null) as GridStatus | null
  const gridOn = !!gridStatus?.ok
  const grid: Item[] = gridOn ? ((cfg.grid_stays ?? []) as GridStay[]).filter((s) => s.checkOut > todayIso).map((s) => ({ src: 'grid' as const, roomId: s.roomId, from: s.checkIn, to: s.checkOut, label: `${s.name}${s.pax ? ` ${s.pax} PAX` : ''}`.trim() })) : []
  const sheetOn = !!sheetStatus?.ok
  const named = (l: Item[]) => l.filter((x) => nameWords(x.label).size > 0)

  const collisions = findCollisions([...site, ...sheet, ...grid], roomName)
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
