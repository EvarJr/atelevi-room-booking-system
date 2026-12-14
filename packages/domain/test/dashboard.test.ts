import { describe, expect, it } from 'vitest'
import { change, metrics, occupiedNights, periodOf, watchlist } from '../src/dashboard'
import type { BookingRow } from '../src/ledger'

const row = (id: string, from: string, to: string, cents: number | null, extra: Partial<BookingRow> = {}): BookingRow => ({ id, kind: 'stay', source: 'sheet', ref: '', guest: id, staff: '', rooms: ['A'], from, to, totalCents: cents, note: '', ...extra })
const pay = (inquiryId: string, date: string, cents: number, method = 'Cash') => ({ id: 'p' + inquiryId + date, inquiryId, ref: '', date, cents, method, note: '', by: 'x', at: 0 })
const exp = (date: string, cents: number, receipt = '') => ({ id: 'e' + date, date, scope: '', category: 'c', description: '', cents, method: 'Cash', receipt, by: 'x', at: 0 })

describe('dashboard figures', () => {
  const inp = {
    today: '2026-12-15', roomCount: 2,
    rows: [row('a', '2026-12-02', '2026-12-04', 400000), row('b', '2026-12-10', '2026-12-11', null), row('c', '2026-11-20', '2026-11-22', 200000), row('h', '2026-12-05', '2026-12-06', 99900000, { hidden: true })],
    payments: [pay('a', '2026-12-02', 150000), pay('c', '2026-11-20', 200000)], expenses: [exp('2026-12-03', 50000)],
    stays: [{ roomId: 'A', from: '2026-12-02', to: '2026-12-04' }, { roomId: 'A', from: '2026-12-02', to: '2026-12-04' }, { roomId: 'B', from: '2026-12-10', to: '2026-12-11' }],
  }
  it('periods cover the right days', () => {
    expect(periodOf('month', '2026-12-15')).toMatchObject({ from: '2026-12-01', to: '2027-01-01', prev: { from: '2026-11-01', to: '2026-12-01' } })
    expect(periodOf('last', '2026-01-10')).toMatchObject({ from: '2025-12-01', to: '2026-01-01' })
    expect(periodOf('d30', '2026-12-15')).toMatchObject({ from: '2026-11-16', to: '2026-12-16' })
  })
  it('knows today, yesterday and the last 7 days', () => {
    expect(periodOf('today', '2026-12-15')).toMatchObject({ from: '2026-12-15', to: '2026-12-16' }); expect(periodOf('yesterday', '2026-12-15')).toMatchObject({ from: '2026-12-14', to: '2026-12-15' }); expect(periodOf('d7', '2026-12-15')).toMatchObject({ from: '2026-12-09', to: '2026-12-16' })
  })
  it('adds a month up from the books, leaving out hidden and unpriced bookings', () => {
    const m = metrics(inp, '2026-12-01', '2027-01-01')
    expect(m).toMatchObject({ sales: 400000, collected: 150000, spent: 50000, net: 100000, bookings: 2, unpriced: 1, nightsSold: 2, adr: 200000 })
  })
  it('counts an occupied room-night once even when two sources list it', () => {
    expect(occupiedNights(inp.stays, '2026-12-01', '2027-01-01')).toBe(3)
    const m = metrics(inp, '2026-12-01', '2027-01-01') // the first stay on record is Dec 2: 2 rooms x 14 days through today = 28 available, 3 occupied
    expect(m.occupancy).toBe(11); expect(m.revpar).toBe(Math.round(400000 / 28))
  })
  it('compares with the earlier period and says nothing when there is none', () => {
    expect(change(150, 100)).toBe(50); expect(change(50, 100)).toBe(-50); expect(change(5, 0)).toBeNull()
  })
  it('flags what makes the figures untrue', () => {
    const w = Object.fromEntries(watchlist({ ...inp, verified: { c: {} }, zDates: [] }).map((x) => [x.id, x.count]))
    expect(w).toMatchObject({ unpriced: 1, late: 1, unverified: 1, receipts: 1, cashdays: 2 })
    expect(Object.fromEntries(watchlist({ ...inp, verified: {}, zDates: ['2026-12-02', '2026-11-20'] }).map((x) => [x.id, x.count])).cashdays).toBe(0)
  })
})
