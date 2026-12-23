import { describe, expect, it } from 'vitest'
import { PricingService } from '../src/pricing'
import { buildQuotation } from '../../../apps/web/src/lib/quotation'
import type { Settings } from '../src/types'
import { DEFAULT_FORMATS } from '../src/formats'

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
  const withPkg = (extras: any) => { const b = src([{ roomId: 'fam', adults: 2 }], '2027-02-23', '2027-02-26'); return { ...b, quote: { ...b.quote, total: 6000, discount: 0, charges: [], extras } } }
  const pkgExtras = { total: 0, lines: [{ option: 'Caticlan airport/port Round trip transfer' }, { option: 'free Island Hopping Joiner' }], package: { id: 'p', name: 'Boracay Transient Room Package', adults: { count: 6, each: 3816, amount: 22896 }, kids: [{ age: 0, amount: 0 }, { age: 9, amount: 3000 }], saving: 0, percent: 0 } }
  it('quotes a tour package the way the team writes it', () => {
    const b = withPkg(pkgExtras); const grand = 25896; b.quote.total = grand
    expect(buildQuotation(b, name, 'Atelevi', false)).toBe('BORACAY TRANSIENT ROOM PACKAGE\n4D3N - February 23-26, 2027\n\n3,816 x 6 pax adult\nFree x 1 pax Infant\n3,000 x 1 pax 9yo\n\n25,896 total\n\nDp 12,948\n\nPACKAGE INCLUSIONS:\nAccommodation\nCaticlan airport/port Round trip transfer\nfree Island Hopping Joiner')
  })
  it('follows an edited package format, and the request format for services without a room', () => {
    const b = withPkg(pkgExtras); b.quote.total = 25896
    const t = buildQuotation(b, name, 'Atelevi', false, { ...DEFAULT_FORMATS, packageQuotation: '{{package_name}} / {{stay}}\n{{prices}}\nTOTAL {{total}} DP {{down_payment}}' })
    expect(t.startsWith('BORACAY TRANSIENT ROOM PACKAGE / 4D3N - February 23-26, 2027\n3,816 x 6 pax adult')).toBe(true); expect(t.endsWith('TOTAL 25,896 DP 12,948')).toBe(true)
    const r = { ...withPkg({ total: 1500, lines: [], adjustments: [] }), selection: [] as any[] }
    expect(buildQuotation(r, name, 'Atelevi', false, { ...DEFAULT_FORMATS, requestQuotation: 'ASKED\n{{extras}}\n{{total}}' })).toContain('ASKED')
  })
})
