import { describe, expect, it } from 'vitest'
import { isStayKey, salesByMonth, stayKey } from '../src/ledger'
describe('ledger', () => {
  it('gives a stay the same key each time and a different key for a different stay', () => {
    const a = stayKey('twin', '2026-03-10', '2026-03-12', 'Ana Cruz')
    expect(a).toBe(stayKey('twin', '2026-03-10', '2026-03-12', '  ana   cruz ')); expect(isStayKey(a)).toBe(true)
    expect(a).not.toBe(stayKey('twin', '2026-03-10', '2026-03-13', 'Ana Cruz'))
  })
  it('adds sales by check-in month and skips unpriced bookings', () => {
    const r = (from: string, c: number | null) => ({ id: from, kind: 'stay' as const, source: 'sheet' as const, ref: '', guest: '', staff: '', rooms: [], from, to: from, totalCents: c, note: '' })
    expect(salesByMonth([r('2026-03-10', 100), r('2026-03-20', 50), r('2026-04-01', null), r('2026-04-02', 7)])).toEqual({ '2026-03': 150, '2026-04': 7 })
  })
})
