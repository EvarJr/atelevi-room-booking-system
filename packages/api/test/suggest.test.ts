import { describe, expect, it } from 'vitest'
import { suggestionFor, freeRoomsFor, type RoomInfo } from '../src/suggest'
import type { Item } from '../src/conflicts'

const rooms: RoomInfo[] = [
  { id: 'r1', name: 'Room 1', category: 'family', fits: 4 }, { id: 'r2', name: 'Room 2', category: 'family', fits: 4 },
  { id: 'r3', name: 'Room 3', category: 'deluxe', fits: 2 }, { id: 'r4', name: 'Room 4', category: 'deluxe', fits: 6 },
]
const st = (roomId: string, from: string, to: string, label = 'X'): Item => ({ src: 'grid', roomId, from, to, label })

describe('suggested rooms for a collision', () => {
  const me = st('r1', '2026-12-24', '2026-12-28', 'ANA 3 PAX')
  const other = st('r1', '2026-12-26', '2026-12-30', 'BEN')
  it('lists rooms free for the whole stay, same kind first, and skips the room itself', () => {
    const items = [me, other, st('r2', '2026-12-29', '2027-01-02')]
    expect(freeRoomsFor(items, rooms, me.from, me.to, 'r1', 3, 'family').map((r) => r.id)).toEqual(['r2', 'r4'])
  })
  it('skips rooms that cannot take the guests', () => {
    expect(freeRoomsFor([me, other], rooms, me.from, me.to, 'r1', 3).map((r) => r.id)).not.toContain('r3')
  })
  it('says so when a room is free for the whole stay', () => {
    expect(suggestionFor([me, other], rooms, me, { from: '2026-12-26', to: '2026-12-28' })).toMatch(/^To fix: move this stay \(Dec 24 to Dec 28\) to Room 2, Room 4, free for the whole stay\./)
  })
  it('falls back to the clashing nights only', () => {
    const busy = [me, other, st('r2', '2026-12-24', '2026-12-26'), st('r4', '2026-12-24', '2026-12-25')]
    expect(suggestionFor(busy, rooms, me, { from: '2026-12-26', to: '2026-12-28' })).toMatch(/Move just the clashing nights \(Dec 26 to Dec 28\) to Room 2, Room 4/)
  })
  it('says when nothing is free', () => {
    const full = [me, other, st('r2', '2026-12-26', '2026-12-28'), st('r4', '2026-12-26', '2026-12-28')]
    expect(suggestionFor(full, rooms, me, { from: '2026-12-26', to: '2026-12-28' })).toMatch(/no other room is free on Dec 26 to Dec 28/)
  })
})
