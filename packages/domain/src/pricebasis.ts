/** How a price basis works: person, age, unit or whole group. Each basis is one class. To add a new way of pricing a service:
 *  write a class that extends BasisPricing, add it to BASES below, and add its name to PriceBasis in services.ts. Nothing else changes. */
import type { AgeBand, HeadRate, ExtraLine, GroupCap, PriceBasis, ServiceOption } from './services'

/** The age an adult counts as when working out which group they belong to. */
export const ADULT_AGE = 18
const fmtDefault = (n: number) => n.toLocaleString('en-US')

/** Which age group a person of this age belongs to. An age no group covers goes to the nearest group that pays (any group when none pays), so nobody is left out. */
export function bandFor(bands: AgeBand[], age: number): AgeBand | undefined {
  const inside = bands.find((b) => age >= b.from && (b.to == null || age <= b.to)); if (inside) return inside
  const dist = (b: AgeBand) => Math.min(Math.abs(age - b.from), Math.abs(age - (b.to ?? b.from)))
  const paying = bands.filter((b) => !b.rule)
  return [...(paying.length ? paying : bands)].sort((a, b) => dist(a) - dist(b))[0]
}
/** How many people of the booking fall in each group: adults count as 18, kids by their age. */
export function suggestedCounts(bands: AgeBand[], adults: number, kidAges: number[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(bands.map((b) => [b.id, 0]))
  const add = (age: number, n: number) => { const b = bandFor(bands, age); if (b) out[b.id] += n }
  add(ADULT_AGE, adults); for (const a of kidAges) add(a, 1)
  return out
}
/** The per-head rate that covers a group of this size. */
export const headRateFor = (o: Pick<ServiceOption, 'headRates'>, size: number): HeadRate | undefined => (o.headRates ?? []).find((r) => size >= r.from && (r.to == null || size <= r.to))
/** The age groups with the prices that apply to a group of this many people. `counts` (people in each age group) lets ages
 *  that are 'ignored' stay out of the group's size when the option is charged a per-head rate by group size. */
export function pricedBands(o: Pick<ServiceOption, 'ages' | 'sizes' | 'headRates'>, people: number, counts?: Record<string, number>): AgeBand[] {
  if (o.headRates?.length) {
    const size = people - (counts ? o.ages.filter((b) => b.rule === 'ignored').reduce((n, b) => n + (counts[b.id] ?? 0), 0) : 0)
    const rate = headRateFor(o, size)
    return o.ages.map((b) => ({ ...b, price: b.rule ? 0 : (rate?.price ?? b.price) }))
  }
  const tier = (o.sizes ?? []).find((t) => people >= t.from && (t.to == null || people <= t.to))
  return tier ? o.ages.map((b) => ({ ...b, price: tier.prices[b.id] ?? b.price })) : o.ages
}
export const ageTotal = (bands: AgeBand[], counts: Record<string, number>) => bands.reduce((n, b) => n + b.price * (counts[b.id] ?? 0), 0)

/** The cap that covers a group of this size: the smallest one that holds it. Undefined when the group is bigger than every cap. */
export const capFor = (o: Pick<ServiceOption, 'caps'>, pax: number): GroupCap | undefined => [...(o.caps ?? [])].sort((a, b) => a.upTo - b.upTo).find((c) => pax <= c.upTo)
/** One priced part of a whole-group price: `n` people covered by a price that goes up to `upTo` people. */
export interface CapPart { upTo: number; price: number; n: number }
/** How a group is priced. A group bigger than the biggest cap is cut: the biggest cap is charged for as many people as it covers, and the rest is priced on its own the same way
 *  (caps 4, 8 and 12: a group of 15 pays the 12 cap, then the 4 cap for the remaining 3). Undefined when the option has no caps. */
export function capParts(o: Pick<ServiceOption, 'caps' | 'overflow'>, pax: number): CapPart[] | undefined {
  const caps = [...(o.caps ?? [])].sort((a, b) => a.upTo - b.upTo); if (!caps.length) return undefined
  const big = caps[caps.length - 1], parts: CapPart[] = []
  let rest = Math.max(1, pax)
  // "last": the biggest row is the price for its size and for every bigger group too
  if (o.overflow === 'last' && rest > big.upTo) return [{ upTo: big.upTo, price: big.price, n: rest }]
  while (rest > big.upTo) { parts.push({ upTo: big.upTo, price: big.price, n: big.upTo }); rest -= big.upTo }
  const c = caps.find((x) => rest <= x.upTo) ?? big
  parts.push({ upTo: c.upTo, price: c.price, n: rest })
  return parts
}
/** What a whole-group option costs this group. Without caps, the one price. */
export const flatPrice = (o: Pick<ServiceOption, 'caps' | 'price' | 'overflow'>, pax: number): number => (capParts(o, pax) ?? [{ price: o.price }]).reduce((n, p) => n + p.price, 0)
/** "group of up to 8 pax", or for a group that was cut: "12 pax (up to 12) 3,200 + 3 pax (up to 4) 1,500". */
export const partsText = (parts: CapPart[], fmt: (n: number) => string = (n) => n.toLocaleString('en-US')) => parts.length === 1 ? (parts[0].n > parts[0].upTo ? `group of ${parts[0].n} pax (the ${parts[0].upTo} pax price, and above)` : `group of up to ${parts[0].upTo} pax`) : parts.map((p) => `${p.n} pax (up to ${p.upTo}) ${fmt(p.price)}`).join(' + ')

/** What a basis needs to know to price one line. `persons` is how many join (per-person options), `groups` the people counted by age. */
export interface BasisInput { pax: number; persons: number; qty: number; groups?: { price: number; n: number }[] }

export abstract class BasisPricing {
  abstract readonly basis: PriceBasis
  /** Does the amount follow the number of guests when staff change it later? */
  readonly followsGuests: boolean = false
  /** The price shown on the line. */
  unitPrice(o: ServiceOption, _pax: number): number { return o.price }
  /** How many of it the line holds, from what the guest picked. */
  abstract quantity(a: { persons: number; agePeople: number; picked?: number }): number
  /** The amount before extra fees. */
  abstract amount(o: ServiceOption, a: BasisInput): number
  /** How the amount was worked out, as short pieces. */
  abstract how(l: ExtraLine, fmt?: (n: number) => string): string[]
}
class PerPerson extends BasisPricing {
  readonly basis = 'person' as const
  override readonly followsGuests = true
  quantity(a: { persons: number }) { return Math.max(1, a.persons) }
  amount(o: ServiceOption, a: BasisInput) { return o.price * a.persons }
  how(l: ExtraLine, fmt = fmtDefault) { return [`${l.qty} pax x ${fmt(l.price)}`] }
}
class ByAge extends BasisPricing {
  readonly basis = 'age' as const
  override unitPrice() { return 0 }
  quantity(a: { agePeople: number }) { return a.agePeople }
  amount(o: ServiceOption, a: BasisInput) { return a.groups ? a.groups.reduce((n, g) => n + g.price * g.n, 0) : o.price }
  how(l: ExtraLine, fmt = fmtDefault) { return (l.groups ?? []).map((g) => `${g.n} ${g.label} x ${g.price ? fmt(g.price) : 'free'}`) }
}
class PerUnit extends BasisPricing {
  readonly basis = 'unit' as const
  quantity(a: { picked?: number }) { return a.picked ?? 1 }
  amount(o: ServiceOption, a: BasisInput) { return o.price * a.qty }
  how(l: ExtraLine, fmt = fmtDefault) { return [`${l.qty} x ${fmt(l.price)}`] }
}
class FlatGroup extends BasisPricing {
  readonly basis = 'flat' as const
  override unitPrice(o: ServiceOption, pax: number) { return flatPrice(o, pax) }
  quantity() { return 1 }
  amount(o: ServiceOption, a: BasisInput) { return flatPrice(o, a.pax) }
  how(l: ExtraLine, fmt = fmtDefault) { return l.parts ? [partsText(l.parts, fmt)] : [] }
}
/** Every way of pricing, by name. */
export const BASES: BasisPricing[] = [new PerPerson(), new ByAge(), new PerUnit(), new FlatGroup()]
export const basisOf = (b: PriceBasis): BasisPricing => BASES.find((x) => x.basis === b) ?? BASES[2]

/** What a whole option costs for this many guests and units. */
export const optionTotal = (o: ServiceOption, pax: number, qty: number, ways = 1) => basisOf(o.basis).amount(o, { pax, persons: pax, qty }) * (o.perWay ? ways : 1)
/** How an amount was worked out, as short pieces: "2 pax x 800", or one piece per age group. Empty for a flat price. */
export const howPieces = (l: ExtraLine, fmt: (n: number) => string = fmtDefault): string[] => basisOf(l.basis).how(l, fmt)

/** Does this many people fit the option's limits? No limits (0 or missing) fits anyone. */
export const paxFits = (o: Pick<ServiceOption, 'minPax' | 'maxPax'>, people: number): boolean => (!o.minPax || people >= o.minPax) && (!o.maxPax || people <= o.maxPax)
/** "2 to 10 people", "up to 10 people", "at least 2 people", or '' when there is no limit. */
export const paxLimitText = (o: Pick<ServiceOption, 'minPax' | 'maxPax'>): string =>
  o.minPax && o.maxPax ? (o.minPax === o.maxPax ? `${o.minPax} people` : `${o.minPax} to ${o.maxPax} people`) : o.maxPax ? `up to ${o.maxPax} people` : o.minPax ? `at least ${o.minPax} people` : ''
