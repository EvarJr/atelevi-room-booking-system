// AvailabilityService: which rooms are free for a stay, and how a group can be split across rooms.
// A booking colours the nights it occupies. The check-out day is not coloured, so it is free for the next guest.
// booked[roomId] = list of [startNight, endNightExclusive) ranges.
import type { BookedMap, PriceRoom, RoomSelection } from './types'

export type RoomStatus = { status: 'available' | 'partial' | 'booked'; free: [number, number][] }

type Range = [number, number]
/** Nights taken in both lists of ranges. */
function intersect(a: Range[], b: Range[]): Range[] {
  const merge = (r: Range[]) => { const out: Range[] = []; for (const [s, e] of r.slice().sort((x, y) => x[0] - y[0])) { const last = out[out.length - 1]; if (last && s <= last[1]) last[1] = Math.max(last[1], e); else out.push([s, e]) } return out }
  const x = merge(a), y = merge(b), out: Range[] = []
  let i = 0, j = 0
  while (i < x.length && j < y.length) {
    const s = Math.max(x[i][0], y[j][0]), e = Math.min(x[i][1], y[j][1])
    if (s < e) out.push([s, e])
    if (x[i][1] < y[j][1]) i++; else j++
  }
  return out
}

export class AvailabilityService {
  private raw: BookedMap
  /** `booked` is per real room. A room that has identical units counts as taken only on nights when it and all its units are taken. */
  constructor(private rooms: PriceRoom[], booked: BookedMap) {
    this.raw = booked
    this.booked = { ...booked }
    for (const r of rooms) {
      if (!r.units?.length) continue
      let both = booked[r.id] || []
      for (const u of r.units) both = intersect(both, booked[u] || [])
      this.booked[r.id] = both
    }
  }
  private booked: BookedMap

  /** The listing a room belongs to: itself, or the room it is an identical unit of. */
  leadOf(roomId: string): string { return this.rooms.find((x) => x.id === roomId)?.id ?? this.rooms.find((x) => x.units?.includes(roomId))?.id ?? roomId }
  /** The listing and its identical units: the real rooms behind one card. */
  group(roomId: string): string[] { const lead = this.rooms.find((x) => x.id === this.leadOf(roomId)); return [lead?.id ?? roomId, ...(lead?.units ?? [])] }
  /** Real rooms of this card that are free all the way through the stay. */
  freeUnits(roomId: string, checkIn: number, checkOut: number): string[] {
    return this.group(roomId).filter((id) => !(this.raw[id] || []).some(([s, e]) => s < checkOut && checkIn < e))
  }
  /** The real room that takes a booking for this stay: the room itself if it is free, else the first free identical one not in `used`. */
  pickUnit(roomId: string, checkIn: number, checkOut: number, used: Set<string> = new Set()): string {
    const free = this.freeUnits(roomId, checkIn, checkOut).filter((id) => !used.has(id))
    return free.includes(roomId) ? roomId : free[0] ?? roomId
  }
  /** One real room per selected entry, never the same twice. Null when a card has fewer free rooms than the guest asked for. */
  placeAll(roomIds: string[], checkIn: number, checkOut: number): string[] | null {
    const used = new Set<string>(), out: string[] = []
    for (const id of roomIds) {
      const free = this.freeUnits(id, checkIn, checkOut).filter((x) => !used.has(x))
      if (free.length === 0) return null
      const pick = free.includes(id) ? id : free[0]
      used.add(pick); out.push(pick)
    }
    return out
  }

  /** One real room per entry, each for its own nights, never the same real room on nights that overlap. Null when an entry has no free room. For a normal booking this is `placeAll`. */
  placeRanges(items: { roomId: string; from: number; to: number }[]): string[] | null {
    const used = new Map<string, Range[]>(), out: string[] = []
    for (const it of items) {
      const free = this.freeUnits(it.roomId, it.from, it.to).filter((id) => !(used.get(id) ?? []).some(([s, e]) => s < it.to && it.from < e))
      if (free.length === 0) return null
      const pick = free.includes(it.roomId) ? it.roomId : free[0]
      used.set(pick, [...(used.get(pick) ?? []), [it.from, it.to]]); out.push(pick)
    }
    return out
  }
  /** The real room's free run: it is free from `from` up to (not including) the returned day, at most `limit`. Returns `from` when it is taken that night. */
  freeUntil(unitId: string, from: number, limit: number): number {
    let end = limit
    for (const [s, e] of this.raw[unitId] || []) { if (e <= from) continue; if (s <= from) return from; end = Math.min(end, s) }
    return Math.max(from, end)
  }
  /** The same availability with more nights taken (for example the rooms a guest has already picked for another room of the same stay). */
  withTaken(extra: { roomId: string; from: number; to: number }[]): AvailabilityService {
    const merged: BookedMap = {}
    for (const [k, v] of Object.entries(this.raw)) merged[k] = v.map((r) => [...r] as Range)
    for (const x of extra) (merged[x.roomId] ??= []).push([x.from, x.to])
    return new AvailabilityService(this.rooms, merged)
  }

  /** A card with identical rooms is free only when one real room is free for the whole stay (a guest stays in one room). Otherwise it shows the real room with the longest free run. */
  roomStatus(roomId: string, checkIn: number, checkOut: number): RoomStatus {
    const lead = this.rooms.find((x) => x.id === roomId)
    if (!lead?.units?.length) return this.statusOf(this.booked[roomId] || [], checkIn, checkOut)
    let best: RoomStatus = { status: 'booked', free: [] }, bestRun = 0
    for (const id of [lead.id, ...lead.units]) {
      const st = this.statusOf(this.raw[id] || [], checkIn, checkOut)
      if (st.status === 'available') return st
      const run = Math.max(0, ...st.free.map(([a, b]) => b - a))
      if (run > bestRun) { best = st; bestRun = run }
    }
    return best
  }

  private statusOf(booked: Range[], checkIn: number, checkOut: number): RoomStatus {
    const ranges = booked.slice().sort((a, b) => a[0] - b[0])
    const free: [number, number][] = []
    let cursor = checkIn
    for (const [s, e] of ranges) {
      if (e <= cursor) continue
      if (s >= checkOut) break
      if (s > cursor) free.push([cursor, Math.min(s, checkOut)])
      cursor = Math.max(cursor, e)
      if (cursor >= checkOut) break
    }
    if (cursor < checkOut) free.push([cursor, checkOut])
    const freeNights = free.reduce((n, [a, b]) => n + (b - a), 0)
    if (freeNights === checkOut - checkIn) return { status: 'available', free }
    if (freeNights === 0) return { status: 'booked', free: [] }
    return { status: 'partial', free }
  }

  isBookedOn(roomId: string, day: number): boolean {
    return (this.booked[roomId] || []).some(([s, e]) => day >= s && day < e)
  }

  // Can this group be placed in the rooms that are free for the whole stay? (adults beyond capacity are extra persons)
  groupFits(adults: number, availableRoomIds: string[], kids = 0): boolean {
    const cap = availableRoomIds.reduce((n, id) => { const r = this.rooms.find((x) => x.id === this.leadOf(id))!; return n + r.capacity + r.maxExtra }, 0)
    const kidCap = availableRoomIds.reduce((n, id) => n + (this.rooms.find((x) => x.id === this.leadOf(id))!.maxKids ?? Infinity), 0)
    return availableRoomIds.length > 0 && cap >= adults && kidCap >= kids
  }

  // Calendar: can the group check in on this night, and what is the latest check-out? Uses the combined capacity
  // of the rooms that are free that night.
  openFrom(adults: number, checkIn: number, lastDay: number): { latestCheckOut: number } | null {
    const freeOn = (d: number) => this.rooms.filter((r) => !this.isBookedOn(r.id, d)).map((r) => r.id)
    if (!this.groupFits(adults, freeOn(checkIn))) return null
    let d = checkIn
    while (d < lastDay && this.groupFits(adults, freeOn(d))) d++
    return { latestCheckOut: d }
  }

  // Suggested split. Every chosen room gets at least 1 adult, then rooms fill to capacity in order, then extra persons.
  suggestPlacement(adults: number, roomIds: string[]): { ok: true; split: { roomId: string; adults: number; extra: number }[] } | { ok: false; reason: 'too-many-rooms' | 'short'; short?: number } {
    const rs = roomIds.map((id) => this.rooms.find((x) => x.id === this.leadOf(id))!)
    if (rs.length === 0) return { ok: false, reason: 'short', short: adults }
    if (adults < rs.length) return { ok: false, reason: 'too-many-rooms' }
    const out = rs.map(() => ({ adults: 1, extra: 0 }))
    let left = adults - rs.length
    rs.forEach((r, i) => { const take = Math.min(left, r.capacity - 1); out[i].adults += take; left -= take })
    rs.forEach((r, i) => { const take = Math.min(left, r.maxExtra); out[i].extra += take; left -= take })
    if (left > 0) return { ok: false, reason: 'short', short: left }
    return { ok: true, split: roomIds.map((id, i) => ({ roomId: id, adults: out[i].adults, extra: out[i].extra })) }
  }
}

// Overlap warning for the admin inbox: same room and at least one shared night. Lost and Cancelled inquiries are ignored.
type Overlappable = { status: string; rooms: (string | RoomSelection)[]; checkIn: string | number; checkOut: string | number }
const roomIds = (rooms: (string | RoomSelection)[]) => rooms.map((r) => (typeof r === 'string' ? r : r.roomId))
export function overlaps(a: Overlappable, b: Overlappable): boolean {
  if (['Lost', 'Cancelled'].includes(a.status) || ['Lost', 'Cancelled'].includes(b.status)) return false
  const mine = roomIds(a.rooms)
  const sharesRoom = roomIds(b.rooms).some((r) => mine.includes(r))
  return sharesRoom && a.checkIn < b.checkOut && b.checkIn < a.checkOut
}

/** Share kids between rooms in the order given (put the room with the most adults first), never above a room's kid limit.
 *  Returns null when the rooms together cannot take them all. */
export function splitKids(kids: number[], rooms: { id: string; maxKids?: number }[]): Record<string, number[]> | null {
  const out: Record<string, number[]> = {}; let at = 0
  for (const r of rooms) { const take = Math.min(kids.length - at, r.maxKids ?? Infinity); out[r.id] = kids.slice(at, at + take); at += take }
  return at >= kids.length ? out : null
}
