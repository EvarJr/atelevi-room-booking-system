import { describe, it, expect } from 'vitest'
import { activityReport, type ActivityRow } from '../src/activity'

const T0 = Date.parse('2026-12-01T10:00:00+08:00')
let t = T0
const r = (visitor: string, o: Partial<ActivityRow> & Pick<ActivityRow, 'kind'>, staff = false): ActivityRow => ({ at: (t += 1000), visitor, staff, ...o })
const rows: ActivityRow[] = [
  r('a', { kind: 'page', page: 'home' }), r('a', { kind: 'search', checkIn: '2026-12-25', checkOut: '2026-12-28', adults: 2, kids: 1, rooms: 1 }), r('a', { kind: 'page', page: 'results' }), r('a', { kind: 'room_view', roomId: 'twin' }), r('a', { kind: 'room_view', roomId: 'twin' }), r('a', { kind: 'room_pick', roomId: 'twin' }),
  r('b', { kind: 'page', page: 'home' }), r('b', { kind: 'search', checkIn: '2026-12-25', checkOut: '2026-12-26', adults: 4, kids: 0, rooms: 2 }), r('b', { kind: 'room_view', roomId: 'suite' }), r('b', { kind: 'page', page: 'review' }), r('b', { kind: 'sent' }),
  r('c', { kind: 'page', page: 'home' }),
  r('s', { kind: 'search', checkIn: '2027-03-01', checkOut: '2027-03-02', adults: 2, kids: 0, rooms: 1 }, true),
]
describe('activity report', () => {
  it('counts guests, searches and who never sent an inquiry (admin searches left out)', () => {
    const a = activityReport(rows, { staff: 'exclude', onlyNotSent: false })
    expect(a.visitors).toBe(3); expect(a.searchers).toBe(2); expect(a.sentCount).toBe(1); expect(a.notSent).toBe(1)
    expect(a.topDates[0]).toEqual({ date: '2026-12-25', n: 2 })
    expect(a.pax.map((x) => x.label)).toEqual(['3 guests', '4 guests'])
  })
  it('can look only at guests who did not send an inquiry', () => {
    const a = activityReport(rows, { staff: 'exclude', onlyNotSent: true })
    expect(a.topDates).toEqual([{ date: '2026-12-25', n: 1 }]); expect(a.nights).toEqual([{ label: '3 nights', n: 1 }])
    expect(a.rooms).toEqual([{ roomId: 'twin', viewed: 1, picked: 1 }])   // viewed twice by one guest: counted once
  })
  it('measures how far ahead guests search, and the furthest page each reached', () => {
    const a = activityReport(rows, { staff: 'exclude', onlyNotSent: false })
    expect(a.lead.median).toBe(24); expect(a.lead.buckets.find((b) => b.label === '15–30 days')!.n).toBe(2)
    expect(Object.fromEntries(a.journeys.map((j) => [j.visitor, j.furthest]))).toEqual({ a: 'results', b: 'sent', c: 'home' })
    expect(a.funnel.find((f) => f.page === 'results')!.n).toBe(2); expect(a.funnel.find((f) => f.page === 'sent')!.n).toBe(1)
  })
  it('keeps admin searches apart and labelled', () => {
    const a = activityReport(rows, { staff: 'only', onlyNotSent: false })
    expect(a.visitors).toBe(1); expect(a.journeys[0].staff).toBe(true); expect(a.byMonth).toEqual([{ month: '2027-03', n: 1 }])
    expect(activityReport(rows, { staff: 'all', onlyNotSent: false }).visitors).toBe(4)
  })
})
