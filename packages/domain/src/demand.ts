// What guests ask for and how early: the stay dates in each inquiry, and how many days before them the inquiry came.
// Counts and dates only. No guest names, phone numbers or messages.

export interface DemandInput { refCode: string; createdAt: number; checkIn: string; checkOut: string; adults: number; kids: number; status: string }
export interface DemandRecord { ref: string; sent: string; checkIn: string; checkOut: string; nights: number; guests: number; leadDays: number; status: string }
export interface Bucket { label: string; n: number }
export interface Demand {
  total: number
  /** days between the inquiry and the check-in */ lead: { average: number; median: number; buckets: Bucket[] }
  byCheckInMonth: { month: string; n: number }[]
  topDates: { date: string; n: number }[]
  byWeekday: Bucket[]
  byNights: Bucket[]
  /** when the inquiries were sent, by month */ bySentMonth: { month: string; n: number }[]
  records: DemandRecord[]
}

const DAY = 86_400_000
/** The Philippine calendar day (UTC+8, no daylight saving) of a moment. */
export const manilaDay = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10)
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
export const LEAD_BUCKETS: { label: string; max: number }[] = [
  { label: 'Same day or before', max: 0 }, { label: '1–7 days', max: 7 }, { label: '8–14 days', max: 14 }, { label: '15–30 days', max: 30 },
  { label: '1–2 months', max: 60 }, { label: '2–3 months', max: 90 }, { label: '3–6 months', max: 180 }, { label: 'More than 6 months', max: Infinity },
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const tally = <K extends string>(keys: K[]) => { const m = new Map<K, number>(); for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1); return m }

export function demandOf(rows: DemandInput[]): Demand {
  const records: DemandRecord[] = rows.filter((r) => r.checkIn && r.checkOut).map((r) => {
    const sent = manilaDay(r.createdAt)
    return { ref: r.refCode, sent, checkIn: r.checkIn, checkOut: r.checkOut, nights: Math.max(0, daysBetween(r.checkIn, r.checkOut)), guests: r.adults + r.kids, leadDays: daysBetween(sent, r.checkIn), status: r.status }
  }).sort((a, b) => (a.sent < b.sent ? 1 : a.sent > b.sent ? -1 : 0))
  const leads = records.map((r) => r.leadDays).sort((a, b) => a - b), n = leads.length
  const median = n === 0 ? 0 : n % 2 ? leads[(n - 1) / 2] : Math.round((leads[n / 2 - 1] + leads[n / 2]) / 2)
  const buckets = LEAD_BUCKETS.map((b) => ({ label: b.label, n: 0 }))
  for (const d of leads) buckets[LEAD_BUCKETS.findIndex((b) => d <= b.max)].n++
  const sortKey = <T extends { n: number }>(a: [string, number][], key: (k: string, n: number) => T) => a.map(([k, c]) => key(k, c))
  const byMonth = (ds: string[]) => sortKey([...tally(ds.map((d) => d.slice(0, 7)))].sort(([a], [b]) => (a < b ? -1 : 1)), (month, n) => ({ month, n }))
  const wd = new Array(7).fill(0); for (const r of records) wd[new Date(r.checkIn + 'T00:00:00Z').getUTCDay()]++
  const stay = tally(records.map((r) => (r.nights >= 7 ? '7+' : String(Math.max(1, r.nights)))))
  return {
    total: n,
    lead: { average: n ? +(leads.reduce((s, d) => s + d, 0) / n).toFixed(1) : 0, median, buckets },
    byCheckInMonth: byMonth(records.map((r) => r.checkIn)),
    topDates: [...tally(records.map((r) => r.checkIn))].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10).map(([date, c]) => ({ date, n: c })),
    byWeekday: WEEKDAYS.map((label, i) => ({ label, n: wd[i] })),
    byNights: ['1', '2', '3', '4', '5', '6', '7+'].map((k) => ({ label: k === '1' ? '1 night' : k === '7+' ? '7+ nights' : `${k} nights`, n: stay.get(k) ?? 0 })),
    bySentMonth: byMonth(records.map((r) => r.sent)),
    records,
  }
}

/** A spreadsheet-ready list of the records, for Excel or Google Sheets. */
export function demandCsv(records: DemandRecord[]): string {
  const head = ['Reference', 'Inquiry sent', 'Check-in', 'Check-out', 'Nights', 'Guests', 'Days before check-in', 'Status']
  return [head, ...records.map((r) => [r.ref, r.sent, r.checkIn, r.checkOut, r.nights, r.guests, r.leadDays, r.status])].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
}
