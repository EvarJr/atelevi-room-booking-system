// Dates are handled as whole day numbers (days since 1970-01-01, UTC) so there are no time-zone surprises.
export const DAY = 864e5
export const toDay = (iso: string) => Date.parse(iso + 'T00:00:00Z') / DAY
export const fromDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)

// Today's date in Asia/Manila (UTC+8, no daylight saving), whatever the device's own time zone is.
export function todayIso(now: number = Date.now()): string {
  return new Date(now + 8 * 3600e3).toISOString().slice(0, 10)
}

const utc = (iso: string) => new Date(iso + 'T00:00:00Z')

// The guest site can show dates in Tagalog. Staff screens, the server and tests stay in English.
export type DateLocale = 'en' | 'tl'
let locale: DateLocale = 'en'
export const setDateLocale = (l: DateLocale) => { locale = l }
const TL_MONTH = ['Enero', 'Pebrero', 'Marso', 'Abril', 'Mayo', 'Hunyo', 'Hulyo', 'Agosto', 'Setyembre', 'Oktubre', 'Nobyembre', 'Disyembre']
const TL_MON = ['Ene', 'Peb', 'Mar', 'Abr', 'May', 'Hun', 'Hul', 'Ago', 'Set', 'Okt', 'Nob', 'Dis']
const TL_DAY = ['Lin', 'Lun', 'Mar', 'Miy', 'Huw', 'Biy', 'Sab']

export const fmtShort = (iso: string) => locale === 'tl' ? `${TL_MON[utc(iso).getUTCMonth()]} ${utc(iso).getUTCDate()}` : utc(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const fmtLong = (iso: string) => locale === 'tl' ? `${fmtShort(iso)}, ${utc(iso).getUTCFullYear()}` : utc(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export const fmtWeekday = (iso: string) => locale === 'tl' ? `${TL_DAY[utc(iso).getUTCDay()]}, ${fmtShort(iso)}` : utc(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
export const fmtMonth = (iso: string) => locale === 'tl' ? `${TL_MONTH[utc(iso).getUTCMonth()]} ${utc(iso).getUTCFullYear()}` : utc(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

// "Dec 18 to 21" or "Dec 30 to Jan 2"
export function fmtRange(a: string, b: string): string {
  const A = utc(a), B = utc(b)
  const sameMonth = A.getUTCMonth() === B.getUTCMonth() && A.getUTCFullYear() === B.getUTCFullYear()
  const to = locale === 'tl' ? 'hanggang' : 'to'
  return sameMonth ? `${fmtShort(a)} ${to} ${B.getUTCDate()}` : `${fmtShort(a)} ${to} ${fmtShort(b)}`
}

export const addDays = (iso: string, n: number) => fromDay(toDay(iso) + n)
/** two stays [from, to) share at least one night */
export const nightsOverlap = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from < b.to && b.from < a.to
export const nightsBetween = (a: string, b: string) => toDay(b) - toDay(a)

/** The exact moment in Philippine time, e.g. "28 Dec 2026, 5:28 PM", whatever the device's own time zone is. */
export function fmtStamp(ms: number): string {
  const p: Record<string, string> = {}
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(ms)) p[x.type] = x.value
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toUpperCase()}`
}

export function timeAgo(ms: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - ms) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hr ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'Yesterday' : `${d} days ago`
}

/** How many days back staff can still change a stay that has finished (move it, change its dates, add or remove one). Older stays are read-only. */
export const EDIT_BACK_DAYS = 7
/** The first day of the month containing `day` ("2026-12-17" gives "2026-12-01"). */
export const monthStart = (day: string) => day.slice(0, 8) + '01'
/** The earliest check-out a staff change can still touch: stays that ended on or before this day are read-only. */
export const editFloor = (today: string) => addDays(today, -EDIT_BACK_DAYS)
