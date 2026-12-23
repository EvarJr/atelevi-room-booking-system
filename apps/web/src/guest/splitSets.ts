import { toDay } from '@atelevi/domain/dates'
import { splitChains, SPLIT_LIMITS, type ChainPiece } from '@atelevi/domain/split'
import type { RoomSelection } from '@atelevi/domain/types'
import { availability, checkSelection, type AppState, type Search } from '../state'

/** One way to stay when no room is free for every night: the rooms the guest moves through, with the real total. */
export interface ChainSet { chain: RoomSelection[]; total: number; rooms: number; moves: number }

const KEEP = 150, PER_SLOT = 6

/** The party of each room the guest needs: adults shared evenly, kids one by one (the same sharing the manual builder uses). */
export const splitParties = (s: Search, count: number) => Array.from({ length: count }, (_, k) => ({ n: Math.floor(s.adults / count) + (k < s.adults % count ? 1 : 0), kids: s.kids.filter((_, i) => i % count === k) }))

/**
 * Every way to cover the stay by moving between rooms, cheapest first. With several rooms asked for, each room moves on its own,
 * and the rooms used on the same night are always different real rooms. Each set is priced by the check the review page uses.
 */
export function suggestChains(st: AppState, s: Search, minNights: number): ChainSet[] {
  const rooms = st.published.rooms, maxHere = Math.max(1, ...rooms.map((r) => r.capacity + r.maxExtra))
  const minCount = Math.max(1, Math.ceil(s.adults / maxHere)), maxCount = Math.min(s.adults, SPLIT_LIMITS.chains)
  const count = Math.min(maxCount, Math.max(minCount, s.rooms)), parties = splitParties(s, count)
  const base = availability(st), found: RoomSelection[][] = []
  const toSel = (p: ChainPiece, slot: number, party: { n: number; kids: number[] }): RoomSelection => {
    const room = rooms.find((r) => r.id === p.roomId)!
    return { roomId: p.unit, adults: Math.min(party.n, room.capacity), extra: Math.max(0, party.n - room.capacity), kids: party.kids, from: p.from, to: p.to, slot }
  }
  const walk = (slot: number, taken: { roomId: string; from: number; to: number }[], chosen: RoomSelection[]) => {
    if (found.length >= KEEP) return
    if (slot === count) { found.push(chosen); return }
    const av = base.withTaken(taken), p = parties[slot]
    for (const chain of splitChains(av, rooms, { adults: p.n, kids: p.kids.length }, s.checkIn, s.checkOut, minNights, 3, count === 1 ? 200 : PER_SLOT)) {
      walk(slot + 1, [...taken, ...chain.map((x) => ({ roomId: x.unit, from: toDay(x.from), to: toDay(x.to) }))], [...chosen, ...chain.map((x) => toSel(x, slot, p))])
      if (found.length >= KEEP) return
    }
  }
  walk(0, [], [])
  const priced: ChainSet[] = []
  for (const chain of found) {
    const r = checkSelection(st, { ...s, bundleId: '', noRoom: false, selected: [], split: {}, chain })
    if (r.ok) priced.push({ chain, total: r.quote.total, rooms: count, moves: chain.length - count })
  }
  return priced.sort((a, b) => a.total - b.total || a.moves - b.moves)
}
