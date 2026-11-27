import { describe, expect, it } from 'vitest'
import { AvailabilityService, overlaps } from '../src/availability'

describe('overlaps', () => {
  const a = { checkIn: '2026-12-20', checkOut: '2026-12-23', rooms: ['twin'], status: 'New' }
  it('shares a night in the same room', () => expect(overlaps(a, { checkIn: '2026-12-22', checkOut: '2026-12-25', rooms: ['twin'], status: 'New' })).toBe(true))
  it('back-to-back stays do not overlap', () => expect(overlaps(a, { checkIn: '2026-12-23', checkOut: '2026-12-26', rooms: ['twin'], status: 'New' })).toBe(false))
  it('different rooms do not overlap', () => expect(overlaps(a, { checkIn: '2026-12-21', checkOut: '2026-12-22', rooms: ['family'], status: 'New' })).toBe(false))
})

describe('AvailabilityService', () => {
  it('exposes its API', () => expect(typeof AvailabilityService).toBe('function'))
})

describe('overlaps ignores finished inquiries', () => {
  const a = { checkIn: '2026-12-20', checkOut: '2026-12-23', rooms: ['twin'], status: 'New' }
  for (const status of ['Lost', 'Cancelled']) {
    it(`${status} is ignored`, () => expect(overlaps(a, { ...a, status })).toBe(false))
  }
})
