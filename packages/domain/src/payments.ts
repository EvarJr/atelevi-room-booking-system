/** Money received against a booked inquiry. Amounts are whole centavos. */
export interface Payment { id: string; inquiryId: string; ref: string; date: string; cents: number; method: string; note: string; by: string; at: number }
export interface ZReading { id: string; date: string; by: string; at: number; float: number; counted: number; expected: number; diff: number; note: string; collected: Record<string, number> }
export interface Verified { by: string; at: number }
export interface PaymentBook { items: Payment[]; methods: string[]; z: ZReading[]; /** inquiry id to who checked its money and when */ verified: Record<string, Verified> }
export type PayState = 'unpaid' | 'partial' | 'paid' | 'over'

export const PAY_LIMITS = { items: 8000, z: 400, note: 200, name: 40, methods: 12, cents: 1_000_000_000 } as const
export const DEFAULT_PAY_METHODS = ['Cash', 'GCash', 'Bank transfer', 'Card']
export const CASH = 'Cash'

export const readPayments = (v: unknown): PaymentBook => {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<PaymentBook>
  return { items: Array.isArray(o.items) ? o.items : [], methods: Array.isArray(o.methods) && o.methods.length ? o.methods : DEFAULT_PAY_METHODS, z: Array.isArray(o.z) ? o.z : [], verified: o.verified && typeof o.verified === 'object' && !Array.isArray(o.verified) ? o.verified : {} }
}
export const paidCents = (items: Payment[], inquiryId: string): number => items.reduce((n, p) => (p.inquiryId === inquiryId ? n + p.cents : n), 0)
export const payState = (totalCents: number, paid: number): PayState => (paid <= 0 ? 'unpaid' : paid < totalCents ? 'partial' : paid === totalCents ? 'paid' : 'over')
export const PAY_LABEL: Record<PayState, string> = { unpaid: 'Unpaid', partial: 'Partly paid', paid: 'Paid in full', over: 'Overpaid' }

/** What was collected on one day, by method, in centavos. */
export function collectedOn(items: Payment[], date: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of items) if (p.date === date) out[p.method || 'Other'] = (out[p.method || 'Other'] ?? 0) + p.cents
  return out
}
/** The drawer should hold the opening float plus the cash collected that day. */
export const expectedDrawer = (float: number, collected: Record<string, number>): number => float + (collected[CASH] ?? 0)
