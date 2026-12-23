import { checkSelection, suggestSplit, type AppState, type Search } from '../state'

/** One room that is free for the whole stay, as the room finder sees it. */
export interface PoolRoom { id: string; /** places before extra persons */ cap: number; /** places with every extra person */ max: number; kidsFit: boolean; /** what this room costs alone for the stay (to rank sets before pricing them) */ price: number }
/** A set of exactly N rooms that holds the whole party, with the guests shared out and the real total. */
export interface RoomSet { ids: string[]; split: Search['split']; total: number; extraBeds: number; cheapest: boolean; comfiest: boolean }

const MAX_ROOMS = 4, LOOK_AT = 60   // the cheapest 60 pairings are priced; the list is sorted by the real total

/** Every way to take `n` rooms from `pool` that can hold `adults` (each room needs an adult). Cheap arithmetic only; nothing is priced here. */
function holdingSets(pool: PoolRoom[], n: number, adults: number): PoolRoom[][] {
  const out: PoolRoom[][] = []
  const walk = (from: number, got: PoolRoom[]) => {
    if (got.length === n) { if (got.reduce((x, r) => x + r.max, 0) >= adults) out.push(got.slice()); return }
    for (let i = from; i < pool.length; i++) { got.push(pool[i]); walk(i + 1, got); got.pop() }
  }
  walk(0, [])
  return out
}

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
