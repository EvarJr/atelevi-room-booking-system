// What guests see as taken must follow the staff board. Staff move, add, shorten and remove stays on the board; those changes are laid over
// what the database says (booked inquiries and the sheet's blocks), so a room the board shows free is free for guests, and a room the board
// shows taken is taken. The overlay is saved each time staff change something and again every minute.
import type { ClosedNight, Repository } from './repository'

export interface Range { roomId: string; from: string; to: string }
export interface BoardOverlay { at: number; /** nights the board frees */ freed: Range[]; /** nights the board takes */ taken: Range[] }

/** `a` without the nights in `cuts` (all one room). */
export function subtractRanges(a: { from: string; to: string }, cuts: { from: string; to: string }[]): { from: string; to: string }[] {
  let left = [{ from: a.from, to: a.to }]
  for (const c of cuts) {
    const next: typeof left = []
    for (const r of left) {
      if (c.to <= r.from || c.from >= r.to) { next.push(r); continue }
      if (r.from < c.from) next.push({ from: r.from, to: c.from })
      if (c.to < r.to) next.push({ from: c.to, to: r.to })
    }
    left = next
  }
  return left.filter((r) => r.from < r.to)
}

function merge(list: ClosedNight[]): ClosedNight[] {
  const by = new Map<string, ClosedNight[]>(), out: ClosedNight[] = []
  for (const n of list) (by.get(n.roomId) ?? by.set(n.roomId, []).get(n.roomId)!).push(n)
  for (const [roomId, l] of by) {
    l.sort((x, y) => (x.checkIn < y.checkIn ? -1 : x.checkIn > y.checkIn ? 1 : 0))
    let cur = { ...l[0] }
    for (const n of l.slice(1)) { if (n.checkIn <= cur.checkOut) { if (n.checkOut > cur.checkOut) cur.checkOut = n.checkOut } else { out.push(cur); cur = { ...n } } }
    out.push({ ...cur, roomId })
  }
  return out
}

/** The database's closed nights with the board's changes applied, for the window from..to. */
export function applyOverlay(base: ClosedNight[], ov: BoardOverlay | null, from: string, to: string): ClosedNight[] {
  if (!ov || (!ov.freed.length && !ov.taken.length)) return base
  const rooms = new Set([...ov.freed, ...ov.taken].filter((r) => r.from < to && from < r.to).map((r) => r.roomId))
  if (!rooms.size) return base
  const keep = base.filter((n) => !rooms.has(n.roomId))
  const touched: ClosedNight[] = []
  for (const roomId of rooms) {
    // `freed` was made without the nights some other stay still holds, so it can be taken off whole; `taken` is then added
    const cuts = ov.freed.filter((r) => r.roomId === roomId)
    for (const n of base.filter((x) => x.roomId === roomId)) for (const p of subtractRanges({ from: n.checkIn, to: n.checkOut }, cuts)) touched.push({ roomId, checkIn: p.from, checkOut: p.to })
    for (const r of ov.taken.filter((x) => x.roomId === roomId)) touched.push({ roomId, checkIn: r.from, checkOut: r.to })
  }
  return [...keep, ...merge(touched)]
}

/** Closed nights for guests and for staff checks: the database, then the board's changes. */
export async function closedNightsFor(repo: Repository, from: string, to: string): Promise<ClosedNight[]> {
  const [base, overlay] = await Promise.all([repo.closedNights(from, to), repo.setting<BoardOverlay | null>('board_overlay', null)])
  return applyOverlay(base, overlay, from, to)
}
