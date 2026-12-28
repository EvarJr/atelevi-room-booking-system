// What happened to a guest on the day: checked in, did not show up, or checked out. Staff only; guests never see it.
export const STAY_MARKS = ['in', 'noshow', 'out'] as const
export type StayMark = (typeof STAY_MARKS)[number]
export const MARK_LABEL: Record<StayMark, string> = { in: 'Checked in', noshow: 'No show', out: 'Checked out' }
export interface MarkRecord { s: StayMark; at: number; by: string }
export const MARK_LIMIT = 4000

export const isMark = (v: unknown): v is StayMark => typeof v === 'string' && (STAY_MARKS as readonly string[]).includes(v)
/** The saved marks, with anything odd dropped. */
export function readMarks(v: unknown): Record<string, MarkRecord> {
  const out: Record<string, MarkRecord> = {}
  if (!v || typeof v !== 'object') return out
  for (const [k, r] of Object.entries(v as Record<string, unknown>)) {
    const o = r as Partial<MarkRecord> | null
    if (o && isMark(o.s) && typeof o.at === 'number') out[k] = { s: o.s, at: o.at, by: typeof o.by === 'string' ? o.by : '' }
  }
  return out
}
/** Why a mark cannot be set yet, or null. Nobody checks in, or fails to show, before the arrival day. */
export const markProblem = (mark: StayMark, from: string, today: string): string | null => (from > today ? `${MARK_LABEL[mark]} can be set from the arrival day, ${from}.` : null)
/** Keep the newest marks when there are too many. */
export function trimMarks(m: Record<string, MarkRecord>): Record<string, MarkRecord> {
  const e = Object.entries(m); if (e.length <= MARK_LIMIT) return m
  return Object.fromEntries(e.sort((a, b) => b[1].at - a[1].at).slice(0, MARK_LIMIT))
}
