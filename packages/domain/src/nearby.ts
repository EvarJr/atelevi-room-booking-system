// When no room is free on the dates a guest picked: the closest dates with the same number of nights that do have a room.
export interface NearbyDate { checkIn: number; checkOut: number; shift: number }

/** Up to `max` stays of the same length within `span` days either side, nearest first (the earlier one first when two are as near).
 *  `free(checkIn, checkOut)` says whether a room is free for that stay. Nothing before `today` is suggested. Days are day numbers (see dates.ts). */
export function nearbyDates(free: (checkIn: number, checkOut: number) => boolean, checkIn: number, checkOut: number, today: number, opts: { span?: number; max?: number } = {}): NearbyDate[] {
  const span = opts.span ?? 10, max = opts.max ?? 3, nights = checkOut - checkIn
  if (nights < 1) return []
  const out: NearbyDate[] = []
  for (let d = 1; d <= span && out.length < max; d++) {
    for (const shift of [-d, d]) {
      const a = checkIn + shift
      if (a < today || out.length >= max) continue
      if (free(a, a + nights)) out.push({ checkIn: a, checkOut: a + nights, shift })
    }
  }
  return out
}
