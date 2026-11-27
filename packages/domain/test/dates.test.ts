import { describe, expect, it } from 'vitest'
import { todayIso, toDay, fromDay } from '../src/dates'

describe('dates', () => {
  it('today is the Manila date, not the UTC date', () => {
    // 2026-11-28 17:00 UTC is already 2026-11-29 01:00 in Manila
    expect(todayIso(Date.parse('2026-11-28T17:00:00Z'))).toBe('2026-11-29')
    expect(todayIso(Date.parse('2026-11-28T15:59:00Z'))).toBe('2026-11-28')
  })
  it('day numbers round-trip', () => expect(fromDay(toDay('2027-02-28') + 1)).toBe('2027-03-01'))
})
