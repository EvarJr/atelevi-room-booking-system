import { describe, expect, it } from 'vitest'
import { holdingSets, type PoolRoom } from '../src/pairings'

const room = (id: string, cap: number, max: number, free?: string[]): PoolRoom => ({ id, cap, max, kidsFit: true, price: 1000, free })
const names = (sets: PoolRoom[][]) => sets.map((g) => g.map((r) => r.id).join('+'))

describe('pairings of rooms', () => {
  it('pairs different listings', () => {
    expect(names(holdingSets([room('a', 2, 3), room('b', 2, 4), room('c', 2, 2)], 2, 5)).sort()).toEqual(['a+b', 'a+c', 'b+c'])
    expect(names(holdingSets([room('a', 2, 3), room('b', 2, 4), room('c', 2, 2)], 2, 6)).sort()).toEqual(['a+b', 'b+c'])
  })
  it('uses the same setup more than once when identical rooms are free', () => {
    const pool = [room('single', 2, 3, ['single', 'single-2', 'single-3']), room('family', 4, 6)]
    const got = names(holdingSets(pool, 3, 9))
    expect(got).toContain('single+single-2+single-3')   // three of the same, each a different real room
    expect(got).toContain('single+single-2+family')
    expect(got.every((g) => g.split('+').length === 3)).toBe(true)
  })
})
