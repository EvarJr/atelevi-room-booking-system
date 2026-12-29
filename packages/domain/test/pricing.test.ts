import { describe, expect, it } from 'vitest'
import { PricingService } from '../src/pricing'
import type { Settings } from '../src/types'

const base = (): Settings => ({
  version: 7,
  rooms: [
    { id: 'A', capacity: 3, maxExtra: 2, extraFee: 400, rates: { 1: 1500, 2: 1800, 3: 2100 } },
    { id: 'C', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1850, 2: 2200 } },
  ],
  seasons: [], kidRules: [], stayRules: [], promos: [],
} as unknown as Settings)

const sel = (checkIn: string, checkOut: string, rooms: any[], promoCode?: string) => ({ checkIn, checkOut, rooms, promoCode })
const total = (s: Settings, x: ReturnType<typeof sel>) => { const q = new PricingService(s).quote(x); return q.ok ? q.total : `FAIL:${q.reason}` }

describe('PricingService, hand-calculated stays', () => {
  const s = base()
  it('single guest, 2 nights = 3000', () => expect(total(s, sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 1 }]))).toBe(3000))
  it('twin share, 2 nights = 3600', () => expect(total(s, sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 2 }]))).toBe(3600))
  it('3 guests + 1 extra, 2 nights = 5000', () => expect(total(s, sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 3, extra: 1 }]))).toBe(5000))
  it('3 guests + 2 extra, 1 night = 2900', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 3, extra: 2 }]))).toBe(2900))
  it('refuses more extra persons than the room allows', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 3, extra: 3 }]))).toBe('FAIL:extra-limit'))
  it('refuses more adults than capacity without extra persons', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 4 }]))).toBe('FAIL:capacity'))
  it('refuses a same-day check-out', () => expect(total(s, sel('2026-11-17', '2026-11-17', [{ roomId: 'A', adults: 1 }]))).toBe('FAIL:dates'))
  it('two rooms add up', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 2 }, { roomId: 'C', adults: 2 }]))).toBe(1800 + 2200))
})

describe('PricingService, rules', () => {
  it('a season percentage raises every night in range', () => {
    const s = base(); s.seasons = [{ id: 'p', name: 'Peak', start: '2026-12-20', end: '2027-01-05', priority: 1, percent: 20 }] as any
    expect(total(s, sel('2026-12-24', '2026-12-25', [{ roomId: 'A', adults: 2 }]))).toBe(2160)
  })
  it('a fixed promo code takes pesos off', () => {
    const s = base(); s.promos = [{ id: 'f', name: 'Fan', code: 'FBFAN', type: 'fixed', value: 200, start: '2026-01-01', end: '2027-12-31', minNights: 2 }] as any
    expect(total(s, sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 2 }], 'FBFAN'))).toBe(3400)
  })
  it('a quote is a frozen copy: later edits do not change it', () => {
    const s = base(); const svc = new PricingService(s); s.rooms[0].rates[2] = 9999
    const q = svc.quote(sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 2 }])); expect(q.ok && q.total).toBe(1800)
  })
})

describe('PricingService, charges', () => {
  const sel2 = sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 2 }]) // 3600 for 2 nights
  it('an added percent charge goes on top', () => {
    const s = base(); s.charges = [{ id: 'sc', name: 'Service charge', type: 'percent', value: 10, mode: 'added' }]
    const q = new PricingService(s).quote(sel2); expect(q.ok && [q.chargesTotal, q.total]).toEqual([360, 3960])
  })
  it('an included percent charge is shown but does not change the total', () => {
    const s = base(); s.charges = [{ id: 'vat', name: 'VAT', type: 'percent', value: 12, mode: 'included' }]
    const q = new PricingService(s).quote(sel2)
    expect(q.ok && q.total).toBe(3600); expect(q.ok && q.charges[0].amount).toBe(386) // 3600 - 3600/1.12
  })
  it('percent charges apply after the promo and do not compound', () => {
    const s = base(); s.promos = [{ id: 'p', name: '10% off', type: 'percent', value: 10, start: '2026-01-01', end: '2027-12-31' }] as any
    s.charges = [{ id: 'a', name: 'A', type: 'percent', value: 10, mode: 'added' }, { id: 'b', name: 'B', type: 'percent', value: 10, mode: 'added' }]
    const q = new PricingService(s).quote(sel2) // 3600 - 360 = 3240; each charge 324
    expect(q.ok && [q.chargesTotal, q.total]).toEqual([648, 3888])
  })
  it('fixed charges count per stay, per night and per person', () => {
    const s = base(); s.charges = [
      { id: 'f1', name: 'Fee', type: 'fixed', value: 100, per: 'stay', mode: 'added' },
      { id: 'f2', name: 'Night fee', type: 'fixed', value: 50, per: 'night', mode: 'added' },
      { id: 'f3', name: 'Person fee', type: 'fixed', value: 20, per: 'person', mode: 'added' }]
    const q = new PricingService(s).quote(sel2) // 100 + 50*2 + 20*2 people*2 nights = 100+100+80
    expect(q.ok && q.chargesTotal).toBe(280)
  })
  it('an inactive charge is ignored', () => {
    const s = base(); s.charges = [{ id: 'x', name: 'X', type: 'fixed', value: 500, mode: 'added', active: false }]
    const q = new PricingService(s).quote(sel2); expect(q.ok && q.total).toBe(3600)
  })
  it('no charges configured means the old totals', () => {
    const q = new PricingService(base()).quote(sel2); expect(q.ok && [q.charges.length, q.total]).toEqual([0, 3600])
  })
})

describe('PricingService, a room whose prices start at a minimum number of guests', () => {
  const s = base(); s.rooms[0].rates = { 2: 1800, 3: 2100 } // 2 guests minimum
  it('one guest pays the 2-guest price', () => expect(total(s, sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 1 }]))).toBe(3600))
  it('the listed counts keep their own price', () => expect(total(s, sel('2026-11-17', '2026-11-19', [{ roomId: 'A', adults: 3 }]))).toBe(4200))
})

describe('a room with a 6-guest minimum and 2 extra persons', () => {
  const s = base(); s.rooms[0] = { id: 'A', capacity: 8, maxExtra: 2, extraFee: 500, rates: { 6: 6000, 7: 6600, 8: 7200 } } as any
  it('2 guests pay the 6-guest price', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 2 }]))).toBe(6000))
  it('the most it takes is capacity + extra persons (10)', () => {
    expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 8, extra: 2 }]))).toBe(8200)
    expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 8, extra: 3 }]))).toBe('FAIL:extra-limit')
  })
})

describe('most kids per room', () => {
  const s = base(); s.rooms[0] = { ...s.rooms[0], maxKids: 2 }
  it('allows up to the limit', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 2, kids: [5, 7] }]))).toBe(1800))
  it('refuses more kids than the room takes', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 2, kids: [5, 7, 9] }]))).toBe('FAIL:kids-limit'))
  it('a room without a limit takes any number', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'C', adults: 2, kids: [5, 7, 9] }]))).toBe(2200))
})
describe('splitKids', () => {
  it('moves on to the next room when one is full, and fails when all are full', async () => {
    const { splitKids } = await import('../src/availability')
    expect(splitKids([5, 6, 7], [{ id: 'A', maxKids: 2 }, { id: 'B' }])).toEqual({ A: [5, 6], B: [7] })
    expect(splitKids([5, 6, 7], [{ id: 'A', maxKids: 1 }, { id: 'B', maxKids: 1 }])).toBeNull()
  })
})

describe('kids priced as a percent of one adult\'s share', () => {
  const s = base()
  s.rooms.push({ id: 'B', capacity: 6, maxExtra: 0, extraFee: 0, rates: { 6: 4500 } } as any)   // a barkada room priced for 6 guests at once
  s.kidRules = [{ from: 12, to: 17, type: 'percent', value: 50 }, { from: 9, to: 11, type: 'fixed', value: 300 }] as any
  it('a room priced per guest: the percent is of the 1-guest rate (unchanged)', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'A', adults: 2, kids: [14] }]))).toBe(1800 + 750))
  it('a room priced for 6 guests: the percent is of one guest\'s share (4,500 / 6 = 750)', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'B', adults: 6, kids: [14, 16] }]))).toBe(4500 + 375 + 375))
  it('the fixed amount does not change', () => expect(total(s, sel('2026-11-17', '2026-11-18', [{ roomId: 'B', adults: 6, kids: [10] }]))).toBe(4500 + 300))
})
