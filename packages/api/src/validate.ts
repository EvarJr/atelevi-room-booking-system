import { ACTIVITY_KINDS, ACTIVITY_MAX_BATCH, PAGE_STEPS, SEND_PROBLEM_KEYS, type SendProblem, type ActivityIn, type PageKey } from '@atelevi/domain/activity'
import { SRC_RE } from '@atelevi/domain/source'
import { safeUrl } from './credit'
import { OPTION_FIELDS, SERVICE_FIELDS } from '@atelevi/domain/services'
import { SEO_PATHS, LISTING_LIMITS } from './seo'
import { REVIEW_LIMITS as RL, type Review } from '@atelevi/domain/reviews'
import { videoOf } from '@atelevi/domain/video'
import { isMark } from '@atelevi/domain/staymarks'
import { AREAS, DEFAULT_GRANTS, isJob, JOBS, type Grants, type Job } from '@atelevi/domain/roles'
// Strict input checks: every field has a type and range, unknown fields are rejected.
import { TOUR_MAX_LINKS, TOUR_MAX_SPOTS, type InquiryStatus, type RoomSelection, type TourSpot } from '@atelevi/domain/types'
import { sheetUrlOk } from './sheet'
import { DEFAULT_FORMATS, FORMAT_LIMIT, unknownTokens, type FormatKey, type Formats } from '@atelevi/domain/formats'
import { SPLIT_LIMITS } from '@atelevi/domain/split'
import { EXPENSE_LIMITS } from '@atelevi/domain/expenses'
import { HK_LIMITS } from '@atelevi/domain/housekeeping'
import { PAY_LIMITS } from '@atelevi/domain/payments'
import { isStayKey } from '@atelevi/domain/ledger'
import { STOCK_LIMITS } from '@atelevi/domain/stock'
import { BUNDLE_LIMITS as BL, type Bundle, type BundleItemSpec } from '@atelevi/domain/bundles'
import { SERVICE_LIMITS as SL, PHOTO_RATIOS, type PhotoRatio, type Catalog, type ExtraPick, type PriceBasis, type ServiceKind, type TransferFees, type TransferLeg } from '@atelevi/domain/services'

export class BadRequest extends Error { constructor(public field: string, msg: string) { super(msg) } }

const iso = /^\d{4}-\d{2}-\d{2}$/
const only = (o: Record<string, unknown>, allowed: readonly string[]) => {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) throw new BadRequest(k, 'unknown field')
}
const obj = (v: unknown, field: string): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequest(field, 'expected an object')
  return v as Record<string, unknown>
}
const date = (v: unknown, field: string) => {
  if (typeof v !== 'string' || !iso.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new BadRequest(field, 'expected a date like 2026-12-20')
  return v
}
const int = (v: unknown, field: string, min: number, max: number) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new BadRequest(field, `expected a whole number from ${min} to ${max}`)
  return v
}
const text = (v: unknown, field: string, max: number, optional = false) => {
  if (v == null || v === '') { if (optional) return undefined; throw new BadRequest(field, 'required') }
  if (typeof v !== 'string' || v.length > max) throw new BadRequest(field, `expected text up to ${max} characters`)
  return v
}

export function rooms(v: unknown, min = 1): RoomSelection[] {
  if (!Array.isArray(v) || v.length < min || v.length > 24) throw new BadRequest('rooms', min ? 'expected 1 to 24 rooms' : 'expected up to 24 rooms')
  return v.map((r, i) => {
    const o = obj(r, `rooms[${i}]`); only(o, ['roomId', 'adults', 'extra', 'kids', 'from', 'to', 'slot'])
    if (o.slot == null && (o.from != null || o.to != null)) throw new BadRequest(`rooms[${i}].slot`, 'a room with its own nights needs a slot')
    const kids = o.kids == null ? [] : o.kids
    if (!Array.isArray(kids) || kids.length > 10) throw new BadRequest(`rooms[${i}].kids`, 'expected up to 10 ages')
    return { roomId: text(o.roomId, `rooms[${i}].roomId`, 40)!, adults: int(o.adults, `rooms[${i}].adults`, 1, 20), extra: int(o.extra ?? 0, `rooms[${i}].extra`, 0, 10), kids: kids.map((k, j) => int(k, `rooms[${i}].kids[${j}]`, 0, 17)),
      ...(o.slot == null ? {} : { slot: int(o.slot, `rooms[${i}].slot`, 0, SPLIT_LIMITS.chains - 1), from: date(o.from, `rooms[${i}].from`), to: date(o.to, `rooms[${i}].to`) }) }
  })
}

/** What a guest picked from the services list. Ids and their own answers only. */
export function extrasBody(v: unknown): ExtraPick[] {
  if (v == null) return []
  return arr(v, 'extras', SL.picks).map((x, i) => {
    const o = obj(x, `extras[${i}]`); only(o, ['serviceId', 'optionId', 'qty', 'date', 'time', 'detail', 'airport', 'flight', 'date2', 'time2', 'airport2', 'flight2', 'adults', 'kids45', 'kids3', 'foreignIds', 'persons', 'counts', 'ways'])
    const opt = (k: string, max: number) => (o[k] == null || o[k] === '' ? {} : { [k]: text(o[k], `extras[${i}].${k}`, max)! })
    const cnt = (k: string, min: number) => (o[k] == null ? {} : { [k]: int(o[k], `extras[${i}].${k}`, min, SL.count) })
    return { serviceId: text(o.serviceId, `extras[${i}].serviceId`, 40)!, optionId: text(o.optionId, `extras[${i}].optionId`, 40)!,
      ...(o.qty == null ? {} : { qty: int(o.qty, `extras[${i}].qty`, 1, SL.maxQty) }),
      ...(o.date == null || o.date === '' ? {} : { date: date(o.date, `extras[${i}].date`) }),
      ...(o.time == null || o.time === '' ? {} : { time: text(o.time, `extras[${i}].time`, 5)! }),
      ...(o.detail == null || o.detail === '' ? {} : { detail: text(o.detail, `extras[${i}].detail`, SL.detail)! }),
      ...opt('airport', SL.airport), ...opt('flight', SL.flight), ...opt('airport2', SL.airport), ...opt('flight2', SL.flight), ...opt('time2', 5),
      ...(o.date2 == null || o.date2 === '' ? {} : { date2: date(o.date2, `extras[${i}].date2`) }),
      ...cnt('adults', 0), ...cnt('kids45', 0), ...cnt('kids3', 0), ...cnt('foreignIds', 0), ...cnt('persons', 1),
      ...(o.ways == null ? {} : { ways: int(o.ways, `extras[${i}].ways`, 1, 2) as 1 | 2 }),
      ...(o.counts == null ? {} : { counts: countsBody(o.counts, `extras[${i}].counts`) }) }
  })
}

/** How many people in each age group: { groupId: n }. */
function countsBody(v: unknown, field: string): Record<string, number> {
  const o = obj(v, field); const keys = Object.keys(o)
  if (keys.length > SL.ages) throw new BadRequest(field, 'too many groups')
  return Object.fromEntries(keys.map((k) => { if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(k)) throw new BadRequest(field, 'unknown group'); return [k, int(o[k], `${field}.${k}`, 0, SL.count)] }))
}
const slug = (v: unknown, field: string) => { const t = text(v, field, 40)!; if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(t)) throw new BadRequest(field, 'use lowercase letters, numbers and dashes'); return t }
function feesBody(v: unknown, field: string): TransferFees {
  const o = obj(v, field); only(o, ['lateAfter', 'lateFee', 'foreignIdFee'])
  const lateAfter = o.lateAfter == null ? '' : String(o.lateAfter); if (lateAfter && !/^([01]\d|2[0-3]):[0-5]\d$/.test(lateAfter)) throw new BadRequest(`${field}.lateAfter`, 'expected a time like 19:00')
  return { lateAfter, lateFee: int(o.lateFee ?? 0, `${field}.lateFee`, 0, SL.price), foreignIdFee: int(o.foreignIdFee ?? 0, `${field}.foreignIdFee`, 0, SL.price) }
}
/** The quotation and form wording a super admin saves: every template is text, not empty, not too long, and uses only the tokens it is allowed. */
export function formatsBody(b: unknown): Formats {
  const o = obj(b, 'body'), out: Partial<Formats> = {}
  only(o, Object.keys(DEFAULT_FORMATS))
  for (const k of Object.keys(DEFAULT_FORMATS) as FormatKey[]) {
    const v = o[k] === undefined ? DEFAULT_FORMATS[k] : o[k] // a screen from before a new format existed leaves it out: keep the standard wording
    if (typeof v !== 'string' || !v.trim()) throw new BadRequest(k, 'cannot be empty')
    if (v.length > FORMAT_LIMIT) throw new BadRequest(k, `is too long (${FORMAT_LIMIT} characters at most)`)
    const bad = unknownTokens(k, v); if (bad.length) throw new BadRequest(k, `uses {{${bad.join('}}, {{')}}}, which this format does not know`)
    out[k] = v.replace(/\r\n/g, '\n')
  }
  return out as Formats
}
/** The services catalog a super admin saves. Everything is checked; ids must be unique. */
export function servicesBody(b: unknown): Catalog {
  const o = obj(b, 'body'); only(o, ['services'])
  const ids = new Set<string>()
  const services = arr(o.services, 'services', SL.services).map((x, i) => {
    const f = `services[${i}]`, s = obj(x, f); only(s, SERVICE_FIELDS)
    const id = slug(s.id, `${f}.id`); if (ids.has(id)) throw new BadRequest(`${f}.id`, 'two services share an id'); ids.add(id)
    if (!['transfer', 'activity', 'other'].includes(s.kind as string)) throw new BadRequest(`${f}.kind`, 'unknown kind')
    const oids = new Set<string>()
    const options = arr(s.options, `${f}.options`, SL.options).map((y, j) => {
      const g = `${f}.options[${j}]`, p = obj(y, g); only(p, OPTION_FIELDS)
      const oid = slug(p.id, `${g}.id`); if (oids.has(oid)) throw new BadRequest(`${g}.id`, 'two options share an id'); oids.add(oid)
      if (!['person', 'age', 'unit', 'flat'].includes(p.basis as string)) throw new BadRequest(`${g}.basis`, 'unknown price type')
      if (!['arrival', 'departure', 'both'].includes((p.leg ?? 'arrival') as string)) throw new BadRequest(`${g}.leg`, 'unknown trip')
      const ages = arr(p.ages ?? [], `${g}.ages`, SL.ages).map((z, k) => {
        const a = obj(z, `${g}.ages[${k}]`); only(a, ['id', 'label', 'from', 'to', 'price', 'rule'])
        const from = int(a.from, `${g}.ages[${k}].from`, 0, SL.age), to = a.to == null || a.to === '' ? null : int(a.to, `${g}.ages[${k}].to`, from, SL.age)
        return { id: slug(a.id, `${g}.ages[${k}].id`), label: text(a.label, `${g}.ages[${k}].label`, SL.ageLabel)!, from, to, price: int(a.price, `${g}.ages[${k}].price`, 0, SL.price), ...(a.rule === 'free' || a.rule === 'ignored' ? { rule: a.rule as 'free' | 'ignored' } : a.rule == null || a.rule === '' ? {} : (() => { throw new BadRequest(`${g}.ages[${k}].rule`, 'expected free or ignored') })()) }
      })
      if (p.basis === 'age') {
        if (!ages.length) throw new BadRequest(`${g}.ages`, 'add at least one age group')
        if (new Set(ages.map((x) => x.id)).size !== ages.length) throw new BadRequest(`${g}.ages`, 'two age groups share an id')
        const sorted = [...ages].sort((x, y) => x.from - y.from)
        sorted.forEach((x, k) => { if (k && (sorted[k - 1].to == null || sorted[k - 1].to! >= x.from)) throw new BadRequest(`${g}.ages`, 'age groups must not overlap') })
      }
      const sizes = p.basis === 'age' ? arr(p.sizes ?? [], `${g}.sizes`, SL.tiers).map((z, k) => {
        const t = obj(z, `${g}.sizes[${k}]`); only(t, ['from', 'to', 'prices'])
        const from = int(t.from, `${g}.sizes[${k}].from`, 1, SL.count), to = t.to == null || t.to === '' ? null : int(t.to, `${g}.sizes[${k}].to`, from, SL.count)
        const raw = obj(t.prices ?? {}, `${g}.sizes[${k}].prices`)
        const prices = Object.fromEntries(Object.entries(raw).map(([id, v]) => { if (!ages.some((a) => a.id === id)) throw new BadRequest(`${g}.sizes[${k}].prices`, 'unknown age group'); return [id, int(v, `${g}.sizes[${k}].prices.${id}`, 0, SL.price)] }))
        return { from, to, prices }
      }) : []
      // whole-group price: the caps, each one a size the price covers; they must differ, and a whole-group option needs at least one
      const caps = p.basis === 'flat' ? arr(p.caps ?? [], `${g}.caps`, SL.caps).map((z, k) => { const c = obj(z, `${g}.caps[${k}]`); only(c, ['upTo', 'price']); return { upTo: int(c.upTo, `${g}.caps[${k}].upTo`, 1, SL.capacity), price: int(c.price, `${g}.caps[${k}].price`, 0, SL.price) } }).sort((a, b) => a.upTo - b.upTo) : []
      // a whole-group price saved before caps existed covers any group: it becomes one cap as big as allowed, so old catalogs still save
      if (p.basis === 'flat' && !caps.length) caps.push({ upTo: SL.capacity, price: int(p.price, `${g}.price`, 0, SL.price) })
      caps.forEach((c, k) => { if (k && caps[k - 1].upTo === c.upTo) throw new BadRequest(`${g}.caps`, 'two prices cover the same group size') })
      const headRates = p.basis === 'age' ? arr(p.headRates ?? [], `${g}.headRates`, SL.tiers).map((z, k) => {
        const t = obj(z, `${g}.headRates[${k}]`); only(t, ['from', 'to', 'price'])
        const from = int(t.from, `${g}.headRates[${k}].from`, 1, SL.count)
        return { from, to: t.to == null || t.to === '' ? null : int(t.to, `${g}.headRates[${k}].to`, from, SL.count), price: int(t.price, `${g}.headRates[${k}].price`, 0, SL.price) }
      }) : []
      const byRate = [...headRates].sort((x, y) => x.from - y.from)
      byRate.forEach((x, k) => { if (k && (byRate[k - 1].to == null || byRate[k - 1].to! >= x.from)) throw new BadRequest(`${g}.headRates`, 'group sizes must not overlap') })
      if (headRates.length && sizes.length) throw new BadRequest(`${g}.headRates`, 'use either a rate per head or prices by age for each group size, not both')
      const bySize = [...sizes].sort((x, y) => x.from - y.from)
      bySize.forEach((x, k) => { if (k && (bySize[k - 1].to == null || bySize[k - 1].to! >= x.from)) throw new BadRequest(`${g}.sizes`, 'group sizes must not overlap') })
      if (p.overflow != null && p.overflow !== 'split' && p.overflow !== 'last') throw new BadRequest(`${g}.overflow`, 'expected split or last')
      return { id: oid, ...(caps.length ? { caps } : {}), ...(p.basis === 'flat' && p.overflow === 'last' ? { overflow: 'last' as const } : {}), ages: p.basis === 'age' ? ages : [], ...(sizes.length ? { sizes } : {}), ...(headRates.length ? { headRates: byRate } : {}), ...(p.capacity ? { capacity: int(p.capacity, `${g}.capacity`, 0, SL.capacity) } : {}), ...(text(p.category, `${g}.category`, SL.category, true)?.trim() ? { category: text(p.category, `${g}.category`, SL.category, true)!.trim() } : {}), ...limits(p, g), ...(p.upgrade ? { upgrade: bool(p.upgrade, `${g}.upgrade`) } : {}), ...(p.perWay ? { perWay: bool(p.perWay, `${g}.perWay`), ...(p.wayDefault === 1 ? { wayDefault: 1 as const } : {}) } : {}), leg: (p.leg ?? 'arrival') as TransferLeg, name: text(p.name, `${g}.name`, SL.name)!, note: text(p.note, `${g}.note`, SL.note, true) ?? '', price: caps.length ? caps[0].price : int(p.price ?? 0, `${g}.price`, 0, SL.price), basis: p.basis as PriceBasis,
        unitLabel: text(p.unitLabel, `${g}.unitLabel`, SL.unitLabel, true) ?? '', maxQty: int(p.maxQty ?? 1, `${g}.maxQty`, 1, SL.maxQty),
        includes: arr(p.includes ?? [], `${g}.includes`, SL.includes).map((z, k) => text(z, `${g}.includes[${k}]`, SL.include)!) }
    })
    return { id, kind: s.kind as ServiceKind, name: text(s.name, `${f}.name`, SL.name)!, tagline: text(s.tagline, `${f}.tagline`, SL.tagline, true) ?? '', description: text(s.description, `${f}.description`, SL.description, true) ?? '',
      photo: picture(s.photo, `${f}.photo`), ...photoFraming(s, f), visible: bool(s.visible, `${f}.visible`), askDate: bool(s.askDate, `${f}.askDate`), askTime: bool(s.askTime, `${f}.askTime`), detailLabel: text(s.detailLabel, `${f}.detailLabel`, 40, true) ?? '', options,
      airports: arr(s.airports ?? [], `${f}.airports`, SL.airports).map((z, k) => text(z, `${f}.airports[${k}]`, SL.airport)!),
      ...(s.kind === 'transfer' && s.fees ? { fees: feesBody(s.fees, `${f}.fees`) } : {}) }
  })
  return { services }
}

export function sheetWriteBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['on'])
  return { on: bool(o.on, 'on') }
}

/** The Google title and description of each guest page. Empty means automatic. */
export function listingBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['listing'])
  const l = obj(o.listing, 'listing'); only(l, [...SEO_PATHS])
  const out: Record<string, { title: string; description: string }> = {}
  for (const path of SEO_PATHS) {
    if (l[path] === undefined) continue
    const e = obj(l[path], path); only(e, ['title', 'description'])
    const title = text(e.title, `${path}.title`, LISTING_LIMITS.title, true)?.trim() ?? '', description = text(e.description, `${path}.description`, LISTING_LIMITS.description, true)?.trim() ?? ''
    if (title || description) out[path] = { title, description }
  }
  return out
}

export function splitBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['on', 'minNights'])
  return { on: bool(o.on, 'on'), minNights: int(o.minNights ?? 2, 'minNights', 1, SPLIT_LIMITS.minNights) }
}

export function quoteBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['checkIn', 'checkOut', 'rooms', 'promoCode'])
  return { checkIn: date(o.checkIn, 'checkIn'), checkOut: date(o.checkOut, 'checkOut'), rooms: rooms(o.rooms), promoCode: text(o.promoCode, 'promoCode', 40, true) }
}

export function selectionBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['checkIn', 'checkOut', 'rooms', 'note'])
  const checkIn = date(o.checkIn, 'checkIn'), checkOut = date(o.checkOut, 'checkOut')
  if (checkOut <= checkIn) throw new BadRequest('checkOut', 'Check-out must be after check-in.')
  const rs = rooms(o.rooms); if (new Set(rs.map((r) => r.roomId)).size !== rs.length) throw new BadRequest('rooms', 'A room is listed twice.')
  return { checkIn, checkOut, rooms: rs, note: text(o.note, 'note', 300, true) ?? '' }
}

/** Staff change what one or more nights cost. `lines` are positions in the saved quote; amounts are whole pesos. */
export function pricesBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['lines', 'note'])
  if (!Array.isArray(o.lines) || o.lines.length < 1 || o.lines.length > 400) throw new BadRequest('lines', 'Change at least one night.')
  const lines = o.lines.map((x, k) => {
    const l = obj(x, `lines.${k}`); only(l, ['index', 'amount'])
    if (typeof l.index !== 'number' || !Number.isInteger(l.index) || l.index < 0) throw new BadRequest('index', 'Unknown night.')
    if (typeof l.amount !== 'number' || !Number.isInteger(l.amount) || l.amount < 0 || l.amount > 1_000_000) throw new BadRequest('amount', 'Each price must be a whole number of pesos, 0 to 1,000,000.')
    return { index: l.index, amount: l.amount }
  })
  if (new Set(lines.map((l) => l.index)).size !== lines.length) throw new BadRequest('lines', 'A night is listed twice.')
  return { lines, note: text(o.note, 'note', 300, true) ?? '' }
}

/** The optional booking form. Anything left empty is dropped; if all three are empty there is no contact at all. */
function contactBody(v: unknown): { name: string; phone: string; email: string; messenger?: string } | undefined {
  if (v === undefined || v === null) return undefined
  const o = obj(v, 'contact'); only(o, ['name', 'phone', 'email', 'messenger'])
  const name = (text(o.name, 'contact.name', 80, true) ?? '').replace(/\s+/g, ' ').trim()
  const phone = (text(o.phone, 'contact.phone', 30, true) ?? '').trim()
  if (phone && !/^[0-9+()\-.\s]{5,30}$/.test(phone)) throw new BadRequest('contact.phone', 'use digits, spaces, + ( ) - only')
  const mail = (text(o.email, 'contact.email', 120, true) ?? '').trim()
  const addr = mail ? email(mail, 'contact.email') : ''
  const messenger = (text(o.messenger, 'contact.messenger', 80, true) ?? '').replace(/\s+/g, ' ').trim()
  return name || phone || addr || messenger ? { name, phone, email: addr, ...(messenger ? { messenger } : {}) } : undefined
}

/** Who is asking when there is no room: a services-only request. Adults and the ages of the kids. */
function partyBody(v: unknown): { adults: number; kids: number[] } {
  const o = obj(v, 'party'); only(o, ['adults', 'kids'])
  const kids = o.kids == null ? [] : o.kids
  if (!Array.isArray(kids) || kids.length > 10) throw new BadRequest('party.kids', 'expected up to 10 ages')
  return { adults: int(o.adults, 'party.adults', 1, 20), kids: kids.map((k, j) => int(k, `party.kids[${j}]`, 0, 17)) }
}

/** What the guest chose in a package: the choice's id, then "serviceId/optionId". */
function choicesBody(v: unknown): Record<string, string> {
  if (v == null) return {}
  const o = obj(v, 'bundleChoices'), keys = Object.keys(o); if (keys.length > BL.items) throw new BadRequest('bundleChoices', 'too many choices')
  return Object.fromEntries(keys.map((k) => { const [a, b, ...more] = text(o[k], `bundleChoices.${k}`, 130)!.split('/'); if (!a || !b || more.length) throw new BadRequest(`bundleChoices.${k}`, 'a choice is a service and an option'); return [slug(k, `bundleChoices.${k}`), `${slug(a, 'serviceId')}/${slug(b, 'optionId')}`] }))
}

/** A package said per person, as the page worked it out. The server checks it adds up to the real total before keeping it. */
function shareBody(v: unknown) {
  if (v == null) return undefined
  const o = obj(v, 'bundleShare'); only(o, ['adults', 'kids'])
  const a = obj(o.adults, 'bundleShare.adults'); only(a, ['count', 'each', 'amount'])
  const kids = o.kids == null ? [] : o.kids; if (!Array.isArray(kids) || kids.length > 10) throw new BadRequest('bundleShare.kids', 'expected up to 10 children')
  return {
    adults: { count: int(a.count, 'bundleShare.adults.count', 0, 40), each: int(a.each, 'bundleShare.adults.each', 0, 10_000_000), amount: int(a.amount, 'bundleShare.adults.amount', -10_000_000, 10_000_000) },
    kids: kids.map((k, j) => { const x = obj(k, `bundleShare.kids[${j}]`); only(x, ['age', 'amount']); return { age: int(x.age, `bundleShare.kids[${j}].age`, 0, 17), amount: int(x.amount, `bundleShare.kids[${j}].amount`, 0, 10_000_000) } }),
  }
}

/** A booking inquiry: rooms and dates, plus any services. With no rooms it is a services-only request: `party` says who, the dates are the days the services are for, and at least one service or a package is needed. */
export function inquiryBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['idempotencyKey', 'checkIn', 'checkOut', 'rooms', 'party', 'promoCode', 'request', 'shownTotal', 'turnstileToken', 'source', 'website', 'contact', 'extras', 'bundleId', 'bundleChoices', 'bundleShare'])
  const stay = rooms(o.rooms, 0), extras = extrasBody(o.extras), bundleId = o.bundleId == null || o.bundleId === '' ? undefined : slug(o.bundleId, 'bundleId')
  if (!stay.length && !(extras.length || bundleId)) throw new BadRequest('extras', 'Choose a service or a package, or a room.')
  if (stay.length && o.party != null) throw new BadRequest('party', 'party is only for a request without rooms')
  return {
    checkIn: date(o.checkIn, 'checkIn'), checkOut: date(o.checkOut, 'checkOut'), rooms: stay, promoCode: stay.length ? text(o.promoCode, 'promoCode', 40, true) : undefined,
    party: stay.length ? undefined : partyBody(o.party),
    idempotencyKey: text(o.idempotencyKey, 'idempotencyKey', 64)!,
    request: text(o.request, 'request', 200, true),
    contact: contactBody(o.contact),
    extras, bundleId, bundleChoices: choicesBody(o.bundleChoices), bundleShare: shareBody(o.bundleShare),
    shownTotal: o.shownTotal == null ? undefined : int(o.shownTotal, 'shownTotal', 0, 10_000_000),
    turnstileToken: text(o.turnstileToken, 'turnstileToken', 2048, true),
    source: text(o.source, 'source', 80, true),
    trap: typeof o.website === 'string' && o.website.length > 0, // hidden field: only bots fill it
  }
}

export const STATUSES: InquiryStatus[] = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked', 'Lost', 'Cancelled']
export function statusBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['status', 'note', 'checked'])
  if (!STATUSES.includes(o.status as InquiryStatus)) throw new BadRequest('status', 'unknown status')
  if (o.checked !== undefined && typeof o.checked !== 'boolean') throw new BadRequest('checked', 'expected true or false')
  return { status: o.status as InquiryStatus, note: text(o.note, 'note', 500, true), checked: o.checked === true }
}
/** Which real room each line of an inquiry gets, in the same order as its selection. */
export function assignRoomsBody(b: unknown): string[] {
  const o = obj(b, 'body'); only(o, ['rooms'])
  const ids = arr(o.rooms, 'rooms', 30).map((u, i) => text(u, `rooms[${i}]`, 40)!)
  if (new Set(ids).size !== ids.length) throw new BadRequest('rooms', 'A room is listed twice.')
  return ids
}
export function messengerNameBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['name'])
  return { name: (text(o.name, 'name', 80, true) ?? '').trim() || null }
}
export function bookedByBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['staffId'])
  if (o.staffId === null) return { staffId: null as string | null }
  const id = text(o.staffId, 'staffId', 36, false) ?? ''
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new BadRequest('staffId', 'expected a staff id or null')
  return { staffId: id as string | null }
}
export const dateParam = date

// ---------- staff ----------
const USERNAME = /^[a-z0-9._-]{3,32}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const username = (v: unknown, field = 'username') => { const t = text(v, field, 32)!.trim().toLowerCase(); if (!USERNAME.test(t)) throw new BadRequest(field, 'use 3 to 32 letters, numbers, dots, dashes or underscores'); return t }
const email = (v: unknown, field = 'email') => { const t = text(v, field, 120)!.trim().toLowerCase(); if (!EMAIL.test(t)) throw new BadRequest(field, 'expected an email address'); return t }
const name = (v: unknown, field = 'displayName') => { const t = text(v, field, 60)!.trim(); if (t.length < 1) throw new BadRequest(field, 'required'); return t }
const pw = (v: unknown, field: string) => text(v, field, 200)!

export function loginBody(b: unknown) { const o = obj(b, 'body'); only(o, ['username', 'password', 'turnstileToken']); return { username: username(o.username), password: pw(o.password, 'password'), turnstileToken: text(o.turnstileToken, 'turnstileToken', 2048, true) } }
export function verifyBody(b: unknown) { const o = obj(b, 'body'); only(o, ['challengeId', 'code']); const code = text(o.code, 'code', 6)!; if (!/^\d{6}$/.test(code)) throw new BadRequest('code', 'expected 6 digits'); return { challengeId: text(o.challengeId, 'challengeId', 64)!, code } }
export function resendBody(b: unknown) { const o = obj(b, 'body'); only(o, ['challengeId']); return { challengeId: text(o.challengeId, 'challengeId', 64)! } }
export function googleBody(b: unknown) { const o = obj(b, 'body'); only(o, ['accessToken']); return { accessToken: text(o.accessToken, 'accessToken', 4096)! } }
export function passwordBody(b: unknown) { const o = obj(b, 'body'); only(o, ['current', 'next']); return { current: pw(o.current, 'current'), next: pw(o.next, 'next') } }
export function meBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['displayName', 'username'])
  const out: { displayName?: string; username?: string } = {}
  if (o.displayName !== undefined) out.displayName = name(o.displayName)
  if (o.username !== undefined) out.username = username(o.username)
  if (!Object.keys(out).length) throw new BadRequest('body', 'nothing to change')
  return out
}
const jobOf = (v: unknown): Job => { if (!isJob(v)) throw new BadRequest('job', 'expected manager, front, cashier, housekeeping or auditor'); return v }
/** The owner's checklist for every job: for each area none, view or edit. */
export function rolesBody(b: unknown): Record<Job, Grants> {
  const o = obj(b, 'body'); only(o, [...JOBS])
  const out = {} as Record<Job, Grants>
  for (const j of JOBS) {
    const row = o[j] === undefined ? {} : obj(o[j], j); only(row, [...AREAS])
    const g = { ...DEFAULT_GRANTS[j] }
    for (const a of AREAS) {
      const l = row[a]; if (l === undefined) continue
      if (l !== 'none' && l !== 'view' && l !== 'edit') throw new BadRequest(`${j}.${a}`, 'expected none, view or edit')
      g[a] = l
    }
    out[j] = g
  }
  return out
}
export function personCreateBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['kind', 'displayName', 'username', 'email', 'password', 'job'])
  // a super admin with a password has a username like an admin and needs no email; without one they sign in with Google and the email is who they are
  if (o.kind === 'super' && (o.password === undefined || o.password === null || o.password === '')) return { kind: 'google' as const, displayName: name(o.displayName), email: email(o.email) }
  if (o.kind !== 'admin' && o.kind !== 'super') throw new BadRequest('kind', 'expected admin or super')
  return { kind: o.kind as 'admin' | 'super', job: o.kind === 'admin' ? jobOf(o.job ?? 'front') : null, displayName: name(o.displayName), username: username(o.username), email: o.email === undefined || o.email === null || o.email === '' ? null : email(o.email), password: pw(o.password, 'password') }
}
export function personPatchBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['displayName', 'username', 'email', 'active', 'newPassword', 'job', 'unlock'])
  const out: { unlock?: true; job?: Job; displayName?: string; username?: string; email?: string; active?: boolean; newPassword?: string } = {}
  if (o.displayName !== undefined) out.displayName = name(o.displayName)
  if (o.username !== undefined) out.username = username(o.username)
  if (o.email !== undefined) out.email = o.email === '' ? '' : email(o.email)
  if (o.active !== undefined) { if (typeof o.active !== 'boolean') throw new BadRequest('active', 'expected true or false'); out.active = o.active }
  if (o.newPassword !== undefined) out.newPassword = pw(o.newPassword, 'newPassword')
  if (o.job !== undefined) out.job = jobOf(o.job)
  if (o.unlock !== undefined) { if (o.unlock !== true) throw new BadRequest('unlock', 'expected true'); out.unlock = true }
  if (!Object.keys(out).length) throw new BadRequest('body', 'nothing to change')
  return out
}
export function inquiryListQuery(q: URLSearchParams) {
  const status = q.get('status')
  if (status && !STATUSES.includes(status as InquiryStatus)) throw new BadRequest('status', 'unknown status')
  const limit = q.get('limit') == null ? 50 : int(Number(q.get('limit')), 'limit', 1, 100)
  const before = q.get('before') == null ? undefined : int(Number(q.get('before')), 'before', 1, 9_999_999_999_999)
  const search = (q.get('q') ?? '').slice(0, 40)
  return { status: (status as InquiryStatus | null) ?? undefined, limit, before, search: search || undefined, allHotels: q.get('all') === '1' }
}

// ---------- content a super admin edits ----------
import type { Settings } from '@atelevi/domain/types'
import { HIGHLIGHT_ICONS, HIGHLIGHT_MAX } from '@atelevi/domain/highlights'
import { EXPLORE_LIMITS as L, DEFAULT_EXPLORE } from '@atelevi/domain/explore'
const bool = (v: unknown, field: string) => { if (typeof v !== 'boolean') throw new BadRequest(field, 'expected true or false'); return v }
const arr = (v: unknown, field: string, max: number) => { if (!Array.isArray(v) || v.length > max) throw new BadRequest(field, `expected a list of up to ${max}`); return v as unknown[] }
/** Pictures are ours only: an uploaded one, one shipped with the site, or the sample photos from Unsplash. Never a link to any other website. */
const picture = (v: unknown, field: string) => {
  if (v == null || v === '') return ''
  if (typeof v !== 'string' || !/^(\/api\/img\/[0-9a-f-]{36}|\/assets\/[A-Za-z0-9._\-/]{1,100}|https:\/\/images\.unsplash\.com\/[A-Za-z0-9._\-/?=&%]{1,300})$/.test(v)) throw new BadRequest(field, 'expected a picture uploaded here')
  return v
}
const num = (v: unknown, field: string, min: number, max: number) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new BadRequest(field, `expected a number from ${min} to ${max}`); return v }

function exploreBody(v: unknown) {
  const e = obj(v, 'explore'); only(e, ['heroEyebrow', 'heroTitle', 'heroText', 'heroButton', 'story', 'amenities', 'location', 'dining', 'activities', 'tips', 'rules', 'pets', 'faq'])
  const items = (x: unknown, f: string) => arr(x, f, L.items).map((s, i) => text(s, `${f}[${i}]`, L.item)!)
  const chips = (x: unknown, f: string) => arr(x, f, L.chips).map((c, i) => { const o = obj(c, `${f}[${i}]`); only(o, ['icon', 'text']); if (typeof o.icon !== 'string' || !(HIGHLIGHT_ICONS as readonly string[]).includes(o.icon)) throw new BadRequest(`${f}[${i}].icon`, 'pick an icon from the list'); return { icon: o.icon, text: text(o.text, `${f}[${i}].text`, L.chip)! } })
  const sec = <K extends string>(x: unknown, f: string, keys: K[]) => { const o = obj(x, f); only(o, ['title', ...keys]); return o }
  const story = sec(e.story, 'story', ['text']), am = sec(e.amenities, 'amenities', ['items']), lo = sec(e.location, 'location', ['chips']), di = sec(e.dining, 'dining', ['text', 'chips'])
  const ac = sec(e.activities, 'activities', ['items']), ti = sec(e.tips, 'tips', ['items']), ru = sec(e.rules, 'rules', ['items']), pe = sec(e.pets ?? DEFAULT_EXPLORE.pets, 'pets', ['items'])
  const fq = obj(e.faq ?? DEFAULT_EXPLORE.faq, 'faq'); only(fq, ['eyebrow', 'title', 'items'])
  const title = (o: Record<string, unknown>, f: string) => text(o.title, `${f}.title`, L.title)!
  return {
    heroEyebrow: text(e.heroEyebrow, 'heroEyebrow', L.title, true) ?? '', heroTitle: text(e.heroTitle, 'heroTitle', 120)!, heroText: text(e.heroText, 'heroText', 200, true) ?? '', heroButton: text(e.heroButton, 'heroButton', 40)!,
    story: { title: title(story, 'story'), text: text(story.text, 'story.text', L.text, true) ?? '' },
    amenities: { title: title(am, 'amenities'), items: items(am.items, 'amenities.items') },
    location: { title: title(lo, 'location'), chips: chips(lo.chips, 'location.chips') },
    dining: { title: title(di, 'dining'), text: text(di.text, 'dining.text', L.text, true) ?? '', chips: chips(di.chips, 'dining.chips') },
    activities: { title: title(ac, 'activities'), items: items(ac.items, 'activities.items') },
    tips: { title: title(ti, 'tips'), items: items(ti.items, 'tips.items') },
    rules: { title: title(ru, 'rules'), items: items(ru.items, 'rules.items') },
    pets: { title: title(pe, 'pets'), items: items(pe.items, 'pets.items') },
    faq: { eyebrow: text(fq.eyebrow, 'faq.eyebrow', L.title, true) ?? '', title: text(fq.title, 'faq.title', L.title)!, items: arr(fq.items, 'faq.items', L.faq).map((x, i) => { const o = obj(x, `faq.items[${i}]`); only(o, ['q', 'a']); return { q: text(o.q, `faq.items[${i}].q`, L.item)!, a: text(o.a, `faq.items[${i}].a`, L.answer)! } }) },
  }
}

export function siteBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['hotel', 'contact'])
  const h = obj(o.hotel, 'hotel'); only(h, ['name', 'tagline', 'address', 'bannerOn', 'bannerText', 'logo', 'heroImage', 'blocks', 'highlights', 'explore'])
  const blocks = obj(h.blocks ?? {}, 'blocks'); const bl: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(blocks)) { if (!/^[a-z]{2,20}$/.test(k)) throw new BadRequest('blocks', 'unknown section'); bl[k] = bool(v, `blocks.${k}`) }
  const highlights = h.highlights === undefined ? undefined : arr(h.highlights, 'highlights', HIGHLIGHT_MAX).map((x, i) => {
    const e = obj(x, `highlights[${i}]`); only(e, ['icon', 'title', 'text'])
    if (typeof e.icon !== 'string' || !(HIGHLIGHT_ICONS as readonly string[]).includes(e.icon)) throw new BadRequest(`highlights[${i}].icon`, 'pick an icon from the list')
    return { icon: e.icon, title: text(e.title, `highlights[${i}].title`, 40)!, text: text(e.text, `highlights[${i}].text`, 60, true) ?? '' }
  })
  const c = obj(o.contact, 'contact'); only(c, ['messenger', 'whatsapp', 'map'])
  const m = obj(c.map, 'map'); only(m, ['show', 'lat', 'lng'])
  const messenger = text(c.messenger, 'messenger', 80, true) ?? ''
  if (messenger && !/^[A-Za-z0-9.\-_]{3,80}$/.test(messenger)) throw new BadRequest('messenger', 'expected the page name only')
  const whatsapp = (text(c.whatsapp, 'whatsapp', 30, true) ?? '').replace(/[\s+\-()]/g, '')
  if (whatsapp && !/^\d{8,15}$/.test(whatsapp)) throw new BadRequest('whatsapp', 'expected digits with the country code')
  return {
    hotel: { name: text(h.name, 'name', 80)!, tagline: text(h.tagline, 'tagline', 300, true) ?? '', address: text(h.address, 'address', 200, true) ?? '', bannerOn: bool(h.bannerOn, 'bannerOn'), bannerText: text(h.bannerText, 'bannerText', 200, true) ?? '', logo: picture(h.logo, 'logo'), heroImage: picture(h.heroImage, 'heroImage'), blocks: bl, ...(highlights ? { highlights } : {}), ...(h.explore !== undefined ? { explore: exploreBody(h.explore) } : {}) },
    contact: { messenger, whatsapp, map: { show: bool(m.show, 'map.show'), lat: num(m.lat, 'map.lat', -90, 90), lng: num(m.lng, 'map.lng', -180, 180) } },
  }
}

/** an empty link means no video; anything else must be a link a player can open */
/** The colour of a room's tag: #rrggbb, or nothing for the standard one. */
const badgeColor = (v: unknown): string | null => { if (v === undefined || v === null || v === '') return null; if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new BadRequest('badgeColor', 'expected a colour like #00f7c8'); return v.toLowerCase() }
const videoLink = (v: unknown): string | null => { if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return null; if (!videoOf(v)) throw new BadRequest('video', 'paste a YouTube, Vimeo or Facebook video link, or a direct .mp4 link'); return (v as string).trim() }
/** A room's 360 walk-through. An arrow that points at a spot that is not there is dropped, so a tour can never lead nowhere. */
function tourOf(v: unknown): TourSpot[] {
  if (v === undefined || v === null) return []
  const spots = arr(v, 'tour', TOUR_MAX_SPOTS).map((s, i) => {
    const o = obj(s, `tour[${i}]`); only(o, ['id', 'name', 'photo', 'links'])
    const photo = picture(o.photo, `tour[${i}].photo`)
    if (!photo) throw new BadRequest(`tour[${i}].photo`, 'every spot needs its 360 photo')
    return { id: text(o.id, `tour[${i}].id`, 40)!, name: text(o.name, `tour[${i}].name`, 40, true)?.trim() || `Spot ${i + 1}`, photo, raw: o.links === undefined ? [] : arr(o.links, `tour[${i}].links`, TOUR_MAX_LINKS) }
  })
  const ids = new Set(spots.map((s) => s.id))
  if (ids.size !== spots.length) throw new BadRequest('tour', 'two spots have the same id')
  return spots.map(({ raw, ...s }, i) => ({ ...s, links: raw.map((l, j) => { const o = obj(l, `tour[${i}].links[${j}]`); only(o, ['to', 'yaw', 'pitch']); return { to: text(o.to, 'to', 40)!, yaw: num(o.yaw, 'yaw', -180, 180), pitch: num(o.pitch, 'pitch', -90, 90) } }).filter((l) => ids.has(l.to) && l.to !== s.id).map((l) => ({ ...l, yaw: Math.round(l.yaw * 10) / 10, pitch: Math.round(l.pitch * 10) / 10 })) }))
}

export function roomContentBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['rooms'])
  return arr(o.rooms, 'rooms', 40).map((r, i) => {
    const x = obj(r, `rooms[${i}]`); only(x, ['id', 'name', 'tagline', 'floor', 'floorNote', 'description', 'amenities', 'photos', 'focus', 'visible', 'bed', 'size', 'badge', 'badgeColor', 'pets', 'video', 'tour'])
    const tour = tourOf(x.tour)
    const pics = arr(x.photos, 'photos', 20).map((p, j) => ({ p: picture(p, `photos[${j}]`), j })).filter((e) => e.p)
    const fx = x.focus === undefined ? [] : arr(x.focus, 'focus', 20)
    const pct = (v: unknown, f: string, lo: number, hi: number) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new BadRequest(f, 'expected a number'); return Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100 }
    const focus = pics.map((e) => { const v = fx[e.j]; if (v == null) return null; const o = obj(v, `focus[${e.j}]`); only(o, ['x', 'y', 'z']); const z = o.z === undefined ? 1 : pct(o.z, `focus[${e.j}].z`, 0.2, 3); return { x: pct(o.x, `focus[${e.j}].x`, 0, 100), y: pct(o.y, `focus[${e.j}].y`, 0, 100), ...(z !== 1 ? { z } : {}) } })
    return {
      id: text(x.id, 'id', 40)!, name: text(x.name, 'name', 80)!, tagline: text(x.tagline, 'tagline', 160, true) ?? '', floor: text(x.floor, 'floor', 60, true) ?? '', floorNote: text(x.floorNote, 'floorNote', 120, true) ?? '',
      description: text(x.description, 'description', 1500, true) ?? '', bed: text(x.bed, 'bed', 80, true) ?? '', size: text(x.size, 'size', 40, true) ?? '', visible: bool(x.visible, 'visible'),
      amenities: arr(x.amenities, 'amenities', 40).map((a, j) => text(a, `amenities[${j}]`, 60)!),
      photos: pics.map((e) => e.p), ...(focus.some(Boolean) ? { focus } : {}), ...(videoLink(x.video) ? { video: videoLink(x.video)! } : {}), ...(text(x.badge, 'badge', 24, true)?.trim() ? { badge: text(x.badge, 'badge', 24, true)!.trim() } : {}),
      ...(badgeColor(x.badgeColor) ? { badgeColor: badgeColor(x.badgeColor)! } : {}),
      ...(x.pets === undefined ? {} : bool(x.pets, 'pets') ? { pets: true } : {}),
      ...(tour.length ? { tour } : {}),
    }
  })
}

export function unitsBody(b: unknown): string[] {
  const o = obj(b, 'body'); only(o, ['units'])
  const units = arr(o.units, 'units', 30).map((u, i) => text(u, `units[${i}]`, 40)!)
  if (new Set(units).size !== units.length) throw new BadRequest('units', 'a room is listed twice')
  return units
}
export function newRoomBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['name', 'capacity', 'maxExtra', 'extraFee', 'rate', 'sheetName'])
  const capacity = int(o.capacity, 'capacity', 1, 20), maxExtra = int(o.maxExtra, 'maxExtra', 0, 30)
  return { name: text(o.name, 'name', 80)!, capacity, maxExtra, extraFee: maxExtra ? int(o.extraFee, 'extraFee', 0, 10_000_000) : 0, rate: int(o.rate, 'rate', 1, 10_000_000), sheetName: text(o.sheetName, 'sheetName', 80, true) ?? '' }
}

/** The second spreadsheet (month grid): the script link, which day of a stay is the last one written, and how rooms are written in the boxes. */
export function boardBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['url'])
  const url = text(o.url, 'url', 600, true) ?? ''
  if (url && !(url.startsWith('https://script.google.com/') && sheetUrlOk(url))) throw new BadRequest('url', 'Use your Apps Script web app link (https://script.google.com/...).')
  return { url }
}

/** Move a stay to another room (id names the stay), or back: moving it to its own room undoes the move. */
export function moveBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['id', 'toRoom'])
  return { id: text(o.id, 'id', 300, false) as string, toRoom: text(o.toRoom, 'toRoom', 80, false) as string }
}

export function gridBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['url', 'lastDay', 'aliases', 'close'])
  const url = text(o.url, 'url', 600, true) ?? ''
  if (url && !(url.startsWith('https://script.google.com/') && sheetUrlOk(url))) throw new BadRequest('url', 'Use your Apps Script web app link (https://script.google.com/...).')
  if (o.lastDay !== 'leave' && o.lastDay !== 'night') throw new BadRequest('lastDay', 'expected leave or night')
  const a = obj(o.aliases, 'aliases'), aliases: Record<string, string> = {}
  if (Object.keys(a).length > 200) throw new BadRequest('aliases', 'Too many.')
  for (const [raw, v] of Object.entries(a)) {
    // typed any way ("RM-2", "Room 2"): kept the way the readers write it, so "rm 2" and "room 2" are one text
    const k = raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b(?:rms?|rooms?)\s*(?=\d)/g, 'room ').replace(/\b(?:rms?|rooms)\b/g, 'room').replace(/\s+/g, ' ').trim()
    if (!/^[a-z0-9 ]{1,60}$/.test(k)) throw new BadRequest('aliases', 'A room text can only have letters, numbers and spaces.')
    const id = text(v, `aliases.${k}`, 500, true) ?? ''
    const ids = id ? id.split(',') : []
    if (ids.length > 12 || ids.some((x) => !/^[a-z0-9-]{2,40}$/.test(x)) || new Set(ids).size !== ids.length) throw new BadRequest('aliases', 'unknown room')
    aliases[k] = id
  }
  if (o.close !== undefined && typeof o.close !== 'boolean') throw new BadRequest('close', 'expected true or false')
  return { url, lastDay: o.lastDay as 'leave' | 'night', aliases, close: o.close === true }
}

export function sheetBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['url', 'dateOrder', 'names', 'checkout', 'textCounts', 'tabs', 'colors', 'parking'])
  const url = text(o.url, 'url', 600, true) ?? ''
  if (url && !sheetUrlOk(url)) throw new BadRequest('url', 'Use the Publish to web link (https://docs.google.com/...) or your Apps Script web app link (https://script.google.com/...).')
  if (o.dateOrder !== 'mdy' && o.dateOrder !== 'dmy') throw new BadRequest('dateOrder', 'expected mdy or dmy')
  const n = obj(o.names, 'names'); const names: Record<string, string> = {}
  for (const [k, v] of Object.entries(n)) { if (!/^[a-z0-9-]{2,40}$/.test(k)) throw new BadRequest('names', 'unknown room'); const t = text(v, `names.${k}`, 300, true); if (t) names[k] = t }
  if (o.checkout !== 'night' && o.checkout !== 'leave') throw new BadRequest('checkout', 'expected night or leave')
  const colors = (text(o.colors, 'colors', 300, true) ?? '').split(',').map((c) => c.trim().replace('#', '')).filter(Boolean)
  if (colors.some((c) => !/^[0-9a-fA-F]{6}$/.test(c))) throw new BadRequest('colors', 'Colours are written like ff9900, separated by commas.')
  const tabs = (text(o.tabs, 'tabs', 300, true) ?? '').split(',').map((t) => t.trim()).filter(Boolean)
  if (tabs.some((t) => /[&=#?%]/.test(t))) throw new BadRequest('tabs', 'Tab names cannot contain & = # ? %.')
  const parking = (text(o.parking, 'parking', 300, true) ?? '').split(',').map((t) => t.trim()).filter(Boolean)
  if (parking.length > 10 || parking.some((t) => t.length > 40)) throw new BadRequest('parking', 'Up to 10 names, each up to 40 characters.')
  return { url, dateOrder: o.dateOrder as 'mdy' | 'dmy', names, checkout: o.checkout as 'night' | 'leave', textCounts: bool(o.textCounts, 'textCounts'), tabs: tabs.join(','), colors: colors.join(','), parking: parking.join(', ') }
}

export function imageBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['mime', 'data'])
  if (o.mime !== 'image/jpeg' && o.mime !== 'image/png' && o.mime !== 'image/webp') throw new BadRequest('mime', 'expected a JPEG, PNG or WebP picture')
  if (typeof o.data !== 'string' || o.data.length < 100 || o.data.length > 900_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(o.data)) throw new BadRequest('data', 'picture is too large or not valid')
  // the first bytes must really be that picture type, whatever the browser claimed
  const head = atob(o.data.slice(0, 24))
  const ok = o.mime === 'image/jpeg' ? head.startsWith('\xff\xd8\xff') : o.mime === 'image/png' ? head.startsWith('\x89PNG') : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'
  if (!ok) throw new BadRequest('data', 'that file is not the picture type it says')
  return { mime: o.mime as string, data: o.data }
}

/** The developer credit: the name, a web link (or none) and the credit password. A new password is optional. */
export function creditBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['password', 'label', 'url', 'newPassword'])
  const password = text(o.password, 'password', 100, false)!, label = text(o.label, 'label', 40, false)!.trim()
  if (!label) throw new BadRequest('label', 'Write the name to show.')
  const raw = text(o.url, 'url', 300, true)?.trim() ?? '', url = safeUrl(raw)
  if (raw && !url) throw new BadRequest('url', 'Use a web link like https://yourname.com')
  const np = o.newPassword == null || o.newPassword === '' ? '' : text(o.newPassword, 'newPassword', 100, false)!
  if (np && np.length < 8) throw new BadRequest('newPassword', 'The new password needs at least 8 characters.')
  return { password, label, url, newPassword: np }
}

/** What the guest pages report: a random visitor code and up to 25 things the guest did. Nothing else is accepted. */
export function activityBody(b: unknown): { visitor: string; events: ActivityIn[]; src?: string } {
  const o = obj(b, 'body'); only(o, ['visitor', 'events', 'src'])
  const visitor = typeof o.visitor === 'string' && /^[a-z0-9]{8,32}$/.test(o.visitor) ? o.visitor : null
  if (!visitor) throw new BadRequest('visitor', 'Invalid visitor.')
  if (!Array.isArray(o.events) || o.events.length === 0 || o.events.length > ACTIVITY_MAX_BATCH) throw new BadRequest('events', 'Send 1 to 25 events.')
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined)
  const day = (v: unknown) => (typeof v === 'string' && iso.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined)
  const events = o.events.map((raw): ActivityIn => {
    const e = obj(raw, 'event'); only(e, ['kind', 'at', 'page', 'roomId', 'checkIn', 'checkOut', 'adults', 'kids', 'rooms', 'total', 'reason'])
    const kind = (ACTIVITY_KINDS as readonly unknown[]).includes(e.kind) ? (e.kind as ActivityIn['kind']) : null
    if (!kind) throw new BadRequest('kind', 'Unknown kind.')
    const out: ActivityIn = { kind }
    if (typeof e.at === 'number' && Number.isFinite(e.at)) out.at = e.at
    if (kind === 'page') { if (!(PAGE_STEPS as readonly unknown[]).includes(e.page)) throw new BadRequest('page', 'Unknown page.'); out.page = e.page as PageKey }
    if (kind === 'room_view' || kind === 'room_pick') { if (typeof e.roomId !== 'string' || !/^[\w.-]{1,80}$/.test(e.roomId)) throw new BadRequest('roomId', 'Invalid room.'); out.roomId = e.roomId }
    if (kind === 'search' || kind === 'no_rooms') {
      const ci = day(e.checkIn), co = day(e.checkOut), a = num(e.adults, 1, 99), k = num(e.kids, 0, 99), r = num(e.rooms, 1, 99)
      if (!ci || !co || co < ci || a === undefined) throw new BadRequest('search', 'Invalid search.')
      Object.assign(out, { checkIn: ci, checkOut: co, adults: a, kids: k ?? 0, rooms: r ?? 1 })
    }
    if (kind === 'send_fail') {
      if (!(SEND_PROBLEM_KEYS as readonly unknown[]).includes(e.reason)) throw new BadRequest('reason', 'Unknown reason.')
      out.reason = e.reason as SendProblem
    }
    if (kind === 'price') {
      const total = num(e.total, 0, 100_000_000)
      if (total === undefined || (e.page !== 'results' && e.page !== 'review')) throw new BadRequest('price', 'Invalid price.')
      Object.assign(out, { total, page: e.page as PageKey })
    }
    return out
  })
  const src = typeof o.src === 'string' && SRC_RE.test(o.src) ? o.src : undefined   // a word only; anything else is ignored
  return { visitor, events, ...(src ? { src } : {}) }
}

export function maintenanceBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['on', 'message', 'returnDate'])
  const returnDate = o.returnDate == null || o.returnDate === '' ? undefined : date(o.returnDate, 'returnDate')
  return { on: bool(o.on, 'on'), message: text(o.message, 'message', 300, true) ?? '', ...(returnDate ? { returnDate } : {}) }
}

/** How a picture sits in its frame: the frame shape and the point and zoom that stay in view (left out when not set). Shared by services and packages. */
function photoFraming(s: Record<string, unknown>, f: string): { photoRatio?: PhotoRatio; photoFocus?: { x: number; y: number; z?: number } } {
  const out: { photoRatio?: PhotoRatio; photoFocus?: { x: number; y: number; z?: number } } = {}
  if (s.photoRatio != null && s.photoRatio !== '') { if (typeof s.photoRatio !== 'string' || !(PHOTO_RATIOS as readonly string[]).includes(s.photoRatio)) throw new BadRequest(`${f}.photoRatio`, 'pick one of the frame shapes'); out.photoRatio = s.photoRatio as PhotoRatio }
  if (s.photoFocus != null) {
    const o = obj(s.photoFocus, `${f}.photoFocus`); only(o, ['x', 'y', 'z'])
    const n = (x: unknown, k: string, lo: number, hi: number) => { if (typeof x !== 'number' || !Number.isFinite(x)) throw new BadRequest(`${f}.photoFocus.${k}`, 'expected a number'); return Math.round(Math.min(hi, Math.max(lo, x)) * 100) / 100 }
    const z = o.z === undefined ? 1 : n(o.z, 'z', 0.2, 3)
    out.photoFocus = { x: n(o.x, 'x', 0, 100), y: n(o.y, 'y', 0, 100), ...(z !== 1 ? { z } : {}) }
  }
  return out
}

export function settingsBody(b: unknown, roomIds: string[]): { settings: Settings; note: string } {
  const o = obj(b, 'body'); only(o, ['settings', 'note']); const s = obj(o.settings, 'settings')
  only(s, ['version', 'rooms', 'seasons', 'kidRules', 'stayRules', 'promos', 'charges'])
  const rate = (v: unknown, f: string) => int(v, f, 1, 10_000_000)
  const table = (v: unknown, f: string) => { const t = obj(v, f); const out: Record<number, number> = {}; for (const [k, p] of Object.entries(t)) out[int(Number(k), `${f}.${k}`, 1, 20)] = rate(p, `${f}.${k}`); return out }
  const rooms = arr(s.rooms, 'rooms', 40).map((r, i) => {
    const x = obj(r, `rooms[${i}]`); only(x, ['id', 'capacity', 'maxExtra', 'extraFee', 'maxKids', 'units', 'rates'])
    const id = text(x.id, 'id', 40)!; if (!roomIds.includes(id)) throw new BadRequest(`rooms[${i}].id`, 'unknown room')
    const capacity = int(x.capacity, 'capacity', 1, 20), rates = table(x.rates, 'rates')
    // The price list may start at a minimum number of guests (any count below it pays the starting price), but must have no gaps up to the capacity.
    const first = Math.min(...Object.keys(rates).map(Number), capacity + 1)
    if (first > capacity) throw new BadRequest(`rooms[${i}].rates`, `missing the price for ${capacity} guest${capacity > 1 ? 's' : ''}`)
    for (let n = first; n <= capacity; n++) if (!rates[n]) throw new BadRequest(`rooms[${i}].rates`, `missing the price for ${n} guest${n > 1 ? 's' : ''}`)
    return { id, capacity, maxExtra: int(x.maxExtra, 'maxExtra', 0, 30), extraFee: int(x.extraFee, 'extraFee', 0, 10_000_000), ...(x.maxKids == null ? {} : { maxKids: int(x.maxKids, 'maxKids', 0, 30) }), ...(x.units == null || (x.units as unknown[]).length === 0 ? {} : { units: arr(x.units, 'units', 30).map((u, j) => { const uid = text(u, `units[${j}]`, 40)!; if (!roomIds.includes(uid) || uid === id) throw new BadRequest(`rooms[${i}].units`, 'unknown room'); return uid }) }), rates }
  })
  if (new Set(rooms.map((r) => r.id)).size !== rooms.length) throw new BadRequest('rooms', 'a room is listed twice')
  // an identical unit belongs to one listing only, and is not a priced listing itself
  const claimed = rooms.flatMap((r) => r.units ?? [])
  if (new Set(claimed).size !== claimed.length) throw new BadRequest('rooms', 'a room is a unit of two listings')
  if (claimed.some((u) => rooms.some((r) => r.id === u))) throw new BadRequest('rooms', 'a unit cannot also be priced on its own')
  const day = (v: unknown, f: string) => date(v, f)
  const seasons = arr(s.seasons, 'seasons', 60).map((r, i) => {
    const x = obj(r, `seasons[${i}]`); only(x, ['id', 'name', 'start', 'end', 'priority', 'percent', 'rates', 'extraFee'])
    const out: Record<string, unknown> = { id: text(x.id, 'id', 40)!, name: text(x.name, 'name', 60)!, start: day(x.start, 'start'), end: day(x.end, 'end'), priority: int(x.priority, 'priority', 0, 1000) }
    if (out.start! > out.end!) throw new BadRequest(`seasons[${i}]`, 'start is after end')
    if (x.percent !== undefined) out.percent = num(x.percent, 'percent', -90, 500)
    if (x.rates !== undefined) { const rs = obj(x.rates, 'rates'); const m: Record<string, Record<number, number>> = {}; for (const [k, v] of Object.entries(rs)) { if (!roomIds.includes(k)) throw new BadRequest('rates', 'unknown room'); m[k] = table(v, `rates.${k}`) } out.rates = m }
    if (x.extraFee !== undefined) { const ef = obj(x.extraFee, 'extraFee'); const m: Record<string, number> = {}; for (const [k, v] of Object.entries(ef)) { if (!roomIds.includes(k)) throw new BadRequest('extraFee', 'unknown room'); m[k] = int(v, `extraFee.${k}`, 0, 10_000_000) } out.extraFee = m }
    return out
  })
  const kidRules = arr(s.kidRules, 'kidRules', 20).map((r, i) => {
    const x = obj(r, `kidRules[${i}]`); only(x, ['from', 'to', 'type', 'value'])
    if (x.type !== 'free' && x.type !== 'fixed' && x.type !== 'percent') throw new BadRequest('type', 'expected free, fixed or percent')
    const from = int(x.from, 'from', 0, 17), to = int(x.to, 'to', 0, 17); if (from > to) throw new BadRequest(`kidRules[${i}]`, 'from is above to')
    return { from, to, type: x.type, ...(x.value !== undefined ? { value: num(x.value, 'value', 0, 10_000_000) } : {}) }
  })
  const stayRules = arr(s.stayRules, 'stayRules', 60).map((r, i) => {
    const x = obj(r, `stayRules[${i}]`); only(x, ['scope', 'from', 'to', 'nights'])
    const scope = text(x.scope, 'scope', 40)!; if (scope !== 'all' && !roomIds.includes(scope)) throw new BadRequest('scope', 'unknown room')
    return { scope, ...(x.from ? { from: day(x.from, 'from') } : {}), ...(x.to ? { to: day(x.to, 'to') } : {}), nights: int(x.nights, 'nights', 1, 60) }
  })
  const promos = arr(s.promos, 'promos', 60).map((r, i) => {
    const x = obj(r, `promos[${i}]`); only(x, ['id', 'name', 'code', 'type', 'value', 'start', 'end', 'rooms', 'minNights', 'active'])
    if (x.type !== 'percent' && x.type !== 'fixed') throw new BadRequest('type', 'expected percent or fixed')
    const value = num(x.value, 'value', 0, x.type === 'percent' ? 100 : 10_000_000)
    return { id: text(x.id, 'id', 40)!, name: text(x.name, 'name', 80)!, ...(x.code ? { code: text(x.code, 'code', 40)! } : {}), type: x.type, value, start: day(x.start, 'start'), end: day(x.end, 'end'),
      ...(x.rooms ? { rooms: arr(x.rooms, 'rooms', 40).map((id) => { if (typeof id !== 'string' || !roomIds.includes(id)) throw new BadRequest('rooms', 'unknown room'); return id }) } : {}),
      ...(x.minNights !== undefined ? { minNights: int(x.minNights, 'minNights', 1, 60) } : {}), ...(x.active !== undefined ? { active: bool(x.active, 'active') } : {}) }
  })
  const charges = s.charges === undefined ? undefined : arr(s.charges, 'charges', 20).map((r, i) => {
    const x = obj(r, `charges[${i}]`); only(x, ['id', 'name', 'type', 'value', 'per', 'mode', 'active'])
    if (x.type !== 'percent' && x.type !== 'fixed') throw new BadRequest('type', 'expected percent or fixed')
    if (x.mode !== 'added' && x.mode !== 'included') throw new BadRequest('mode', 'expected added or included')
    if (x.per !== undefined && x.per !== 'stay' && x.per !== 'night' && x.per !== 'person') throw new BadRequest('per', 'expected stay, night or person')
    return { id: text(x.id, 'id', 40)!, name: text(x.name, 'name', 60)!, type: x.type, value: num(x.value, 'value', 0, x.type === 'percent' ? 100 : 10_000_000), mode: x.mode, ...(x.per ? { per: x.per } : {}), ...(x.active !== undefined ? { active: bool(x.active, 'active') } : {}) }
  })
  return { settings: { version: 0, rooms, seasons, kidRules, stayRules, promos, ...(charges ? { charges } : {}) } as unknown as Settings, note: text(o.note, 'note', 200, true) ?? '' }
}

export function closuresBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['closures'])
  const list = arr(o.closures, 'closures', 60).map((x, i) => {
    const c = obj(x, `closures[${i}]`); only(c, ['id', 'from', 'to', 'note', 'on'])
    const id = text(c.id, 'id', 40)!; if (!/^[a-z0-9-]{4,40}$/.test(id)) throw new BadRequest(`closures[${i}].id`, 'invalid')
    const from = date(c.from, `closures[${i}].from`), to = date(c.to, `closures[${i}].to`)
    if (to < from) throw new BadRequest(`closures[${i}].to`, 'the last night cannot be before the first')
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 800) throw new BadRequest(`closures[${i}].to`, 'too long')
    if (typeof c.on !== 'boolean') throw new BadRequest(`closures[${i}].on`, 'expected true or false')
    return { id, from, to, note: text(c.note, `closures[${i}].note`, 80, true) ?? '', on: c.on }
  })
  if (new Set(list.map((c) => c.id)).size !== list.length) throw new BadRequest('closures', 'a closed period is listed twice')
  return list
}

/** Staff-only notes about a room: a short label and a category. Never sent to guests. */
export function roomMetaBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['label', 'category', 'off'])
  if (o.off !== undefined && typeof o.off !== 'boolean') throw new BadRequest('off', 'expected true or false')
  return { label: text(o.label, 'label', 40, true) ?? '', category: text(o.category, 'category', 30, true) ?? '', ...(o.off === undefined ? {} : { off: o.off }) }
}

// ---------- expenses (super admins) ----------
const clean = (v: unknown, field: string, max: number) => (text(v, field, max, true) ?? '').replace(/\s+/g, ' ').trim()
export function expenseBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['date', 'scope', 'category', 'description', 'amount', 'method', 'receipt'])
  if (typeof o.amount !== 'number' || !Number.isFinite(o.amount) || o.amount <= 0) throw new BadRequest('amount', 'enter an amount above zero')
  const cents = Math.round(o.amount * 100)
  if (cents > EXPENSE_LIMITS.cents) throw new BadRequest('amount', 'that amount is too large')
  const category = clean(o.category, 'category', EXPENSE_LIMITS.name), method = clean(o.method, 'method', EXPENSE_LIMITS.name)
  if (!category) throw new BadRequest('category', 'pick a category')
  return { date: date(o.date, 'date'), scope: clean(o.scope, 'scope', 80), category, description: clean(o.description, 'description', EXPENSE_LIMITS.description), cents, method, receipt: clean(o.receipt, 'receipt', EXPENSE_LIMITS.receipt) }
}
export function expenseListsBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['categories', 'methods'])
  const list = (v: unknown, field: string, max: number) => {
    if (!Array.isArray(v) || v.length > max) throw new BadRequest(field, `expected a list of up to ${max}`)
    const seen = new Set<string>(), out: string[] = []
    for (const x of v) { const t = clean(x, field, EXPENSE_LIMITS.name); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t) } }
    if (!out.length) throw new BadRequest(field, 'keep at least one')
    return out
  }
  return { categories: list(o.categories, 'categories', EXPENSE_LIMITS.categories), methods: list(o.methods, 'methods', EXPENSE_LIMITS.methods) }
}

// ---------- housekeeping and stock (every staff member) ----------
export function cleanBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['roomId', 'date', 'cleaner', 'status'])
  const status = o.status === undefined ? undefined : o.status
  if (status !== undefined && status !== 'pending' && status !== 'cleaning' && status !== 'ready') throw new BadRequest('status', 'pick a cleaning status')
  if (o.cleaner !== undefined && typeof o.cleaner !== 'string') throw new BadRequest('cleaner', 'expected a name')
  return { roomId: text(o.roomId, 'roomId', 80)!, date: date(o.date, 'date'), ...(o.cleaner === undefined ? {} : { cleaner: clean(o.cleaner, 'cleaner', HK_LIMITS.name) }), ...(status ? { status: status as 'pending' | 'cleaning' | 'ready' } : {}) }
}
export function cleanersBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['cleaners'])
  if (!Array.isArray(o.cleaners) || o.cleaners.length > HK_LIMITS.cleaners) throw new BadRequest('cleaners', `expected a list of up to ${HK_LIMITS.cleaners}`)
  const seen = new Set<string>(), out: string[] = []
  for (const x of o.cleaners) { const t = clean(x, 'cleaners', HK_LIMITS.name); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t) } }
  return { cleaners: out }
}
const qty = (v: unknown, field: string) => { if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > STOCK_LIMITS.qty) throw new BadRequest(field, `expected a whole number from 0 to ${STOCK_LIMITS.qty}`); return v }
export function stockItemBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['name', 'category', 'place', 'unit', 'qty', 'par'])
  const name = clean(o.name, 'name', STOCK_LIMITS.name)
  if (!name) throw new BadRequest('name', 'give the item a name')
  return { name, category: clean(o.category, 'category', STOCK_LIMITS.short), place: clean(o.place, 'place', STOCK_LIMITS.short), unit: clean(o.unit, 'unit', 20) || 'pcs', qty: o.qty === undefined ? 0 : qty(o.qty, 'qty'), par: o.par === undefined ? 0 : qty(o.par, 'par') }
}
export function stockEditBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['name', 'category', 'place', 'unit', 'par'])
  const out: { name?: string; category?: string; place?: string; unit?: string; par?: number } = {}
  if (o.name !== undefined) { out.name = clean(o.name, 'name', STOCK_LIMITS.name); if (!out.name) throw new BadRequest('name', 'give the item a name') }
  if (o.category !== undefined) out.category = clean(o.category, 'category', STOCK_LIMITS.short)
  if (o.place !== undefined) out.place = clean(o.place, 'place', STOCK_LIMITS.short)
  if (o.unit !== undefined) out.unit = clean(o.unit, 'unit', 20) || 'pcs'
  if (o.par !== undefined) out.par = qty(o.par, 'par')
  if (!Object.keys(out).length) throw new BadRequest('body', 'nothing to change')
  return out
}
export function stockAdjustBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['mode', 'amount', 'note'])
  if (o.mode !== 'in' && o.mode !== 'out' && o.mode !== 'set') throw new BadRequest('mode', 'pick in, out or set')
  return { mode: o.mode as 'in' | 'out' | 'set', amount: qty(o.amount, 'amount'), note: clean(o.note, 'note', STOCK_LIMITS.note) }
}

// ---------- payments received ----------
export function paymentBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['date', 'amount', 'method', 'note'])
  if (typeof o.amount !== 'number' || !Number.isFinite(o.amount) || o.amount <= 0) throw new BadRequest('amount', 'enter an amount above zero')
  const cents = Math.round(o.amount * 100)
  if (cents > PAY_LIMITS.cents) throw new BadRequest('amount', 'that amount is too large')
  const method = clean(o.method, 'method', PAY_LIMITS.name)
  if (!method) throw new BadRequest('method', 'pick how it was paid')
  return { date: date(o.date, 'date'), cents, method, note: clean(o.note, 'note', PAY_LIMITS.note) }
}
export function zReadingBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['date', 'float', 'counted', 'note'])
  const money = (v: unknown, f: string) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v * 100 > PAY_LIMITS.cents) throw new BadRequest(f, 'enter an amount, 0 or more'); return Math.round(v * 100) }
  return { date: date(o.date, 'date'), float: money(o.float, 'float'), counted: money(o.counted, 'counted'), note: clean(o.note, 'note', PAY_LIMITS.note) }
}

export function capitalBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['amount', 'since', 'note'])
  if (typeof o.amount !== 'number' || !Number.isFinite(o.amount) || o.amount < 0 || o.amount * 100 > PAY_LIMITS.cents) throw new BadRequest('amount', 'enter the capital, 0 or more')
  return { cents: Math.round(o.amount * 100), since: o.since === '' || o.since == null ? '' : date(o.since, 'since'), note: clean(o.note, 'note', 200) }
}
export function moneyCheckBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['inquiryId', 'on'])
  if (typeof o.inquiryId !== 'string' || !(/^[0-9a-f-]{36}$/.test(o.inquiryId) || isStayKey(o.inquiryId)) || typeof o.on !== 'boolean') throw new BadRequest('inquiryId', 'say which booking and whether it is verified')
  return { inquiryId: o.inquiryId, on: o.on }
}

const pesoCents = (v: unknown, f: string, allowZero = false) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (!allowZero && v === 0) || v * 100 > PAY_LIMITS.cents) throw new BadRequest(f, 'enter an amount in pesos'); return Math.round(v * 100) }
const bookingKey = (v: unknown) => { if (typeof v !== 'string' || !(/^[0-9a-f-]{36}$/.test(v) || isStayKey(v))) throw new BadRequest('key', 'say which booking'); return v }
/** Set or clear the price of a booking. amount null clears it. */
export function bookingPriceBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['key', 'amount'])
  return { key: bookingKey(o.key), cents: o.amount === null ? null : pesoCents(o.amount, 'amount', true) }
}
export function bookingPaymentBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['key', 'date', 'amount', 'method', 'note'])
  const p = paymentBody({ date: o.date, amount: o.amount, method: o.method, note: o.note })
  return { key: bookingKey(o.key), ...p }
}
export function manualBookingBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['guest', 'roomId', 'from', 'to', 'amount', 'note'])
  const guest = clean(o.guest, 'guest', 80); if (!guest) throw new BadRequest('guest', 'enter the guest name')
  if (typeof o.roomId !== 'string' || !o.roomId || o.roomId.length > 60) throw new BadRequest('roomId', 'pick a room')
  const from = date(o.from, 'from'), to = date(o.to, 'to'); if (to <= from) throw new BadRequest('to', 'check-out must be after check-in')
  return { guest, roomId: o.roomId, from, to, cents: o.amount === null || o.amount === undefined ? null : pesoCents(o.amount, 'amount', true), note: clean(o.note, 'note', 200) }
}

export function hideBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['key', 'hidden'])
  if (typeof o.hidden !== 'boolean') throw new BadRequest('hidden', 'say whether to hide or restore it')
  return { key: bookingKey(o.key), hidden: o.hidden }
}

export function masterBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['on'])
  if (typeof o.on !== 'boolean') throw new BadRequest('on', 'expected true or false')
  return { on: o.on }
}

const planId = (v: unknown, f: string) => text(v, f, 400)!
/** the request's JSON, or a 400 */
export const body = async (req: Request) => req.json().catch(() => { throw new BadRequest('body', 'expected JSON') })
export function plannerStayBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['id', 'roomId', 'from', 'to'])
  const out: { id: string; roomId?: string; from?: string; to?: string } = { id: planId(o.id, 'id') }
  if (o.roomId !== undefined) out.roomId = text(o.roomId, 'roomId', 80)!
  if (o.from !== undefined) out.from = date(o.from, 'from')
  if (o.to !== undefined) out.to = date(o.to, 'to')
  if (out.roomId === undefined && out.from === undefined && out.to === undefined) throw new BadRequest('body', 'nothing to change')
  return out
}
export function plannerAddBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['roomId', 'from', 'to', 'text', 'price'])
  const t = text(o.text, 'text', 300)!.replace(/\r/g, '').trim()
  if (!t.split('\n')[0].trim()) throw new BadRequest('text', 'enter the guest’s name')
  let cents: number | null = null
  if (o.price !== undefined && o.price !== null && o.price !== '') {
    if (typeof o.price !== 'number' || !Number.isFinite(o.price) || o.price < 0 || o.price > 10_000_000) throw new BadRequest('price', 'enter the price as a number')
    cents = Math.round(o.price * 100)
  }
  return { roomId: text(o.roomId, 'roomId', 80)!, from: date(o.from, 'from'), to: date(o.to, 'to'), text: t, cents }
}
export function plannerRemoveBody(b: unknown) { const o = obj(b, 'body'); only(o, ['id']); return { id: planId(o.id, 'id') } }
export function plannerUndoBody(b: unknown) { const o = obj(b, 'body'); only(o, ['editId']); return { editId: text(o.editId, 'editId', 60)! } }

/** The packages a super admin saves. Everything is checked; ids must be unique. Which services exist is checked when a guest books. */
export function bundlesBody(b: unknown): Bundle[] {
  const o = obj(b, 'body'); only(o, ['bundles'])
  const ids = new Set<string>()
  return arr(o.bundles, 'bundles', BL.bundles).map((x, i) => {
    const f = `bundles[${i}]`, p = obj(x, f); only(p, ['id', 'name', 'tagline', 'description', 'photo', 'photoFocus', 'photoRatio', 'visible', 'items', 'offer', 'stackable'])
    const id = slug(p.id, `${f}.id`); if (ids.has(id)) throw new BadRequest(`${f}.id`, 'two packages share an id'); ids.add(id)
    /** the optional pesos-off-per-guest on an item (left out when 0) */
    const head = (it: Record<string, unknown>, g: string) => { const n = int(it.perHead ?? 0, `${g}.perHead`, 0, BL.value); return n > 0 ? { perHead: n } : {} }
    const items = arr(p.items, `${f}.items`, BL.items).map((y, j): BundleItemSpec => {
      const g = `${f}.items[${j}]`, it = obj(y, g)
      if (it.type === 'room') {
        only(it, ['type', 'minNights', 'maxNights', 'roomIds', 'perHead', 'singleRoom'])
        const min = int(it.minNights, `${g}.minNights`, 1, BL.nights), max = int(it.maxNights ?? 0, `${g}.maxNights`, 0, BL.nights)
        if (max && max < min) throw new BadRequest(`${g}.maxNights`, 'the most nights cannot be below the fewest')
        return { type: 'room', minNights: min, maxNights: max, roomIds: arr(it.roomIds ?? [], `${g}.roomIds`, 40).map((r, k) => slug(r, `${g}.roomIds[${k}]`)), ...head(it, g), ...(bool(it.singleRoom ?? false, `${g}.singleRoom`) ? { singleRoom: true } : {}) }
      }
      if (it.type === 'service') { only(it, ['type', 'serviceId', 'optionId', 'perHead', 'free']); return { type: 'service', serviceId: slug(it.serviceId, `${g}.serviceId`), optionId: slug(it.optionId, `${g}.optionId`), ...head(it, g), ...(bool(it.free ?? false, `${g}.free`) ? { free: true } : {}) } }
      if (it.type === 'choice') {
        only(it, ['type', 'id', 'label', 'options', 'perHead', 'free'])
        const options = arr(it.options, `${g}.options`, BL.items).map((o, k) => { const x = obj(o, `${g}.options[${k}]`); only(x, ['serviceId', 'optionId']); return { serviceId: slug(x.serviceId, `${g}.options[${k}].serviceId`), optionId: slug(x.optionId, `${g}.options[${k}].optionId`) } })
        if (!options.length) throw new BadRequest(`${g}.options`, 'a choice needs at least one option')
        return { type: 'choice', id: slug(it.id, `${g}.id`), label: text(it.label, `${g}.label`, BL.name)!, options, ...head(it, g), ...(bool(it.free ?? false, `${g}.free`) ? { free: true } : {}) }
      }
      throw new BadRequest(`${g}.type`, 'unknown item')
    })
    if (new Set(items.filter((i) => i.type === 'choice').map((i) => (i as { id: string }).id)).size !== items.filter((i) => i.type === 'choice').length) throw new BadRequest(`${f}.items`, 'two choices share an id')
    if (items.filter((i) => i.type === 'room').length > 1) throw new BadRequest(`${f}.items`, 'a package has one stay item')
    const of = obj(p.offer, `${f}.offer`); only(of, ['kind', 'value'])
    if (!['percent', 'save', 'total', 'none'].includes(of.kind as string)) throw new BadRequest(`${f}.offer.kind`, 'unknown offer')
    const kind = of.kind as Bundle['offer']['kind'], value = kind === 'none' ? 0 : int(of.value, `${f}.offer.value`, kind === 'total' ? 0 : 1, kind === 'percent' ? 100 : BL.value)
    if (kind === 'none' && !items.some((i) => (i.perHead ?? 0) > 0 || ('free' in i && i.free))) throw new BadRequest(`${f}.offer`, 'a package needs a saving: an overall one, an amount per person, or a free item')
    return { id, name: text(p.name, `${f}.name`, BL.name)!, tagline: text(p.tagline, `${f}.tagline`, BL.tagline, true) ?? '', description: text(p.description, `${f}.description`, BL.description, true) ?? '',
      photo: picture(p.photo, `${f}.photo`), ...photoFraming(p, f), visible: bool(p.visible, `${f}.visible`), stackable: bool(p.stackable ?? false, `${f}.stackable`), items, offer: { kind, value } }
  })
}

/** The guest reviews a super admin copied from Facebook. No guest names, by house rule. */
export function reviewsBody(b: unknown): Review[] {
  const o = obj(b, 'body'); only(o, ['reviews'])
  const ids = new Set<string>()
  return arr(o.reviews, 'reviews', RL.reviews).map((x, i) => {
    const f = `reviews[${i}]`, r = obj(x, f); only(r, ['id', 'text', 'label', 'month', 'visible'])
    const id = slug(r.id, `${f}.id`); if (ids.has(id)) throw new BadRequest(`${f}.id`, 'two reviews share an id'); ids.add(id)
    const t = text(r.text, `${f}.text`, RL.text)!.trim(); if (!t) throw new BadRequest(`${f}.text`, 'a review needs its words')
    const month = text(r.month ?? '', `${f}.month`, 7, true) ?? ''; if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequest(`${f}.month`, 'expected a month like 2026-03')
    if (typeof r.visible !== 'boolean') throw new BadRequest(`${f}.visible`, 'expected true or false')
    return { id, text: t, label: (text(r.label ?? '', `${f}.label`, RL.label, true) ?? '').trim(), month, visible: r.visible }
  })
}

/** The fewest and the most people an option takes. 0 or missing means no limit. */
function limits(p: Record<string, unknown>, g: string): { minPax?: number; maxPax?: number } {
  const lo = p.minPax == null ? 0 : int(p.minPax, `${g}.minPax`, 0, SL.capacity), hi = p.maxPax == null ? 0 : int(p.maxPax, `${g}.maxPax`, 0, SL.capacity)
  if (lo && hi && lo > hi) throw new BadRequest(`${g}.minPax`, 'the fewest people is more than the most')
  return { ...(lo ? { minPax: lo } : {}), ...(hi ? { maxPax: hi } : {}) }
}

/** A hotel as a super admin saves it. The id is the web address of the hotel and never changes; it is made from the name when the hotel is added. */
export function hotelBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['name', 'area', 'address', 'description', 'stars', 'photo', 'mode', 'markupPct', 'markupFixed', 'contact', 'notes', 'active', 'sortOrder'])
  const name = text(o.name, 'name', 80)!.trim(); if (name.length < 2) throw new BadRequest('name', 'The hotel needs a name.')
  const c = o.contact == null ? {} : obj(o.contact, 'contact'); only(c, ['person', 'phone', 'email'])
  if (o.mode !== 'live' && o.mode !== 'request') throw new BadRequest('mode', 'Choose Live or On request.')
  const stars = o.stars == null || o.stars === '' ? null : int(o.stars, 'stars', 1, 5)
  const markupPct = Math.round(num(o.markupPct ?? 0, 'markupPct', 0, 300) * 100) / 100
  return {
    name, area: (text(o.area, 'area', 80, true) ?? '').trim(), address: (text(o.address, 'address', 200, true) ?? '').trim(), description: (text(o.description, 'description', 2000, true) ?? '').trim(),
    stars, photo: picture(o.photo, 'photo'), mode: o.mode as 'live' | 'request', markupPct, markupFixed: int(o.markupFixed ?? 0, 'markupFixed', 0, 100_000),
    contact: { person: (text(c.person, 'contact.person', 120, true) ?? '').trim(), phone: (text(c.phone, 'contact.phone', 40, true) ?? '').trim(), email: (text(c.email, 'contact.email', 120, true) ?? '').trim() },
    notes: (text(o.notes, 'notes', 3000, true) ?? '').trim(), active: o.active == null ? true : bool(o.active, 'active'), sortOrder: int(o.sortOrder ?? 0, 'sortOrder', 0, 9999),
  }
}

export function stayMarkBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['key', 'status'])
  const status = o.status === null ? null : isMark(o.status) ? o.status : (() => { throw new BadRequest('status', 'pick checked in, no show, checked out, or none') })()
  return { key: text(o.key, 'key', 200)!, status }
}
