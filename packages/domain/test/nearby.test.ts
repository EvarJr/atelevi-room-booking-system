import { describe, it, expect } from 'vitest'
import { nearbyDates } from '../src/nearby'

describe('nearby dates', () => {
  const taken = (from: number, to: number) => (a: number, b: number) => !(a < to && from < b)   // free unless it overlaps the taken nights
  it('suggests the nearest free stays of the same length, the earlier one first when two are as near', () => {
    const r = nearbyDates(taken(100, 103), 100, 102, 0)
    expect(r.map((x) => x.shift)).toEqual([-2, -3, 3])
    expect(r[0]).toEqual({ checkIn: 98, checkOut: 100, shift: -2 })
  })
  it('never suggests a day that has passed, and stops at the most asked for', () => {
    expect(nearbyDates(() => true, 100, 102, 99).map((x) => x.checkIn)).toEqual([99, 101, 102])
    expect(nearbyDates(() => true, 100, 102, 0, { max: 5 })).toHaveLength(5)
  })
  it('gives nothing when nothing is free within reach, or the stay is not a stay', () => {
    expect(nearbyDates(() => false, 100, 102, 0)).toEqual([])
    expect(nearbyDates(() => true, 100, 100, 0)).toEqual([])
  })
  it('does not look further than the span', () => {
    expect(nearbyDates((a) => a === 120, 100, 102, 0)).toEqual([])
    expect(nearbyDates((a) => a === 120, 100, 102, 0, { span: 20 }).map((x) => x.shift)).toEqual([20])
  })
})
