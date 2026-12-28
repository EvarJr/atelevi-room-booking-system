import { describe, it, expect } from 'vitest'
import { demandOf, demandCsv, manilaDay } from '../src/demand'

const at = (iso: string) => Date.parse(iso + 'T10:00:00+08:00')
const row = (ref: string, sent: string, checkIn: string, checkOut: string, status = 'New') => ({ refCode: ref, createdAt: at(sent), checkIn, checkOut, adults: 2, kids: 1, status })

describe('demand', () => {
  const d = demandOf([row('A', '2026-12-01', '2026-12-25', '2026-12-28'), row('B', '2026-12-20', '2026-12-25', '2026-12-26'), row('C', '2026-06-01', '2026-12-25', '2026-12-30', 'Booked'), row('D', '2026-12-27', '2026-12-27', '2026-12-28')])
  it('counts the days between the inquiry and the check-in', () => {
    expect(d.records.map((r) => [r.ref, r.leadDays])).toEqual([['D', 0], ['B', 5], ['A', 24], ['C', 207]])
    expect(d.lead.median).toBe(15); expect(d.lead.average).toBe(59)
    expect(Object.fromEntries(d.lead.buckets.map((b) => [b.label, b.n]))).toMatchObject({ 'Same day or before': 1, '1–7 days': 1, '15–30 days': 1, 'More than 6 months': 1 })
  })
  it('finds the dates and months guests ask for most', () => {
    expect(d.topDates[0]).toEqual({ date: '2026-12-25', n: 3 }); expect(d.byCheckInMonth).toEqual([{ month: '2026-12', n: 4 }])
    expect(d.bySentMonth).toEqual([{ month: '2026-06', n: 1 }, { month: '2026-12', n: 3 }])
    expect(d.byWeekday.find((w) => w.label === 'Fri')!.n).toBe(3)   // 25 Dec 2026 is a Friday
    expect(d.byNights.find((b) => b.label === '1 night')!.n).toBe(2)
  })
  it('uses the Philippine day, even for an inquiry sent just after midnight there', () => {
    expect(manilaDay(Date.parse('2026-12-27T17:30:00Z'))).toBe('2026-12-28')
  })
  it('is empty without inquiries and exports names-free CSV', () => {
    expect(demandOf([]).total).toBe(0); expect(demandOf([]).lead.median).toBe(0)
    const csv = demandCsv(d.records); expect(csv.split('\r\n')).toHaveLength(5); expect(csv).toContain('"Days before check-in"')
  })
})
