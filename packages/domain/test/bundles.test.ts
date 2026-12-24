import { describe, expect, it } from 'vitest'
import { applyBundle, BundleOffering, cheapestChoices, dn, guestBundles, offerText, packageGrid, packageNights, percentOf, type Bundle, type BundleCheck } from '../src/bundles'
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
    expect(r).toEqual({ ok: true, worth, discount: Math.round(worth / 10), full: Math.round(worth / 10), percent: 10 })
  })
  it('save and total: a fixed saving, or one package price (never below zero, never more than the worth)', () => {
    const c = ctx(), worth = 9000 + c.lines.reduce((n, l) => n + l.amount, 0)
    expect(new BundleOffering({ ...base, offer: { kind: 'save', value: 1200 } }).evaluate(c)).toMatchObject({ discount: 1200 })
    expect(new BundleOffering({ ...base, offer: { kind: 'save', value: 99999999 } }).evaluate(c)).toMatchObject({ discount: worth })
    expect(new BundleOffering({ ...base, offer: { kind: 'total', value: worth - 700 } }).evaluate(c)).toMatchObject({ discount: 700 })
    expect(new BundleOffering({ ...base, offer: { kind: 'total', value: worth + 500 } }).evaluate(c)).toMatchObject({ discount: 0 })
  })
  it('per person: an amount off for every guest, on the room and on each service, with or without an overall saving', () => {
    const c = ctx({ pax: 3 }), worth = 9000 + c.lines.reduce((n, l) => n + l.amount, 0)
    const items = base.items.map((i) => (i.type === 'room' ? { ...i, perHead: 200 } : i.type === 'service' && i.serviceId === 'tour' ? { ...i, perHead: 100 } : i))
    const only = new BundleOffering({ ...base, items, offer: { kind: 'none', value: 0 } }).evaluate(c)
    expect(only).toMatchObject({ ok: true, discount: (200 + 100) * 3, full: 900, worth, percent: percentOf(900, worth) })
    const both = new BundleOffering({ ...base, items, offer: { kind: 'save', value: 500 } }).evaluate(c)
    expect(both).toMatchObject({ discount: 1400 })
    // never more than the package is worth
    expect(new BundleOffering({ ...base, items: items.map((i) => ({ ...i, perHead: 99_999 })), offer: { kind: 'none', value: 0 } }).evaluate(c)).toMatchObject({ discount: worth, percent: 100 })
  })
  it('says the percent saved in whole numbers, at least 1 for any saving', () => {
    expect(percentOf(0, 1000)).toBe(0); expect(percentOf(1, 100000)).toBe(1); expect(percentOf(250, 1000)).toBe(25); expect(percentOf(333, 1000)).toBe(33)
  })
  it('a package card says what it saves, overall and per person', () => {
    const items = base.items.map((i, k) => (k === 1 ? { ...i, perHead: 150 } : k === 2 ? { ...i, perHead: 50 } : i))
    expect(offerText({ ...base, items })).toBe('Save 10% + Save 200 per person')
    expect(offerText({ ...base, items, offer: { kind: 'none', value: 0 } })).toBe('Save 200 per person')
    expect(offerText(base)).toBe('Save 10%')
  })
  it('applyBundle reports the saving and its percent, and the saving line is taken off the total', () => {
    const c = ctx({ pax: 2 }), items = base.items.map((i, k) => (k === 1 ? { ...i, perHead: 100 } : i))
    const r = applyBundle([{ ...base, items, offer: { kind: 'none', value: 0 } }], 'honey', c, { lines: c.lines, total: c.lines.reduce((n, l) => n + l.amount, 0) })
    expect(r.ok).toBe(true); if (r.ok) { expect(r.discount).toBe(200); expect(r.percent).toBe(percentOf(200, r.worth)); expect(r.extras.adjustments?.[0]).toMatchObject({ amount: -200 }) }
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

describe('the package value table', () => {
  const rooms = [{ id: 'twin', guests: 2 }, { id: 'solo', guests: 1 }, { id: 'big', guests: 2 }]
  const price = (id: string, a: string, b: string, g: number) => (id === 'big' ? null : (Date.parse(b) - Date.parse(a)) / 86_400_000 * 1000 * g)
  it('lists each room for each night count, at the room\'s fewest guests, with the services and the saving', () => {
    const b: Bundle = { ...base, offer: { kind: 'none', value: 0 }, items: base.items.map((i) => (i.type === 'service' && i.serviceId === 'tour' ? { ...i, perHead: 100 } : i)) }
    const g = packageGrid(b, cat, rooms, '2027-02-10', price)
    expect(g.nights).toEqual([3, 4, 5]); expect(g.rooms.map((r) => r.id)).toEqual(['twin', 'solo', 'big'])
    const solo3 = g.cells.find((c) => c.roomId === 'solo' && c.nights === 3)!, twin3 = g.cells.find((c) => c.roomId === 'twin' && c.nights === 3)!
    expect(solo3.guests).toBe(1); expect(twin3.guests).toBe(2)
    expect(solo3.saving).toBe(100); expect(twin3.saving).toBe(200)
    expect(twin3.total).toBe(twin3.worth - 200); expect(twin3.perPerson).toBe(Math.round(twin3.total / 2)); expect(twin3.percent).toBe(percentOf(200, twin3.worth))
    expect(g.cells.some((c) => c.roomId === 'big')).toBe(false) // cannot be booked: left out
  })
  it('only lists the rooms the package allows, and nothing for a package without a stay', () => {
    const only: Bundle = { ...base, items: base.items.map((i) => (i.type === 'room' ? { ...i, roomIds: ['solo'] } : i)) }
    expect(new Set(packageGrid(only, cat, rooms, '2027-02-10', price).cells.map((c) => c.roomId))).toEqual(new Set(['solo']))
    expect(packageGrid({ ...base, items: base.items.filter((i) => i.type !== 'room') }, cat, rooms, '2027-02-10', price).cells).toEqual([])
  })
})

describe('stay lengths in days and nights', () => {
  it('writes a stay as 3D2N, and lists every length from the shortest to the longest', () => {
    expect(dn(1)).toBe('2D1N'); expect(dn(2)).toBe('3D2N'); expect(dn(7)).toBe('8D7N')
    const b: Bundle = { ...base, items: base.items.map((i) => (i.type === 'room' ? { ...i, minNights: 1, maxNights: 7 } : i)) }
    expect(packageNights(b).map(dn)).toEqual(['2D1N', '3D2N', '4D3N', '5D4N', '6D5N', '7D6N', '8D7N'])
    expect(new BundleOffering(b).describe(cat)[0]).toBe('2D1N to 8D7N stay in a room')
    expect(new BundleOffering({ ...b, items: b.items.map((i) => (i.type === 'room' ? { ...i, maxNights: 0, minNights: 2 } : i)) }).describe(cat)[0]).toBe('3D2N or longer stay in a room')
  })
})

describe('choose one in a package', () => {
  const cat2: Catalog = { services: [...cat.services, {
    id: 'atv', kind: 'activity', name: 'ATV', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [],
    options: [{ id: 'ride', name: 'Mainland ride', note: '', price: 1500, basis: 'person', leg: 'arrival', ages: [], unitLabel: '', maxQty: 1, includes: [] }],
  }] }
  const choose = (over: Partial<Extract<Bundle['items'][number], { type: 'choice' }>> = {}): Bundle => ({
    ...base, offer: { kind: 'none', value: 0 }, items: [base.items[0], base.items[2], { type: 'choice', id: 'act', label: 'Choose 1 free activity', options: [{ serviceId: 'tour', optionId: 'full' }, { serviceId: 'atv', optionId: 'ride' }], free: true, ...over }],
  })
  const check = (b: Bundle, pick: string | null, pax = 2): BundleCheck => {
    const base0: BundleCheck = { checkIn: '2027-02-10', checkOut: '2027-02-13', nights: 3, rooms: [{ roomId: 'twin' }], roomTotal: 9000, promoDiscount: 0, adults: pax, kidAges: [], pax, catalog: cat2, lines: [] as BundleCheck['lines'], choices: pick ? { act: pick } : {} } as BundleCheck
    const picks = new BundleOffering(b).picks(base0), r = priceExtras(cat2, picks, { pax, checkIn: base0.checkIn, checkOut: base0.checkOut })
    if (!r.ok) throw new Error(r.reason); return { ...base0, lines: r.extras.lines }
  }
  it('adds only the activity the guest chose, and says what to choose until they do', () => {
    const b = choose()
    expect(new BundleOffering(b).picks(check(b, 'atv/ride')).map((p) => p.serviceId).sort()).toEqual(['atv', 'transfer'])
    const none = new BundleOffering(b).evaluate(check(b, null)); expect(none.ok).toBe(false); if (!none.ok) expect(none.missing).toEqual(['Choose: Choose 1 free activity'])
  })
  it('the chosen activity is part of the package price, and free takes its whole price off', () => {
    const b = choose(), t1 = check(b, 'tour/full'), a1 = new BundleOffering(b).evaluate(t1), t2 = check(b, 'atv/ride'), a2 = new BundleOffering(b).evaluate(t2)
    expect(a1).toMatchObject({ ok: true, discount: 800 * 2 }); expect(a2).toMatchObject({ ok: true, discount: 1500 * 2 })
    if (a1.ok && a2.ok) { expect(a2.worth - a1.worth).toBe(1500 * 2 - 800 * 2); expect(a1.worth - a1.discount).toBe(a2.worth - a2.discount) } // free: the guest pays the same whichever they choose
  })
  it('a choice that is not free only takes off its per-person amount, and costs what it costs', () => {
    const b = choose({ free: false, perHead: 100 }), a = new BundleOffering(b).evaluate(check(b, 'atv/ride'))
    expect(a).toMatchObject({ ok: true, discount: 200 }); if (a.ok) expect(a.worth - a.discount).toBeGreaterThan(1500 * 2)
  })
  it('a choice is available while at least one of its options is, and a package card lists the options', () => {
    const b = choose(), off = new BundleOffering(b)
    expect(off.describe(cat2)[2]).toBe('Choose 1 free activity: Island hopping: Full day · ATV: Mainland ride')
    expect(off.available({ services: cat2.services.map((s) => (s.id === 'atv' ? { ...s, visible: false } : s)) })).toBe(true)
    expect(off.available({ services: cat2.services.filter((s) => s.id !== 'atv' && s.id !== 'tour') })).toBe(false)
  })
  it('the cheapest option sets the "from" value of the table', () => {
    const b = choose(), g = packageGrid(b, cat2, [{ id: 'twin', guests: 2 }], '2027-02-10', () => 9000)
    expect(g.cells[0].from).toBe(true)
    // free: whichever is chosen the guest pays the same, so the cheapest by price paid is a tie broken by the lower price
    expect(cheapestChoices(b, check(b, null))).toEqual({ act: 'tour/full' })
  })
})

describe('a group in a package', () => {
  it('can take several rooms, all inside the package\'s rooms, unless the package is for one room', () => {
    const two = { rooms: [{ roomId: 'twin' }, { roomId: 'family' }] }
    expect(new BundleOffering(base).evaluate(ctx(two)).ok).toBe(true)
    const only = new BundleOffering({ ...base, items: base.items.map((i) => (i.type === 'room' ? { ...i, roomIds: ['twin'] } : i)) }).evaluate(ctx(two))
    expect(only.ok).toBe(false); if (!only.ok) expect(only.missing).toEqual(['Pick only the rooms in this package'])
    const single = new BundleOffering({ ...base, items: base.items.map((i) => (i.type === 'room' ? { ...i, singleRoom: true } : i)) })
    expect(single.evaluate(ctx(two))).toMatchObject({ ok: false, missing: ['This package is for one room'] }); expect(single.evaluate(ctx()).ok).toBe(true)
  })
  it('an identical room counts as the room the package lists', () => {
    const only = new BundleOffering({ ...base, items: base.items.map((i) => (i.type === 'room' ? { ...i, roomIds: ['twin'] } : i)) })
    const three = { rooms: [{ roomId: 'twin' }, { roomId: 'twin-b' }, { roomId: 'twin-c' }] }
    expect(only.evaluate(ctx(three)).ok).toBe(false)
    expect(only.evaluate({ ...ctx(three), lead: (id: string) => (id.startsWith('twin') ? 'twin' : id) }).ok).toBe(true)
  })
  it('the saving per person counts every guest in every room', () => {
    const b: Bundle = { ...base, offer: { kind: 'none', value: 0 }, items: base.items.map((i) => (i.type === 'room' ? { ...i, perHead: 100 } : i)) }
    expect(new BundleOffering(b).evaluate(ctx({ rooms: [{ roomId: 'twin' }, { roomId: 'family' }], pax: 6, adults: 6 }))).toMatchObject({ ok: true, discount: 600 })
  })
})
