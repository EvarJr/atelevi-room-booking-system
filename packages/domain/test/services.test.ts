import { describe, expect, it } from 'vitest'
import { DEFAULT_CATALOG, guestCatalog, priceExtras, extraLineText, suggestedQty, type Catalog } from '../src/services'

const cat: Catalog = { services: [
  { ...DEFAULT_CATALOG.services[0], visible: true },
  { id: 'act', kind: 'activity', name: 'Activities', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', options: [
    { id: 'hop', name: 'Island hopping', note: '', price: 800, basis: 'person', unitLabel: '', maxQty: 1, includes: [] },
    { id: 'combo', name: 'Fun combo', note: '', price: 2500, basis: 'person', unitLabel: '', maxQty: 1, includes: ['Island hopping', 'Parasailing'] },
    { id: 'villa', name: 'Private boat', note: '', price: 6000, basis: 'flat', unitLabel: '', maxQty: 1, includes: [] },
  ] },
  { id: 'hid', kind: 'other', name: 'Hidden', tagline: '', description: '', photo: '', visible: false, askDate: false, askTime: false, detailLabel: '', options: [{ id: 'x', name: 'X', note: '', price: 1, basis: 'flat', unitLabel: '', maxQty: 1, includes: [] }] },
] }
const ctx = { pax: 4, checkIn: '2027-01-10', checkOut: '2027-01-13' }

describe('priceExtras', () => {
  it('prices per person, per unit and flat', () => {
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', qty: 2, date: '2027-01-10', time: '14:30', detail: ' 5J 123 ' }, { serviceId: 'act', optionId: 'hop', date: '2027-01-11' }, { serviceId: 'act', optionId: 'villa', date: '2027-01-12' }], ctx)
    expect(r.ok && r.extras.lines.map((l) => l.amount)).toEqual([3000, 3200, 6000])
    expect(r.ok && r.extras.total).toBe(12200)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ time: '14:30', detail: '5J 123', detailLabel: 'Flight or boat number' })
  })
  it('a package is priced like any option and keeps what it includes', () => {
    const r = priceExtras(cat, [{ serviceId: 'act', optionId: 'combo', date: '2027-01-11' }], ctx)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ amount: 10000, includes: ['Island hopping', 'Parasailing'] })
  })
  it('never trusts a price or name from the guest, and hides hidden services', () => {
    expect(priceExtras(cat, [{ serviceId: 'hid', optionId: 'x' }], ctx)).toMatchObject({ ok: false, reason: 'unknown-service' })
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'nope', date: '2027-01-11' }], ctx)).toMatchObject({ ok: false, reason: 'unknown-option' })
    expect(guestCatalog(cat).services.map((s) => s.id)).toEqual(['transfer', 'act'])
  })
  it('asks for a date inside the stay, check-out day included', () => {
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'hop' }], ctx)).toMatchObject({ ok: false, reason: 'date-needed' })
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-09' }], ctx)).toMatchObject({ ok: false, reason: 'date-outside-stay' })
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-14' }], ctx)).toMatchObject({ ok: false, reason: 'date-outside-stay' })
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-13' }], ctx).ok).toBe(true)
  })
  it('checks time, quantity and duplicates', () => {
    expect(priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', date: '2027-01-10', time: '25:00' }], ctx)).toMatchObject({ reason: 'time-format' })
    expect(priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', date: '2027-01-10', qty: 9 }], ctx)).toMatchObject({ reason: 'qty' })
    expect(priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', date: '2027-01-10', qty: 1.5 }], ctx)).toMatchObject({ reason: 'qty' })
    const d = { serviceId: 'act', optionId: 'hop', date: '2027-01-11' }
    expect(priceExtras(cat, [d, d], ctx)).toMatchObject({ reason: 'duplicate' })
    expect(priceExtras(cat, [d, { ...d, date: '2027-01-12' }], ctx).ok).toBe(true)   // same activity on two days is fine
  })
  it('no picks is a zero total', () => expect(priceExtras(cat, [], ctx)).toEqual({ ok: true, extras: { lines: [], total: 0 } }))
  it('text and suggested quantity', () => {
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', qty: 2, date: '2027-01-10' }], ctx)
    expect(r.ok && extraLineText(r.extras.lines[0])).toBe('Transfer: Arrival pickup (2 vans x 1,500)')
    expect([1, 4, 5, 9].map((n) => suggestedQty(cat.services[0].options[0], n))).toEqual([1, 1, 2, 3])
  })
})
