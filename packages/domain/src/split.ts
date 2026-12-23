// Split stays: when no room is free for every night, the guest moves through rooms. One chain per room they asked for:
// the first room from check-in, then the next from the night the first one ends, until check-out.
// Everything here is pure. The guest page and the server use the same rules.
import { fromDay, toDay } from './dates'
import type { AvailabilityService } from './availability'
import type { PriceRoom, RoomSelection } from './types'

export interface SplitSettings { on: boolean; minNights: number }
export const SPLIT_DEFAULT: SplitSettings = { on: false, minNights: 2 }
export const SPLIT_LIMITS = { minNights: 7, chains: 6 }

/** Clean what a super admin saved. Anything unreadable means off. */
export function readSplit(v: unknown): SplitSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const n = Math.round(Number(o.minNights))
  return { on: o.on === true, minNights: Number.isFinite(n) ? Math.min(SPLIT_LIMITS.minNights, Math.max(1, n)) : SPLIT_DEFAULT.minNights }
}

/** One room the guest can move into, starting on `from`: the real room that stays free the longest, and every day they can leave it. */
export interface SplitOption { roomId: string; unit: string; from: string; ends: string[] }

const segDays = (r: RoomSelection, checkIn: string, checkOut: string): [number, number] => [toDay(r.from ?? checkIn), toDay(r.to ?? checkOut)]

/** What each room can offer from `day`. `ends` lists the check-out days that still leave a way to finish the stay. A segment is at least `minNights`, except the last one. */
export function splitOptions(av: AvailabilityService, rooms: PriceRoom[], party: { adults: number; kids: number }, day: string, stayEnd: string, minNights: number): SplitOption[] {
  const d0 = toDay(day), end = toDay(stayEnd)
  const fits = rooms.filter((r) => party.adults <= r.capacity + r.maxExtra && party.kids <= (r.maxKids ?? Infinity))
  // the best real room of a card from a day: the one free the longest
  const best = (r: PriceRoom, from: number) => {
    let top: { unit: string; run: number } | null = null
    for (const id of [r.id, ...(r.units ?? [])]) { const run = av.freeUntil(id, from, end) - from; if (run > 0 && (!top || run > top.run)) top = { unit: id, run } }
    return top
  }
  const memo = new Map<number, boolean>()
  const canFinish = (from: number): boolean => {
    if (from >= end) return true
    const hit = memo.get(from); if (hit !== undefined) return hit
    memo.set(from, false) // days only move forward, so this guards nothing but keeps the recursion honest
    const ok = fits.some((r) => { const b = best(r, from); return !!b && endsFor(from, b.run).length > 0 })
    memo.set(from, ok); return ok
  }
  function endsFor(from: number, run: number): number[] {
    const out: number[] = []
    for (let e = from + run; e > from; e--) if ((e - from >= minNights || e === end) && canFinish(e)) out.push(e)
    return out.reverse()
  }
  const out: SplitOption[] = []
  for (const r of fits) {
    const b = best(r, d0); if (!b) continue
    const ends = endsFor(d0, b.run); if (ends.length) out.push({ roomId: r.id, unit: b.unit, from: day, ends: ends.map(fromDay) })
  }
  return out
}

/** Is a selection's split valid? Each slot must run from check-in to check-out in one piece, with the same guests, and each piece at least `minNights` except the last. Returns null when fine, else why. */
export function splitProblem(sel: RoomSelection[], checkIn: string, checkOut: string, minNights: number): string | null {
  const slots = new Map<number, RoomSelection[]>()
  for (const r of sel) { if (r.slot == null) { if (r.from || r.to) return 'slot'; continue } if (!Number.isInteger(r.slot) || r.slot < 0 || r.slot >= SPLIT_LIMITS.chains) return 'slot'; slots.set(r.slot, [...(slots.get(r.slot) ?? []), r]) }
  for (const r of sel) if (r.slot != null && (!r.from || !r.to)) return 'slot'
  for (const chain of slots.values()) {
    const parts = chain.slice().sort((a, b) => toDay(a.from!) - toDay(b.from!))
    let at = toDay(checkIn)
    for (const [i, p] of parts.entries()) {
      const [a, b] = segDays(p, checkIn, checkOut)
      if (a !== at || b <= a) return 'gap'
      if (b - a < minNights && b !== toDay(checkOut)) return 'too-short'
      if (p.adults + (p.extra ?? 0) !== parts[0].adults + (parts[0].extra ?? 0) || (p.kids ?? []).join() !== (parts[0].kids ?? []).join()) return 'guests'
      at = b; void i
    }
    if (at !== toDay(checkOut)) return 'gap'
  }
  return null
}

/** The rooms a split chain moves through, in order, for showing ("Twin Room until Jan 7, then Family Room"). */
export const chainsOf = (sel: RoomSelection[]): RoomSelection[][] => {
  const slots = [...new Set(sel.filter((r) => r.slot != null).map((r) => r.slot!))].sort((a, b) => a - b)
  return slots.map((s) => sel.filter((r) => r.slot === s).sort((a, b) => (a.from! < b.from! ? -1 : 1)))
}
export const isSplit = (sel: { slot?: number }[]) => sel.some((r) => r.slot != null)

/** The guests in a selection. A chain is the same guests moving from room to room, so each chain is counted once. */
export function guestsOf(sel: RoomSelection[]): { adults: number; extra: number; kids: number[] } {
  const seen = new Set<number>(); const out = { adults: 0, extra: 0, kids: [] as number[] }
  for (const r of sel) {
    if (r.slot != null) { if (seen.has(r.slot)) continue; seen.add(r.slot) }
    out.adults += r.adults; out.extra += r.extra ?? 0; out.kids.push(...(r.kids ?? []))
  }
  return out
}

/** One stay in one room inside a chain. `unit` is the real room (two rooms of one type never share a night). */
export interface ChainPiece { roomId: string; unit: string; from: string; to: string }

/**
 * Every way one party can finish the stay by moving through rooms, from `start` to `end`:
 * the same rules as `splitOptions` (each piece at least `minNights` except the last), at most `maxPieces` rooms, at most `cap` chains.
 * Nothing is priced here; the guest page prices and sorts them.
 */
export function splitChains(av: AvailabilityService, rooms: PriceRoom[], party: { adults: number; kids: number }, start: string, end: string, minNights: number, maxPieces = 3, cap = 200): ChainPiece[][] {
  const out: ChainPiece[][] = []
  const walk = (from: string, done: ChainPiece[]) => {
    if (out.length >= cap || done.length >= maxPieces) return
    for (const o of splitOptions(av, rooms, party, from, end, minNights)) {
      for (const to of o.ends) {
        if (out.length >= cap) return
        const piece = { roomId: o.roomId, unit: o.unit, from, to }
        if (to === end) out.push([...done, piece]); else walk(to, [...done, piece])
      }
    }
  }
  walk(start, [])
  return out
}
