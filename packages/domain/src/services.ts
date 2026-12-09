/** Extra services a guest can add on the review page (transfers, activities, ...). A super admin edits the catalog in Content;
 *  nothing here is code. Prices are fixed. Staff confirm availability in the chat, so nothing here checks capacity. */
import { toDay } from './dates'

/** person: price x number of guests. unit: price x a number the guest picks (vans, boats, trips). flat: one price for the whole group. */
export type PriceBasis = 'person' | 'unit' | 'flat'
export type ServiceKind = 'transfer' | 'activity' | 'other'

/** One way to buy a service. `includes` filled in makes it a package (for example three activities for one price). */
export interface ServiceOption {
  id: string; name: string; note: string; price: number; basis: PriceBasis
  /** What one unit is called, when basis is "unit": van, boat, trip. */
  unitLabel: string; maxQty: number; includes: string[]
}
export interface Service {
  id: string; kind: ServiceKind; name: string; tagline: string; description: string; photo: string; visible: boolean
  /** What the guest is asked to fill in. detailLabel empty = no free-text box. */
  askDate: boolean; askTime: boolean; detailLabel: string
  options: ServiceOption[]
}
export interface Catalog { services: Service[] }

export const SERVICE_LIMITS = { services: 12, options: 20, includes: 12, name: 60, tagline: 100, description: 500, note: 140, include: 80, price: 1_000_000, unitLabel: 20, detail: 80, picks: 20, maxQty: 20 } as const

/** What the guest chose. Only ids and the guest's own answers; names and prices always come from the catalog. */
export interface ExtraPick { serviceId: string; optionId: string; qty?: number; date?: string; time?: string; detail?: string }

/** What was priced, copied at that moment so changing the catalog later never changes an old inquiry. */
export interface ExtraLine {
  serviceId: string; optionId: string; kind: ServiceKind; service: string; option: string; includes: string[]
  basis: PriceBasis; unitLabel: string; price: number; qty: number; amount: number
  date?: string; time?: string; detail?: string; detailLabel?: string
}
export interface ExtrasQuote { lines: ExtraLine[]; total: number }
export type ExtrasResult = { ok: true; extras: ExtrasQuote } | { ok: false; reason: 'unknown-service' | 'unknown-option' | 'date-needed' | 'date-outside-stay' | 'time-format' | 'qty' | 'duplicate' | 'too-many'; detail: string }

export const emptyCatalog = (): Catalog => ({ services: [] })
export const isPackage = (o: ServiceOption) => o.includes.length > 0

/** What the catalog looks like to guests: hidden services are removed, and services with nothing to buy are left out. */
export const guestCatalog = (c: Catalog): Catalog => ({ services: c.services.filter((s) => s.visible && s.options.length > 0) })

/** The default qty for a unit-priced option: one unit per `per` guests, never less than one. */
export const suggestedQty = (o: ServiceOption, pax: number, per = 4) => (o.basis === 'unit' ? Math.max(1, Math.min(o.maxQty, Math.ceil(pax / per))) : 1)

export const optionTotal = (o: ServiceOption, pax: number, qty: number) => o.price * (o.basis === 'person' ? pax : o.basis === 'unit' ? qty : 1)

export function priceExtras(catalog: Catalog, picks: ExtraPick[], ctx: { pax: number; checkIn: string; checkOut: string }): ExtrasResult {
  if (picks.length > SERVICE_LIMITS.picks) return { ok: false, reason: 'too-many', detail: String(picks.length) }
  const seen = new Set<string>(), lines: ExtraLine[] = []
  const lo = toDay(ctx.checkIn), hi = toDay(ctx.checkOut)
  for (const p of picks) {
    const s = guestCatalog(catalog).services.find((x) => x.id === p.serviceId)
    if (!s) return { ok: false, reason: 'unknown-service', detail: p.serviceId }
    const o = s.options.find((x) => x.id === p.optionId)
    if (!o) return { ok: false, reason: 'unknown-option', detail: `${p.serviceId}/${p.optionId}` }
    let date: string | undefined
    if (s.askDate) {
      if (!p.date) return { ok: false, reason: 'date-needed', detail: s.name }
      const d = toDay(p.date)
      if (!Number.isFinite(d) || d < lo || d > hi) return { ok: false, reason: 'date-outside-stay', detail: `${s.name} ${p.date}` }
      date = p.date
    }
    let time: string | undefined
    if (s.askTime && p.time) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)) return { ok: false, reason: 'time-format', detail: p.time }
      time = p.time
    }
    const key = `${s.id}/${o.id}/${date ?? ''}`
    if (seen.has(key)) return { ok: false, reason: 'duplicate', detail: `${s.name}: ${o.name}` }
    seen.add(key)
    const qty = o.basis === 'person' ? Math.max(1, ctx.pax) : o.basis === 'flat' ? 1 : p.qty ?? 1
    if (!Number.isInteger(qty) || qty < 1 || (o.basis === 'unit' && qty > o.maxQty)) return { ok: false, reason: 'qty', detail: `${s.name}: ${o.name}` }
    const detail = s.detailLabel ? (p.detail ?? '').replace(/\s+/g, ' ').trim().slice(0, SERVICE_LIMITS.detail) || undefined : undefined
    lines.push({ serviceId: s.id, optionId: o.id, kind: s.kind, service: s.name, option: o.name, includes: [...o.includes], basis: o.basis, unitLabel: o.unitLabel, price: o.price, qty, amount: optionTotal(o, ctx.pax, qty),
      ...(date ? { date } : {}), ...(time ? { time } : {}), ...(detail ? { detail, detailLabel: s.detailLabel } : {}) })
  }
  return { ok: true, extras: { lines, total: lines.reduce((n, l) => n + l.amount, 0) } }
}

/** The price of an inquiry with its extras. Old inquiries have none. */
export const extrasTotal = (q: { extras?: ExtrasQuote }) => q.extras?.total ?? 0

/** Short plain text for one line, used in the chat message and the quotation: "Island hopping, 4 pax: 4 x 800 = 3,200". */
export function extraLineText(l: ExtraLine, fmt: (n: number) => string = (n) => n.toLocaleString('en-US')): string {
  const how = l.basis === 'person' ? `${l.qty} pax x ${fmt(l.price)}` : l.basis === 'unit' ? `${l.qty} ${l.unitLabel || 'unit'}${l.qty > 1 ? 's' : ''} x ${fmt(l.price)}` : ''
  return `${l.service}: ${l.option}${how ? ` (${how})` : ''}`
}

export const DEFAULT_CATALOG: Catalog = {
  services: [{
    id: 'transfer', kind: 'transfer', name: 'Transfer', tagline: 'Airport, jetty and hotel pickups', description: 'We meet you at the airport or jetty and bring you to the hotel. Staff confirm your pickup in the chat.',
    photo: '', visible: false, askDate: true, askTime: true, detailLabel: 'Flight or boat number',
    options: [
      { id: 'arrival', name: 'Arrival pickup', note: 'Caticlan airport or jetty to the hotel', price: 1500, basis: 'unit', unitLabel: 'van', maxQty: 4, includes: [] },
      { id: 'departure', name: 'Departure drop-off', note: 'Hotel to Caticlan airport or jetty', price: 1500, basis: 'unit', unitLabel: 'van', maxQty: 4, includes: [] },
    ],
  }],
}

/** After staff change the guests of a stay: per-person lines follow the new head count at the price they were sold at. Everything else stays. */
export function repriceExtras(e: ExtrasQuote | undefined, pax: number): ExtrasQuote | undefined {
  if (!e) return e
  const lines = e.lines.map((l) => (l.basis === 'person' ? { ...l, qty: Math.max(1, pax), amount: l.price * Math.max(1, pax) } : l))
  return { lines, total: lines.reduce((n, l) => n + l.amount, 0) }
}
