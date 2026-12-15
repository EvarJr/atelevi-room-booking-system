import { describe, expect, it } from 'vitest'
import { applyBundle, BundleOffering, guestBundles, type Bundle, type BundleCheck } from '../src/bundles'
import { DEFAULT_CATALOG, priceExtras, repriceExtras, type Catalog, type ExtrasQuote } from '../src/services'

const cat: Catalog = { services: [{
  id: 'tour', kind: 'activity', name: 'Island hopping', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [],
  options: [{ id: 'full', name: 'Full day', note: '', price: 800, basis: 'person', leg: 'arrival', ages: [], unitLabel: '', maxQty: 1, includes: [] }],
}, { ...DEFAULT_CATALOG.services[0], visible: true }] }
const base: Bundle = {
  id: 'honey', name: 'Honeymoon', tagline: '', description: '', photo: '', visible: true, stackable: true,
  items: [{ type: 'room', minNights: 3, maxNights: 5, roomIds: [] }, { type: 'service', serviceId: 'tour', optionId: 'full' }, { type: 'service', serviceId: 'transfer', optionId: 'roundtrip' }],
  offer: { kind: 'percent', value: 10 },
}
const ctx = (over: Partial<BundleCheck> = {}): BundleCheck => {
  const r = priceExtras(cat, new BundleOffering(base).picks({ checkIn: '2027-02-10', checkOut: '2027-02-13', nights: 3, rooms: [{ roomId: 'twin' }], roomTotal: 9000, promoDiscount: 0, lines: [], adults: 2, kidAges: [], pax: 2, catalog: cat }), { pax: 2, checkIn: '2027-02-10', checkOut: '2027-02-13' })
  if (!r.ok) throw new Error(r.reason + ' ' + r.detail)
  return { checkIn: '2027-02-10', checkOut: '2027-02-13', nights: 3, rooms: [{ roomId: 'twin' }], roomTotal: 9000, promoDiscount: 0, lines: r.extras.lines, adults: 2, kidAges: [], pax: 2, catalog: cat, ...over }
}

describe('packages', () => {
  it('fills in the picks of its services so they price without the guest typing anything', () => {
    const c = ctx(); expect(c.lines.map((l) => l.optionId).sort()).toEqual(['full', 'roundtrip'])
  })
  it('percent: takes the percentage off the room and the services together', () => {
    const c = ctx(), worth = 9000 + c.lines.reduce((n, l) => n + l.amount, 0), r = new BundleOffering(base).evaluate(c)
    expect(r).toEqual({ ok: true, worth, discount: Math.round(worth / 10), full: Math.round(worth / 10) })
  })
  it('save and total: a fixed saving, or one package price (never below zero, never more than the worth)', () => {
    const c = ctx(), worth = 9000 + c.lines.reduce((n, l) => n + l.amount, 0)
    expect(new BundleOffering({ ...base, offer: { kind: 'save', value: 1200 } }).evaluate(c)).toMatchObject({ discount: 1200 })
    expect(new BundleOffering({ ...base, offer: { kind: 'save', value: 99999999 } }).evaluate(c)).toMatchObject({ discount: worth })
    expect(new BundleOffering({ ...base, offer: { kind: 'total', value: worth - 700 } }).evaluate(c)).toMatchObject({ discount: 700 })
    expect(new BundleOffering({ ...base, offer: { kind: 'total', value: worth + 500 } }).evaluate(c)).toMatchObject({ discount: 0 })
  })
  it('says what is missing: the nights, the room, a service not added', () => {
    const r = new BundleOffering(base).evaluate(ctx({ nights: 2, lines: [] }))
    expect(r.ok).toBe(false); if (!r.ok) expect(r.missing).toEqual(['Stay 3 to 5 nights', 'Island hopping: Full day is part of this package', 'Transfer: Round trip is part of this package'])
    const room = new BundleOffering({ ...base, items: [{ type: 'room', minNights: 1, maxNights: 0, roomIds: ['family'] }] }).evaluate(ctx())
    expect(room.ok).toBe(false)
  })
  it('a promo and a package do not add up unless the package says so', () => {
    const c = ctx({ promoDiscount: 500 }), worth = 9000 + c.lines.reduce((n, l) => n + l.amount, 0), full = Math.round(worth / 10)
    expect(new BundleOffering({ ...base, stackable: false }).evaluate(c)).toMatchObject({ discount: full - 500, full })
    expect(new BundleOffering(base).evaluate(c)).toMatchObject({ discount: full })
  })
  it('puts the saving in the extras: the total already includes it, and it stays when guests change', () => {
    const c = ctx(), r = applyBundle([base], 'honey', c, { lines: c.lines, total: c.lines.reduce((n, l) => n + l.amount, 0) })
    expect(r.ok).toBe(true); if (!r.ok || !('extras' in r)) return
    const lineSum = c.lines.reduce((n, l) => n + l.amount, 0)
    expect(r.extras.adjustments).toEqual([{ id: 'bundle:honey', label: 'Package saving: Honeymoon', amount: -r.discount }])
    expect(r.extras.total).toBe(lineSum - r.discount)
    const again = repriceExtras(r.extras, 3) as ExtrasQuote
    expect(again.adjustments).toHaveLength(1); expect(again.total).toBe(again.lines.reduce((n, l) => n + l.amount, 0) - r.discount)
  })
  it('hides a package from guests when something in it is gone, and refuses an unknown one', () => {
    const hidden: Catalog = { services: cat.services.map((s) => (s.id === 'tour' ? { ...s, visible: false } : s)) }
    expect(guestBundles([base], cat)).toHaveLength(1); expect(guestBundles([base], hidden)).toHaveLength(0)
    expect(applyBundle([base], 'nope', ctx(), undefined)).toEqual({ ok: false, reason: 'unknown-bundle' })
  })
})
