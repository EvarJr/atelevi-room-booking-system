/** One booking in the owners' books, from any source. Money is whole centavos. */
export type BookingSource = 'site' | 'sheet' | 'grid' | 'board' | 'manual'
export interface BookingRow {
  /** An inquiry id for a site booking, otherwise a stay key (see stayKey). Payments and verification hang on it. */
  id: string
  kind: 'inquiry' | 'stay'
  source: BookingSource
  ref: string
  guest: string
  staff: string
  rooms: string[]
  from: string
  to: string
  /** What the guest is charged, in centavos. null until someone enters it. A booking without one is not counted as sales. */
  totalCents: number | null
  note: string
  /** marked by a super admin as not a real booking (stale or ghost data). Left out of every total. */
  hidden?: boolean
}
export interface LedgerEntry { cents: number | null; hidden?: boolean; by: string; at: number; /** a booking typed in by hand rather than found in a source */ manual?: { guest: string; roomId: string; from: string; to: string; note: string } }
export type Ledger = Record<string, LedgerEntry>
export const LEDGER_CAP = 6000
export const isStayKey = (s: string) => /^stay-[0-9a-f]{12}$/.test(s)

/** The same stay always gets the same key, whichever sync finds it. */
export function stayKey(roomId: string, from: string, to: string, name: string): string {
  const text = `${roomId}|${from}|${to}|${name.trim().toLowerCase().replace(/\s+/g, ' ')}`
  let a = 0xdeadbeef ^ 0, b = 0x41c6ce57 ^ 0
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return 'stay-' + ((b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0')).slice(0, 12)
}
export const readLedger = (v: unknown): Ledger => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Ledger) : {})
/** Booked value by month of check-in (YYYY-MM) for the rows that have a price. */
export function salesByMonth(rows: BookingRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rows) if (r.totalCents != null && !r.hidden) out[r.from.slice(0, 7)] = (out[r.from.slice(0, 7)] ?? 0) + r.totalCents
  return out
}
