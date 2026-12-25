// "Free space" for the database: how much of the free plan's room is used, the biggest tables, and how long until it is full.
import type { Repository } from './repository'

export const DB_LIMIT_BYTES = 500 * 1024 * 1024 // Supabase Free plan: 500 MB of database
export interface DbSample { day: string; bytes: number }
export interface DbUsage {
  available: boolean
  usedBytes: number; limitBytes: number; percent: number
  level: 'ok' | 'warn' | 'bad'
  tables: { name: string; bytes: number; rows: number }[]
  perDayBytes: number | null; daysLeft: number | null
  history: DbSample[]
}

const KEEP_DAYS = 120
const dayMs = 86_400_000
const toMs = (d: string) => Date.parse(d + 'T00:00:00Z')

/** Pure: growth per day from the saved samples (needs at least 3 days apart), and the days until the limit. */
export function forecast(history: DbSample[], used: number, limit = DB_LIMIT_BYTES): { perDayBytes: number | null; daysLeft: number | null } {
  if (history.length < 2) return { perDayBytes: null, daysLeft: null }
  const a = history[0], b = history[history.length - 1], days = (toMs(b.day) - toMs(a.day)) / dayMs
  if (days < 3) return { perDayBytes: null, daysLeft: null }
  const per = (b.bytes - a.bytes) / days
  if (per <= 0) return { perDayBytes: Math.max(0, Math.round(per)), daysLeft: null }
  return { perDayBytes: Math.round(per), daysLeft: Math.max(0, Math.floor((limit - used) / per)) }
}

export const levelOf = (percent: number): DbUsage['level'] => (percent >= 90 ? 'bad' : percent >= 70 ? 'warn' : 'ok')

/** Saves today's size (once a day), keeps four months. Never throws: the card still works without history. */
export async function recordDbUsage(repo: Repository, today: string): Promise<void> {
  const u = await repo.dbUsage()
  if (!u) return
  const hist = await repo.setting<DbSample[]>('db_usage_log', [])
  if (hist.length && hist[hist.length - 1].day === today) return
  const cut = new Date(toMs(today) - KEEP_DAYS * dayMs).toISOString().slice(0, 10)
  await repo.putSetting('db_usage_log', [...hist.filter((h) => h.day >= cut), { day: today, bytes: u.bytes }], null)
}

export async function readDbUsage(repo: Repository, today: string): Promise<DbUsage> {
  const u = await repo.dbUsage().catch(() => null)
  const history = await repo.setting<DbSample[]>('db_usage_log', []).catch(() => [])
  if (!u) return { available: false, usedBytes: 0, limitBytes: DB_LIMIT_BYTES, percent: 0, level: 'ok', tables: [], perDayBytes: null, daysLeft: null, history }
  // today's reading counts even if the nightly job has not saved it yet
  const withNow = history.some((h) => h.day === today) ? history : [...history, { day: today, bytes: u.bytes }]
  const percent = Math.round((u.bytes / DB_LIMIT_BYTES) * 1000) / 10
  return { available: true, usedBytes: u.bytes, limitBytes: DB_LIMIT_BYTES, percent, level: levelOf(percent), tables: u.tables, history: withNow, ...forecast(withNow, u.bytes) }
}
