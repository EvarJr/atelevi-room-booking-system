// Date and wording helpers for the planner. Day arithmetic comes from the shared domain helpers, not from copies.
import { addDays, nightsBetween, nightsOverlap } from '@atelevi/domain/dates'
import { ApiError } from '../../lib/staffApi'

export { addDays, nightsOverlap as overlap }
export const diff = nightsBetween
export const ROW = 56, HEAD = 46, ROOMCOL = 132
export const ZOOMS = [{ id: 14, label: '2 weeks' }, { id: 31, label: 'Month' }, { id: 92, label: 'Quarter' }] as const
export const dow = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay()
export const short = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const monthName = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const SRC_NAME: Record<string, string> = { site: 'From the site', sheet: 'Sheet 1 (booking sheet)', grid: 'Sheet 2 (second sheet)', board: 'Staff board / added here' }
export const msg = (e: unknown) => (e instanceof ApiError ? e.text : 'That did not work. Check your connection and try again.')
