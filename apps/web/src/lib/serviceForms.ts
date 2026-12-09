// The two forms the team already sends guests for transfers and activities, filled in from what the guest entered.
// Plain text so it looks the same in any chat. A blank after the colon is left for the guest to complete.
import { fmtLong, toDay } from '@atelevi/domain/dates'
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

/** "Day1(Activity/date): Island hopping, Jan 14, 2027" for each day with an activity, counted from check-in. */
function activityDays(i: FormSource): string[] {
  const acts = i.lines.filter((l) => l.kind === 'activity' && l.date).sort((a, b) => a.date!.localeCompare(b.date!))
  const days = new Map<number, string[]>()
  for (const a of acts) { const n = toDay(a.date!) - toDay(i.checkIn) + 1; days.set(n, [...(days.get(n) ?? []), `${a.option}${a.time ? ` ${clock(a.time)}` : ''}`]) }
  return [...days].sort((a, b) => a[0] - b[0]).map(([n, what]) => `Day${n}(Activity/date): ${what.join(', ')}, ${fmtLong(acts.find((a) => toDay(a.date!) - toDay(i.checkIn) + 1 === n)!.date!)}`)
}

export function buildTransferForm(i: FormSource, l: ExtraLine, hotel: string): string {
  const leg = l.leg ?? 'arrival', c = i.contact, tr = travellers(i, l)
  const arrival = [
    'Arrival:', `Lead Guest: ${v(c?.name)}`, `Cp #: ${v(c?.phone)}`, `Email: ${v(c?.email)}`, `Hotel: ${hotel}`,
    `Flight #: ${v(l.flight)}`, `Airport: ${v(l.airport)}`, `Arrival date/time: ${at(l.date, l.time)}`,
    ...(l.groups ? [...l.groups.map((g) => `${g.label}: ${g.n}`), `No of Foreign ID: holder: ${tr.ids}`]
      : [`Adults: ${tr.adults}`, `No of Foreign ID: holder: ${tr.ids}`, `Kids(4-5years old): ${tr.kids45}`, `Kids below 3: ${tr.kids3}`]),
  ]
  const back = leg === 'both' ? { a: l.airport2, f: l.flight2, d: l.date2, t: l.time2 } : { a: l.airport, f: l.flight, d: l.date, t: l.time }
  const departure = [
    ...(leg === 'departure' ? [`Lead Guest: ${v(c?.name)}`, `Cp #: ${v(c?.phone)}`, `Email: ${v(c?.email)}`] : []),
    'Departure: (Return Flight)', `Airport: ${v(back.a)}`, `Flight #: ${v(back.f)}`, `Departure Date/Time: ${at(back.d, back.t)}`, `Hotel name: ${hotel}`,
  ]
  const days = activityDays(i)
  return [`Please fill up this form for ${TITLE[leg]}`, ...(leg !== 'departure' ? arrival : []), ...(leg === 'both' ? [''] : []), ...(leg !== 'arrival' ? departure : []),
    ...(days.length ? ['', 'ACTIVITY DETAILS:', '', ...days.flatMap((d) => [d, ''])] : [])].join('\n').trimEnd()
}

export function buildActivityForm(i: FormSource, l: ExtraLine, hotel: string): string {
  const c = i.contact
  return ['Please fill up for ACTIVITY', '', `Name: ${v(c?.name)}`, `Cp#: ${v(c?.phone)}`, `Email: ${v(c?.email)}`, `Hotel: ${hotel}`,
    `Activity date/time: ${at(l.date, l.time)}`, `No. of person: ${l.persons ?? l.qty}${l.groups ? ` (${l.groups.map((g) => `${g.label} ${g.n}`).join(', ')})` : ''}`, `Activity: ${l.option}${l.includes.length ? ` (${l.includes.join(', ')})` : ''}`].join('\n')
}
