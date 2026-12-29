/** One listing's room as the room finder sees it. */
export interface PoolRoom {
  id: string
  /** places before extra persons */ cap: number
  /** places with every extra person */ max: number
  kidsFit: boolean
  /** the most kids this one room takes (leave out when there is no limit). A party's kids are shared between its rooms, so only the total of a set matters. */
  kidsCap?: number
  /** what this room costs alone for the stay (to rank sets before pricing them) */ price: number
  /** the real rooms behind this listing that are free for the whole stay (the listing itself and its identical rooms). A pairing may use the same setup several times, once per free room. */ free?: string[]
}

/** A safety stop only (far more pairings than anyone can read), so the page never stalls on a very large group. */
const MAX_SETS = 20000

/**
 * Every way to take `n` rooms from `pool` that can hold `adults`. A listing with several free identical rooms can appear more than once
 * (three Standard Singles), each time as a different real room. The same combination is never produced twice.
 * Cheap arithmetic only; nothing is priced here.
 */
export function holdingSets(pool: PoolRoom[], n: number, adults: number, kids = 0, limit = MAX_SETS): PoolRoom[][] {
  const out: PoolRoom[][] = []
  // the most any one room still to come can hold, so a branch that can no longer reach the party is dropped early (big groups stay fast)
  const best: number[] = Array(pool.length + 1).fill(0)
  for (let i = pool.length - 1; i >= 0; i--) best[i] = Math.max(best[i + 1], pool[i].max)
  const walk = (i: number, got: PoolRoom[], sum: number) => {
    if (out.length >= limit) return
    if (got.length === n) { if (sum >= adults && got.reduce((k, r) => k + (r.kidsCap ?? Infinity), 0) >= kids) out.push(got.slice()); return }
    if (i >= pool.length || sum + (n - got.length) * best[i] < adults) return
    const r = pool[i], units = r.free?.length ? r.free : [r.id]
    walk(i + 1, got, sum)                                                      // none of this listing
    for (let k = 1; k <= Math.min(units.length, n - got.length); k++) {         // k copies of it, each a different free room
      walk(i + 1, [...got, ...units.slice(0, k).map((id) => ({ ...r, id }))], sum + k * r.max)
    }
  }
  walk(0, [], 0)
  return out
}

/** The fewest rooms that can hold `adults` and, when given, `kids` (the kids are shared between the rooms), or 0 when all of them together cannot. */
export function fewestRooms(pool: PoolRoom[], adults: number, kids = 0): number {
  const sizes = pool.flatMap((r) => Array(Math.max(1, r.free?.length ?? 1)).fill(r.max) as number[]).sort((a, b) => b - a)
  let sum = 0
  for (let i = 0; i < sizes.length; i++) {
    sum += sizes[i]
    if (sum < adults) continue
    if (!kids || holdingSets(pool, i + 1, adults, kids, 1).length) return i + 1   // largest rooms first for the adults; then make sure the kids fit somewhere too
  }
  return 0
}
