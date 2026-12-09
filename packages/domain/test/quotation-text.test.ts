import { describe, expect, it } from 'vitest'
import { PricingService } from '../src/pricing'
import { buildQuotation } from '../../../apps/web/src/lib/quotation'
import type { Settings } from '../src/types'

const settings = { version: 1, rooms: [{ id: 'fam', capacity: 3, maxExtra: 2, extraFee: 500, rates: { 1: 2000, 2: 2400, 3: 2800 }, units: ['fam-b'] }], seasons: [], kidRules: [{ from: 0, to: 3, type: 'free' }, { from: 4, to: 11, type: 'fixed', value: 300 }], stayRules: [], promos: [], charges: [] } as unknown as Settings
const src = (rooms: any[], ci = '2027-01-13', co = '2027-01-15') => {
  const quote = new PricingService(settings).quote({ checkIn: ci, checkOut: co, rooms }) as any
  return { ref: 'BQ-X', checkIn: ci, checkOut: co, adults: rooms.reduce((n, r) => n + r.adults + (r.extra ?? 0), 0), kids: rooms.flatMap((r) => r.kids ?? []), selection: rooms, quote }
}
const name = (id: string) => ({ fam: 'Family Room', 'fam-b': 'Family Room 2F' }[id] ?? id)

describe('quotation text', () => {
  it('writes the short style the team uses', () => {
    const t = buildQuotation(src([{ roomId: 'fam', adults: 3, extra: 1, kids: [2] }]), name, 'Atelevi', false)
    expect(t).toBe('2,800 x 2 nights for 4 pax + 2yo\n500 x 2 nights  extra 1\n\n6,600 Total\n\nDp 3,300 (50%)')
  })
  it('shows what a paying kid costs, and names each room when there are several', () => {
    const one = buildQuotation(src([{ roomId: 'fam', adults: 2, kids: [6] }]), name, 'Atelevi', false)
    expect(one).toBe('2,400 x 2 nights for 2 pax + 6yo\n300 x 2 nights  kid\n\n5,400 Total\n\nDp 2,700 (50%)')
    const two = buildQuotation(src([{ roomId: 'fam', adults: 2 }, { roomId: 'fam-b', adults: 1 }]), name, 'Atelevi', false)
    expect(two).toBe('Family Room\n2,400 x 2 nights for 2 pax\n\nFamily Room 2F\n2,000 x 2 nights for 1 pax\n\n8,800 Total\n\nDp 4,400 (50%)')
  })
  it('uses a singular night and can append the booking form', () => {
    const t = buildQuotation(src([{ roomId: 'fam', adults: 2 }], '2027-01-13', '2027-01-14'), name, 'Atelevi', true)
    expect(t.startsWith('2,400 x 1 night for 2 pax\n\n2,400 Total\n\nDp 1,200 (50%)\n\nROOM BOOKING FORM')).toBe(true)
  })
})
