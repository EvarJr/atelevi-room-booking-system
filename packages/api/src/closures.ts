// Closed dates: stretches of the calendar the guest house is not taking room bookings for (a holiday, renovation, a season off).
// Each one can be switched off and on again without being re-entered. They close every room for guests; staff can still book by hand.
import { addDays, toDay } from '@atelevi/domain/dates'
import type { ClosedNight } from './repository'

/** from / to are the first and last NIGHT that is closed (both included). A guest can still check out the morning after `to`. */
export interface Closure { id: string; from: string; to: string; note: string; on: boolean }

/** The closed nights these closures make, for every room, limited to the window asked for (from inclusive, to exclusive). */
export function closureNights(closures: Closure[], roomIds: string[], from: string, to: string): ClosedNight[] {
  const out: ClosedNight[] = []
  for (const c of closures) {
    if (!c.on) continue
    const end = addDays(c.to, 1)
    if (toDay(end) <= toDay(from) || toDay(c.from) >= toDay(to)) continue
    for (const roomId of roomIds) out.push({ roomId, checkIn: c.from, checkOut: end })
  }
  return out
}
