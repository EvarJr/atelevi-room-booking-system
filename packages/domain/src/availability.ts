// AvailabilityService: which rooms are free for a stay, and how a group can be split across rooms.
// A booking colours the nights it occupies. The check-out day is not coloured, so it is free for the next guest.
// booked[roomId] = list of [startNight, endNightExclusive) ranges.
import type { BookedMap, PriceRoom, RoomSelection } from './types'

export type RoomStatus = { status: 'available' | 'partial' | 'booked'; free: [number, number][] }

export class AvailabilityService {
  constructor(private rooms: PriceRoom[], private booked: BookedMap) {}

  roomStatus(roomId: string, checkIn: number, checkOut: number): RoomStatus {
    const ranges = (this.booked[roomId] || []).slice().sort((a, b) => a[0] - b[0])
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
    const cap = availableRoomIds.reduce((n, id) => { const r = this.rooms.find((x) => x.id === id)!; return n + r.capacity + r.maxExtra }, 0)
    const kidCap = availableRoomIds.reduce((n, id) => n + (this.rooms.find((x) => x.id === id)!.maxKids ?? Infinity), 0)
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
    const rs = roomIds.map((id) => this.rooms.find((x) => x.id === id)!)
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
