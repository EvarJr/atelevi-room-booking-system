import { describe, it, expect } from 'vitest'
import { markProblem, readMarks, trimMarks, MARK_LIMIT } from '../src/staymarks'
describe('stay marks', () => {
  it('only allows a mark from the arrival day', () => {
    expect(markProblem('in', '2026-12-30', '2026-12-29')).toMatch(/from the arrival day/); expect(markProblem('noshow', '2026-12-29', '2026-12-29')).toBeNull(); expect(markProblem('out', '2026-12-01', '2026-12-29')).toBeNull()
  })
  it('reads saved marks and drops odd ones', () => {
    expect(readMarks({ a: { s: 'in', at: 1, by: 'Joy' }, b: { s: 'nope', at: 1 }, c: 5 })).toEqual({ a: { s: 'in', at: 1, by: 'Joy' } })
    expect(readMarks(null)).toEqual({})
  })
  it('keeps the newest when there are too many', () => {
    const m = Object.fromEntries(Array.from({ length: MARK_LIMIT + 5 }, (_, i) => ['k' + i, { s: 'in' as const, at: i, by: '' }]))
    const t = trimMarks(m); expect(Object.keys(t)).toHaveLength(MARK_LIMIT); expect(t['k0']).toBeUndefined(); expect(t['k' + (MARK_LIMIT + 4)]).toBeDefined()
  })
})
