// Housekeeping made fun: points for every room made ready, levels, a daily streak, badges and a time record.
// Everything is worked out from what the cleaners did, with no judging of people: the numbers only ever go up, and slow days cost nothing.

export const GAME = {
  base: 10, rush: 5,
  /** Finished within these minutes after starting: the extra points. */
  fastMin: 25, fastBonus: 10, onTimeMin: 40, onTimeBonus: 5,
  /** A room cannot honestly be cleaned in less than this, so a faster tap does not count as a time. */
  tooQuickSecs: 3 * 60,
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

export interface Tally {
  name: string; xp: number; rooms: number; rush: number
  /** time records: how many rooms were timed, their total seconds, and the quickest */
  timed: number; secs: number; best: number | null
  /** rooms made ready on each Philippine day (the last 60 days) */
  perDay: Record<string, number>
  badges: string[]
}
export const newTally = (name: string): Tally => ({ name, xp: 0, rooms: 0, rush: 0, timed: 0, secs: 0, best: null, perDay: {}, badges: [] })

export interface Award { xp: number; parts: { label: string; xp: number }[]; secs: number | null }
/** The points for one room made ready. `secs` is how long it took from Start to Ready, when it was timed. */
export function awardFor(o: { rush: boolean; secs: number | null; sqm?: number | null }): Award {
  const parts: { label: string; xp: number }[] = [{ label: 'Room ready', xp: GAME.base }]
  const secs = o.secs !== null && o.secs >= GAME.tooQuickSecs ? o.secs : null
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

export interface BadgeDef { id: string; name: string; icon: string; how: string }
export const BADGES: BadgeDef[] = [
  { id: 'first', name: 'First room', icon: '🌟', how: 'Make your first room ready' },
  { id: 'five_day', name: 'High five', icon: '🖐️', how: '5 rooms ready in one day' },
  { id: 'ten', name: '10 rooms', icon: '🧹', how: '10 rooms made ready' },
  { id: 'fifty', name: '50 rooms', icon: '🏅', how: '50 rooms made ready' },
  { id: 'rush3', name: 'Rush hero', icon: '⚡', how: '3 same-day rooms ready' },
  { id: 'speedy', name: 'Lightning', icon: '⏱️', how: 'A room ready in under 25 minutes' },
  { id: 'streak3', name: '3-day streak', icon: '🔥', how: 'Rooms ready 3 days in a row' },
  { id: 'streak7', name: 'Week streak', icon: '👑', how: 'Rooms ready 7 days in a row' },
]
/** The badges a tally has now earned (earned ones are kept for good). */
export function earned(t: Tally, today: string): string[] {
  const ok = new Set(t.badges), st = streakOf(t.perDay, today)
  if (t.rooms >= 1) ok.add('first')
  if (Object.values(t.perDay).some((n) => n >= 5)) ok.add('five_day')
  if (t.rooms >= 10) ok.add('ten'); if (t.rooms >= 50) ok.add('fifty')
  if (t.rush >= 3) ok.add('rush3')
  if (t.best !== null && t.best <= GAME.fastMin * 60) ok.add('speedy')
  if (st >= 3) ok.add('streak3'); if (st >= 7) ok.add('streak7')
  return BADGES.map((b) => b.id).filter((id) => ok.has(id))
}

export interface Celebration { award: Award; level: number; leveledUp: boolean; newBadges: string[]; tally: Tally }
/** A room was made ready by `name` at `now`. Updates the tally and says what to celebrate. */
export function scoreRoom(tally: Tally, o: { rush: boolean; secs: number | null; now: number; sqm?: number | null }): Celebration {
  const award = awardFor(o), before = levelOf(tally.xp).level, day = manilaDay(o.now), had = new Set(tally.badges)
  tally.xp += award.xp; tally.rooms++; if (o.rush) tally.rush++
  if (award.secs !== null) { tally.timed++; tally.secs += award.secs; tally.best = tally.best === null ? award.secs : Math.min(tally.best, award.secs) }
  tally.perDay[day] = (tally.perDay[day] ?? 0) + 1
  for (const d of Object.keys(tally.perDay)) if (Date.parse(d + 'T00:00:00Z') < o.now - 60 * DAY) delete tally.perDay[d]
  tally.badges = earned(tally, day)
  const level = levelOf(tally.xp).level
  return { award, level, leveledUp: level > before, newBadges: tally.badges.filter((b) => !had.has(b)), tally }
}

/** What the screen needs about one cleaner. */
export interface Profile { name: string; xp: number; level: number; into: number; need: number; pct: number; rooms: number; today: number; streak: number; avgSecs: number | null; bestSecs: number | null; badges: string[] }
export function profileOf(t: Tally, today: string): Profile {
  const l = levelOf(t.xp)
  return { name: t.name, xp: t.xp, level: l.level, into: l.into, need: l.need, pct: l.pct, rooms: t.rooms, today: t.perDay[today] ?? 0, streak: streakOf(t.perDay, today), avgSecs: t.timed ? Math.round(t.secs / t.timed) : null, bestSecs: t.best, badges: earned(t, today) }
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
