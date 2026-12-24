/** One listing's room as the room finder sees it. */
export interface PoolRoom {
  id: string
  /** places before extra persons */ cap: number
  /** places with every extra person */ max: number
  kidsFit: boolean
  /** what this room costs alone for the stay (to rank sets before pricing them) */ price: number
  /** the real rooms behind this listing that are free for the whole stay (the listing itself and its identical rooms). A pairing may use the same setup several times, once per free room. */ free?: string[]
}

/**
 * Every way to take `n` rooms from `pool` that can hold `adults`. A listing with several free identical rooms can appear more than once
 * (three Standard Singles), each time as a different real room. The same combination is never produced twice.
 * Cheap arithmetic only; nothing is priced here.
 */
export function holdingSets(pool: PoolRoom[], n: number, adults: number): PoolRoom[][] {
  const out: PoolRoom[][] = []
  const walk = (i: number, got: PoolRoom[]) => {
    if (got.length === n) { if (got.reduce((x, r) => x + r.max, 0) >= adults) out.push(got.slice()); return }
    if (i >= pool.length) return
    const r = pool[i], units = r.free?.length ? r.free : [r.id]
    walk(i + 1, got)                                                           // none of this listing
    for (let k = 1; k <= Math.min(units.length, n - got.length); k++) {         // k copies of it, each a different free room
      walk(i + 1, [...got, ...units.slice(0, k).map((id) => ({ ...r, id }))])
    }
  }
  walk(0, [])
  return out
}
