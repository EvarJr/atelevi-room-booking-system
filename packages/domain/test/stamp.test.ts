import { describe, it, expect } from 'vitest'
import { fmtStamp } from '../src/dates'

describe('fmtStamp', () => {
  it('shows the exact Philippine time, whatever the device time zone is', () => {
    expect(fmtStamp(Date.parse('2026-12-28T09:28:00Z'))).toBe('28 Dec 2026, 5:28 PM')
    expect(fmtStamp(Date.parse('2026-12-28T16:05:00Z'))).toBe('29 Dec 2026, 12:05 AM')
  })
})
