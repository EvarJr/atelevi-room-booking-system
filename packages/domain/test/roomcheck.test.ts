import { describe, it, expect } from 'vitest'
import { agreedMark, checkState, cleanMark, differences, markText, paxOf, sameGuest, type RoomCheckRecord, type RoomMark } from '../src/roomcheck'

const occ = (guest: string, pax: number | null, checkOut = '2027-01-03', checkIn = '2027-01-01'): RoomMark => ({ status: 'occupied', guest, pax, checkIn, checkOut })
const vac: RoomMark = { status: 'vacant', guest: '', pax: null, checkIn: '', checkOut: '' }
const rec = (mark: RoomMark, final = false): RoomCheckRecord => ({ manual: { mark, by: 'Ana', at: 1, note: '' }, final: final ? { mark, by: 'Ana', at: 1, how: 'agreed' } : null })

describe('room check', () => {
  it('knows the same guest written two ways', () => {
    expect(sameGuest('JUAN DELA CRUZ', 'juan  dela-cruz')).toBe(true)
    expect(sameGuest('JUAN', 'Juan Dela Cruz')).toBe(true)
    expect(sameGuest('Maria', 'Juan Dela Cruz')).toBe(false)
    expect(sameGuest('', '')).toBe(true); expect(sameGuest('', 'Juan')).toBe(false)
    expect(sameGuest('José Ñ', 'jose n')).toBe(true)
  })
  it('reads the pax at the start of the system text', () => { expect(paxOf('4 PAX, 1 kid (age 7)')).toBe(4); expect(paxOf('')).toBeNull(); expect(paxOf('RM 1')).toBeNull() })
  it('lists what differs', () => {
    expect(differences(occ('Juan', 2), occ('JUAN', 2))).toEqual([])
    expect(differences(occ('Juan', 2), vac)).toEqual(['status'])
    expect(differences(occ('Juan', 2), occ('Maria', 3, '2027-01-04'))).toEqual(['guest', 'pax', 'checkOut'])
    expect(differences(occ('', null, ''), occ('Juan', 2))).toEqual([])   // the system holds no details: nothing to disagree with
    expect(differences(vac, { ...vac })).toEqual([])
    expect(differences({ ...vac, status: 'closed' }, vac)).toEqual(['status'])
  })
  it('gives each room one state', () => {
    expect(checkState(vac, null)).toBe('unchecked')
    expect(checkState(vac, rec(vac))).toBe('agreed')
    expect(checkState(occ('Juan', 2), rec(vac))).toBe('mismatch')
    expect(checkState(occ('Juan', 2), rec(vac, true))).toBe('changed')   // proofed, then the system changed
    expect(checkState(vac, rec(vac, true))).toBe('agreed')
  })
  it('keeps the manual record as final, filling what the front desk left blank from the system', () => {
    expect(agreedMark(occ('Juan Dela Cruz', 2), occ('Juan', null, ''))).toEqual(occ('Juan', 2, '2027-01-03'))
    expect(agreedMark(occ('Juan', 2), vac)).toEqual(vac)
  })
  it('writes a mark in a line', () => { expect(markText(occ('JUAN', 1))).toBe('Occupied · JUAN · 1 guest · out 2027-01-03'); expect(markText(vac)).toBe('Vacant') })
  it('cleans what was typed', () => {
    expect(cleanMark({ status: 'occupied', guest: '  Juan   Cruz ', pax: 2, checkIn: '2027-01-01', checkOut: 'soon' })).toEqual({ status: 'occupied', guest: 'Juan Cruz', pax: 2, checkIn: '2027-01-01', checkOut: '' })
    expect(cleanMark({ status: 'vacant', guest: 'ignored', pax: 3 })).toEqual(vac)
    expect(cleanMark({ status: 'broken' })).toBeNull(); expect(cleanMark(null)).toBeNull()
    expect(cleanMark({ status: 'occupied', pax: 0 })?.pax).toBeNull()
  })
})
