/** Operating expenses the owners keep track of (staff board of money out). Amounts are whole centavos so sums never drift. */
export interface Expense {
  id: string
  /** The day it was paid, YYYY-MM-DD (Asia/Manila). */
  date: string
  /** A room id, or '' for the whole guest house. */
  scope: string
  category: string
  description: string
  cents: number
  method: string
  /** An official receipt number or a link to the receipt. */
  receipt: string
  by: string
  at: number
}
export interface ExpenseBook { items: Expense[]; categories: string[]; methods: string[] }

export const EXPENSE_LIMITS = { items: 5000, categories: 40, methods: 12, name: 40, description: 200, receipt: 300, cents: 1_000_000_000 } as const
export const DEFAULT_EXPENSE_CATEGORIES = ['Electricity', 'Water', 'Internet', 'Supplies', 'Laundry', 'Repairs and maintenance', 'Salaries', 'Food and drinks', 'Marketing', 'Other']
export const DEFAULT_EXPENSE_METHODS = ['Cash', 'GCash', 'Bank transfer', 'Card']

export function readExpenseBook(v: unknown): ExpenseBook {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<ExpenseBook>
  const list = (x: unknown, fallback: string[]) => (Array.isArray(x) && x.length ? x.filter((s): s is string => typeof s === 'string') : fallback)
  return { items: Array.isArray(o.items) ? (o.items as Expense[]) : [], categories: list(o.categories, DEFAULT_EXPENSE_CATEGORIES), methods: list(o.methods, DEFAULT_EXPENSE_METHODS) }
}

/** Newest day first, then newest entry first. */
export const sortExpenses = (items: Expense[]): Expense[] => [...items].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at))
export const totalCents = (items: Expense[]): number => items.reduce((n, e) => n + e.cents, 0)
/** Expenses of one month (YYYY-MM), or all of them when month is ''. */
export const inMonth = (items: Expense[], month: string): Expense[] => (month ? items.filter((e) => e.date.startsWith(month)) : items)
export const pesos = (cents: number): string => '₱' + (cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
