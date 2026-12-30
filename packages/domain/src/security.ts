/**
 * Security watch: what the site noticed being refused, counted per minute and kept for 30 days. Counts and addresses only, never what was typed.
 * The addresses are for the owners, so a nuisance visitor can be blocked in Cloudflare.
 */
export const SECURITY_DAYS = 30

/** What is counted, in words for the owners. */
export const SECURITY_KINDS = {
  'rate-limited': 'Too many requests, refused for a minute',
  'bot-check': 'Failed the human check',
  'sign-in-failed': 'Wrong staff password or code',
  denied: 'Staff asked for something their job does not allow',
  'too-large': 'Oversized requests refused',
  probe: 'Asked for addresses that do not exist',
} as const
export type SecurityKind = keyof typeof SECURITY_KINDS
export const SECURITY_KIND_KEYS = Object.keys(SECURITY_KINDS) as SecurityKind[]

/** What a minute of watching found for one kind of event. */
export interface SecurityEvent {
  at: number
  kind: SecurityKind
  n: number
  /** the busiest addresses in that minute */
  ips: { ip: string; n: number }[]
  /** the busiest places they asked for (ids removed) */
  paths: { path: string; n: number }[]
}

export type SecurityStatus = 'quiet' | 'busy' | 'pressure'

export interface SecurityReport {
  status: SecurityStatus
  /** what the status means, in a sentence */
  summary: string
  /** how many of each kind: in the last hour, the last 24 hours and the whole period asked for */
  kinds: { kind: SecurityKind; label: string; hour: number; day: number; period: number }[]
  /** the last 24 hours, one count per hour, oldest first (all kinds together) */
  hours: { hour: string; n: number }[]
  /** every day of the period, oldest first */
  days: { day: string; n: number }[]
  /** the addresses behind most refusals in the period */
  topIps: { ip: string; n: number; kinds: SecurityKind[] }[]
  topPaths: { path: string; n: number }[]
}

const HOUR = 3_600_000, DAY = 86_400_000
/** Refusals of this kind are a sign someone is pushing, as opposed to a staff member's own slip. */
const PUSHING: readonly SecurityKind[] = ['rate-limited', 'bot-check', 'probe', 'too-large']

/** quiet, busy or under pressure, from the last quarter of an hour. Guessing at staff passwords counts too. */
export function securityStatus(events: SecurityEvent[], now: number): { status: SecurityStatus; summary: string } {
  const recent = events.filter((e) => e.at >= now - 15 * 60_000)
  const pushing = recent.filter((e) => PUSHING.includes(e.kind)).reduce((n, e) => n + e.n, 0)
  const guesses = events.filter((e) => e.kind === 'sign-in-failed' && e.at >= now - HOUR).reduce((n, e) => n + e.n, 0)
  if (pushing >= 300) return { status: 'pressure', summary: `${pushing} refused requests in the last 15 minutes. Someone is hammering the site: see "If the site is under attack" below.` }
  if (pushing >= 40 || guesses >= 10) return { status: 'busy', summary: guesses >= 10 ? `${guesses} wrong staff sign-ins in the last hour. Someone may be guessing a password.` : `${pushing} refused requests in the last 15 minutes. More than usual, and still handled.` }
  return { status: 'quiet', summary: 'Nothing unusual. The site is refusing only the odd request.' }
}

const manilaHour = (ms: number) => new Date(ms + 8 * HOUR).toISOString().slice(0, 13).replace('T', ' ')
const manilaDay = (ms: number) => new Date(ms + 8 * HOUR).toISOString().slice(0, 10)

export function securityReport(events: SecurityEvent[], now: number, days: number): SecurityReport {
  const { status, summary } = securityStatus(events, now)
  const kinds = SECURITY_KIND_KEYS.map((kind) => {
    const mine = events.filter((e) => e.kind === kind), sum = (from: number) => mine.filter((e) => e.at >= from).reduce((n, e) => n + e.n, 0)
    return { kind, label: SECURITY_KINDS[kind], hour: sum(now - HOUR), day: sum(now - DAY), period: sum(0) }
  })
  const hourly = new Map<string, number>(), daily = new Map<string, number>()
  for (let i = 23; i >= 0; i--) hourly.set(manilaHour(now - i * HOUR), 0)
  for (let i = days - 1; i >= 0; i--) daily.set(manilaDay(now - i * DAY), 0)
  const ips = new Map<string, { n: number; kinds: Set<SecurityKind> }>(), paths = new Map<string, number>()
  for (const e of events) {
    const h = manilaHour(e.at), d = manilaDay(e.at)
    if (hourly.has(h)) hourly.set(h, hourly.get(h)! + e.n)
    if (daily.has(d)) daily.set(d, daily.get(d)! + e.n)
    for (const x of e.ips) { const c = ips.get(x.ip) ?? { n: 0, kinds: new Set() }; c.n += x.n; c.kinds.add(e.kind); ips.set(x.ip, c) }
    for (const x of e.paths) paths.set(x.path, (paths.get(x.path) ?? 0) + x.n)
  }
  return {
    status, summary, kinds,
    hours: [...hourly].map(([hour, n]) => ({ hour: hour.slice(11) + ':00', n })),
    days: [...daily].map(([day, n]) => ({ day, n })),
    topIps: [...ips].sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([ip, v]) => ({ ip, n: v.n, kinds: [...v.kinds] })),
    topPaths: [...paths].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([path, n]) => ({ path, n })),
  }
}
