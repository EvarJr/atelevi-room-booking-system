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
