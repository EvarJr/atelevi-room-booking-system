import { checkSelection, suggestSplit, type AppState, type Search } from '../state'

/** One room that is free for the whole stay, as the room finder sees it. */
export interface PoolRoom { id: string; /** places before extra persons */ cap: number; /** places with every extra person */ max: number; kidsFit: boolean; /** what this room costs alone for the stay (to rank sets before pricing them) */ price: number }
/** A set of exactly N rooms that holds the whole party, with the guests shared out and the real total. */
export interface RoomSet { ids: string[]; split: Search['split']; total: number; extraBeds: number; cheapest: boolean; comfiest: boolean }

const MAX_ROOMS = 4, KEEP = 14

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
 * The rooms best suited when the guest asks for `n` rooms: the cheapest set, and the set with the fewest extra beds.
 * Candidates are ranked by cheap arithmetic first, then only the best few are priced by the same check the review page uses,
 * so the total shown is the total charged.
 */
export function suggestRoomSets(st: AppState, s: Search, pool: PoolRoom[], n: number): RoomSet[] {
  if (n < 2 || n > MAX_ROOMS || n > s.adults) return []
  const sets = holdingSets(pool.filter((r) => r.kidsFit || s.kids.length === 0), n, s.adults)
  const slack = (g: PoolRoom[]) => Math.max(0, s.adults - g.reduce((x, r) => x + r.cap, 0))   // beds that would have to be extra persons
  const cost = (g: PoolRoom[]) => g.reduce((x, r) => x + r.price, 0)
  const byPrice = sets.slice().sort((a, b) => cost(a) - cost(b)).slice(0, KEEP)
  const byComfort = sets.slice().sort((a, b) => slack(a) - slack(b) || cost(a) - cost(b)).slice(0, KEEP)
  const seen = new Set<string>(), priced: RoomSet[] = []
  for (const g of [...byPrice, ...byComfort]) {
    const ids = g.map((r) => r.id), key = ids.slice().sort().join('+')
    if (seen.has(key)) continue; seen.add(key)
    const split = suggestSplit(st, s.adults, ids), r = checkSelection(st, { ...s, bundleId: '', noRoom: false, selected: ids, split })
    if (!r.ok) continue
    priced.push({ ids, split, total: r.quote.total, extraBeds: Object.values(split).reduce((x, v) => x + v.extra, 0), cheapest: false, comfiest: false })
  }
  if (!priced.length) return []
  const cheapest = priced.slice().sort((a, b) => a.total - b.total)[0]
  const comfiest = priced.slice().sort((a, b) => a.extraBeds - b.extraBeds || a.total - b.total)[0]
  cheapest.cheapest = true; comfiest.comfiest = true
  return [...new Set([comfiest, cheapest])]   // up to two: the one that suits best first, then the lowest price when it is another set
}
