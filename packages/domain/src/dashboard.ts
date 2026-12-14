import type { Expense } from './expenses'
import type { BookingRow } from './ledger'
import type { Payment } from './payments'

export type PeriodId = 'today' | 'yesterday' | 'd7' | 'month' | 'last' | 'd30' | 'year' | 'all'
export interface Period { id: PeriodId; label: string; from: string; /** exclusive */ to: string; prev: { from: string; to: string } | null }

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const monthStart = (iso: string, plus = 0) => { let y = +iso.slice(0, 4), m = +iso.slice(5, 7) + plus; while (m > 12) { m -= 12; y++ } while (m < 1) { m += 12; y-- } return `${y}-${String(m).padStart(2, '0')}-01` }

/** The days a figure covers. Ranges are from the first day up to, not including, `to`. */
export function periodOf(id: PeriodId, today: string): Period {
  const tomorrow = addDays(today, 1)
  switch (id) {
    case 'today': return { id, label: 'Today', from: today, to: tomorrow, prev: { from: addDays(today, -1), to: today } }
    case 'yesterday': return { id, label: 'Yesterday', from: addDays(today, -1), to: today, prev: { from: addDays(today, -2), to: addDays(today, -1) } }
    case 'd7': return { id, label: 'Last 7 days', from: addDays(tomorrow, -7), to: tomorrow, prev: { from: addDays(tomorrow, -14), to: addDays(tomorrow, -7) } }
    case 'month': return { id, label: 'This month', from: monthStart(today), to: monthStart(today, 1), prev: { from: monthStart(today, -1), to: monthStart(today) } }
    case 'last': return { id, label: 'Last month', from: monthStart(today, -1), to: monthStart(today), prev: { from: monthStart(today, -2), to: monthStart(today, -1) } }
    case 'd30': return { id, label: 'Last 30 days', from: addDays(tomorrow, -30), to: tomorrow, prev: { from: addDays(tomorrow, -60), to: addDays(tomorrow, -30) } }
    case 'year': return { id, label: 'This year', from: `${today.slice(0, 4)}-01-01`, to: `${+today.slice(0, 4) + 1}-01-01`, prev: { from: `${+today.slice(0, 4) - 1}-01-01`, to: `${today.slice(0, 4)}-01-01` } }
    default: return { id: 'all', label: 'All time', from: '0000-01-01', to: '9999-12-31', prev: null }
  }
}
const within = (d: string, from: string, to: string) => d >= from && d < to
const nightsOf = (r: { from: string; to: string }) => Math.max(0, Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000))

/** Room-nights that were occupied between two days (to excluded), each room and night counted once however many sources list it. */
export function occupiedNights(stays: { roomId: string; from: string; to: string }[], from: string, to: string): number {
  const seen = new Set<string>()
  for (const s of stays) for (let d = s.from > from ? s.from : from; d < s.to && d < to; d = addDays(d, 1)) seen.add(`${s.roomId}|${d}`)
  return seen.size
}
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000))

export interface Inputs { rows: BookingRow[]; payments: Payment[]; expenses: Expense[]; stays: { roomId: string; from: string; to: string }[]; roomCount: number; today: string }
export interface Metrics {
  /** price of bookings whose check-in is in the period (priced bookings only) */ sales: number
  /** payments dated in the period */ collected: number
  /** expenses dated in the period */ spent: number
  /** collected minus spent */ net: number
  bookings: number; unpriced: number
  /** room-nights of the priced bookings counted in sales */ nightsSold: number
  /** average daily rate: sales per room-night sold, or null with no priced nights */ adr: number | null
  /** occupied room-nights over the nights the rooms could sell, up to today; null when there is nothing to measure */ occupancy: number | null
  /** sales per available room-night, or null */ revpar: number | null
}
export function metrics(inp: Inputs, from: string, to: string): Metrics {
  const live = inp.rows.filter((r) => !r.hidden), mine = live.filter((r) => within(r.from, from, to))
  const priced = mine.filter((r) => r.totalCents != null)
  const sales = priced.reduce((n, r) => n + (r.totalCents ?? 0), 0), nightsSold = priced.reduce((n, r) => n + nightsOf(r) * Math.max(1, r.rooms.length), 0)
  const collected = inp.payments.filter((p) => within(p.date, from, to)).reduce((n, p) => n + p.cents, 0), spent = inp.expenses.filter((e) => within(e.date, from, to)).reduce((n, e) => n + e.cents, 0)
  // occupancy only covers days that have happened (through today) and only from the first day anything is on record
  const first = inp.stays.reduce((m, s) => (s.from < m ? s.from : m), '9999-12-31'), start = from > first ? from : first, end = to < addDays(inp.today, 1) ? to : addDays(inp.today, 1)
  const available = inp.roomCount * daysBetween(start, end), occ = available > 0 ? occupiedNights(inp.stays, start, end) : 0
  return {
    sales, collected, spent, net: collected - spent, bookings: mine.length, unpriced: mine.length - priced.length, nightsSold,
    adr: nightsSold > 0 ? Math.round(sales / nightsSold) : null, occupancy: available > 0 ? Math.round((occ / available) * 100) : null, revpar: available > 0 && sales > 0 ? Math.round(sales / available) : null,
  }
}
/** Percent change against the earlier period, or null when there is nothing to compare with. */
export const change = (now: number, before: number): number | null => (before === 0 ? null : Math.round(((now - before) / Math.abs(before)) * 100))

export interface Watch { id: string; label: string; count: number; where: string; hint: string }
/** Things that make the figures untrue or the books untidy, each with where to fix it. Only items with a count above zero matter. */
export function watchlist(inp: Inputs & { verified: Record<string, unknown>; zDates: string[] }): Watch[] {
  const live = inp.rows.filter((r) => !r.hidden), paidBy = new Map<string, number>()
  for (const p of inp.payments) paidBy.set(p.inquiryId, (paidBy.get(p.inquiryId) ?? 0) + p.cents)
  const zDays = new Set(inp.zDates), cashDays = new Set(inp.payments.filter((p) => p.method.toLowerCase() === 'cash').map((p) => p.date))
  return [
    { id: 'unpriced', label: 'Bookings with no price', count: live.filter((r) => r.totalCents == null).length, where: 'Balances', hint: 'They are not in sales, ADR or RevPAR until a price is entered.' },
    { id: 'late', label: 'Guests who stayed and still owe', count: live.filter((r) => r.totalCents != null && r.from <= inp.today && (paidBy.get(r.id) ?? 0) < r.totalCents).length, where: 'Balances', hint: 'Collect these first.' },
    { id: 'unverified', label: 'Bookings with money received, not verified', count: live.filter((r) => (paidBy.get(r.id) ?? 0) > 0 && !inp.verified[r.id]).length, where: 'Balances', hint: 'Check each against the cash, GCash or bank record.' },
    { id: 'receipts', label: 'Expenses with no receipt', count: inp.expenses.filter((e) => !e.receipt.trim()).length, where: 'Expenses', hint: 'Add the receipt number or link.' },
    { id: 'cashdays', label: 'Cash days not yet counted', count: [...cashDays].filter((d) => d < inp.today && !zDays.has(d)).length, where: 'Cashier', hint: 'Save a Z-reading for each day cash came in.' },
  ]
}
