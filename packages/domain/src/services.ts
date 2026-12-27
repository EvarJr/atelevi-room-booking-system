/** Extra services a guest can add on the review page (transfers, activities, ...). A super admin edits the catalog in Content;
 *  nothing here is code. Prices are fixed. Staff confirm availability in the chat, so nothing here checks capacity. */
import { toDay } from './dates'
import { SERVICE_LIMITS } from './servicelimits'
import { isFailure, serviceType } from './servicetypes'
import { basisOf, capParts, flatPrice, howPieces, optionTotal, partsText, paxFits, paxLimitText, pricedBands, type CapPart } from './pricebasis'
export * from './pricebasis'

/** person: price x number of guests. unit: price x a number the guest picks (vans, boats, trips). flat: one price for the whole group. */
export type PriceBasis = 'person' | 'age' | 'unit' | 'flat'
/** One age group with its own price, for an option priced "by age". `to` empty means no upper limit. Ages are in whole years. */
/** `rule` is for options charged a per-head rate by group size: no rule = pays the rate; 'free' = joins free but still counts in the group's size; 'ignored' = joins free and is not counted in the group's size. */
export interface AgeBand { id: string; label: string; from: number; to: number | null; price: number; rule?: 'free' | 'ignored' }
/** The price for each person who pays, when the group is this size (the size counts every person except those 'ignored'). */
export interface HeadRate { from: number; to: number | null; price: number }
/** A different per-head price for bigger or smaller groups, for an option priced by age: `prices` has one price for each age group id. */
/** One price for the whole group, for groups up to this many people. A flat option has several: the group pays the smallest cap that fits it. */
export interface GroupCap { upTo: number; price: number }
export interface SizeTier { from: number; to: number | null; prices: Record<string, number> }
/** Extra charges on transfers: arriving late, and foreign ID holders. */
export interface TransferFees { lateAfter: string; lateFee: number; foreignIdFee: number }
export interface FeeLine { label: string; amount: number }
/** The kinds of service. Adding one: a class in servicetypes.ts, and its name here. */
export const SERVICE_KINDS = ['transfer', 'activity', 'other'] as const
export type ServiceKind = (typeof SERVICE_KINDS)[number]

/** The two guest pages the services are split over: airport and jetty transfers on one, everything else (tours, boats, activities) on the other. */
export type ServiceGroup = 'transfer' | 'activity'
export const groupOf = (kind: ServiceKind): ServiceGroup => (kind === 'transfer' ? 'transfer' : 'activity')
export const GROUP_PATH: Record<ServiceGroup, string> = { transfer: '/transfers', activity: '/activities' }

/** One way to buy a service. `includes` filled in makes it a package (for example three activities for one price). */
/** Transfers only: which trip an option is. 'both' asks for the arrival and the return flight. */
export type TransferLeg = 'arrival' | 'departure' | 'both'
/** Frame shapes the super admin can pick for a service picture: the whole picture as it is, or a fixed shape the picture is cropped to. */
export const PHOTO_RATIOS = ['whole', '2 / 1', '16 / 9', '4 / 3', '1 / 1', '3 / 4'] as const
export type PhotoRatio = (typeof PHOTO_RATIOS)[number]

export interface ServiceOption {
  id: string; name: string; note: string; price: number; basis: PriceBasis
  /** Transfers: arrival, departure or both. Ignored for other kinds. */
  leg: TransferLeg
  /** Used when basis is "age": a price for each age group. */
  ages: AgeBand[]
  /** What one unit is called, when basis is "unit": van, boat, trip. */
  unitLabel: string; maxQty: number; includes: string[]
  /** Priced by age: prices that change with the number of people travelling (the group size). Empty = the same price for any size. */
  sizes?: SizeTier[]
  /** Priced for the whole group (flat): the caps. Empty = one price for any size (options saved before caps existed). */
  caps?: GroupCap[]
  /** Priced for the whole group: what a group bigger than the biggest row pays. "split" (the default): the biggest row for as many people as it covers, then the rest priced by the smaller rows. "last": the biggest row's price for any bigger group too. */
  overflow?: 'split' | 'last'
  /** Priced per unit: how many people one unit holds (a van of 10). 0 or empty = not stated. */
  capacity?: number
  /** Transfers: listed under "Upgrade service" instead of the normal choices. */
  upgrade?: boolean
  /** Priced per head by group size, not by age: each person who pays is charged the rate for the group's size. Ages with a `rule` do not pay. Used with basis 'age'. */
  headRates?: HeadRate[]
  /** The fewest and the most people this option takes (0 or missing = no limit). For options priced per person, by age or for the whole group. */
  minPax?: number
  maxPax?: number
  /** Priced per way (a transfer leg, a boat each direction): the guest chooses one way or both ways and the price is multiplied. Any kind of service can use it. */
  perWay?: boolean
  /** What is chosen to start with when priced per way: both ways (2, the default) or one way (1). */
  wayDefault?: 1 | 2
  // (an upgrade's category is its pick-one group: upgrades under the same heading are choices of each other, one at most; an upgrade with no category stands alone and can be added with any other)
  /** Set by the super admin: the heading this option is listed under for guests (a pick-up point, a type of trip). Empty = no heading. */
  category?: string
}
export interface Service {
  id: string; kind: ServiceKind; name: string; tagline: string; description: string; photo: string; visible: boolean
  /** Which part of the picture stays in view and how close it is zoomed (x and y in percent, z from 0.2 to 3). Unset = centred. */
  photoFocus?: { x: number; y: number; z?: number }
  /** The shape of the picture's frame on the cards. Unset = the whole picture. */
  photoRatio?: PhotoRatio
  /** What the guest is asked to fill in. detailLabel empty = no free-text box. */
  askDate: boolean; askTime: boolean; detailLabel: string
  /** Transfers: the airports and jetties guests pick from. Empty = they type it. */
  airports: string[]
  /** Transfers: late arrival and foreign ID charges. */
  fees?: TransferFees
  options: ServiceOption[]
}
export interface Catalog { services: Service[]; /** Packages: only on what guests get; staff save them on their own page. */ bundles?: import('./bundles').Bundle[] }

export { SERVICE_LIMITS } from './servicelimits'

/** What the guest chose. Only ids and the guest's own answers; names and prices always come from the catalog. */
export interface ExtraPick {
  serviceId: string; optionId: string; qty?: number; date?: string; time?: string; detail?: string
  /** Transfer: the first trip (the arrival, or the departure when that is the only one) and, for a round trip, the return flight. */
  airport?: string; flight?: string; date2?: string; time2?: string; airport2?: string; flight2?: string
  /** Transfer: who is travelling. Activity: `persons` is how many join (price per person uses it). */
  adults?: number; kids45?: number; kids3?: number; foreignIds?: number; persons?: number
  /** Priced by age: how many people in each age group (by group id). */
  counts?: Record<string, number>
  /** Priced per way: one way (1) or both ways (2). Missing = the option's own default. */
  ways?: 1 | 2
}
/** The answers a pick can carry, copied onto the priced line. */
export const PICK_TEXT = ['airport', 'flight', 'time2', 'airport2', 'flight2'] as const
export const PICK_COUNT = ['adults', 'kids45', 'kids3', 'foreignIds', 'persons'] as const

/** What was priced, copied at that moment so changing the catalog later never changes an old inquiry. */
export interface ExtraLine {
  serviceId: string; optionId: string; kind: ServiceKind; service: string; option: string; includes: string[]
  basis: PriceBasis; unitLabel: string; price: number; qty: number; amount: number
  /** Whole-group price: the parts it was made of, as sold (one part for a group that fits a cap). */
  parts?: CapPart[]
  date?: string; time?: string; detail?: string; detailLabel?: string
  leg?: TransferLeg; airport?: string; flight?: string; date2?: string; time2?: string; airport2?: string; flight2?: string
  adults?: number; kids45?: number; kids3?: number; foreignIds?: number; persons?: number
  /** Priced by age: each group as sold, with how many people. */
  groups?: { id: string; label: string; price: number; n: number }[]
  /** Extra charges that were added, as sold (late arrival, foreign ID). Already counted in `amount`. */
  fees?: FeeLine[]
  /** Priced per way: how many ways the guest took. The amount already counts them. */
  ways?: 1 | 2
}
/** A line that is not a service: a package saving (negative). Already counted in the total. */
export interface ExtraAdjustment { id: string; label: string; amount: number }
/** `total` is the lines plus the adjustments, so everything that adds `extras.total` to the room price stays right. */
/** A package said per person: what each adult pays, what each child adds, and the saving. The amounts add up to the grand total, so nothing is hidden in the rounding. */
export interface PackageQuote { id: string; name: string; adults: { count: number; each: number; amount: number }; kids: { age: number; amount: number }[]; saving: number; percent: number }
export interface ExtrasQuote { lines: ExtraLine[]; adjustments?: ExtraAdjustment[]; /** Set when the booking is a package. */ package?: PackageQuote; total: number }
export type ExtrasResult = { ok: true; extras: ExtrasQuote } | { ok: false; reason: 'unknown-service' | 'unknown-option' | 'airport' | 'date-needed' | 'date-outside-stay' | 'time-format' | 'qty' | 'duplicate' | 'too-many'; detail: string }

export const emptyCatalog = (): Catalog => ({ services: [] })
export const isPackage = (o: ServiceOption) => o.includes.length > 0

/** What the catalog looks like to guests: hidden services are removed, and services with nothing to buy are left out. */
/** An option charged a rate per head where no age pays: guests would pay nothing, so it is not offered until the owner fixes it. */
const chargesNobody = (o: ServiceOption) => Boolean(o.headRates?.length) && o.ages.every((a) => a.rule)
export const guestCatalog = (c: Catalog): Catalog => ({ services: c.services.map((s) => ({ ...s, options: s.options.filter((o) => !chargesNobody(o)) })).filter((s) => s.visible && s.options.length > 0) })

/** The default qty for a unit-priced option: one unit per `per` guests, never less than one. */
export const suggestedQty = (o: ServiceOption, pax: number, per = o.capacity || 4) => (o.basis === 'unit' ? Math.max(1, Math.min(o.maxQty, Math.ceil(pax / per))) : 1)

export const sizeText = (t: Pick<SizeTier, 'from' | 'to'>) => (t.to == null ? `${t.from} or more people` : t.from === t.to ? `${t.from} ${t.from === 1 ? 'person' : 'people'}` : `${t.from} to ${t.to} people`)
const clock12 = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}` }
/** The extra charges on a line, as its kind works them out (transfers: late arrival, foreign ID). */
export function transferFees(s: Pick<Service, 'kind' | 'fees'>, o: Pick<ServiceOption, 'leg'>, a: { time?: string; foreignIds?: number }): FeeLine[] {
  return serviceType(s.kind).fees(s as Service, o as ServiceOption, a)
}
export const feesTotal = (l: { fees?: FeeLine[] }) => (l.fees ?? []).reduce((n, f) => n + f.amount, 0)
/** An age group's name for guests: its name, plus its ages unless the name already says them ("Kids (4-5 years old)"). */
export const bandLabel = (b: AgeBand) => (/\d/.test(b.label) ? b.label : `${b.label} (${bandText(b)})`)
export const bandText = (b: AgeBand) => (b.to == null ? `${b.from} and up` : b.from === b.to ? `${b.from}` : `${b.from} to ${b.to}`)

export const capText = (c: GroupCap) => `up to ${c.upTo} ${c.upTo === 1 ? 'person' : 'people'}`
export function priceExtras(catalog: Catalog, picks: ExtraPick[], ctx: { pax: number; checkIn: string; checkOut: string }): ExtrasResult {
  if (picks.length > SERVICE_LIMITS.picks) return { ok: false, reason: 'too-many', detail: String(picks.length) }
  const seen = new Set<string>(), groups = new Set<string>(), lines: ExtraLine[] = []
  const lo = toDay(ctx.checkIn), hi = toDay(ctx.checkOut)
  for (const p of picks) {
    const s = guestCatalog(catalog).services.find((x) => x.id === p.serviceId)
    if (!s) return { ok: false, reason: 'unknown-service', detail: p.serviceId }
    const o = s.options.find((x) => x.id === p.optionId)
    if (!o) return { ok: false, reason: 'unknown-option', detail: `${p.serviceId}/${p.optionId}` }
    const inStay = (d: string | undefined) => { const n = d ? toDay(d) : NaN; return Number.isFinite(n) && n >= lo && n <= hi }
    let date: string | undefined
    if (s.askDate) {
      if (!p.date) return { ok: false, reason: 'date-needed', detail: s.name }
      if (!inStay(p.date)) return { ok: false, reason: 'date-outside-stay', detail: `${s.name} ${p.date}` }
      date = p.date
    }
    const goodTime = (v?: string) => !v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
    let time: string | undefined
    if (s.askTime && p.time) { if (!goodTime(p.time)) return { ok: false, reason: 'time-format', detail: p.time }; time = p.time }
    // what this kind of service asks (a transfer: airport, flight, the return trip, who travels)
    const asked = serviceType(s.kind).collect(s, o, p, { pax: ctx.pax, inStay })
    if (isFailure(asked)) return asked
    const extra: Partial<ExtraLine> = asked
    const key = `${s.id}/${o.id}/${date ?? ''}`
    if (seen.has(key)) return { ok: false, reason: 'duplicate', detail: `${s.name}: ${o.name}` }
    seen.add(key)
    // upgrades in one pick-one group exclude each other
    if (o.upgrade && o.category?.trim()) { const g = `${s.id}/${o.category.trim().toLowerCase()}`; if (groups.has(g)) return { ok: false, reason: 'duplicate', detail: `${s.name}: choose one ${o.category.trim()}` }; groups.add(g) }
    // priced by age: how many people in each group
    let agePeople = 0
    if (o.basis === 'age') {
      const counts = p.counts ?? {}
      for (const [k, n] of Object.entries(counts)) if (!o.ages.some((b) => b.id === k) || !Number.isInteger(n) || n < 0 || n > SERVICE_LIMITS.count) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
      const people = o.ages.reduce((n, b) => n + (counts[b.id] ?? 0), 0), bands = pricedBands(o, people, counts)
      const groups = bands.map((b) => ({ id: b.id, label: b.label, price: b.price, n: counts[b.id] ?? 0 })).filter((g) => g.n > 0)
      if (groups.some((g) => !Number.isInteger(g.n) || g.n > SERVICE_LIMITS.count)) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
      agePeople = groups.reduce((n, g) => n + g.n, 0)
      if (agePeople < 1 || agePeople > ctx.pax) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
      extra.groups = groups
    }
    // price per person counts the people who join (all of the group unless the guest says fewer)
    let persons = ctx.pax
    if (o.basis === 'person' && p.persons != null) { if (!Number.isInteger(p.persons) || p.persons < 1 || p.persons > ctx.pax) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }; persons = p.persons; extra.persons = p.persons }
    // some options only take a certain number of people
    if (o.basis !== 'unit' && !paxFits(o, o.basis === 'age' ? agePeople : o.basis === 'person' ? persons : ctx.pax)) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name} is for ${paxLimitText(o)}` }
    const basis = basisOf(o.basis), qty = basis.quantity({ persons, agePeople, picked: p.qty })
    if (!Number.isInteger(qty) || qty < 1 || (o.basis === 'unit' && qty > o.maxQty)) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
    const parts = o.basis === 'flat' ? capParts(o, ctx.pax) : undefined
    let ways: 1 | 2 = 1
    if (o.perWay) { const w = p.ways ?? o.wayDefault ?? 2; if (w !== 1 && w !== 2) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name} ways` }; ways = w }
    const fees = transferFees(s, o, { time, foreignIds: extra.foreignIds })
    if ((extra.foreignIds ?? 0) > ctx.pax) return { ok: false, reason: 'qty', detail: `${s.name}: foreign ID` }
    const detail = s.detailLabel ? (p.detail ?? '').replace(/\s+/g, ' ').trim().slice(0, SERVICE_LIMITS.detail) || undefined : undefined
    lines.push({ serviceId: s.id, optionId: o.id, kind: s.kind, service: s.name, option: o.name, includes: [...o.includes], basis: o.basis, unitLabel: o.unitLabel, price: basis.unitPrice(o, ctx.pax), ...(parts ? { parts } : {}), qty, amount: basis.amount(o, { pax: ctx.pax, persons, qty, groups: extra.groups }) * ways + feesTotal({ fees }), ...(o.perWay ? { ways } : {}), ...extra, ...(fees.length ? { fees } : {}),
      ...(date ? { date } : {}), ...(time ? { time } : {}), ...(detail ? { detail, detailLabel: s.detailLabel } : {}) })
  }
  return { ok: true, extras: { lines, total: lines.reduce((n, l) => n + l.amount, 0) } }
}

/** The price of an inquiry with its extras. Old inquiries have none. */
export const extrasTotal = (q: { extras?: ExtrasQuote }) => q.extras?.total ?? 0

/** Short plain text for one line, used in the chat message and the quotation: "Island hopping, 4 pax: 4 x 800 = 3,200". */
export function extraLineText(l: ExtraLine, fmt: (n: number) => string = (n) => n.toLocaleString('en-US')): string {
  const how = l.basis === 'age' ? (l.groups ?? []).map((g) => `${g.n} ${g.label} x ${fmt(g.price)}`).join(', ') : l.basis === 'person' ? `${l.qty} pax x ${fmt(l.price)}` : l.basis === 'unit' ? `${l.qty} ${l.unitLabel || 'unit'}${l.qty > 1 ? 's' : ''} x ${fmt(l.price)}` : l.parts ? partsText(l.parts, fmt) : ''
  const fees = (l.fees ?? []).map((f) => `${f.label} +${fmt(f.amount)}`).join(', ')
  const ways = l.ways === 2 ? 'both ways' : l.ways === 1 ? 'one way' : ''
  return `${l.service}: ${l.option}${how || fees || ways ? ` (${[how, ways, fees].filter(Boolean).join(', ')})` : ''}`
}

/** The upgrade choices: a private vehicle instead of the shared transfer, priced per unit and per way. The prices are samples. */
export const upgradeOptions = (): ServiceOption[] => [
  { id: 'upgrade-private-van', name: 'Private AC van: port to hotel', note: 'Per way, per van. Fits 1 to 10 people.', price: 750, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'van', maxQty: 5, includes: [], capacity: 10, upgrade: true, perWay: true },
  { id: 'upgrade-private-boat', name: 'Private boat: port to port', note: 'Per way, per boat. Fits 1 to 50 people.', price: 2500, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'boat', maxQty: 3, includes: [], capacity: 50, upgrade: true, perWay: true, category: 'Boat' },
  { id: 'upgrade-speed-boat', name: 'Speed boat: port to port', note: 'Per way, per boat. Fits 1 to 25 people.', price: 4000, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'boat', maxQty: 3, includes: [], capacity: 25, upgrade: true, perWay: true, category: 'Boat' },
]
export const DEFAULT_TRANSFER_FEES: TransferFees = { lateAfter: '19:00', lateFee: 300, foreignIdFee: 150 }

/** The standard transfer variants, per pick-up point: a round trip, a one way arrival and a one way departure, each priced per person for every age group, then the upgrades. The prices are samples for the super admin to edit. */
export const transferVariants = (): ServiceOption[] => [
  ...[{ name: 'Caticlan', slug: 'caticlan', adult: 400 }, { name: 'Port', slug: 'port', adult: 400 }, { name: 'Kalibo', slug: 'kalibo', adult: 2400 }].flatMap(({ name, slug, adult }) => {
    const bands = (a: number): AgeBand[] => defaultAgeBands(a).map((b) => ({ ...b, price: b.id === 'adults' ? a : b.id === 'kids-4-5' ? Math.round(a / 2) : 0 }))
    const one = { category: name, note: '', price: 0, basis: 'age' as const, unitLabel: '', maxQty: 1, includes: [] as string[] }
    return [
      { ...one, id: `${slug}-roundtrip`, name: `${name} Roundtrip`, note: 'Pickup and return', leg: 'both' as const, ages: bands(adult) },
      { ...one, id: `${slug}-oneway-arrival`, name: `${name} One way (Arrival)`, note: 'To the hotel', leg: 'arrival' as const, ages: bands(adult / 2) },
      { ...one, id: `${slug}-oneway-departure`, name: `${name} One way (Departure)`, note: 'From the hotel', leg: 'departure' as const, ages: bands(adult / 2) },
    ]
  }),
  ...upgradeOptions(),
]

export const DEFAULT_CATALOG: Catalog = {
  services: [{
    id: 'transfer', kind: 'transfer', name: 'Transfer', tagline: 'Airport, jetty and hotel pickups', description: 'We meet you at the airport or jetty and bring you to the hotel. Staff confirm your pickup in the chat.',
    photo: '', visible: false, askDate: true, askTime: true, detailLabel: '', airports: ['Caticlan Airport', 'Kalibo Airport', 'Caticlan Jetty'], fees: DEFAULT_TRANSFER_FEES,
    options: [
      { id: 'arrival', name: 'Arrival pickup', note: 'Airport to the hotel', price: 1500, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'van', maxQty: 4, includes: [] },
      { id: 'departure', name: 'Departure drop-off', note: 'Hotel to the airport', price: 1500, basis: 'unit', leg: 'departure', ages: [], unitLabel: 'van', maxQty: 4, includes: [] },
      { id: 'roundtrip', name: 'Round trip', note: 'Pickup and drop-off', price: 2800, basis: 'unit', leg: 'both', ages: [], unitLabel: 'van', maxQty: 4, includes: [] },
    ],
  }],
}

/** After staff change the guests of a stay: per-person lines follow the new head count at the price they were sold at. Everything else stays. */
export function repriceExtras(e: ExtrasQuote | undefined, pax: number): ExtrasQuote | undefined {
  if (!e) return e
  const lines = e.lines.map((l) => (basisOf(l.basis).followsGuests ? { ...l, qty: Math.max(1, pax), amount: l.price * Math.max(1, pax) * (l.ways ?? 1) + feesTotal(l) } : l))
  const adj = e.adjustments ?? []
  return { lines, ...(adj.length ? { adjustments: adj } : {}), total: lines.reduce((n, l) => n + l.amount, 0) + adj.reduce((n, a) => n + a.amount, 0) }
}

/** The answers on one priced line as short readable pieces, for lists and messages. `date` and `clock` format a day and a time. */
export function describeExtra(l: ExtraLine, date: (iso: string) => string, clock: (hhmm: string) => string, withQty = true): string[] {
  const when = (d?: string, t?: string) => [d && date(d), t && clock(t)].filter(Boolean).join(' ')
  const trip = (label: string, airport?: string, flight?: string, d?: string, t?: string) => [label, [airport, flight].filter(Boolean).join(' '), when(d, t)].filter(Boolean).join(' ')
  if (l.kind === 'transfer' && l.leg) {
    const parts = l.leg === 'both' ? [trip('Arrival', l.airport, l.flight, l.date, l.time), trip('Return', l.airport2, l.flight2, l.date2, l.time2)] : [trip(l.leg === 'arrival' ? 'Arrival' : 'Departure', l.airport, l.flight, l.date, l.time)]
    if (withQty && l.basis === 'age') parts.push((l.groups ?? []).map((g) => `${g.n} ${g.label}`).join(', '))
    if (withQty && l.basis === 'unit' && l.qty > 1) parts.push(`${l.qty} ${l.unitLabel || 'unit'}s`)
    return parts
  }
  return [when(l.date, l.time), withQty && l.basis === 'age' ? (l.groups ?? []).map((g) => `${g.n} ${g.label}`).join(', ') : '', withQty && l.basis === 'person' ? `${l.qty} pax` : withQty && l.basis === 'unit' && l.qty > 1 ? `${l.qty} ${l.unitLabel || 'unit'}s` : '', l.detail ? `${l.detailLabel}: ${l.detail}` : ''].filter(Boolean)
}

/** The age groups a new "by age" option starts with. They match the groups on the transfer form. */
export const defaultAgeBands = (price = 0): AgeBand[] => [
  { id: 'adults', label: 'Adults', from: 6, to: null, price },
  { id: 'kids-4-5', label: 'Kids (4-5 years old)', from: 4, to: 5, price: 0 },
  { id: 'below-3', label: 'Kids below 3', from: 0, to: 2, price: 0 },
]

export const howWithFees = (l: ExtraLine, fmt: (n: number) => string = (n) => n.toLocaleString('en-US')): string[] => [...howPieces(l, fmt), ...(l.fees ?? []).map((f) => `${f.label} +${fmt(f.amount)}`)]

/** What one adult pays for an option, at the cheapest group size. Zero when the option is not priced per adult. */
const adultFrom = (o: ServiceOption): number => {
  if (o.basis !== 'age') return 0
  const adult = o.ages.find((a) => a.to === null && !a.rule) ?? o.ages.filter((a) => !a.rule).sort((x, y) => y.from - x.from)[0]
  if (!adult) return 0
  const prices = o.sizes?.length ? o.sizes.map((t) => t.prices[adult.id]) : o.headRates?.length ? o.headRates.map((r) => r.price) : [adult.price]
  const real = prices.filter((n): n is number => typeof n === 'number' && n > 0)
  return real.length ? Math.min(...real) : 0
}

/** The lowest price a guest could pay for any choice of a service, for "From ₱X". Zero when nothing is priced.
 *  A transfer starts at the round trip for an adult, the price most guests mean, not at a child's fare. */
export const fromPrice = (sv: Pick<Service, 'options'> & { kind?: Service['kind'] }): number => {
  if (sv.kind === 'transfer') {
    const trip = sv.options.map((o) => (o.leg === 'both' ? adultFrom(o) || (o.basis === 'age' ? 0 : o.price) : 0)).filter((n) => n > 0)
    if (trip.length) return Math.min(...trip)
  }
  const all = sv.options.flatMap((o) => o.basis === 'age' ? (o.headRates?.length ? o.headRates.map((r) => r.price) : o.ages.map((a) => a.price)) : o.basis === 'flat' && o.caps?.length ? o.caps.map((c) => c.price) : [o.price]).filter((n) => n > 0)
  return all.length ? Math.min(...all) : 0
}

/** The fields a service and an option may have. The server rejects any other, and the editor drops any other before saving
 *  (an old unsaved draft in someone's browser can still hold a field from an earlier version). */
export const SERVICE_FIELDS = ['id', 'kind', 'name', 'tagline', 'description', 'photo', 'photoFocus', 'photoRatio', 'visible', 'askDate', 'askTime', 'detailLabel', 'airports', 'fees', 'options'] as const
export const OPTION_FIELDS = ['id', 'name', 'note', 'price', 'basis', 'leg', 'ages', 'unitLabel', 'maxQty', 'includes', 'sizes', 'headRates', 'capacity', 'upgrade', 'minPax', 'maxPax', 'perWay', 'wayDefault', 'category', 'caps', 'overflow'] as const
/** The object with only the allowed fields (and no empty ones). */
export const onlyFields = <T extends object>(o: T, allowed: readonly string[]): T =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => allowed.includes(k) && v !== undefined)) as T
