import { describe, expect, it } from 'vitest'
import { applyFilters, combine, type Condition, type Join, type LogLike } from '../src/logfilter'

const T0 = Date.parse('2026-12-09T00:00:00+08:00'), DAY = 86_400_000
const rows: LogLike[] = [
  { at: T0 + 3600_000, by: 'Joy', action: 'inquiry.status', target: 'BQ-AAAA' },
  { at: T0 + 7200_000, by: 'Sam', action: 'inquiry.status', target: 'BQ-BBBB' },
  { at: T0 - 2 * DAY, by: 'Joy', action: 'prices.publish', target: 'v4' },
  { at: T0 - 9 * DAY, by: null, action: 'staff.sign-in-failed', target: 'joy' },
]
const label = (a: string) => ({ 'inquiry.status': 'Changed an inquiry status', 'prices.publish': 'Published prices' }[a] ?? a)
const run = (c: Condition[], j: Join[]) => applyFilters(rows, c, j, label, T0).map((r) => r.target)
const joy: Condition = { field: 'who', value: 'Joy' }, status: Condition = { field: 'what', value: 'inquiry.status' }

describe('change log filters', () => {
  it('AND keeps rows that meet both', () => expect(run([joy, status], ['and'])).toEqual(['BQ-AAAA']))
  it('OR keeps rows that meet either', () => expect(run([joy, status], ['or'])).toEqual(['BQ-AAAA', 'BQ-BBBB', 'v4']))
  it('XOR keeps rows that meet exactly one', () => expect(run([joy, status], ['xor'])).toEqual(['BQ-BBBB', 'v4']))
  it('works left to right across three filters', () => {
    expect(run([joy, status, { field: 'when', value: '1' }], ['or', 'and'])).toEqual(['BQ-AAAA', 'BQ-BBBB']) // (Joy or status) and today
    expect(combine([true, true, true], ['xor', 'xor'])).toBe(true)
  })
  it('handles is-not, today, text, and System for rows with no person', () => {
    expect(run([{ ...joy, not: true }], [])).toEqual(['BQ-BBBB', 'joy'])
    expect(run([{ field: 'when', value: '7' }], [])).toEqual(['BQ-AAAA', 'BQ-BBBB', 'v4'])
    expect(run([{ field: 'text', value: 'published' }], [])).toEqual(['v4'])
    expect(run([{ field: 'who', value: 'System' }], [])).toEqual(['joy'])
  })
  it('ignores a blank filter and keeps the right join for the rest', () => {
    expect(run([joy, { field: 'target', value: '' }, status], ['and', 'or'])).toEqual(['BQ-AAAA', 'BQ-BBBB', 'v4'])
    expect(run([{ field: 'target', value: '' }], [])).toHaveLength(4)
  })
})
