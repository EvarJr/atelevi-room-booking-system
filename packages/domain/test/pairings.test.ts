import { describe, expect, it } from 'vitest'
import { fewestRooms, holdingSets, type PoolRoom } from '../src/pairings'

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

describe('any number of rooms', () => {
  const room2 = (id: string, max: number): PoolRoom => ({ id, cap: max, max, kidsFit: true, price: max * 100, free: [id + '1', id + '2', id + '3', id + '4'] })
  it('finds the fewest rooms for a big group and its pairings without stalling', () => {
    const pool = [room2('a', 4), room2('b', 6), room2('c', 8), room2('d', 10), room2('e', 3), room2('f', 5)]
    const n = fewestRooms(pool, 70)
    expect(n).toBeGreaterThan(6)
    const t0 = Date.now(), sets = holdingSets(pool, n, 70)
    expect(sets.length).toBeGreaterThan(0)
    expect(sets.every((g) => g.length === n && g.reduce((x, r) => x + r.max, 0) >= 70)).toBe(true)
    expect(Date.now() - t0).toBeLessThan(3000)
  })
  it('is 0 when every room together cannot hold them', () => { expect(fewestRooms([room2('a', 4)], 100)).toBe(0) })
})

describe('kids shared between rooms', () => {
  const kr = (id: string, max: number, kidsCap?: number): PoolRoom => ({ id, cap: max, max, kidsFit: kidsCap === undefined, kidsCap, price: 1000 })
  it('counts the kids of the whole set, not each room alone', () => {
    const pool = [kr('a', 6, 3), kr('b', 6, 3), kr('c', 6, 3), kr('d', 6, 3)]
    expect(fewestRooms(pool, 10, 7)).toBe(3)            // 2 rooms hold the adults, but only 6 of the 7 kids; 3 rooms take all 7
    expect(holdingSets(pool, 2, 10, 7)).toEqual([])
    expect(holdingSets(pool, 3, 10, 7).length).toBe(4)
    expect(fewestRooms(pool, 10)).toBe(2)               // no kids: unchanged
  })
  it('lets a room that takes no kids join when the others take them', () => {
    expect(names(holdingSets([kr('a', 6, 0), kr('b', 6, 5)], 2, 10, 4))).toEqual(['a+b'])
  })
})

