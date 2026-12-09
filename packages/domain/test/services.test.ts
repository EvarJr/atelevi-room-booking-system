import { describe, expect, it } from 'vitest'
import { DEFAULT_CATALOG, guestCatalog, priceExtras, extraLineText, suggestedQty, type Catalog } from '../src/services'

const cat: Catalog = { services: [
  { ...DEFAULT_CATALOG.services[0], visible: true, airports: ['Caticlan Airport', 'Kalibo Airport'] },
  { id: 'act', kind: 'activity', name: 'Activities', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [
    { id: 'hop', name: 'Island hopping', note: '', price: 800, leg: 'arrival', basis: 'person', unitLabel: '', maxQty: 1, includes: [] },
    { id: 'combo', name: 'Fun combo', note: '', price: 2500, leg: 'arrival', basis: 'person', unitLabel: '', maxQty: 1, includes: ['Island hopping', 'Parasailing'] },
    { id: 'villa', name: 'Private boat', note: '', price: 6000, leg: 'arrival', basis: 'flat', unitLabel: '', maxQty: 1, includes: [] },
  ] },
  { id: 'hid', kind: 'other', name: 'Hidden', tagline: '', description: '', photo: '', visible: false, askDate: false, askTime: false, detailLabel: '', airports: [], options: [{ id: 'x', name: 'X', note: '', price: 1, leg: 'arrival', basis: 'flat', unitLabel: '', maxQty: 1, includes: [] }] },
] }
const ctx = { pax: 4, checkIn: '2027-01-10', checkOut: '2027-01-13' }

describe('priceExtras', () => {
  it('prices per person, per unit and flat', () => {
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', qty: 2, date: '2027-01-10', time: '14:30', airport: 'Caticlan Airport', flight: ' 5J 123 ' }, { serviceId: 'act', optionId: 'hop', date: '2027-01-11' }, { serviceId: 'act', optionId: 'villa', date: '2027-01-12' }], ctx)
    expect(r.ok && r.extras.lines.map((l) => l.amount)).toEqual([3000, 3200, 6000])
    expect(r.ok && r.extras.total).toBe(12200)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ time: '14:30', airport: 'Caticlan Airport', flight: '5J 123', leg: 'arrival' })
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
    expect(priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', date: '2027-01-10', airport: 'Caticlan Airport', qty: 9 }], ctx)).toMatchObject({ reason: 'qty' })
    expect(priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', date: '2027-01-10', airport: 'Caticlan Airport', qty: 1.5 }], ctx)).toMatchObject({ reason: 'qty' })
    const d = { serviceId: 'act', optionId: 'hop', date: '2027-01-11' }
    expect(priceExtras(cat, [d, d], ctx)).toMatchObject({ reason: 'duplicate' })
    expect(priceExtras(cat, [d, { ...d, date: '2027-01-12' }], ctx).ok).toBe(true)   // same activity on two days is fine
  })
  it('no picks is a zero total', () => expect(priceExtras(cat, [], ctx)).toEqual({ ok: true, extras: { lines: [], total: 0 } }))
  it('text and suggested quantity', () => {
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: 'arrival', qty: 2, date: '2027-01-10', airport: 'Caticlan Airport' }], ctx)
    expect(r.ok && extraLineText(r.extras.lines[0])).toBe('Transfer: Arrival pickup (2 vans x 1,500)')
    expect([1, 4, 5, 9].map((n) => suggestedQty(cat.services[0].options[0], n))).toEqual([1, 1, 2, 3])
  })
  it('a round trip asks for the return flight too, and keeps who is travelling', () => {
    const rt = { serviceId: 'transfer', optionId: 'roundtrip', qty: 1, date: '2027-01-10', time: '09:00', airport: 'Kalibo Airport', flight: 'Z2 100', adults: 2, kids45: 1, kids3: 0, foreignIds: 1 }
    expect(priceExtras(cat, [rt], ctx)).toMatchObject({ ok: false, reason: 'date-needed' })
    const r = priceExtras(cat, [{ ...rt, date2: '2027-01-13', time2: '18:45', airport2: 'Kalibo Airport', flight2: 'Z2 101' }], ctx)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ leg: 'both', amount: 2800, date2: '2027-01-13', time2: '18:45', airport2: 'Kalibo Airport', flight2: 'Z2 101', adults: 2, kids45: 1, kids3: 0, foreignIds: 1 })
    expect(priceExtras(cat, [{ ...rt, date2: '2027-01-20', airport2: 'Kalibo Airport' }], ctx)).toMatchObject({ reason: 'date-outside-stay' })
    expect(priceExtras(cat, [{ ...rt, date2: '2027-01-13', airport: 'Nowhere' }], ctx)).toMatchObject({ reason: 'airport' })
    expect(priceExtras(cat, [{ ...rt, date2: '2027-01-13', airport2: 'Kalibo Airport', adults: -1 }], ctx)).toMatchObject({ reason: 'qty' })
  })
  it('an activity can be for fewer people than the whole group', () => {
    const r = priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-11', persons: 2 }], ctx)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ qty: 2, persons: 2, amount: 1600 })
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-11', persons: 9 }], ctx)).toMatchObject({ reason: 'qty' })
  })
})
