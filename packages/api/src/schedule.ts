// The Worker wakes every minute, and everything one wake-up does shares one small CPU allowance (the free plan stops a run that uses too much).
// So the room sheet, which decides what guests can book, is read every minute, and the slower jobs take turns: one of them per minute.
export type Job = 'sheet' | 'calendar' | 'board' | 'writes' | 'grid' | 'backup'

/** The turns, in order. Each wake-up runs the sheet plus the job whose turn it is, so each of these runs every {TURNS.length} minutes. */
export const TURNS: Job[][] = [['calendar', 'backup'], ['board'], ['writes'], ['grid']]

/** Which jobs run at this moment (epoch milliseconds). */
export function jobsAt(nowMs: number): Job[] {
  const minute = Math.floor(nowMs / 60_000)
  return ['sheet', ...TURNS[minute % TURNS.length]]
}
