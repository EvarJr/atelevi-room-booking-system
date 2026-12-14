import { describe, expect, it } from 'vitest'
import { inMonth, pesos, readExpenseBook, sortExpenses, totalCents, type Expense } from '../src/expenses'

const e = (date: string, cents: number, at = 0): Expense => ({ id: date + cents, date, scope: '', category: 'Water', description: '', cents, method: 'Cash', receipt: '', by: 'x', at })
describe('expenses', () => {
  it('starts with sensible categories and payment methods', () => {
    const b = readExpenseBook(undefined)
    expect(b.items).toEqual([]); expect(b.categories).toContain('Electricity'); expect(b.methods).toContain('GCash')
  })
  it('sorts newest day first, filters a month and adds up exactly', () => {
    const l = [e('2026-11-30', 100), e('2026-12-02', 1010), e('2026-12-02', 250, 5), e('2026-12-14', 10)]
    expect(sortExpenses(l).map((x) => x.date + x.cents)).toEqual(['2026-12-1410', '2026-12-02250', '2026-12-021010', '2026-11-30100'])
    expect(inMonth(l, '2026-12')).toHaveLength(3); expect(inMonth(l, '')).toHaveLength(4)
    expect(totalCents(inMonth(l, '2026-12'))).toBe(1270)
    expect(pesos(452050)).toBe('₱4,520.50')
  })
})
