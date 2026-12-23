import { describe, expect, it } from 'vitest'
import { AvailabilityService } from '../src/availability'
import { PricingService } from '../src/pricing'
import { chainsOf, readSplit, splitChains, splitOptions, splitProblem } from '../src/split'
import { fromDay, toDay } from '../src/dates'
import type { PriceRoom, RoomSelection, Settings } from '../src/types'

const D0 = toDay('2027-02-01'), d = (k: number) => fromDay(D0 + k)
const room = (id: string, extra: Partial<PriceRoom> = {}): PriceRoom => ({ id, capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1000, 2: 1200 }, ...extra })
const rooms = [room('a'), room('b'), room('c', { capacity: 4, maxExtra: 0, rates: { 4: 3000 } })]
const book = (m: Record<string, [number, number][]>) => new AvailabilityService(rooms, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.map(([s, e]) => [D0 + s, D0 + e] as [number, number])])))
const party = { adults: 2, kids: 0 }

describe('splitOptions', () => {
  // a is taken nights 5-7, b is taken nights 0-2: nothing is free for all 10 nights
  const av = book({ a: [[5, 8]], b: [[0, 3]], c: [[0, 10]] })
  it('offers the rooms free from the first night, with the days you can leave them', () => {
    const o = splitOptions(av, rooms, party, d(0), d(10), 2)
    expect(o.map((x) => x.roomId)).toEqual(['a'])           // b is taken that night, c all stay and holds 4 anyway
    expect(o[0].ends).toEqual([d(2), d(3), d(4), d(5)])      // 2 to 5 nights; b is free again from night 3
  })
  it('then offers the next rooms from the night the first one ends', () => {
    const o = splitOptions(av, rooms, party, d(5), d(10), 2)
    expect(o.map((x) => x.roomId)).toEqual(['b']); expect(o[0].ends).toEqual([d(7), d(8), d(9), d(10)])
  })
  it('offers nothing when no way of finishing the stay exists', () => {
    // night 9 is free in no room (a is taken from night 3, b on night 9), so every start leads nowhere
    expect(splitOptions(book({ a: [[3, 10]], b: [[0, 3], [9, 10]], c: [[0, 10]] }), rooms, party, d(0), d(10), 2)).toEqual([])
  })
  it('offers nothing when the party does not fit a room', () => {
    expect(splitOptions(av, rooms, { adults: 5, kids: 0 }, d(0), d(10), 2)).toEqual([])
  })
  it('lets the last piece be a single night', () => {
    const o = splitOptions(book({ a: [[9, 10]], b: [[0, 9]], c: [[0, 10]] }), rooms, party, d(0), d(10), 2)
    expect(o.map((x) => x.roomId)).toEqual(['a']); expect(o[0].ends).toEqual([d(2), d(3), d(4), d(5), d(6), d(7), d(9)]) // not night 8: that would leave one night with no room free
  })
  it('lets taken nights be added for the rooms already chosen', () => {
    const av2 = book({ b: [[0, 3]], c: [[0, 10]] }).withTaken([{ roomId: 'a', from: D0, to: D0 + 5 }])
    expect(splitOptions(av2, rooms, party, d(0), d(10), 2)).toEqual([])
  })
})

describe('splitProblem', () => {
  const sel = (...r: [string, number, number, number?][]): RoomSelection[] => r.map(([roomId, a, b, slot]) => ({ roomId, adults: 2, from: d(a), to: d(b), slot: slot ?? 0 }))
  it('accepts a chain that covers the stay', () => expect(splitProblem(sel(['a', 0, 4], ['b', 4, 10]), d(0), d(10), 2)).toBeNull())
  it('refuses gaps, overlaps and short pieces', () => {
    expect(splitProblem(sel(['a', 0, 4], ['b', 5, 10]), d(0), d(10), 2)).toBe('gap')
    expect(splitProblem(sel(['a', 0, 5], ['b', 4, 10]), d(0), d(10), 2)).toBe('gap')
    expect(splitProblem(sel(['a', 0, 1], ['b', 1, 10]), d(0), d(10), 2)).toBe('too-short')
    expect(splitProblem(sel(['a', 0, 4]), d(0), d(10), 2)).toBe('gap')
  })
  it('allows a one night last piece, and several rooms moving on their own', () => {
    expect(splitProblem(sel(['a', 0, 9], ['b', 9, 10]), d(0), d(10), 2)).toBeNull()
    expect(splitProblem(sel(['a', 0, 5, 0], ['b', 5, 10, 0], ['b', 0, 5, 1], ['a', 5, 10, 1]), d(0), d(10), 2)).toBeNull()
  })
  it('keeps the same guests along a chain and a normal room beside a split one', () => {
    const s = sel(['a', 0, 5], ['b', 5, 10]); s[1].adults = 3
    expect(splitProblem(s, d(0), d(10), 2)).toBe('guests')
    expect(splitProblem([...sel(['a', 0, 5], ['b', 5, 10]), { roomId: 'c', adults: 2 }], d(0), d(10), 2)).toBeNull()
    expect(splitProblem([{ roomId: 'a', adults: 2, from: d(0), to: d(4) }], d(0), d(10), 2)).toBe('slot')
  })
  it('lists each chain in order', () => expect(chainsOf(sel(['b', 4, 10], ['a', 0, 4])).map((c) => c.map((r) => r.roomId))).toEqual([['a', 'b']]))
})

describe('pricing a split stay', () => {
  const settings = { version: 1, rooms, seasons: [], kidRules: [], stayRules: [], promos: [], charges: [{ id: 'g', name: 'Fee', type: 'fixed', value: 10, per: 'person', mode: 'added' }] } as unknown as Settings
  const pr = new PricingService(settings)
  it('prices each room for its own nights, one price per night, and counts person-nights once', () => {
    const q = pr.quote({ checkIn: d(0), checkOut: d(10), rooms: [{ roomId: 'a', adults: 2, from: d(0), to: d(4), slot: 0 }, { roomId: 'b', adults: 2, from: d(4), to: d(10), slot: 0 }] })
    expect(q.ok && q.nights).toBe(10); expect(q.ok && q.subtotal).toBe(10 * 1200)
    expect(q.ok && q.charges[0].amount).toBe(2 * 10 * 10)            // 2 guests, 10 nights, however many rooms
  })
  it('allows the same room on different nights, and refuses the same room twice for the same nights', () => {
    const ok = pr.quote({ checkIn: d(0), checkOut: d(10), rooms: [{ roomId: 'a', adults: 2, from: d(0), to: d(3), slot: 0 }, { roomId: 'b', adults: 2, from: d(3), to: d(10), slot: 0 }, { roomId: 'b', adults: 2, from: d(0), to: d(3), slot: 1 }, { roomId: 'a', adults: 2, from: d(3), to: d(10), slot: 1 }] })
    expect(ok.ok && ok.subtotal).toBe(2 * 10 * 1200)
    const bad = pr.quote({ checkIn: d(0), checkOut: d(10), rooms: [{ roomId: 'a', adults: 2 }, { roomId: 'a', adults: 2 }] }); expect(bad).toMatchObject({ ok: false, reason: 'duplicate-room' })
  })
  it('refuses a piece outside the stay', () => expect(pr.quote({ checkIn: d(0), checkOut: d(10), rooms: [{ roomId: 'a', adults: 2, from: d(0), to: d(12) }] })).toMatchObject({ ok: false, reason: 'segment-dates' }))
})

describe('the setting', () => {
  it('is off unless a super admin turned it on, and the minimum is kept sensible', () => {
    expect(readSplit(undefined)).toEqual({ on: false, minNights: 2 }); expect(readSplit({ on: 'yes' }).on).toBe(false)
    expect(readSplit({ on: true, minNights: 99 })).toEqual({ on: true, minNights: 7 }); expect(readSplit({ on: true, minNights: 0 }).minNights).toBe(1)
  })
})

describe('splitChains', () => {
  const av = book({ a: [[5, 8]], b: [[0, 3]], c: [[0, 10]] })
  it('lists every way to finish the stay, each piece long enough, ending on check-out', () => {
    const all = splitChains(av, rooms, party, d(0), d(10), 2)
    expect(all.length).toBeGreaterThan(1)
    for (const c of all) {
      expect(c[0].from).toBe(d(0)); expect(c[c.length - 1].to).toBe(d(10))
      c.forEach((p, i) => { if (i > 0) expect(p.from).toBe(c[i - 1].to); if (i < c.length - 1) expect(toDay(p.to) - toDay(p.from)).toBeGreaterThanOrEqual(2) })
    }
    expect(all.some((c) => c.map((p) => p.roomId).join('>') === 'a>b')).toBe(true)
  })
  it('is empty when the stay cannot be finished, and never goes past the pieces allowed', () => {
    expect(splitChains(book({ a: [[0, 10]], b: [[0, 10]], c: [[0, 10]] }), rooms, party, d(0), d(10), 2)).toEqual([])
    expect(splitChains(av, rooms, party, d(0), d(10), 1, 2).every((c) => c.length <= 2)).toBe(true)
  })
})
