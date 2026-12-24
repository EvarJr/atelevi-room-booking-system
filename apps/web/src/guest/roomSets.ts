import { holdingSets, type PoolRoom } from '@atelevi/domain/pairings'
import { checkSelection, suggestSplit, type AppState, type Search } from '../state'

export type { PoolRoom }

/** A set of exactly N rooms that holds the whole party, with the guests shared out and the real total. */
export interface RoomSet { ids: string[]; split: Search['split']; total: number; extraBeds: number; cheapest: boolean; comfiest: boolean }

export const MAX_ROOMS = 6, LOOK_AT = 300   // a safety limit; every pairing a hotel can make is far below it

/**
 * Every pairing of exactly `n` rooms that is free for the whole stay and holds the whole party, cheapest first.
 * Each pairing is priced by the same check the review page uses, so the total shown is the total charged.
 */
export function suggestRoomSets(st: AppState, s: Search, pool: PoolRoom[], n: number): RoomSet[] {
  if (n < 2 || n > MAX_ROOMS || n > s.adults) return []
  const sets = holdingSets(pool.filter((r) => r.kidsFit || s.kids.length === 0), n, s.adults)
  const cost = (g: PoolRoom[]) => g.reduce((x, r) => x + r.price, 0)
  const priced: RoomSet[] = []
  for (const g of sets.sort((a, b) => cost(a) - cost(b)).slice(0, LOOK_AT)) {
    const ids = g.map((r) => r.id), split = suggestSplit(st, s.adults, ids), r = checkSelection(st, { ...s, bundleId: '', noRoom: false, selected: ids, split })
    if (!r.ok) continue
    priced.push({ ids, split, total: r.quote.total, extraBeds: Object.values(split).reduce((x, v) => x + v.extra, 0), cheapest: false, comfiest: false })
  }
  if (!priced.length) return []
  priced.sort((a, b) => a.total - b.total || a.extraBeds - b.extraBeds)
  priced[0].cheapest = true
  const comfiest = priced.reduce((best, c) => (c.extraBeds < best.extraBeds ? c : best), priced[0])
  if (comfiest.extraBeds < Math.max(...priced.map((c) => c.extraBeds))) comfiest.comfiest = true   // only worth a tag when the sets differ
  return priced
}
