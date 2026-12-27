import { describe, expect, it } from 'vitest'
import { DEFAULT_CATALOG, bandLabel, fromPrice, OPTION_FIELDS, SERVICE_FIELDS, onlyFields, capFor, capParts, capText, flatPrice, bandFor, defaultAgeBands, suggestedCounts, guestCatalog, priceExtras, extraLineText, suggestedQty, type Catalog, type ServiceOption } from '../src/services'

const cat: Catalog = { services: [
  { ...DEFAULT_CATALOG.services[0], visible: true, airports: ['Caticlan Airport', 'Kalibo Airport'] },
  { id: 'act', kind: 'activity', name: 'Activities', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [
    { id: 'hop', name: 'Island hopping', note: '', price: 800, leg: 'arrival', ages: [], basis: 'person', unitLabel: '', maxQty: 1, includes: [] },
    { id: 'combo', name: 'Fun combo', note: '', price: 2500, leg: 'arrival', ages: [], basis: 'person', unitLabel: '', maxQty: 1, includes: ['Island hopping', 'Parasailing'] },
    { id: 'ages', name: 'Island tour', note: '', price: 0, leg: 'arrival', ages: [{ id: 'adult', label: 'Adults', from: 12, to: null, price: 1000 }, { id: 'kid', label: 'Kids 4-11', from: 4, to: 11, price: 500 }, { id: 'baby', label: 'Under 4', from: 0, to: 3, price: 0 }], basis: 'age', unitLabel: '', maxQty: 1, includes: [] },
    { id: 'villa', name: 'Private boat', note: '', price: 6000, leg: 'arrival', ages: [], basis: 'flat', unitLabel: '', maxQty: 1, includes: [] },
  ] },
  { id: 'hid', kind: 'other', name: 'Hidden', tagline: '', description: '', photo: '', visible: false, askDate: false, askTime: false, detailLabel: '', airports: [], options: [{ id: 'x', name: 'X', note: '', price: 1, leg: 'arrival', ages: [], basis: 'flat', unitLabel: '', maxQty: 1, includes: [] }] },
] }
const ctx = { pax: 4, checkIn: '2027-01-10', checkOut: '2027-01-13' }

describe('whole-group prices with caps', () => {
  const boat = { id: 'boat', name: 'Private boat', note: '', price: 1500, leg: 'arrival' as const, ages: [], basis: 'flat' as const, unitLabel: '', maxQty: 1, includes: [], caps: [{ upTo: 8, price: 2500 }, { upTo: 4, price: 1500 }, { upTo: 12, price: 3200 }] }
  const c2 = { services: [{ id: 'act', kind: 'activity' as const, name: 'Boat', tagline: '', description: '', photo: '', visible: true, askDate: false, askTime: false, detailLabel: '', airports: [], options: [boat] }] }
  const price = (pax: number) => priceExtras(c2, [{ serviceId: 'act', optionId: 'boat' }], { pax, checkIn: '2027-01-10', checkOut: '2027-01-13' })
  it('a group pays the smallest cap that holds it, whatever order the caps were typed in', () => {
    for (const [pax, amount, cap] of [[1, 1500, 4], [4, 1500, 4], [5, 2500, 8], [8, 2500, 8], [9, 3200, 12], [12, 3200, 12]] as const) expect(price(pax)).toMatchObject({ ok: true, extras: { total: amount, lines: [{ amount, price: amount, parts: [{ upTo: cap, price: amount, n: pax }] }] } })
  })
  it('a group bigger than the biggest cap is cut: the biggest cap for as many as it covers, then the right cap for the rest', () => {
    expect(price(13)).toMatchObject({ ok: true, extras: { total: 3200 + 1500, lines: [{ amount: 4700, parts: [{ upTo: 12, price: 3200, n: 12 }, { upTo: 4, price: 1500, n: 1 }] }] } })
    expect(price(15)).toMatchObject({ ok: true, extras: { total: 3200 + 1500 } })
    expect(price(18)).toMatchObject({ ok: true, extras: { total: 3200 + 2500 } }) // 12 + 6
    expect(price(24)).toMatchObject({ ok: true, extras: { total: 3200 * 2 } }) // 12 + 12
    expect(price(25)).toMatchObject({ ok: true, extras: { total: 3200 * 2 + 1500 } })
    expect(capParts(boat, 6)).toEqual([{ upTo: 8, price: 2500, n: 6 }]); expect(flatPrice(boat, 13)).toBe(4700); expect(flatPrice({ price: 900 }, 40)).toBe(900); expect(capParts({}, 5)).toBeUndefined()
    expect(capFor(boat, 13)).toBeUndefined(); expect(capText({ upTo: 1, price: 0 })).toBe('up to 1 person')
  })
  it('a whole-group option can charge its biggest row for any bigger group instead of splitting it', () => {
    const o = { caps: [{ upTo: 4, price: 1500 }, { upTo: 8, price: 2500 }, { upTo: 12, price: 3200 }], price: 1500, overflow: 'last' as const }
    expect(flatPrice(o, 3)).toBe(1500); expect(flatPrice(o, 12)).toBe(3200); expect(flatPrice(o, 15)).toBe(3200); expect(flatPrice(o, 40)).toBe(3200)
    expect(capParts(o, 15)).toEqual([{ upTo: 12, price: 3200, n: 15 }])
    expect(flatPrice({ ...o, overflow: 'split' as const }, 15)).toBe(3200 + 1500) // the default still splits
  })
  it('a flat option saved before caps existed keeps its one price for any size', () => {
    const old = { ...boat, caps: undefined, price: 6000 }
    expect(priceExtras({ services: [{ ...c2.services[0], options: [old] }] }, [{ serviceId: 'act', optionId: 'boat' }], { pax: 30, checkIn: '2027-01-10', checkOut: '2027-01-13' })).toMatchObject({ ok: true, extras: { total: 6000 } })
  })
  it('the line says how big a group its price covers', () => {
    const r = price(6); expect(r.ok && extraLineText(r.extras.lines[0])).toContain('group of up to 8 pax')
    const cut = price(15); expect(cut.ok && extraLineText(cut.extras.lines[0])).toContain('12 pax (up to 12) 3,200 + 3 pax (up to 4) 1,500')
  })
})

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
    expect(r.ok && r.extras.lines[0]).toMatchObject({ leg: 'both', amount: 2950, date2: '2027-01-13', time2: '18:45', airport2: 'Kalibo Airport', flight2: 'Z2 101', adults: 2, kids45: 1, kids3: 0, foreignIds: 1 })
    expect(priceExtras(cat, [{ ...rt, date2: '2027-01-20', airport2: 'Kalibo Airport' }], ctx)).toMatchObject({ reason: 'date-outside-stay' })
    expect(priceExtras(cat, [{ ...rt, date2: '2027-01-13', airport: 'Nowhere' }], ctx)).toMatchObject({ reason: 'airport' })
    expect(priceExtras(cat, [{ ...rt, date2: '2027-01-13', airport2: 'Kalibo Airport', adults: -1 }], ctx)).toMatchObject({ reason: 'qty' })
  })
  it('an activity can be for fewer people than the whole group', () => {
    const r = priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-11', persons: 2 }], ctx)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ qty: 2, persons: 2, amount: 1600 })
    expect(priceExtras(cat, [{ serviceId: 'act', optionId: 'hop', date: '2027-01-11', persons: 9 }], ctx)).toMatchObject({ reason: 'qty' })
  })
  it('prices each age group by its own price', () => {
    const r = priceExtras(cat, [{ serviceId: 'act', optionId: 'ages', date: '2027-01-11', counts: { adult: 2, kid: 1, baby: 1 } }], ctx)
    expect(r.ok && r.extras.lines[0]).toMatchObject({ amount: 2500, qty: 4, price: 0, groups: [{ id: 'adult', n: 2, price: 1000 }, { id: 'kid', n: 1, price: 500 }, { id: 'baby', n: 1, price: 0 }] })
    expect(r.ok && extraLineText(r.extras.lines[0])).toContain('2 Adults x 1,000, 1 Kids 4-11 x 500')
  })
  it('age counts must be real groups, at least one person and no more than the booking', () => {
    const pick = (counts: Record<string, number>) => ({ serviceId: 'act', optionId: 'ages', date: '2027-01-11', counts })
    expect(priceExtras(cat, [pick({})], ctx)).toMatchObject({ reason: 'qty' })
    expect(priceExtras(cat, [pick({ senior: 1 })], ctx)).toMatchObject({ reason: 'qty' })
    expect(priceExtras(cat, [pick({ adult: 5 })], ctx)).toMatchObject({ reason: 'qty' })
    expect(priceExtras(cat, [pick({ adult: -1, kid: 2 })], ctx)).toMatchObject({ reason: 'qty' })
    expect(priceExtras(cat, [pick({ adult: 1 })], ctx).ok).toBe(true)
  })
  it('puts people in the right group, and a gap goes to the nearest group', () => {
    const bands = defaultAgeBands(800)
    expect(bandFor(bands, 30)?.id).toBe('adults'); expect(bandFor(bands, 5)?.id).toBe('kids-4-5'); expect(bandFor(bands, 1)?.id).toBe('below-3')
    expect(bandFor(bands, 3)?.id).toMatch(/below-3|kids-4-5/)   // age 3 is between the groups
    expect(suggestedCounts(bands, 2, [4, 1, 9])).toEqual({ adults: 3, 'kids-4-5': 1, 'below-3': 1 })
  })
})

import { transferVariants } from '../src/services'
describe('standard transfer variants', () => {
  it('has a round trip, an arrival and a departure for each point, priced per age group', () => {
    const v = transferVariants()
    expect(v.map((o) => o.name)).toEqual(expect.arrayContaining(['Caticlan Roundtrip', 'Port One way (Arrival)', 'Kalibo One way (Departure)']))
    expect(v).toHaveLength(12)
    expect(v.filter((o) => !o.upgrade).every((o) => o.basis === 'age' && o.ages.length === 3)).toBe(true)
    expect(v.filter((o) => o.upgrade).map((o) => [o.price, o.capacity])).toEqual([[750, 10], [2500, 50], [4000, 25]])
    expect(new Set(v.map((o) => o.id)).size).toBe(12)
    expect(v.find((o) => o.id === 'caticlan-roundtrip')?.leg).toBe('both')
  })
})

import { pricedBands, transferFees, DEFAULT_TRANSFER_FEES } from '../src/services'
describe('group-size prices and transfer charges', () => {
  const opt: ServiceOption = { ...transferVariants()[1], sizes: [{ from: 1, to: 2, prices: { adults: 600 } }, { from: 3, to: null, prices: { adults: 350, 'kids-4-5': 100 } }] }
  const cat: Catalog = { services: [{ ...DEFAULT_CATALOG.services[0], visible: true, airports: [], fees: DEFAULT_TRANSFER_FEES, options: [opt, ...transferVariants().filter((o) => o.upgrade)] }] }
  const ctx = { pax: 4, checkIn: '2027-01-10', checkOut: '2027-01-14' }
  it('picks the per-head price by how many people travel', () => {
    expect(pricedBands(opt, 2)[0].price).toBe(600); expect(pricedBands(opt, 4).map((b) => b.price)).toEqual([350, 100, 0]); expect(pricedBands(opt, 4 + 50).length).toBe(3)
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: opt.id, date: '2027-01-10', counts: { adults: 3, 'kids-4-5': 1 } }], ctx)
    expect(r.ok && r.extras.total).toBe(3 * 350 + 100)
    const two = priceExtras(cat, [{ serviceId: 'transfer', optionId: opt.id, date: '2027-01-10', counts: { adults: 2 } }], ctx)
    expect(two.ok && two.extras.total).toBe(1200)
  })
  it('adds the late arrival and foreign ID charges', () => {
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: opt.id, date: '2027-01-10', time: '19:00', counts: { adults: 2 }, foreignIds: 2 }], ctx)
    expect(r.ok && r.extras.lines[0].fees).toEqual([{ label: 'Late arrival (7 PM or later)', amount: 300 }, { label: 'Foreign ID x 2', amount: 300 }])
    expect(r.ok && r.extras.total).toBe(1200 + 600)
    const early = priceExtras(cat, [{ serviceId: 'transfer', optionId: opt.id, date: '2027-01-10', time: '18:59', counts: { adults: 2 } }], ctx)
    expect(early.ok && early.extras.total).toBe(1200)
    expect(transferFees(cat.services[0], { leg: 'departure' }, { time: '21:00' })).toEqual([])
    expect(priceExtras(cat, [{ serviceId: 'transfer', optionId: opt.id, date: '2027-01-10', counts: { adults: 2 }, foreignIds: 9 }], ctx)).toMatchObject({ reason: 'qty' })
  })
  it('prices an upgrade per unit and suggests vehicles from the capacity', () => {
    const van = cat.services[0].options.find((o) => o.id === 'upgrade-private-van')!
    expect(suggestedQty(van, 11)).toBe(2); expect(suggestedQty(van, 10)).toBe(1)
    const r = priceExtras(cat, [{ serviceId: 'transfer', optionId: van.id, date: '2027-01-10', qty: 2, ways: 1 }], ctx)
    expect(r.ok && r.extras.total).toBe(1500)
    const both = priceExtras(cat, [{ serviceId: 'transfer', optionId: van.id, date: '2027-01-10', qty: 2 }], ctx)   // both ways is what is chosen unless said otherwise
    expect(both.ok && both.extras.total).toBe(3000)
  })
})

describe('upgrades: pick-one groups and stand-alone add-ons', () => {
  const up = (id: string, price: number, upGroup?: string) => ({ id, name: id, note: '', price, leg: 'arrival' as const, ages: [], basis: 'flat' as const, unitLabel: '', maxQty: 1, includes: [], upgrade: true, ...(upGroup ? { category: upGroup } : {}) })
  const withUps: Catalog = { services: [{ ...cat.services[0], options: [...cat.services[0].options, up('van', 750), up('towel', 100), up('boat-a', 2500, 'Boat'), up('boat-b', 4000, 'Boat')] }] }
  const pick = (optionId: string) => ({ serviceId: 'transfer', optionId, date: '2027-01-10', airport: 'Caticlan Airport' })
  const base = cat.services[0].options.find((o) => !o.upgrade)!.id
  it('lets a guest add every stand-alone upgrade, and one from each group', () => {
    const r = priceExtras(withUps, [pick(base), pick('van'), pick('towel'), pick('boat-a')], ctx)
    expect(r.ok).toBe(true)
  })
  it('refuses two upgrades from the same pick-one group', () => {
    expect(priceExtras(withUps, [pick(base), pick('boat-a'), pick('boat-b')], ctx)).toMatchObject({ ok: false, reason: 'duplicate' })
  })
})

describe('priced per way', () => {
  const o = (extra: object) => ({ id: 'boat', name: 'Boat', note: '', price: 2500, leg: 'arrival' as const, ages: [], basis: 'unit' as const, unitLabel: 'boat', maxQty: 3, includes: [], capacity: 50, ...extra })
  const mk = (extra: object): Catalog => ({ services: [{ ...cat.services[1], options: [o(extra)] }] })
  const pick = (ways?: 1 | 2) => ({ serviceId: 'act', optionId: 'boat', date: '2027-01-11', ...(ways ? { ways } : {}) })
  it('doubles the price for both ways, and starts with both ways unless the option says one', () => {
    const c = mk({ perWay: true })
    expect((priceExtras(c, [pick(1)], ctx) as { extras: { total: number } }).extras.total).toBe(2500)
    expect((priceExtras(c, [pick(2)], ctx) as { extras: { total: number } }).extras.total).toBe(5000)
    expect((priceExtras(c, [pick()], ctx) as { extras: { total: number } }).extras.total).toBe(5000)
    expect((priceExtras(mk({ perWay: true, wayDefault: 1 }), [pick()], ctx) as { extras: { total: number } }).extras.total).toBe(2500)
  })
  it('records the ways on the line and in its text; options not priced per way ignore it', () => {
    const r = priceExtras(mk({ perWay: true }), [pick(2)], ctx) as { extras: { lines: Parameters<typeof extraLineText>[0][] } }
    expect(r.extras.lines[0].ways).toBe(2); expect(extraLineText(r.extras.lines[0])).toContain('both ways')
    const plain = priceExtras(mk({}), [pick(2)], ctx) as { extras: { total: number; lines: { ways?: number }[] } }
    expect(plain.extras.total).toBe(2500); expect(plain.extras.lines[0].ways).toBeUndefined()
  })
  it('refuses a number of ways other than one or two', () => {
    expect(priceExtras(mk({ perWay: true }), [{ ...pick(), ways: 3 as 1 }], ctx)).toMatchObject({ ok: false })
  })
})

describe('options that take only some group sizes', () => {
  const adult = { id: 'adult', label: 'Adults', from: 18, to: null, price: 1000 }, kid = { id: 'kid', label: 'Kids', from: 0, to: 17, price: 500 }
  const base = { id: 'tour', name: 'Island tour', note: '', price: 0, leg: 'arrival' as const, ages: [adult, kid], basis: 'age' as const, unitLabel: '', maxQty: 1, includes: [] }
  const mk = (o: object): Catalog => ({ services: [{ ...cat.services[1], options: [{ ...base, ...o }] }] })
  const pick = (a: number, k = 0) => ({ serviceId: 'act', optionId: 'tour', date: '2027-01-11', counts: { adult: a, kid: k } })
  const at = (c: Catalog, pax: number, a: number, k = 0) => priceExtras(c, [pick(a, k)], { ...ctx, pax })
  it('takes any group when there is no limit', () => { expect(at(mk({}), 9, 9).ok).toBe(true) })
  it('refuses a group smaller than the fewest or bigger than the most, for an option priced by age', () => {
    const c = mk({ minPax: 2, maxPax: 4 })
    expect(at(c, 1, 1)).toMatchObject({ ok: false, reason: 'qty' }); expect(at(c, 5, 5)).toMatchObject({ ok: false, reason: 'qty' })
    const r = at(c, 3, 2, 1); expect(r.ok && r.extras.total).toBe(2500)
  })
  it('applies to a whole-group price and to a per-person price too, and names the limit', () => {
    const flat = mk({ basis: 'flat', price: 3000, caps: [{ upTo: 10, price: 3000 }], maxPax: 10 })
    expect(priceExtras(flat, [{ serviceId: 'act', optionId: 'tour', date: '2027-01-11' }], { ...ctx, pax: 11 })).toMatchObject({ ok: false, detail: expect.stringContaining('up to 10 people') })
    expect(priceExtras(flat, [{ serviceId: 'act', optionId: 'tour', date: '2027-01-11' }], { ...ctx, pax: 10 }).ok).toBe(true)
    const person = mk({ basis: 'person', price: 800, minPax: 2 })
    expect(priceExtras(person, [{ serviceId: 'act', optionId: 'tour', date: '2027-01-11' }], { ...ctx, pax: 1 })).toMatchObject({ ok: false })
    expect(priceExtras(person, [{ serviceId: 'act', optionId: 'tour', date: '2027-01-11' }], { ...ctx, pax: 2 }).ok).toBe(true)
  })
  it('works for a transfer option priced by age with group-size rows', () => {
    const c: Catalog = { services: [{ ...cat.services[0], options: [{ ...base, id: 'tr', leg: 'arrival' as const, maxPax: 8, sizes: [{ from: 1, to: 4, prices: { adult: 800, kid: 400 } }, { from: 5, to: null, prices: { adult: 700, kid: 350 } }] }] }] }
    const go = (a: number, k: number) => priceExtras(c, [{ serviceId: 'transfer', optionId: 'tr', date: '2027-01-10', airport: 'Caticlan Airport', counts: { adult: a, kid: k } }], { ...ctx, pax: a + k })
    const r = go(2, 1); expect(r.ok && r.extras.total).toBe(2000)
    const big = go(5, 1); expect(big.ok && big.extras.total).toBe(3850)
    expect(go(8, 1)).toMatchObject({ ok: false })
  })
})

describe('what an old unsaved draft may carry', () => {
  it('keeps only the fields the server accepts, and drops empty ones', () => {
    const o = onlyFields({ id: 'a', name: 'A', upGroup: 'Boat', perWay: true, wayDefault: undefined, minPax: 2 }, OPTION_FIELDS)
    expect(o).toEqual({ id: 'a', name: 'A', perWay: true, minPax: 2 })
    expect(Object.keys(onlyFields({ id: 's', stale: 1, options: [] }, SERVICE_FIELDS)).sort()).toEqual(['id', 'options'])
  })
})

describe('one rate per head by group size, with free and not-counted ages', () => {
  const adult = { id: 'adult', label: 'Adults', from: 13, to: null, price: 0 }
  const kid = { id: 'kid', label: 'Kids 4 to 12', from: 4, to: 12, price: 0 }
  const tot = { id: 'tot', label: 'Under 4', from: 0, to: 3, price: 0, rule: 'free' as const }
  const crew = { id: 'crew', label: 'Guide', from: 99, to: null, price: 0, rule: 'ignored' as const }
  const rates = [{ from: 1, to: 1, price: 4500 }, { from: 2, to: 2, price: 2250 }, { from: 3, to: 3, price: 1750 }, { from: 4, to: 4, price: 1400 }, { from: 5, to: 6, price: 1200 }]
  const c: Catalog = { services: [{ ...cat.services[1], options: [{ id: 'tour', name: 'Island hopping', note: '', price: 0, leg: 'arrival' as const, ages: [adult, kid, tot, { ...crew, from: 100 }], basis: 'age' as const, unitLabel: '', maxQty: 1, includes: [], headRates: rates, maxPax: 7 }] }] }
  const go = (counts: Record<string, number>) => { const n = Object.values(counts).reduce((a, b) => a + b, 0); return priceExtras(c, [{ serviceId: 'act', optionId: 'tour', date: '2027-01-11', counts }], { ...ctx, pax: n }) }
  const total = (counts: Record<string, number>) => { const r = go(counts); return r.ok ? r.extras.total : -1 }
  it('charges every person the rate for the size of the group', () => {
    expect(total({ adult: 6 })).toBe(7200); expect(total({ adult: 4 })).toBe(5600); expect(total({ adult: 1 })).toBe(4500); expect(total({ adult: 2 })).toBe(4500)
  })
  it('charges kids the same rate as adults when they pay (no price by age)', () => { expect(total({ adult: 2, kid: 2 })).toBe(5600) })
  it('lets a free age join without paying, but they still count in the size of the group', () => { expect(total({ adult: 3, tot: 1 })).toBe(4200) })
  it('keeps an age that is not counted out of the size of the group', () => { expect(total({ adult: 4, crew: 1 })).toBe(5600); expect(total({ adult: 5 })).toBe(6000) })
  it('refuses a group bigger than the most people', () => { expect(go({ adult: 8 })).toMatchObject({ ok: false }) })
  it('a transfer starts at the round trip for one adult, not at a child fare or a one-way', () => {
    const band = (price: number) => [{ id: 'adults', label: 'Adults', from: 6, to: null, price }, { id: 'kids', label: 'Kids', from: 4, to: 5, price: 200 }]
    const opt = (id: string, leg: 'arrival' | 'both', price: number, extra: object = {}) => ({ id, name: id, note: '', price: 0, basis: 'age' as const, leg, ages: band(price), unitLabel: '', maxQty: 1, includes: [], ...extra })
    const sv = { kind: 'transfer' as const, options: [opt('in', 'arrival', 400), opt('rt', 'both', 700)] }
    expect(fromPrice(sv)).toBe(700)
    expect(fromPrice({ kind: 'transfer', options: [opt('in', 'arrival', 400), opt('rt', 'both', 900, { sizes: [{ from: 1, to: 3, prices: { adults: 900, kids: 300 } }, { from: 4, to: null, prices: { adults: 650, kids: 200 } }] })] })).toBe(650)
    expect(fromPrice({ kind: 'transfer', options: [opt('in', 'arrival', 400)] })).toBe(200)   // no round trip: the old rule
    expect(fromPrice({ options: [opt('in', 'arrival', 400), opt('rt', 'both', 700)] })).toBe(200)   // other kinds are unchanged
  })
  it('shows the lowest rate as the "from" price', () => { expect(fromPrice(c.services[0])).toBe(1200) })
})

describe('age group names for guests', () => {
  it('adds the ages unless the name already has them', () => {
    expect(bandLabel({ id: 'a', label: 'Adults', from: 5, to: null, price: 0 })).toBe('Adults (5 and up)')
    expect(bandLabel({ id: 'k', label: 'Kids (4-5 years old)', from: 0, to: 4, price: 0 })).toBe('Kids (4-5 years old)')
  })
})

describe('knowing who is in the group from the search', () => {
  const infant = { id: 'infant', label: 'Infant', from: 0, to: 1, price: 0, rule: 'free' as const }
  const everyone = { id: 'everyone', label: 'Everyone', from: 2, to: null, price: 0 }
  it('puts adults and kids in the age group their age belongs to', () => {
    expect(suggestedCounts([infant, everyone], 2, [1, 7])).toEqual({ infant: 1, everyone: 3 })
  })
  it('sends an age no group covers to the nearest group that pays, never to a free one', () => {
    const kids = { id: 'kids', label: 'Kids', from: 2, to: 12, price: 0 }
    expect(suggestedCounts([infant, kids], 2, [])).toEqual({ infant: 0, kids: 2 })
  })
  it('does not offer a rate-per-head option that charges nobody', () => {
    const c: Catalog = { services: [{ ...cat.services[1], options: [{ id: 'x', name: 'X', note: '', price: 0, leg: 'arrival' as const, ages: [infant], basis: 'age' as const, unitLabel: '', maxQty: 1, includes: [], headRates: [{ from: 1, to: null, price: 1200 }] }] }] }
    expect(guestCatalog(c).services).toHaveLength(0)
    const ok: Catalog = { services: [{ ...c.services[0], options: [{ ...c.services[0].options[0], ages: [infant, everyone] }] }] }
    expect(guestCatalog(ok).services).toHaveLength(1)
  })
})
