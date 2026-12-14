/** Extra services a guest can add on the review page (transfers, activities, ...). A super admin edits the catalog in Content;
 *  nothing here is code. Prices are fixed. Staff confirm availability in the chat, so nothing here checks capacity. */
import { toDay } from './dates'

/** person: price x number of guests. unit: price x a number the guest picks (vans, boats, trips). flat: one price for the whole group. */
export type PriceBasis = 'person' | 'age' | 'unit' | 'flat'
/** One age group with its own price, for an option priced "by age". `to` empty means no upper limit. Ages are in whole years. */
export interface AgeBand { id: string; label: string; from: number; to: number | null; price: number }
/** The age an adult counts as when working out which group they belong to. */
export const ADULT_AGE = 18
/** A different per-head price for bigger or smaller groups, for an option priced by age: `prices` has one price for each age group id. */
/** One price for the whole group, for groups up to this many people. A flat option has several: the group pays the smallest cap that fits it. */
export interface GroupCap { upTo: number; price: number }
export interface SizeTier { from: number; to: number | null; prices: Record<string, number> }
/** Extra charges on transfers: arriving late, and foreign ID holders. */
export interface TransferFees { lateAfter: string; lateFee: number; foreignIdFee: number }
export interface FeeLine { label: string; amount: number }
export type ServiceKind = 'transfer' | 'activity' | 'other'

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
  /** Priced per unit: how many people one unit holds (a van of 10). 0 or empty = not stated. */
  capacity?: number
  /** Transfers: listed under "Upgrade service" instead of the normal choices. */
  upgrade?: boolean
  /** Set by the super admin: the heading this option is listed under for guests (a pick-up point, a type of trip). Empty = no heading. */
  category?: string
}
export interface Service {
  id: string; kind: ServiceKind; name: string; tagline: string; description: string; photo: string; visible: boolean
  /** Which part of the picture stays in view and how close it is zoomed (x and y in percent, z from 0.4 to 3). Unset = centred. */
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
export interface Catalog { services: Service[] }

export const SERVICE_LIMITS = { services: 12, options: 20, includes: 12, name: 60, tagline: 100, description: 500, note: 140, include: 80, price: 1_000_000, unitLabel: 20, detail: 80, picks: 20, maxQty: 20, airports: 10, airport: 40, flight: 20, count: 50, ages: 10, ageLabel: 40, category: 40, caps: 10, age: 120, tiers: 8, capacity: 200 } as const

/** What the guest chose. Only ids and the guest's own answers; names and prices always come from the catalog. */
export interface ExtraPick {
  serviceId: string; optionId: string; qty?: number; date?: string; time?: string; detail?: string
  /** Transfer: the first trip (the arrival, or the departure when that is the only one) and, for a round trip, the return flight. */
  airport?: string; flight?: string; date2?: string; time2?: string; airport2?: string; flight2?: string
  /** Transfer: who is travelling. Activity: `persons` is how many join (price per person uses it). */
  adults?: number; kids45?: number; kids3?: number; foreignIds?: number; persons?: number
  /** Priced by age: how many people in each age group (by group id). */
  counts?: Record<string, number>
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
}
export interface ExtrasQuote { lines: ExtraLine[]; total: number }
export type ExtrasResult = { ok: true; extras: ExtrasQuote } | { ok: false; reason: 'unknown-service' | 'unknown-option' | 'airport' | 'date-needed' | 'date-outside-stay' | 'time-format' | 'qty' | 'duplicate' | 'too-many'; detail: string }

export const emptyCatalog = (): Catalog => ({ services: [] })
export const isPackage = (o: ServiceOption) => o.includes.length > 0

/** What the catalog looks like to guests: hidden services are removed, and services with nothing to buy are left out. */
export const guestCatalog = (c: Catalog): Catalog => ({ services: c.services.filter((s) => s.visible && s.options.length > 0) })

/** The default qty for a unit-priced option: one unit per `per` guests, never less than one. */
export const suggestedQty = (o: ServiceOption, pax: number, per = o.capacity || 4) => (o.basis === 'unit' ? Math.max(1, Math.min(o.maxQty, Math.ceil(pax / per))) : 1)

/** Which age group a person of this age belongs to. A gap between groups goes to the nearest one, so nobody is left out. */
export function bandFor(bands: AgeBand[], age: number): AgeBand | undefined {
  const inside = bands.find((b) => age >= b.from && (b.to == null || age <= b.to)); if (inside) return inside
  const dist = (b: AgeBand) => Math.min(Math.abs(age - b.from), Math.abs(age - (b.to ?? b.from)))
  return [...bands].sort((a, b) => dist(a) - dist(b))[0]
}
/** How many people of the booking fall in each group: adults count as 18, kids by their age. */
export function suggestedCounts(bands: AgeBand[], adults: number, kidAges: number[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(bands.map((b) => [b.id, 0]))
  const add = (age: number, n: number) => { const b = bandFor(bands, age); if (b) out[b.id] += n }
  add(ADULT_AGE, adults); for (const a of kidAges) add(a, 1)
  return out
}
/** The age groups with the prices that apply to a group of this many people. */
export function pricedBands(o: Pick<ServiceOption, 'ages' | 'sizes'>, people: number): AgeBand[] {
  const tier = (o.sizes ?? []).find((t) => people >= t.from && (t.to == null || people <= t.to))
  return tier ? o.ages.map((b) => ({ ...b, price: tier.prices[b.id] ?? b.price })) : o.ages
}
export const ageTotal = (bands: AgeBand[], counts: Record<string, number>) => bands.reduce((n, b) => n + b.price * (counts[b.id] ?? 0), 0)
export const sizeText = (t: SizeTier) => (t.to == null ? `${t.from} or more people` : t.from === t.to ? `${t.from} ${t.from === 1 ? 'person' : 'people'}` : `${t.from} to ${t.to} people`)
const clock12 = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}` }
/** The extra charges on a transfer: arriving at or after the late time (not for a drop-off only), and foreign ID holders per head. */
export function transferFees(s: Pick<Service, 'kind' | 'fees'>, o: Pick<ServiceOption, 'leg'>, a: { time?: string; foreignIds?: number }): FeeLine[] {
  const f = s.fees; if (s.kind !== 'transfer' || !f) return []
  const out: FeeLine[] = []
  if (f.lateFee > 0 && f.lateAfter && o.leg !== 'departure' && a.time && a.time >= f.lateAfter) out.push({ label: `Late arrival (${clock12(f.lateAfter)} or later)`, amount: f.lateFee })
  if (f.foreignIdFee > 0 && (a.foreignIds ?? 0) > 0) out.push({ label: `Foreign ID x ${a.foreignIds}`, amount: f.foreignIdFee * a.foreignIds! })
  return out
}
export const feesTotal = (l: { fees?: FeeLine[] }) => (l.fees ?? []).reduce((n, f) => n + f.amount, 0)
export const bandText = (b: AgeBand) => (b.to == null ? `${b.from} and up` : b.from === b.to ? `${b.from}` : `${b.from} to ${b.to}`)

/** The cap that covers a group of this size: the smallest one that holds it. Undefined when the group is bigger than every cap. */
export const capFor = (o: Pick<ServiceOption, 'caps'>, pax: number): GroupCap | undefined => [...(o.caps ?? [])].sort((a, b) => a.upTo - b.upTo).find((c) => pax <= c.upTo)
/** One priced part of a whole-group price: `n` people covered by a price that goes up to `upTo` people. */
export interface CapPart { upTo: number; price: number; n: number }
/** How a group is priced. A group bigger than the biggest cap is cut: the biggest cap is charged for as many people as it covers, and the rest is priced on its own the same way
 *  (caps 4, 8 and 12: a group of 15 pays the 12 cap, then the 4 cap for the remaining 3). Undefined when the option has no caps. */
export function capParts(o: Pick<ServiceOption, 'caps'>, pax: number): CapPart[] | undefined {
  const caps = [...(o.caps ?? [])].sort((a, b) => a.upTo - b.upTo); if (!caps.length) return undefined
  const big = caps[caps.length - 1], parts: CapPart[] = []
  let rest = Math.max(1, pax)
  while (rest > big.upTo) { parts.push({ upTo: big.upTo, price: big.price, n: big.upTo }); rest -= big.upTo }
  const c = caps.find((x) => rest <= x.upTo) ?? big
  parts.push({ upTo: c.upTo, price: c.price, n: rest })
  return parts
}
/** What a whole-group option costs this group. Without caps, the one price. */
export const flatPrice = (o: Pick<ServiceOption, 'caps' | 'price'>, pax: number): number => (capParts(o, pax) ?? [{ price: o.price }]).reduce((n, p) => n + p.price, 0)
/** "group of up to 8 pax", or for a group that was cut: "12 pax (up to 12) 3,200 + 3 pax (up to 4) 1,500". */
export const partsText = (parts: CapPart[], fmt: (n: number) => string = (n) => n.toLocaleString('en-US')) => parts.length === 1 ? `group of up to ${parts[0].upTo} pax` : parts.map((p) => `${p.n} pax (up to ${p.upTo}) ${fmt(p.price)}`).join(' + ')
export const capText = (c: GroupCap) => `up to ${c.upTo} ${c.upTo === 1 ? 'person' : 'people'}`
export const optionTotal = (o: ServiceOption, pax: number, qty: number) => o.basis === 'flat' ? flatPrice(o, pax) : o.price * (o.basis === 'person' ? pax : o.basis === 'unit' ? qty : 1)

export function priceExtras(catalog: Catalog, picks: ExtraPick[], ctx: { pax: number; checkIn: string; checkOut: string }): ExtrasResult {
  if (picks.length > SERVICE_LIMITS.picks) return { ok: false, reason: 'too-many', detail: String(picks.length) }
  const seen = new Set<string>(), lines: ExtraLine[] = []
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
    // a transfer: airport (from the list when there is one), flight, and for a round trip the return flight too
    const transfer = s.kind === 'transfer', both = transfer && o.leg === 'both'
    const extra: Partial<ExtraLine> = {}
    if (transfer) {
      const place = (v: string | undefined, label: string) => {
        const t = (v ?? '').replace(/\s+/g, ' ').trim().slice(0, SERVICE_LIMITS.airport)
        if (s.airports.length && !s.airports.includes(t)) return { bad: label } as const
        return { value: t || undefined } as const
      }
      const a1 = place(p.airport, s.name); if ('bad' in a1) return { ok: false, reason: 'airport', detail: s.name }
      extra.leg = o.leg; if (a1.value) extra.airport = a1.value
      const f1 = (p.flight ?? '').trim().slice(0, SERVICE_LIMITS.flight); if (f1) extra.flight = f1
      if (both) {
        if (!p.date2) return { ok: false, reason: 'date-needed', detail: `${s.name} (return)` }
        if (!inStay(p.date2)) return { ok: false, reason: 'date-outside-stay', detail: `${s.name} ${p.date2}` }
        if (!goodTime(p.time2)) return { ok: false, reason: 'time-format', detail: p.time2 ?? '' }
        const a2 = place(p.airport2, s.name); if ('bad' in a2) return { ok: false, reason: 'airport', detail: s.name }
        extra.date2 = p.date2; if (p.time2) extra.time2 = p.time2; if (a2.value) extra.airport2 = a2.value
        const f2 = (p.flight2 ?? '').trim().slice(0, SERVICE_LIMITS.flight); if (f2) extra.flight2 = f2
      }
      for (const k of ['adults', 'kids45', 'kids3', 'foreignIds'] as const) { const v = p[k]; if (v != null) { if (!Number.isInteger(v) || v < 0 || v > SERVICE_LIMITS.count) return { ok: false, reason: 'qty', detail: `${s.name}: ${k}` }; extra[k] = v } }
    }
    const key = `${s.id}/${o.id}/${date ?? ''}`
    if (seen.has(key)) return { ok: false, reason: 'duplicate', detail: `${s.name}: ${o.name}` }
    seen.add(key)
    // priced by age: how many people in each group
    let agePeople = 0
    if (o.basis === 'age') {
      const counts = p.counts ?? {}
      for (const [k, n] of Object.entries(counts)) if (!o.ages.some((b) => b.id === k) || !Number.isInteger(n) || n < 0 || n > SERVICE_LIMITS.count) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
      const people = o.ages.reduce((n, b) => n + (counts[b.id] ?? 0), 0), bands = pricedBands(o, people)
      const groups = bands.map((b) => ({ id: b.id, label: b.label, price: b.price, n: counts[b.id] ?? 0 })).filter((g) => g.n > 0)
      if (groups.some((g) => !Number.isInteger(g.n) || g.n > SERVICE_LIMITS.count)) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
      agePeople = groups.reduce((n, g) => n + g.n, 0)
      if (agePeople < 1 || agePeople > ctx.pax) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
      extra.groups = groups
    }
    // price per person counts the people who join (all of the group unless the guest says fewer)
    let persons = ctx.pax
    if (o.basis === 'person' && p.persons != null) { if (!Number.isInteger(p.persons) || p.persons < 1 || p.persons > ctx.pax) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }; persons = p.persons; extra.persons = p.persons }
    const qty = o.basis === 'age' ? agePeople : o.basis === 'person' ? Math.max(1, persons) : o.basis === 'flat' ? 1 : p.qty ?? 1
    if (!Number.isInteger(qty) || qty < 1 || (o.basis === 'unit' && qty > o.maxQty)) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
    const parts = o.basis === 'flat' ? capParts(o, ctx.pax) : undefined
    const fees = transferFees(s, o, { time: transfer ? time : undefined, foreignIds: extra.foreignIds })
    if (transfer && (extra.foreignIds ?? 0) > ctx.pax) return { ok: false, reason: 'qty', detail: `${s.name}: foreign ID` }
    const detail = s.detailLabel ? (p.detail ?? '').replace(/\s+/g, ' ').trim().slice(0, SERVICE_LIMITS.detail) || undefined : undefined
    lines.push({ serviceId: s.id, optionId: o.id, kind: s.kind, service: s.name, option: o.name, includes: [...o.includes], basis: o.basis, unitLabel: o.unitLabel, price: o.basis === 'age' ? 0 : o.basis === 'flat' ? flatPrice(o, ctx.pax) : o.price, ...(parts ? { parts } : {}), qty, amount: (o.basis === 'age' ? ageTotal(extra.groups!.map((g) => ({ id: g.id, label: g.label, from: 0, to: null, price: g.price })), p.counts ?? {}) : optionTotal(o, o.basis === 'flat' ? ctx.pax : persons, qty)) + feesTotal({ fees }), ...extra, ...(fees.length ? { fees } : {}),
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
  return `${l.service}: ${l.option}${how || fees ? ` (${[how, fees].filter(Boolean).join(', ')})` : ''}`
}

/** The upgrade choices: a private vehicle instead of the shared transfer, priced per unit and per way. The prices are samples. */
export const upgradeOptions = (): ServiceOption[] => [
  { id: 'upgrade-private-van', name: 'Private AC van: port to hotel', note: 'Per way, per van. Fits 1 to 10 people.', price: 750, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'van', maxQty: 5, includes: [], capacity: 10, upgrade: true },
  { id: 'upgrade-private-boat', name: 'Private boat: port to port', note: 'Per way, per boat. Fits 1 to 50 people.', price: 2500, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'boat', maxQty: 3, includes: [], capacity: 50, upgrade: true },
  { id: 'upgrade-speed-boat', name: 'Speed boat: port to port', note: 'Per way, per boat. Fits 1 to 25 people.', price: 4000, basis: 'unit', leg: 'arrival', ages: [], unitLabel: 'boat', maxQty: 3, includes: [], capacity: 25, upgrade: true },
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
  const lines = e.lines.map((l) => (l.basis === 'person' ? { ...l, qty: Math.max(1, pax), amount: l.price * Math.max(1, pax) + feesTotal(l) } : l))
  return { lines, total: lines.reduce((n, l) => n + l.amount, 0) }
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

/** How an amount was worked out, as short pieces: "2 pax x 800", or one piece per age group. Empty for a flat price. */
export const howPieces = (l: ExtraLine, fmt: (n: number) => string = (n) => n.toLocaleString('en-US')): string[] =>
  l.basis === 'age' ? (l.groups ?? []).map((g) => `${g.n} ${g.label} x ${g.price ? fmt(g.price) : 'free'}`)
  : l.basis === 'person' ? [`${l.qty} pax x ${fmt(l.price)}`] : l.basis === 'unit' ? [`${l.qty} x ${fmt(l.price)}`] : l.parts ? [partsText(l.parts, fmt)] : []
export const howWithFees = (l: ExtraLine, fmt: (n: number) => string = (n) => n.toLocaleString('en-US')): string[] => [...howPieces(l, fmt), ...(l.fees ?? []).map((f) => `${f.label} +${fmt(f.amount)}`)]
