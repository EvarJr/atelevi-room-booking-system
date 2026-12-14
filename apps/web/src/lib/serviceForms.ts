// The two forms the team already sends guests for transfers and activities, filled in from what the guest entered.
// Plain text so it looks the same in any chat. A blank after the colon is left for the guest to complete.
import { fmtLong, toDay } from '@atelevi/domain/dates'
import { DEFAULT_FORMATS, fillTemplate, type Formats } from '@atelevi/domain/formats'
import type { ExtraLine } from '@atelevi/domain/services'
import type { Contact } from '@atelevi/domain/types'

export interface FormSource { checkIn: string; adults: number; kids: number[]; contact?: Contact | null; lines: ExtraLine[] }

const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const at = (d?: string, t?: string) => [d && fmtLong(d), t && clock(t)].filter(Boolean).join(' ')
const v = (x: string | number | undefined | null) => (x == null ? '' : String(x))
const TITLE = { arrival: 'ARRIVAL TRANSFER', departure: 'DEPARTURE TRANSFER', both: 'ROUNDTRIP TRANSFER' } as const

/** Who is travelling, as the form wants it. What the guest typed wins; otherwise it comes from the booking. */
const travellers = (i: FormSource, l: ExtraLine) => ({
  adults: l.adults ?? i.adults, kids45: l.kids45 ?? i.kids.filter((a) => a >= 4 && a <= 5).length, kids3: l.kids3 ?? i.kids.filter((a) => a <= 3).length, ids: l.foreignIds ?? 0,
})

/** The activities booked with a stay, by day counted from check-in. Several on one day share a line. */
function activityDays(i: FormSource): { day: number; what: string; date: string }[] {
  const acts = i.lines.filter((l) => l.kind === 'activity' && l.date).sort((a, b) => a.date!.localeCompare(b.date!))
  const days = new Map<number, { what: string[]; date: string }>()
  for (const a of acts) { const n = toDay(a.date!) - toDay(i.checkIn) + 1, d = days.get(n) ?? { what: [], date: fmtLong(a.date!) }; d.what.push(`${a.option}${a.time ? ` ${clock(a.time)}` : ''}`); days.set(n, d) }
  return [...days].sort((a, b) => a[0] - b[0]).map(([day, d]) => ({ day, what: d.what.join(', '), date: d.date }))
}
/** The ACTIVITY DETAILS block, or nothing when no activity was booked. */
const activityBlock = (i: FormSource, fmt: Formats) => {
  const days = activityDays(i)
  return days.length ? fillTemplate(fmt.activityDetails, { days: days.map((d) => fillTemplate(fmt.activityDay, { day: d.day, activity: d.what, date: d.date })).join('\n\n') }) : ''
}

/** A transfer form in the hotel's layout. `withActivities` adds the activity block (once per message, on the first transfer). */
export function buildTransferForm(i: FormSource, l: ExtraLine, hotel: string, fmt: Formats = DEFAULT_FORMATS, withActivities = true): string {
  const leg = l.leg ?? 'arrival', c = i.contact, tr = travellers(i, l)
  const n = (id: string, fallback: number) => (l.groups ? l.groups.find((g) => g.id === id)?.n ?? fallback : fallback)
  const main = { a: l.airport, f: l.flight, d: l.date, t: l.time } // the first trip: the arrival, or the departure when that is the only one
  const template = leg === 'both' ? fmt.transferBoth : leg === 'arrival' ? fmt.transferArrival : fmt.transferDeparture
  return fillTemplate(template, {
    hotel, lead_guest: v(c?.name), phone: v(c?.phone), email: v(c?.email), airport: v(main.a), flight: v(main.f), date_time: at(main.d, main.t),
    adults: n('adults', tr.adults), foreign_ids: tr.ids, kids_4_5: n('kids-4-5', tr.kids45), kids_below_3: n('below-3', tr.kids3),
    return_airport: v(l.airport2), return_flight: v(l.flight2), return_date_time: at(l.date2, l.time2), activity_details: withActivities ? activityBlock(i, fmt) : '',
  })
}

/** The form for an activity booked without a transfer. */
export function buildActivityForm(i: FormSource, l: ExtraLine, hotel: string, fmt: Formats = DEFAULT_FORMATS): string {
  const c = i.contact
  return fillTemplate(fmt.activityForm, {
    lead_guest: v(c?.name), phone: v(c?.phone), email: v(c?.email), hotel, date_time: at(l.date, l.time),
    persons: `${l.persons ?? l.qty}${l.groups ? ` (${l.groups.map((g) => `${g.label} ${g.n}`).join(', ')})` : ''}`, activity: `${l.option}${l.includes.length ? ` (${l.includes.join(', ')})` : ''}`,
  })
}

/** Every form a guest's extras call for, for the inquiry message: one per transfer (the activities listed once, under the first), and one per activity when there is no transfer. */
export function buildServiceForms(i: FormSource, hotel: string, fmt: Formats = DEFAULT_FORMATS): string[] {
  const transfers = i.lines.filter((l) => l.kind === 'transfer'), acts = i.lines.filter((l) => l.kind === 'activity')
  if (transfers.length) return transfers.map((l, k) => buildTransferForm(i, l, hotel, fmt, k === 0))
  return acts.map((l) => buildActivityForm(i, l, hotel, fmt))
}
