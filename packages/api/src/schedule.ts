// The Worker wakes every minute, and everything one wake-up does shares one small CPU allowance (the free plan stops a run that uses too much).
// So the room sheet, which decides what guests can book, is read every minute, and the slower jobs take turns: one of them per minute.
export type Job = 'sheet' | 'calendar' | 'board' | 'writes' | 'grid' | 'backup'

/** The turns, in order. Each wake-up runs the sheet plus the job whose turn it is, so each of these runs every {TURNS.length} minutes. The calendar is the exception: hourly. */
export const TURNS: Job[][] = [['backup'], ['board'], ['writes'], ['grid']]

/** Google Calendar is brought up to date once an hour, at the start of the hour (Manila and UTC hours line up, so the minute is the same). It takes the place of the first turn that minute. */
export const CALENDAR_EVERY_MINUTES = 60

/** Which jobs run at this moment (epoch milliseconds). */
export function jobsAt(nowMs: number): Job[] {
  const minute = Math.floor(nowMs / 60_000)
  const turn = TURNS[minute % TURNS.length]
  return ['sheet', ...(minute % CALENDAR_EVERY_MINUTES === 0 ? ['calendar' as Job, ...turn] : turn)]
}
