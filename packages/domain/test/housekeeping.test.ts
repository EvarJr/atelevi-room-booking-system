import { describe, expect, it } from 'vitest'
import { readHousekeeping, turnovers, withState, turnoverKey } from '../src/housekeeping'
import { levelOf } from '../src/stock'

const rooms = [{ id: 'a', name: 'Room A' }, { id: 'b', name: 'Room B' }]
const stays = [
  { roomId: 'a', from: '2026-12-10', to: '2026-12-14', who: 'Ana' },
  { roomId: 'a', from: '2026-12-14', to: '2026-12-16', who: 'Ben' },
  { roomId: 'b', from: '2026-12-12', to: '2026-12-14', who: 'Cy' },
  { roomId: 'b', from: '2026-12-20', to: '2026-12-22', who: 'Di' },
  { roomId: 'b', from: '2026-11-01', to: '2026-11-05', who: 'Old' },
]
describe('housekeeping turnovers', () => {
  it('lists checkouts in date then room order and spots a same-day turnover', () => {
    const t = turnovers(stays, rooms, '2026-12-14', '2026-12-16')
    expect(t.map((x) => x.key)).toEqual(['a|2026-12-14', 'b|2026-12-14', 'a|2026-12-16'])
    expect(t[0]).toMatchObject({ guest: 'Ana', sameDay: true, next: { from: '2026-12-14', guest: 'Ben' } })
    expect(t[1]).toMatchObject({ guest: 'Cy', sameDay: false, next: { from: '2026-12-20', guest: 'Di' } })
    expect(t[2].next).toBeNull()
  })
  it('starts every turnover as needing cleaning and applies what staff recorded', () => {
    const list = turnovers(stays, rooms, '2026-12-14', '2026-12-14')
    const book = readHousekeeping({ state: { [turnoverKey('a', '2026-12-14')]: { cleaner: 'Maria', status: 'ready', at: 5, by: 'Joy' } } })
    const rows = withState(list, book)
    expect(rows[0]).toMatchObject({ cleaner: 'Maria', status: 'ready' }); expect(rows[1]).toMatchObject({ cleaner: '', status: 'pending', at: null })
  })
  it('knows when a supply is low or out', () => {
    expect([levelOf({ qty: 12, par: 6 }), levelOf({ qty: 3, par: 6 }), levelOf({ qty: 0, par: 6 })]).toEqual(['ok', 'low', 'out'])
  })
})
