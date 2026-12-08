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

describe('identical units behind one listing', () => {
  const rooms = [{ id: 'L', capacity: 2, maxExtra: 0, extraFee: 0, rates: { 1: 1, 2: 2 }, units: ['U1', 'U2'] }, { id: 'M', capacity: 2, maxExtra: 0, extraFee: 0, rates: { 1: 1, 2: 2 } }] as any
  it('is free while any unit is free, and booked only when every unit is', () => {
    const av = new AvailabilityService(rooms, { L: [[10, 14]], U1: [[12, 16]], U2: [[13, 18]] })
    expect(av.roomStatus('L', 10, 12).status).toBe('available') // only L is taken: U1 and U2 are free
    expect(av.roomStatus('L', 13, 14).status).toBe('booked')   // L, U1 and U2 all taken on night 13
    expect(av.roomStatus('L', 12, 15).status).toBe('partial')
    expect(av.roomStatus('L', 12, 15).free).toEqual([[14, 15]]) // one real room's longest free run
  })
  it('is not free when every night has a free room but no single room is free for the whole stay', () => {
    const av = new AvailabilityService(rooms, { L: [[10, 11]], U1: [[12, 13]], U2: [[11, 12], [13, 14]] })
    expect(av.roomStatus('L', 10, 14).status).not.toBe('available')
    expect(av.roomStatus('L', 10, 14).free.length).toBeGreaterThan(0)
    expect(av.roomStatus('L', 10, 12).status).toBe('available') // U1 is free on nights 10 and 11
  })
  it('books the first unit that is free for the whole stay', () => {
    const av = new AvailabilityService(rooms, { L: [[10, 14]], U1: [[12, 16]] })
    expect(av.pickUnit('L', 14, 16)).toBe('L')
    expect(av.pickUnit('L', 12, 15)).toBe('U2')
    expect(av.pickUnit('M', 12, 15)).toBe('M')
  })
  it('lists the free rooms behind one card and never places two guests in the same real room', () => {
    const av = new AvailabilityService(rooms, { L: [[10, 14]], U1: [[12, 16]] })
    expect(av.freeUnits('L', 12, 15)).toEqual(['U2'])
    expect(av.freeUnits('U2', 10, 12)).toEqual(['U1', 'U2'])
    expect(av.leadOf('U2')).toBe('L')
    expect(av.placeAll(['L', 'U1'], 10, 12)).toEqual(['U1', 'U2'])
    expect(av.placeAll(['L', 'L'], 12, 15)).toBeNull()
    expect(av.placeAll(['L', 'U2'], 14, 15)).toEqual(['L', 'U2'])
  })
})

describe('a single room: nights, not days', () => {
  const rooms = [{ id: 'T', capacity: 2, maxExtra: 0, extraFee: 0, rates: { 1: 1, 2: 2 } }]
  const av = new AvailabilityService(rooms, { T: [[10, 14]] }) // booked nights 10, 11, 12, 13. Check-out morning of day 14.
  it('the booking\'s check-out day can be the next guest\'s check-in', () => expect(av.roomStatus('T', 14, 16).status).toBe('available'))
  it('a stay ending on the booking\'s check-in day is free', () => expect(av.roomStatus('T', 8, 10).status).toBe('available'))
  it('a stay that shares one night is partly free', () => { expect(av.roomStatus('T', 9, 11).status).toBe('partial'); expect(av.roomStatus('T', 9, 11).free).toEqual([[9, 10]]); expect(av.roomStatus('T', 13, 15).free).toEqual([[14, 15]]) })
  it('the same dates are booked', () => expect(av.roomStatus('T', 10, 14).status).toBe('booked'))
  it('a stay across the whole booking is partly free on both sides', () => expect(av.roomStatus('T', 8, 16).free).toEqual([[8, 10], [14, 16]]))
  it('knows which days are taken', () => { expect(av.isBookedOn('T', 10)).toBe(true); expect(av.isBookedOn('T', 13)).toBe(true); expect(av.isBookedOn('T', 14)).toBe(false); expect(av.isBookedOn('T', 9)).toBe(false) })
})
