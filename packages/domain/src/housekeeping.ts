import { newTally, type Tally } from './housegame'
/** Housekeeping: every checkout is a room to turn over. Built from the stays staff see on the board, so it follows moves and edits. */
export type CleanStatus = 'pending' | 'cleaning' | 'ready'
export const CLEAN_STATUSES: { id: CleanStatus; label: string }[] = [{ id: 'pending', label: 'Needs cleaning' }, { id: 'cleaning', label: 'Being cleaned' }, { id: 'ready', label: 'Ready' }]

export interface CleanState {
  cleaner: string; status: CleanStatus; at: number; by: string
  /** when cleaning started and when the room was made ready (the time record), and the seconds between */
  startedAt?: number; readyAt?: number; secs?: number | null
  /** points given for this room (each room is scored once, so it cannot be farmed by tapping again) */
  scored?: boolean; xp?: number
  /** who marked the room ready (their staff id): only they may take it back */
  doneBy?: string
  /** the cleaner's points as they were just before this room was scored, kept so taking the room back also takes the points back (only on the cleaner's latest finished room) */
  undo?: Tally
}
/** Only the person who marked a room ready may undo it. Older records have no id, so the name of whoever last saved them is used. */
export const finishedBy = (s: CleanState | undefined, id: string, name: string): boolean => !!s && s.status === 'ready' && (s.doneBy ? s.doneBy === id : s.by.toLowerCase() === name.toLowerCase())
export interface HousekeepingBook { state: Record<string, CleanState>; cleaners: string[]; tally: Record<string, Tally> }
export interface Turnover {
  key: string; roomId: string; room: string
  /** The room's floor area when its size text gives one. */
  sqm: number | null
  /** The checkout day, YYYY-MM-DD. */
  date: string
  /** Who is leaving (staff only). */
  guest: string
  /** The next guest in this room: same day, or later. */
  next: { from: string; guest: string } | null
  sameDay: boolean
}
export interface TurnoverRow extends Turnover { /** for the person asking: this finished room may be undone by them */ canUndo?: boolean; cleaner: string; status: CleanStatus; at: number | null; by: string; startedAt: number | null; secs: number | null; xp: number }

/** Everyone's points, with any counter an older record lacks set to zero. */
function tallies(raw: unknown): Record<string, Tally> {
  const out: Record<string, Tally> = {}
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw as Record<string, Tally>)) if (v && typeof v === 'object') out[k] = { ...newTally(String(v.name ?? k)), ...v, perRoom: v.perRoom && typeof v.perRoom === 'object' ? v.perRoom : {}, perMonth: v.perMonth && typeof v.perMonth === 'object' ? v.perMonth : {} }
  return out
}

export const HK_LIMITS = { cleaners: 30, name: 40, keep: 60 * 86_400_000 } as const
export const turnoverKey = (roomId: string, date: string) => `${roomId}|${date}`

export function readHousekeeping(v: unknown): HousekeepingBook {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<HousekeepingBook>
  return { state: o.state && typeof o.state === 'object' ? o.state : {}, cleaners: Array.isArray(o.cleaners) ? o.cleaners.filter((s): s is string => typeof s === 'string') : [], tally: tallies(o.tally) }
}

interface Stay { roomId: string; from: string; to: string; who?: string; text?: string }
const who = (s: Stay) => (s.who || (s.text ?? '').split('\n')[0] || '').trim()

/** Checkouts from `from` to `to` (inclusive), one per room and day, in date then room order. */
export function turnovers(stays: Stay[], rooms: { id: string; name: string; sqm?: number | null }[], from: string, to: string): Turnover[] {
  const order = new Map(rooms.map((r, i) => [r.id, i])), name = new Map(rooms.map((r) => [r.id, r.name])), area = new Map(rooms.map((r) => [r.id, r.sqm ?? null]))
  const out = new Map<string, Turnover>()
  for (const s of stays) {
    if (s.to < from || s.to > to || s.to <= s.from) continue
    const next = stays.filter((x) => x !== s && x.roomId === s.roomId && x.from >= s.to && x.to > x.from).sort((a, b) => (a.from < b.from ? -1 : 1))[0]
    const key = turnoverKey(s.roomId, s.to), prev = out.get(key)
    out.set(key, { key, roomId: s.roomId, sqm: area.get(s.roomId) ?? null, room: name.get(s.roomId) ?? s.roomId, date: s.to, guest: prev ? `${prev.guest}, ${who(s)}` : who(s), next: next ? { from: next.from, guest: who(next) } : null, sameDay: next?.from === s.to })
  }
  return [...out.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (order.get(a.roomId) ?? 99) - (order.get(b.roomId) ?? 99)))
}

export const withState = (list: Turnover[], book: HousekeepingBook): TurnoverRow[] =>
  list.map((t) => { const s = book.state[t.key]; return { ...t, cleaner: s?.cleaner ?? '', status: s?.status ?? 'pending', at: s?.at ?? null, by: s?.by ?? '', startedAt: s?.status === 'cleaning' ? s.startedAt ?? null : null, secs: s?.secs ?? null, xp: s?.xp ?? 0 } })
