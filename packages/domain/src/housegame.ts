// Housekeeping made fun: points for every room made ready, levels, a daily streak, badges and a time record.
// Everything is worked out from what the cleaners did, with no judging of people: the numbers only ever go up, and slow days cost nothing.

import { BIG_ROOM_SQM, gained } from './badges'

export const GAME = {
  base: 10, rush: 5,
  /** Finished within these minutes after starting: the extra points. */
  fastMin: 25, fastBonus: 10, onTimeMin: 40, onTimeBonus: 5,
  /** A room cannot honestly be cleaned in less than this, so a faster tap does not count as a time. */
  tooQuickSecs: 3 * 60,
  /** A time longer than this is most likely a forgotten Mark ready, so it is not kept as a time. */
  tooLongSecs: 3 * 3600,
  /** Bigger rooms take longer: +1 point for every `sizeStep` sqm above `sizeFrom` (at most `sizeMax`), and the time targets grow with the size. */
  sizeFrom: 15, sizeStep: 5, sizeMax: 8,
  /** The time targets above are for a room this big; others scale from it (never below 0.6 or above 2 times). */
  refSqm: 25,
} as const

/** The floor area in a room's size text ("24 sqm", "24 m²", "Approx. 30 square meters"), or null when it says none. */
export function sqmOf(size: string | null | undefined): number | null {
  const m = String(size ?? '').match(/(\d+(?:[.,]\d+)?)/)
  const n = m ? parseFloat(m[1].replace(',', '.')) : NaN
  return Number.isFinite(n) && n >= 5 && n <= 500 ? Math.round(n) : null
}
/** Extra points for a bigger room. */
export const sizeBonus = (sqm: number | null) => sqm === null ? 0 : Math.max(0, Math.min(GAME.sizeMax, Math.floor((sqm - GAME.sizeFrom) / GAME.sizeStep)))
/** The minutes that count as lightning fast and on time for a room of this size. */
export function targets(sqm: number | null): { fast: number; onTime: number } {
  const f = sqm === null ? 1 : Math.max(0.6, Math.min(2, sqm / GAME.refSqm))
  return { fast: Math.round(GAME.fastMin * f), onTime: Math.round(GAME.onTimeMin * f) }
}

/** One cleaner's record in one room: times made ready, within the fast time, and the timed ones (count, total, quickest, longest). */
export interface RoomTally { n: number; fast: number; timed: number; secs: number; best: number | null; worst: number | null }
/** Timed cleans of one room in one month. */
export interface MonthBox { n: number; timed: number; secs: number; best: number | null; worst: number | null }
export interface Tally {
  name: string; xp: number; rooms: number; rush: number
  /** time records: how many rooms were timed, their total seconds, and the quickest */
  timed: number; secs: number; best: number | null; /** the longest time */ worst: number | null
  /** rooms made ready on each Philippine day (the last 400 days) */
  perDay: Record<string, number>
  /** rooms finished within the fast time, and within the on-time target (the fast ones too) */
  fast: number; ontime: number
  /** rooms made ready before 10 AM, and on a Saturday or Sunday */
  early: number; weekend: number
  /** days with at least one room, big rooms (30 sqm or more), the biggest room's sqm, times the own best time was beaten */
  days: number; big: number; biggest: number; records: number
  /** the longest streak, and the most rooms in one day, so far */
  maxStreak: number; maxDay: number
  /** per room: times made ready, and times within the fast time */
  perRoom: Record<string, RoomTally>
  /** rooms made ready in the last 13 months, per month then per room, with their times */
  perMonth: Record<string, Record<string, MonthBox>>
  /** rooms finished in the last quarter of the on-time window: careful, not rushed */
  thorough: number
}
export const newTally = (name: string): Tally => ({ name, xp: 0, rooms: 0, rush: 0, timed: 0, secs: 0, best: null, worst: null, perDay: {}, fast: 0, ontime: 0, early: 0, weekend: 0, days: 0, big: 0, biggest: 0, records: 0, maxStreak: 0, maxDay: 0, perRoom: {}, perMonth: {}, thorough: 0 })

export interface Award { xp: number; parts: { label: string; xp: number }[]; secs: number | null }
/** The points for one room made ready. `secs` is how long it took from Start to Ready, when it was timed. */
export function awardFor(o: { rush: boolean; secs: number | null; sqm?: number | null }): Award {
  const parts: { label: string; xp: number }[] = [{ label: 'Room ready', xp: GAME.base }]
  const secs = o.secs !== null && o.secs >= GAME.tooQuickSecs && o.secs <= GAME.tooLongSecs ? o.secs : null
  const sz = sizeBonus(o.sqm ?? null), t = targets(o.sqm ?? null)
  if (sz > 0) parts.push({ label: `Bigger room (${o.sqm} sqm)`, xp: sz })
  if (o.rush) parts.push({ label: 'Same-day rush', xp: GAME.rush })
  if (secs !== null && secs <= t.fast * 60) parts.push({ label: 'Lightning fast', xp: GAME.fastBonus })
  else if (secs !== null && secs <= t.onTime * 60) parts.push({ label: 'On time', xp: GAME.onTimeBonus })
  return { xp: parts.reduce((s, p) => s + p.xp, 0), parts, secs }
}

/** Level 1 at 0 points, level 2 at 40, 3 at 120, 4 at 240 ... (20 × L × (L − 1)). */
export const xpForLevel = (level: number) => 20 * level * (level - 1)
export function levelOf(xp: number): { level: number; into: number; need: number; pct: number } {
  let level = 1
  while (xp >= xpForLevel(level + 1)) level++
  const from = xpForLevel(level), to = xpForLevel(level + 1)
  return { level, into: xp - from, need: to - from, pct: Math.round(((xp - from) / (to - from)) * 100) }
}

const DAY = 86_400_000
export const manilaDay = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10)
const prevDay = (d: string) => new Date(Date.parse(d + 'T00:00:00Z') - DAY).toISOString().slice(0, 10)
/** Days in a row with at least one room made ready. Today not yet done does not break yesterday's streak. */
export function streakOf(perDay: Record<string, number>, today: string): number {
  let d = (perDay[today] ?? 0) > 0 ? today : prevDay(today), n = 0
  while ((perDay[d] ?? 0) > 0) { n++; d = prevDay(d) }
  return n
}

/** The numbers the badges count, from a tally. Streak and busiest day keep their best. */
export function statsOf(t: Tally, today: string): Record<string, number> {
  const st: Record<string, number> = {
    rooms: t.rooms, xp: t.xp, level: levelOf(t.xp).level, streak: Math.max(t.maxStreak, streakOf(t.perDay, today)), day: Math.max(t.maxDay, ...Object.values(t.perDay)),
    days: t.days, rush: t.rush, fast: t.fast, ontime: t.ontime, early: t.early, weekend: t.weekend, hours: Math.floor(t.secs / 3600),
    big: t.big, biggest: t.biggest, records: t.records, thorough: t.thorough ?? 0, explored: Object.keys(t.perRoom).length,
  }
  for (const [id, r] of Object.entries(t.perRoom)) { st[`room:${id}`] = r.n; st[`roomfast:${id}`] = r.fast }
  return st
}

export interface Celebration { award: Award; level: number; leveledUp: boolean; newBadges: string[]; tally: Tally }
export type RoomRef = { id: string; name: string }
/** A room was made ready at `now`. Updates the tally and says what to celebrate. */
export function scoreRoom(tally: Tally, o: { rush: boolean; secs: number | null; now: number; sqm?: number | null; roomId?: string; rooms?: RoomRef[] }): Celebration {
  const award = awardFor(o), before = levelOf(tally.xp).level, day = manilaDay(o.now), rooms = o.rooms ?? []
  const was = statsOf(tally, day), t = targets(o.sqm ?? null), local = new Date(o.now + 8 * 3_600_000)
  tally.xp += award.xp; tally.rooms++; if (o.rush) tally.rush++
  if (!tally.perDay[day]) tally.days++
  tally.perDay[day] = (tally.perDay[day] ?? 0) + 1; tally.maxDay = Math.max(tally.maxDay, tally.perDay[day])
  if (local.getUTCHours() < 10) tally.early++
  if ([0, 6].includes(local.getUTCDay())) tally.weekend++
  if (o.sqm && o.sqm >= BIG_ROOM_SQM) tally.big++
  if (o.sqm) tally.biggest = Math.max(tally.biggest, o.sqm)
  const fastOk = award.secs !== null && award.secs <= t.fast * 60
  if (fastOk) tally.fast++
  if (award.secs !== null && award.secs <= t.onTime * 60) tally.ontime++
  if (award.secs !== null && award.secs <= t.onTime * 60 && award.secs > t.onTime * 45) tally.thorough = (tally.thorough ?? 0) + 1
  if (award.secs !== null) { tally.timed++; tally.secs += award.secs; if (tally.best !== null && award.secs < tally.best) tally.records++; tally.best = tally.best === null ? award.secs : Math.min(tally.best, award.secs); tally.worst = tally.worst === null ? award.secs : Math.max(tally.worst, award.secs) }
  if (o.roomId) {
    const r: RoomTally = { ...({ n: 0, fast: 0, timed: 0, secs: 0, best: null, worst: null } as RoomTally), ...(tally.perRoom[o.roomId] as Partial<RoomTally> | undefined) }; tally.perRoom[o.roomId] = r; r.n++; if (fastOk) r.fast++
    if (award.secs !== null) { r.timed++; r.secs += award.secs; r.best = r.best === null ? award.secs : Math.min(r.best, award.secs); r.worst = r.worst === null ? award.secs : Math.max(r.worst, award.secs) }
  }
  if (o.roomId) {
    const pm = (tally.perMonth ??= {}), mo = day.slice(0, 7), box: MonthBox = { n: 0, timed: 0, secs: 0, best: null, worst: null, ...((pm[mo] ??= {})[o.roomId] as Partial<MonthBox> | undefined) }
    box.n++; if (award.secs !== null) { box.timed++; box.secs += award.secs; box.best = box.best === null ? award.secs : Math.min(box.best, award.secs); box.worst = box.worst === null ? award.secs : Math.max(box.worst, award.secs) }
    pm[mo][o.roomId] = box
    for (const k of Object.keys(pm).sort().slice(0, -13)) delete pm[k]
  }
  for (const d of Object.keys(tally.perDay)) if (Date.parse(d + 'T00:00:00Z') < o.now - 400 * DAY) delete tally.perDay[d]
  tally.maxStreak = Math.max(tally.maxStreak, streakOf(tally.perDay, day))
  const level = levelOf(tally.xp).level
  return { award, level, leveledUp: level > before, newBadges: gained(was, statsOf(tally, day), rooms), tally }
}

/** What the screen needs about one cleaner. */
export interface Profile { name: string; xp: number; level: number; into: number; need: number; pct: number; rooms: number; today: number; streak: number; avgSecs: number | null; bestSecs: number | null; worstSecs: number | null; /** this person's times in each room */ byRoom: { roomId: string; n: number; timed: number; avgSecs: number | null; best: number | null; worst: number | null }[]; /** the numbers the badges count */ stats: Record<string, number> }
export function profileOf(t: Tally, today: string): Profile {
  const l = levelOf(t.xp)
  return { name: t.name, xp: t.xp, level: l.level, into: l.into, need: l.need, pct: l.pct, rooms: t.rooms, today: t.perDay[today] ?? 0, streak: streakOf(t.perDay, today), avgSecs: t.timed ? Math.round(t.secs / t.timed) : null, bestSecs: t.best, worstSecs: t.worst ?? null, byRoom: Object.entries(t.perRoom).map(([roomId, x]) => ({ roomId, n: x.n, timed: x.timed ?? 0, avgSecs: x.timed ? Math.round(x.secs / x.timed) : null, best: x.best ?? null, worst: x.worst ?? null })), stats: statsOf(t, today) }
}
export const tallyKey = (name: string) => name.trim().toLowerCase()

/** "23 min", "1 h 05 min", "45 s" */
export function fmtDuration(secs: number): string {
  const s = Math.max(0, Math.round(secs)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m} min` : `${s} s`
}
/** The running clock: 04:07 or 1:04:07 */
export function clock(secs: number): string {
  const s = Math.max(0, Math.floor(secs)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/** Time records for each room: the quickest and the longest clean by anyone, and the average. */
export interface RoomRecord { roomId: string; room: string; cleaned: number; timed: number; avgSecs: number | null; fastest: { secs: number; by: string } | null; longest: { secs: number; by: string } | null }
export function roomRecords(tallies: Tally[], rooms: RoomRef[], month?: string): RoomRecord[] {
  return rooms.map((r) => {
    let cleaned = 0, timed = 0, secs = 0, fastest: RoomRecord['fastest'] = null, longest: RoomRecord['longest'] = null
    for (const t of tallies) {
      const x: { n: number; timed?: number; secs?: number; best?: number | null; worst?: number | null } | undefined = month ? t.perMonth?.[month]?.[r.id] : t.perRoom[r.id]; if (!x) continue
      cleaned += x.n; timed += x.timed ?? 0; secs += x.secs ?? 0
      if (x.best != null && (!fastest || x.best < fastest.secs)) fastest = { secs: x.best, by: t.name }
      if (x.worst != null && (!longest || x.worst > longest.secs)) longest = { secs: x.worst, by: t.name }
    }
    return { roomId: r.id, room: r.name, cleaned, timed, avgSecs: timed ? Math.round(secs / timed) : null, fastest, longest }
  })
}
