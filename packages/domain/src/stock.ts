/** Linens and supplies with a par level: how many should always be on hand. */
export interface StockItem { id: string; name: string; category: string; place: string; unit: string; qty: number; par: number }
export interface StockLog { at: number; by: string; itemId: string; item: string; from: number; to: number; note: string }
export interface StockBook { items: StockItem[]; log: StockLog[] }
export type StockLevel = 'ok' | 'low' | 'out'

export const STOCK_LIMITS = { items: 300, log: 300, name: 60, short: 40, note: 200, qty: 1_000_000 } as const
export const DEFAULT_STOCK_UNITS = ['pcs', 'sets', 'bottles', 'packs', 'rolls', 'boxes']

export const readStock = (v: unknown): StockBook => {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<StockBook>
  return { items: Array.isArray(o.items) ? o.items : [], log: Array.isArray(o.log) ? o.log : [] }
}
/** Out at zero, low below par. */
export const levelOf = (i: Pick<StockItem, 'qty' | 'par'>): StockLevel => (i.qty <= 0 ? 'out' : i.qty < i.par ? 'low' : 'ok')
export const LEVEL_LABEL: Record<StockLevel, string> = { ok: 'OK', low: 'Low', out: 'Out' }
