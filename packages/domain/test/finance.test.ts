import { describe, expect, it } from 'vitest'
import { health, monthly, monthSpan, occupancy, readCapital } from '../src/finance'
const pay = (date: string, cents: number) => ({ id: 'p', inquiryId: 'i', ref: 'r', date, cents, method: 'Cash', note: '', by: 'a', at: 0 })
const exp = (date: string, cents: number) => ({ id: 'e', date, scope: '', category: 'x', description: '', cents, method: 'Cash', receipt: '', by: 'a', at: 0 })
describe('finance', () => {
  it('adds months and a running net', () => {
    const r = monthly([pay('2026-10-05', 1000), pay('2026-11-05', 500)], [exp('2026-10-09', 1500), exp('2026-11-01', 100)], ['2026-10', '2026-11'])
    expect(r.map((x) => x.net)).toEqual([-500, 400]); expect(r[1].cumNet).toBe(-100)
  })
  it('says negative, recovering, recovered', () => {
    const rows = (n: number) => [{ month: 'm', income: Math.max(n, 0), expense: Math.max(-n, 0), net: n, cumNet: n }]
    expect(health(rows(-5), 100).verdict).toBe('negative'); expect(health(rows(40), 100)).toMatchObject({ verdict: 'recovering', recoveredPct: 40, remaining: 60 }); expect(health(rows(150), 100).verdict).toBe('recovered')
    expect(health([], 100).verdict).toBe('start')
  })
  it('finds a growing trend', () => {
    const r = ['1', '2', '3', '4', '5', '6'].map((m, i) => ({ month: m, income: 0, expense: 0, net: i < 3 ? 1000 : 5000, cumNet: 0 }))
    expect(health(r, 0).trend).toBe('growing')
  })
  it('spans months and counts occupancy', () => {
    expect(monthSpan([pay('2026-09-10', 1)], [], '', '2026-11', 1)).toEqual(['2026-09', '2026-10', '2026-11']); expect(monthSpan([], [], '', '2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02'])
    expect(occupancy([{ roomId: 'a', from: '2026-11-29', to: '2026-12-03' }], 2, '2026-11')).toEqual({ sold: 2, available: 60, pct: 3 })
    expect(readCapital({ cents: 5, since: 'bad' })).toEqual({ cents: 5, since: '', note: '' })
  })
})
