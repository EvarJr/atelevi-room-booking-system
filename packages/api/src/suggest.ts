// When two guests clash in one room, staff need somewhere to put one of them. This lists the other rooms that are empty on those nights.
import type { Item } from './conflicts'

export interface RoomInfo { id: string; name: string; category?: string; /** most guests the room takes, when known */ fits?: number }

const overlaps = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from < b.to && b.from < a.to
const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const paxOf = (i: { label: string; pax?: number }): number | null => i.pax ?? (i.label.match(/(\d+)\s*pax/i)?.[1] ? +i.label.match(/(\d+)\s*pax/i)![1] : null)

/** Rooms with no booking on any of these nights, the room it is in now left out; the same kind of room first, then in the usual room order. */
export function freeRoomsFor(items: Item[], rooms: RoomInfo[], from: string, to: string, notRoom: string, pax: number | null, kind?: string): RoomInfo[] {
  const busy = new Set(items.filter((i) => overlaps(i, { from, to })).map((i) => i.roomId))
  const ok = rooms.filter((r) => r.id !== notRoom && !busy.has(r.id) && (pax == null || r.fits == null || r.fits >= pax))
  return [...ok.slice().sort((a, b) => Number(!!kind && b.category === kind) - Number(!!kind && a.category === kind) || rooms.indexOf(a) - rooms.indexOf(b))]
}

/** One line for the staff: where this stay could go so the clash is gone. */
export function suggestionFor(items: Item[], rooms: RoomInfo[], me: Item, clash: { from: string; to: string }, max = 4): string {
  const pax = paxOf(me), kind = rooms.find((r) => r.id === me.roomId)?.category
  const names = (l: RoomInfo[]) => l.slice(0, max).map((r) => r.name).join(', ') + (l.length > max ? ` and ${l.length - max} more` : '')
  const whole = freeRoomsFor(items, rooms, me.from, me.to, me.roomId, pax, kind)
  const nights = `${short(clash.from)} to ${short(clash.to)}`
  if (whole.length) return `To fix: move this stay (${short(me.from)} to ${short(me.to)}) to ${names(whole)}, free for the whole stay.`
  const part = freeRoomsFor(items, rooms, clash.from, clash.to, me.roomId, pax, kind)
  if (part.length) return `To fix: no room is free for the whole stay. Move just the clashing nights (${nights}) to ${names(part)}.`
  return `To fix: no other room is free on ${nights}. Move it to another date or free a room first.`
}
