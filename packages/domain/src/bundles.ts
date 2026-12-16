/** Packages: a stay plus services sold together at a saving (a room, a transfer and an activity, for example).
 *  A package is a list of items and an offer. Each kind of item is one class. To add a new kind of item (a meal plan, a spa, a late checkout):
 *  write a class that extends BundleItem, add it to ITEM_TYPES below, and give the admin editor a form for its fields. Pricing needs no change.
 *  Everything here is pure: the page and the server both call it, so the price a guest sees is the price the server charges. */
import { addDays, toDay } from './dates'
import { suggestedCounts } from './pricebasis'
import { priceExtras, suggestedQty, type Catalog, type ExtraAdjustment, type ExtraLine, type ExtraPick, type ExtrasQuote } from './services'

export const BUNDLE_LIMITS = { bundles: 20, items: 12, name: 60, tagline: 100, description: 500, nights: 60, value: 1_000_000, id: 60 } as const

/** percent: this % off everything in the package. save: this many pesos off. total: the package costs this much in all.
 *  none: no overall saving (the saving then comes only from the per-person amounts on the items). */
export type OfferKind = 'percent' | 'save' | 'total' | 'none'
export interface BundleOffer { kind: OfferKind; value: number }
/** What is saved for one item. `type` says which class reads it. */
export type BundleItemSpec = RoomItemSpec | ServiceItemSpec
/** `perHead`: pesos taken off for every guest because this item is in the package (optional, 0 = none). */
export interface RoomItemSpec { type: 'room'; minNights: number; maxNights: number; roomIds: string[]; perHead?: number }
export interface ServiceItemSpec { type: 'service'; serviceId: string; optionId: string; perHead?: number }
export interface Bundle {
  id: string; name: string; tagline: string; description: string; photo: string; visible: boolean
  items: BundleItemSpec[]; offer: BundleOffer
  /** false: a promo and a package never add up; the guest gets whichever saves more. */
  stackable: boolean
}

/** A stay in the travel-trade way: 3 days and 2 nights is "3D2N". */
export const dn = (nights: number): string => `${nights + 1}D${nights}N`

/** What a package needs to know about the booking. */
export interface BundleCheck {
  checkIn: string; checkOut: string; nights: number
  /** The rooms picked, and the room price after any promo. */
  rooms: { roomId: string }[]; roomTotal: number
  /** What a promo already took off the rooms. */
  promoDiscount: number
  /** The extra services priced so far. */
  lines: ExtraLine[]
  adults: number; kidAges: number[]; pax: number
  catalog: Catalog
}

export abstract class BundleItem<S extends BundleItemSpec = BundleItemSpec> {
  constructor(readonly spec: S) {}
  /** Plain words for the guest: "3 to 5 nights", "Island hopping: Full day". */
  abstract describe(cat: Catalog): string
  /** Why this booking does not fit the item, or null when it does. */
  abstract problem(c: BundleCheck): string | null
  /** What the item is worth at normal prices (what the offer is worked out on). */
  abstract worth(c: BundleCheck): number
  /** The extra service picks this item adds to the booking, with answers filled in as far as they can be. */
  picks(_c: BundleCheck): ExtraPick[] { return [] }
  /** True when the item still exists (a service can be hidden or removed later). */
  available(_cat: Catalog): boolean { return true }
  /** Pesos off for each guest because of this item. */
  get perHead(): number { return this.spec.perHead ?? 0 }
}

class RoomItem extends BundleItem<RoomItemSpec> {
  describe() {
    const { minNights: lo, maxNights: hi } = this.spec
    return lo === hi && lo > 0 ? `${dn(lo)} stay in a room` : hi > 0 ? `${dn(lo)} to ${dn(hi)} stay in a room` : lo > 1 ? `${dn(lo)} or longer stay in a room` : 'Your stay'
  }
  problem(c: BundleCheck) {
    const { minNights: lo, maxNights: hi, roomIds } = this.spec
    if (!c.rooms.length) return 'Choose a room for this package'
    if (c.nights < lo || (hi > 0 && c.nights > hi)) return lo === hi ? `Stay exactly ${lo} night${lo === 1 ? '' : 's'}` : hi > 0 ? `Stay ${lo} to ${hi} nights` : `Stay at least ${lo} nights`
    if (roomIds.length && !c.rooms.some((r) => roomIds.includes(r.roomId))) return 'Pick one of the rooms in this package'
    return null
  }
  worth(c: BundleCheck) { return c.roomTotal }
}

class ServiceItem extends BundleItem<ServiceItemSpec> {
  private find(cat: Catalog) { const s = cat.services.find((x) => x.id === this.spec.serviceId); return s ? { s, o: s.options.find((x) => x.id === this.spec.optionId) } : null }
  describe(cat: Catalog) { const f = this.find(cat); return f?.o ? `${f.s.name}: ${f.o.name}` : 'A service that is no longer offered' }
  available(cat: Catalog) { const f = this.find(cat); return !!f?.o && f.s.visible }
  problem(c: BundleCheck) { return this.lines(c).length ? null : `${this.describe(c.catalog)} is part of this package` }
  private lines(c: BundleCheck) { return c.lines.filter((l) => l.serviceId === this.spec.serviceId && l.optionId === this.spec.optionId) }
  worth(c: BundleCheck) { return this.lines(c).reduce((n, l) => n + l.amount, 0) }
  picks(c: BundleCheck): ExtraPick[] {
    const f = this.find(c.catalog); if (!f?.o) return []
    const { s, o } = f, p: ExtraPick = { serviceId: s.id, optionId: o.id }
    if (s.askDate) p.date = c.checkIn
    if (s.kind === 'transfer') {
      if (s.airports.length) p.airport = s.airports[0]
      if (o.leg === 'both') { p.date2 = c.checkOut; if (s.airports.length) p.airport2 = s.airports[0] }
      if (o.leg === 'departure') p.date = c.checkOut
    }
    if (o.basis === 'unit') p.qty = suggestedQty(o, c.pax)
    if (o.basis === 'age') p.counts = suggestedCounts(o.ages, c.adults, c.kidAges)
    return [p]
  }
}

/** Every kind of item, by name. */
const ITEM_TYPES: Record<BundleItemSpec['type'], (spec: never) => BundleItem> = {
  room: (spec) => new RoomItem(spec),
  service: (spec) => new ServiceItem(spec),
}
export const itemOf = (spec: BundleItemSpec): BundleItem => ITEM_TYPES[spec.type](spec as never)

/** `discount` is what the package takes off now; `full` is what it offers before a promo that already saved something. */
export type BundleResult = { ok: true; discount: number; full: number; worth: number; percent: number } | { ok: false; missing: string[] }

/** One package: can this booking have it, and how much does it take off? */
export class BundleOffering {
  readonly items: BundleItem[]
  constructor(readonly bundle: Bundle) { this.items = bundle.items.map(itemOf) }
  /** What guests see listed under the package. */
  describe(cat: Catalog): string[] { return this.items.map((i) => i.describe(cat)) }
  /** Guests see a package only while everything in it still exists. */
  available(cat: Catalog): boolean { return this.bundle.visible && this.items.length > 0 && this.items.every((i) => i.available(cat)) }
  /** Pesos off per guest, all items together. */
  perHead(): number { return this.items.reduce((n, i) => n + i.perHead, 0) }
  /** The service picks the package adds to a booking. */
  picks(c: BundleCheck): ExtraPick[] { return this.items.flatMap((i) => i.picks(c)) }
  evaluate(c: BundleCheck): BundleResult {
    const missing = this.items.map((i) => i.problem(c)).filter((x): x is string => !!x)
    if (missing.length) return { ok: false, missing }
    const worth = this.items.reduce((n, i) => n + i.worth(c), 0), { kind, value } = this.bundle.offer
    const overall = kind === 'percent' ? worth * value / 100 : kind === 'save' ? value : kind === 'total' ? worth - value : 0
    const full = Math.max(0, Math.min(worth, Math.round(overall + this.perHead() * c.pax)))
    const discount = this.bundle.stackable ? full : Math.max(0, full - c.promoDiscount)
    return { ok: true, full, discount, worth, percent: percentOf(discount, worth) }
  }
}

/** How much of the package's normal price a saving is, in whole percent (a saving of at least 1 peso never shows as 0%). */
export const percentOf = (saving: number, worth: number): number => (saving <= 0 || worth <= 0 ? 0 : Math.max(1, Math.round((saving * 100) / worth)))
export const readBundles = (v: unknown): Bundle[] => (Array.isArray(v) ? (v as Bundle[]) : [])
export const guestBundles = (bundles: Bundle[], cat: Catalog): Bundle[] => bundles.filter((b) => new BundleOffering(b).available(cat))
/** The parts of a package's saving, for a card to word in the guest's language: the overall offer, then the per-person amount. */
export function offerParts(b: Pick<Bundle, 'offer' | 'items'>): { kind: 'percent' | 'save' | 'total' | 'perHead'; value: number }[] {
  const o = b.offer, per = b.items.reduce((n, i) => n + (i.perHead ?? 0), 0)
  return [...(o.kind === 'none' ? [] : [{ kind: o.kind, value: o.value }]), ...(per > 0 ? [{ kind: 'perHead' as const, value: per }] : [])]
}
/** What a package card says it saves: the overall offer and the per-person amount ("Save 15%", "Save 1,200", "Save 300 per person", "Package price 4,999"). */
export function offerText(b: Pick<Bundle, 'offer' | 'items'>, fmt: (n: number) => string = (n) => n.toLocaleString('en-US')): string {
  const o = b.offer, per = b.items.reduce((n, i) => n + (i.perHead ?? 0), 0)
  const main = o.kind === 'percent' ? `Save ${o.value}%` : o.kind === 'save' ? `Save ${fmt(o.value)}` : o.kind === 'total' ? `Package price ${fmt(o.value)}` : ''
  const head = per > 0 ? `Save ${fmt(per)} per person` : ''
  return [main, head].filter(Boolean).join(' + ')
}

export type BundleApplied = { ok: true; extras: ExtrasQuote; discount: number; full: number; worth: number; percent: number } | { ok: false; missing: string[] } | { ok: false; reason: 'unknown-bundle' }
/** Put a package on a priced booking: the extras with a "package saving" line taken off (the total already includes it). */
export function applyBundle(bundles: Bundle[], bundleId: string, c: BundleCheck, extras: ExtrasQuote | undefined): BundleApplied {
  const b = bundles.find((x) => x.id === bundleId), off = b && new BundleOffering(b)
  if (!b || !off || !off.available(c.catalog)) return { ok: false, reason: 'unknown-bundle' }
  const r = off.evaluate(c); if (!r.ok) return r
  const lines = extras?.lines ?? [], adjustments: ExtraAdjustment[] = [...(extras?.adjustments ?? [])]
  if (r.discount > 0) adjustments.push({ id: `bundle:${b.id}`, label: `Package saving: ${b.name}`, amount: -r.discount })
  return { ok: true, discount: r.discount, full: r.full, worth: r.worth, percent: r.percent, extras: { lines, ...(adjustments.length ? { adjustments } : {}), total: lines.reduce((n, l) => n + l.amount, 0) + adjustments.reduce((n, a) => n + a.amount, 0) } }
}
export const nightsOf = (checkIn: string, checkOut: string) => toDay(checkOut) - toDay(checkIn)

// ---------- the package value table ----------
/** One cell of a package's value table: a room for a number of nights, at the room's fewest guests, with the package's services. */
export interface PackageCell { roomId: string; nights: number; guests: number; worth: number; saving: number; percent: number; total: number; perPerson: number }
export interface PackageRoomInfo { id: string; /** the fewest guests the room is priced for */ guests: number }
/** How many rows the table lists: the package's own range of nights, at most this many. */
export const GRID_ROWS = 10

/** The nights a package covers, for the rows of its table (a package with no upper limit lists its shortest stay and the next few). */
export function packageNights(b: Bundle): number[] {
  const room = b.items.find((i): i is RoomItemSpec => i.type === 'room'); if (!room) return []
  const hi = room.maxNights > 0 ? room.maxNights : room.minNights + GRID_ROWS - 1
  return Array.from({ length: Math.min(GRID_ROWS, hi - room.minNights + 1) }, (_, k) => room.minNights + k)
}

/** The value of a package, room by room and night by night: the room at its fewest guests plus the package's services for those guests, less the saving.
 *  `roomPrice` prices one room for a stay (null when it cannot be booked: a minimum stay, no rate). A cell is left out when anything in the package does not fit. */
export function packageGrid(b: Bundle, cat: Catalog, rooms: PackageRoomInfo[], checkIn: string, roomPrice: (roomId: string, checkIn: string, checkOut: string, guests: number) => number | null): { nights: number[]; rooms: PackageRoomInfo[]; cells: PackageCell[] } {
  const off = new BundleOffering(b), stay = b.items.find((i): i is RoomItemSpec => i.type === 'room')
  const eligible = stay ? rooms.filter((r) => !stay.roomIds.length || stay.roomIds.includes(r.id)) : []
  const cells: PackageCell[] = []
  for (const nights of packageNights(b)) for (const r of eligible) {
    const checkOut = addDays(checkIn, nights), roomTotal = roomPrice(r.id, checkIn, checkOut, r.guests); if (roomTotal == null) continue
    const base = { checkIn, checkOut, nights, rooms: [{ roomId: r.id }], roomTotal, promoDiscount: 0, lines: [] as ExtraLine[], adults: r.guests, kidAges: [] as number[], pax: r.guests, catalog: cat }
    const priced = priceExtras(cat, off.picks(base), { pax: r.guests, checkIn, checkOut }); if (!priced.ok) continue
    const res = off.evaluate({ ...base, lines: priced.extras.lines }); if (!res.ok) continue
    cells.push({ roomId: r.id, nights, guests: r.guests, worth: res.worth, saving: res.discount, percent: res.percent, total: res.worth - res.discount, perPerson: Math.round((res.worth - res.discount) / r.guests) })
  }
  return { nights: packageNights(b), rooms: eligible, cells }
}
