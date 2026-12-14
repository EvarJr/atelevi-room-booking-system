import type { Expense } from './expenses'
import type { Payment } from './payments'

/** What the owners put in to start the business, and from which day the books are counted. Whole centavos. */
export interface Capital { cents: number; since: string; note: string }
export const readCapital = (v: unknown): Capital => {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Capital>
  return { cents: Number.isFinite(o.cents) && (o.cents as number) >= 0 ? Math.round(o.cents as number) : 0, since: typeof o.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.since) ? o.since : '', note: typeof o.note === 'string' ? o.note.slice(0, 200) : '' }
}

export interface MonthRow { month: string; income: number; expense: number; net: number; cumNet: number }
/** Month after month: money received, money spent, what was left, and the running total since the first month. */
export function monthly(payments: Payment[], expenses: Expense[], months: string[]): MonthRow[] {
  let cum = 0
  return months.map((month) => {
    const income = payments.filter((p) => p.date.startsWith(month)).reduce((n, p) => n + p.cents, 0)
    const expense = expenses.filter((e) => e.date.startsWith(month)).reduce((n, e) => n + e.cents, 0)
    cum += income - expense
    return { month, income, expense, net: income - expense, cumNet: cum }
  })
}
/** The months from the first recorded entry (or the capital start) up to this month, oldest first. At least `min` months are shown. */
export function monthSpan(payments: Payment[], expenses: Expense[], capitalSince: string, thisMonth: string, min = 6): string[] {
  const all = [...payments.map((p) => p.date), ...expenses.map((e) => e.date), ...(capitalSince ? [capitalSince] : [])].map((d) => d.slice(0, 7)).filter((m) => m <= thisMonth).sort()
  let [y, m] = (all[0] ?? thisMonth).split('-').map(Number)
  const [ty, tm] = thisMonth.split('-').map(Number), out: string[] = []
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++ } }
  while (out.length < min) { const [a, b] = out[0].split('-').map(Number); out.unshift(b === 1 ? `${a - 1}-12` : `${a}-${String(b - 1).padStart(2, '0')}`) }
  return out
}
export type Verdict = 'start' | 'negative' | 'recovering' | 'recovered'
export interface Health { net: number; income: number; expense: number; verdict: Verdict; recoveredPct: number; remaining: number; trend: 'growing' | 'steady' | 'slipping' | 'unknown'; margin: number }
/**
 * Is the business prospering? Net is everything received minus everything spent since the books began.
 * Negative: still behind. Recovering: ahead, but the capital is not yet paid back. Recovered: the net has passed the capital.
 * The trend compares the last three months' net with the three before.
 */
export function health(rows: MonthRow[], capital: number): Health {
  const income = rows.reduce((n, r) => n + r.income, 0), expense = rows.reduce((n, r) => n + r.expense, 0), net = income - expense
  const verdict: Verdict = income + expense === 0 ? 'start' : net < 0 ? 'negative' : capital > 0 && net < capital ? 'recovering' : 'recovered'
  const sum = (a: MonthRow[]) => a.reduce((n, r) => n + r.net, 0), last = rows.slice(-3), prev = rows.slice(-6, -3)
  let trend: Health['trend'] = 'unknown'
  if (prev.length === 3 && last.length === 3 && (sum(prev) !== 0 || sum(last) !== 0)) { const d = sum(last) - sum(prev), tol = Math.max(Math.abs(sum(prev)) * 0.05, 100); trend = d > tol ? 'growing' : d < -tol ? 'slipping' : 'steady' }
  return { net, income, expense, verdict, recoveredPct: capital > 0 ? Math.max(0, Math.min(100, Math.round((net / capital) * 100))) : 0, remaining: capital > 0 ? Math.max(0, capital - net) : 0, trend, margin: income > 0 ? Math.round((net / income) * 100) : 0 }
}
export const VERDICT_TEXT: Record<Verdict, string> = {
  start: 'No money recorded yet',
  negative: 'Still behind: more has gone out than has come in',
  recovering: 'In profit, still paying back the capital',
  recovered: 'The capital is paid back and the business is in profit',
}
/** Total by name, biggest first. */
export function totalsBy<T>(items: T[], key: (t: T) => string, cents: (t: T) => number): { name: string; cents: number }[] {
  const m = new Map<string, number>()
  for (const i of items) m.set(key(i) || 'Other', (m.get(key(i) || 'Other') ?? 0) + cents(i))
  return [...m].map(([name, c]) => ({ name, cents: c })).sort((a, b) => b.cents - a.cents)
}
/** Nights sold in a month as a share of the nights the rooms could sell. */
export function occupancy(stays: { roomId: string; from: string; to: string }[], roomCount: number, month: string): { sold: number; available: number; pct: number } {
  const [y, m] = month.split('-').map(Number), days = new Date(y, m, 0).getDate(), a = `${month}-01`, b = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  const ms = (d: string) => Date.parse(d + 'T00:00:00Z')
  let sold = 0
  for (const s of stays) { const f = s.from > a ? s.from : a, t = s.to < b ? s.to : b; if (t > f) sold += Math.round((ms(t) - ms(f)) / 86_400_000) }
  const available = roomCount * days
  return { sold, available, pct: available ? Math.min(100, Math.round((sold / available) * 100)) : 0 }
}
