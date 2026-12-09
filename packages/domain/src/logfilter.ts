/** Filters for the change log that can be mixed with AND, OR and XOR. Pure maths, no screen: the page only draws it. */
export type Join = 'and' | 'or' | 'xor'
export type Field = 'who' | 'what' | 'target' | 'text' | 'when'
export interface Condition { field: Field; value: string; not?: boolean }
export interface LogLike { at: number; by: string | null; action: string; target: string | null }

export const SYSTEM = 'System'
const DAY = 86_400_000
const low = (s: string | null | undefined) => (s ?? '').toLowerCase()

/** Does one row meet one condition? `label` turns an action code into the words staff read; `startOfToday` is midnight in Manila. */
export function matches(row: LogLike, c: Condition, label: (action: string) => string, startOfToday: number): boolean {
  let hit: boolean
  switch (c.field) {
    case 'who': hit = (row.by ?? SYSTEM) === c.value; break
    case 'what': hit = row.action === c.value; break
    case 'target': hit = low(row.target).includes(low(c.value).trim()); break
    case 'text': { const q = low(c.value).trim(); hit = [row.by ?? SYSTEM, label(row.action), row.target].some((x) => low(x).includes(q)); break }
    case 'when': { const days = Number(c.value) || 1; hit = row.at >= startOfToday - (days - 1) * DAY; break }
  }
  return c.not ? !hit : hit
}
/** A condition with nothing typed or picked yet is ignored, so a new blank row does not hide everything. */
export const isBlank = (c: Condition) => c.field !== 'when' && !c.value.trim()

/** Combine the results from left to right: ((A join1 B) join2 C). `joins[i]` sits between condition i and i+1. */
export function combine(results: boolean[], joins: Join[]): boolean {
  let acc = results[0]
  for (let i = 1; i < results.length; i++) {
    const j = joins[i - 1] ?? 'and', r = results[i]
    acc = j === 'and' ? acc && r : j === 'or' ? acc || r : acc !== r
  }
  return acc
}

export function applyFilters<T extends LogLike>(rows: T[], conds: Condition[], joins: Join[], label: (a: string) => string, startOfToday: number): T[] {
  const live = conds.map((c, i) => ({ c, i })).filter((x) => !isBlank(x.c))
  if (!live.length) return rows
  // keep the join that sat in front of each remaining condition
  const js = live.slice(1).map((x) => joins[x.i - 1] ?? 'and')
  return rows.filter((row) => combine(live.map((x) => matches(row, x.c, label, startOfToday)), js))
}
