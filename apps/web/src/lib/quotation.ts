// The two pieces of text staff paste into Messenger: the quotation, and the Room booking form.
// Plain text only, so it looks the same in any chat.
import { dn } from '@atelevi/domain/bundles'
import { fmtLong, fmtShort, fmtWeekday } from '@atelevi/domain/dates'
import { describeExtra, type ExtraLine, type PackageQuote } from '@atelevi/domain/services'
import { DEFAULT_FORMATS, fillTemplate, type Formats } from '@atelevi/domain/formats'
import type { Contact, QuoteOk, RoomSelection } from '@atelevi/domain/types'

const peso = (n: number) => '₱' + Math.round(n).toLocaleString('en-US')
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Group the engine's night-by-night lines into one readable line per room. */
/** The engine writes one run of lines per selected room, each starting on its first night. Split them by position, not by room id: identical rooms are priced as their listing, so two of them share one id. */
export function entryLines(q: QuoteOk): QuoteOk['lines'][] {
  const chunks: QuoteOk['lines'][] = []
  for (const l of q.lines) { if (l.kind === 'room' && (l.piece != null ? l.piece === chunks.length : l.date === q.lines[0].date)) chunks.push([]); chunks[chunks.length - 1]?.push(l) }
  return chunks
}

/** The lines of the n-th selected room, grouped into readable amounts. */
export function groupRoom(q: QuoteOk, n: number) {
  const mine = entryLines(q)[n] ?? []
  const nightly = mine.filter((l) => l.kind === 'room')
  const segs: { amount: number; n: number; season?: string }[] = []
  for (const l of nightly) {
    const last = segs[segs.length - 1]
    if (last && last.amount === l.amount && last.season === l.seasonName) last.n++
    else segs.push({ amount: l.amount, n: 1, season: l.seasonName })
  }
  return { roomTotal: nightly.reduce((a, l) => a + l.amount, 0), kidTotal: mine.filter((l) => l.kind === 'kid').reduce((a, l) => a + l.amount, 0), segs, extra: nightly[0]?.extra ?? 0, adults: nightly[0]?.adults ?? 0 }
}

export interface QuoteSource {
  ref: string; checkIn: string; checkOut: string; adults: number; kids: number[]; selection: RoomSelection[]; quote: QuoteOk
  contact?: Contact | null; request?: string | null
}

const pax = (i: QuoteSource) => `${plural(i.adults, 'adult')}${i.kids.length ? `, ${plural(i.kids.length, 'kid')} (age ${i.kids.join(', ')})` : ''}`

/** The hotel's own Room booking form, filled in with what the guest entered. Blank lines stay blank for the guest to complete. */
export function buildBookingForm(i: QuoteSource, fmt: Formats = DEFAULT_FORMATS): string {
  const c = i.contact
  return fillTemplate(fmt.bookingForm, {
    lead_guest: c?.name ?? '', phone: c?.phone ?? '', email: c?.email ?? '', pax: `${i.adults + i.kids.length}${i.kids.length ? ` (${pax(i)})` : ''}`,
    arrival_date: fmtLong(i.checkIn), return_date: fmtLong(i.checkOut), rooms: i.selection.length,
  })
}

/** Share of the total the guest pays to hold the booking. */
export const DOWNPAYMENT_PERCENT = 50
const num = (n: number) => Math.round(n).toLocaleString('en-US')

/** Runs of nights that cost the same, so a stay across two seasons becomes two lines. */
const runs = (amounts: number[]) => {
  const out: { amount: number; n: number }[] = []
  for (const a of amounts) { const last = out[out.length - 1]; if (last && last.amount === a) last.n++; else out.push({ amount: a, n: 1 }) }
  return out
}

/** One extra service in the short style: "Transfer: Arrival pickup  1,500 x 2 vans  Dec 20 2:30 PM". */
const extraText = (l: ExtraLine) => {
  const how = l.basis === 'age' ? ` ${(l.groups ?? []).map((g) => `${num(g.price)} x ${g.n} ${g.label}`).join(' + ')}` : l.basis === 'person' ? ` ${num(l.price)} x ${l.qty} pax` : l.basis === 'unit' ? ` ${num(l.price)} x ${plural(l.qty, l.unitLabel || 'unit')}` : l.parts ? ` ${l.parts.length === 1 ? `${num(l.price)} for up to ${l.parts[0].upTo} pax` : l.parts.map((p) => `${num(p.price)} for ${p.n} pax`).join(' + ')}` : ` ${num(l.price)}`
  const when = describeExtra(l, fmtShort, clockText, false).join('; ')
  const fees = (l.fees ?? []).map((f) => ` + ${f.label} ${num(f.amount)}`).join('')
  return `${l.service}: ${l.option}${how}${fees}${when ? `  ${when}` : ''}`
}
const clockText = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }

/** "4D3N - December 25-28, 2027": the stay in the travel-trade way. */
function stayText(i: QuoteSource): string {
  const month = (d: string) => new Date(d + 'T00:00:00Z').toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
  const [y1, m1, d1] = i.checkIn.split('-').map(Number), [y2, m2, d2] = i.checkOut.split('-').map(Number)
  const nights = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5)
  const range = y1 === y2 && m1 === m2 ? `${month(i.checkIn)} ${d1}-${d2}, ${y2}` : y1 === y2 ? `${month(i.checkIn)} ${d1} - ${month(i.checkOut)} ${d2}, ${y2}` : `${month(i.checkIn)} ${d1}, ${y1} - ${month(i.checkOut)} ${d2}, ${y2}`
  return `${dn(nights)} - ${range}`
}

/** A child's age the way the team writes it: a baby under one is an Infant, the rest "9yo". */
const ageText = (a: number) => (a < 1 ? 'Infant' : `${a}yo`)

/** The pieces of the package quotation: its name, the stay, the rooms when there are several, and the price per person (each adult, each child). */
function packagePieces(p: PackageQuote, i: QuoteSource, roomName: (id: string) => string) {
  const kids = new Map<number, number[]>()
  for (const k of p.kids) kids.set(k.amount, [...(kids.get(k.amount) ?? []), k.age])
  return {
    package_name: p.name.toUpperCase(), stay: i.checkOut > i.checkIn ? stayText(i) : '',
    room_list: i.selection.length > 1 ? i.selection.map((r) => `${roomName(r.roomId)}  ${r.adults + (r.extra ?? 0)} pax${r.kids?.length ? ` + ${r.kids.map(ageText).join(' + ')}` : ''}`).join('\n') : '',
    prices: [`${num(p.adults.each)} x ${p.adults.count} pax adult`, ...[...kids].map(([amount, ages]) => `${amount ? num(amount) : 'Free'} x ${ages.length} pax ${ages.map(ageText).join(' + ')}`)].join('\n'),
  }
}

/** What the package includes: the stay, then each service on the booking (the one the guest chose too). */
const packageIncludes = (lines: ExtraLine[]) => lines.map((l) => l.option).join('\n')

/** What staff send the guest to confirm, in the short style the team already uses:
 *    2,800 x 2 nights for 4 pax + 2yo
 *    500 x 2 nights  extra 1
 *
 *    6,600 Total
 *
 *    Dp 3,300 (50%)
 */
export function buildQuotation(i: QuoteSource, roomName: (id: string) => string, _hotelName: string, withForm: boolean, fmt: Formats = DEFAULT_FORMATS): string {
  const q = i.quote, many = i.selection.length > 1
  const chunks = entryLines(q)
  const blocks = i.selection.map((r, n) => {
    const mine = chunks[n] ?? []
    const room = mine.filter((l) => l.kind === 'room'), kids = mine.filter((l) => l.kind === 'kid')
    const pax = r.adults + (r.extra ?? 0), ages = (r.kids ?? []).map((a) => `${a}yo`)
    const hasSplit = room.some((l) => l.extraAmount != null)
    const base = runs(room.map((l) => l.amount - (l.extraAmount ?? 0)))
    const extra = hasSplit ? runs(room.map((l) => l.extraAmount ?? 0)).filter((x) => x.amount > 0) : []
    const lines = [
      ...base.map((x, k) => `${num(x.amount)} x ${plural(x.n, 'night')}${k === 0 ? ` for ${pax} pax${ages.length ? ` + ${ages.join(' + ')}` : ''}` : ''}`),
      ...extra.map((x) => `${num(x.amount)} x ${plural(x.n, 'night')}  extra ${r.extra}`),
      ...runs(room.map((l) => kids.filter((k) => k.date === l.date).reduce((t, k) => t + k.amount, 0))).filter((x) => x.amount > 0).map((x) => `${num(x.amount)} x ${plural(x.n, 'night')}  kid${(r.kids ?? []).length > 1 ? 's' : ''}`),
    ]
    return many || r.slot != null ? [`${roomName(r.roomId)}${r.slot != null ? ` ${fmtShort(r.from!)} - ${fmtShort(r.to!)}` : ''}`, ...lines] : lines
  })
  const ex = q.extras?.lines ?? [], grand = q.total + (q.extras?.total ?? 0), pkg = q.extras?.package
  const dp = Math.round(grand * DOWNPAYMENT_PERCENT / 100) // the down payment covers the extra services too
  const adjust = [...(q.discount > 0 ? [`${q.promoName} -${num(q.discount)}`] : []), ...q.charges.map((c) => `${c.name} ${c.mode === 'added' ? '+' : ''}${num(c.amount)}${c.mode === 'included' ? ' (included)' : ''}`)]
  const form = withForm ? buildBookingForm(i, fmt) : ''
  if (pkg) { // a package is quoted in its own order: price, total, down payment, then what is included
    const p = packagePieces(pkg, i, roomName)
    return fillTemplate(fmt.packageQuotation, { ...p, prices: [p.prices, ...adjust].join('\n'), total: num(grand), down_payment: num(dp), dp_percent: DOWNPAYMENT_PERCENT, inclusions: packageIncludes(ex), booking_form: form })
  }
  if (!i.selection.length) { // transfers and activities asked for without a room
    return fillTemplate(fmt.requestQuotation, { extras: [...ex.map(extraText), ...(q.extras?.adjustments ?? []).map((a) => `${a.label} -${num(-a.amount)}`)].join('\n'), total: num(grand), down_payment: num(dp), dp_percent: DOWNPAYMENT_PERCENT, booking_form: form })
  }
  return fillTemplate(fmt.quotation, {
    rooms: [blocks.map((b) => b.join('\n')).join('\n\n'), ...(q.discount > 0 ? [`${q.promoName} -${num(q.discount)}`] : []), ...q.charges.map((c) => `${c.name} ${c.mode === 'added' ? '+' : ''}${num(c.amount)}${c.mode === 'included' ? ' (included)' : ''}`)].join('\n'),
    extras: [...ex.map(extraText), ...(q.extras?.adjustments ?? []).map((a) => `${a.label} -${num(-a.amount)}`)].join('\n'), total: num(grand), down_payment: num(dp), dp_percent: DOWNPAYMENT_PERCENT, booking_form: withForm ? buildBookingForm(i, fmt) : '',
  })
}
