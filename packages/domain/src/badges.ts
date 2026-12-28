// The badge catalogue: families of milestones, each with many tiers, plus a first clean and trophies for every room.
// Nothing here is stored. A badge is earned when a number in a cleaner's stats reaches its tier, and the numbers only go up.

export interface Family { id: string; title: string; icon: string; tiers: number[]; name: (n: number) => string; how: (n: number) => string; /** the stat that counts toward it */ stat: string; trophy?: boolean }
export interface Badge { id: string; family: string; n: number; name: string; how: string; icon: string; metal: Metal; trophy: boolean }
export type Metal = 'bronze' | 'silver' | 'gold' | 'diamond'

const range = (a: number, b: number, step = 1) => { const o: number[] = []; for (let n = a; n <= b; n += step) o.push(n); return o }
const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const BIG_SQM = 30
export const BIG_ROOM_SQM = BIG_SQM

/** Families that do not depend on the rooms. */
const GENERAL: Family[] = [
  { id: 'rooms', stat: 'rooms', title: 'Rooms made ready', icon: '🧹', tiers: [...range(1, 4), ...range(5, 1000, 5)], name: (n) => s(n, 'room'), how: (n) => `Make ${s(n, 'room')} ready` },
  { id: 'xp', stat: 'xp', title: 'Points earned', icon: '⭐', tiers: range(50, 10000, 50), name: (n) => `${n} points`, how: (n) => `Earn ${n} points in all` },
  { id: 'level', stat: 'level', title: 'Levels', icon: '🎖️', tiers: range(2, 100), name: (n) => `Level ${n}`, how: (n) => `Reach level ${n}` },
  { id: 'streak', stat: 'streak', title: 'Day streak', icon: '🔥', tiers: [...range(2, 100), ...range(105, 365, 5)], name: (n) => `${n}-day streak`, how: (n) => `Make rooms ready ${n} days in a row` },
  { id: 'day', stat: 'day', title: 'Busiest day', icon: '📅', tiers: range(1, 25), name: (n) => `${n} in a day`, how: (n) => `Make ${s(n, 'room')} ready in one day` },
  { id: 'days', stat: 'days', title: 'Working days', icon: '🗓️', tiers: [...range(1, 30), ...range(35, 365, 5)], name: (n) => s(n, 'working day'), how: (n) => `Make rooms ready on ${s(n, 'different day')}` },
  { id: 'rush', stat: 'rush', title: 'Same-day rush', icon: '⚡', tiers: [...range(1, 10), ...range(15, 200, 5)], name: (n) => `Rush ×${n}`, how: (n) => `Make ${s(n, 'same-day room')} ready` },
  { id: 'fast', stat: 'fast', title: 'Lightning fast', icon: '⏱️', tiers: [...range(1, 10), ...range(15, 200, 5)], name: (n) => `Lightning ×${n}`, how: (n) => `Finish ${s(n, 'room')} within the fast time` },
  { id: 'ontime', stat: 'ontime', title: 'On time', icon: '✅', tiers: [...range(1, 10), ...range(15, 200, 5)], name: (n) => `On time ×${n}`, how: (n) => `Finish ${s(n, 'room')} within the on-time target` },
  { id: 'thorough', stat: 'thorough', title: 'Thorough', icon: '🧼', tiers: [...range(1, 10), ...range(15, 200, 5)], name: (n) => `Thorough ×${n}`, how: (n) => `Take your time and finish ${s(n, 'room')} just inside the on-time target` },
  { id: 'early', stat: 'early', title: 'Early bird', icon: '🌅', tiers: [...range(1, 10), ...range(15, 100, 5)], name: (n) => `Early bird ×${n}`, how: (n) => `Make ${s(n, 'room')} ready before 10 AM` },
  { id: 'weekend', stat: 'weekend', title: 'Weekend hero', icon: '🎉', tiers: [...range(1, 10), ...range(15, 100, 5)], name: (n) => `Weekend ×${n}`, how: (n) => `Make ${s(n, 'room')} ready on a Saturday or Sunday` },
  { id: 'hours', stat: 'hours', title: 'Hours timed', icon: '⌛', tiers: [...range(1, 50), ...range(55, 500, 5)], name: (n) => s(n, 'hour'), how: (n) => `Spend ${s(n, 'hour')} cleaning, timed with Start and Mark ready` },
  { id: 'big', stat: 'big', title: 'Big rooms', icon: '🏰', tiers: [...range(1, 10), ...range(15, 200, 5)], name: (n) => `Big rooms ×${n}`, how: (n) => `Clean ${s(n, 'big room')} (${BIG_SQM} sqm or more)` },
  { id: 'biggest', stat: 'biggest', title: 'Biggest room', icon: '📐', tiers: range(20, 100, 5), name: (n) => `${n} sqm room`, how: (n) => `Clean a room of ${n} sqm or more` },
  { id: 'records', stat: 'records', title: 'Record breaker', icon: '🚀', tiers: range(1, 10), name: (n) => `Record ×${n}`, how: (n) => `Beat your own best time ${s(n, 'time')}` },
  { id: 'explored', stat: 'explored', title: 'Room explorer', icon: '🧭', tiers: range(2, 20), name: (n) => `${n} different rooms`, how: (n) => `Clean ${n} different rooms` },
  { id: 'allrooms', stat: 'allrooms', title: 'Every room', icon: '🏆', tiers: [1, 3, 5, 10, 25, 50, 100], name: (n) => `Every room ×${n}`, how: (n) => `Clean every room at least ${s(n, 'time')}`, trophy: true },
]
/** A first clean and trophies for one room. */
const ROOM_TIERS = [1, 3, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500]
const FAST_TIERS = [1, 3, 5, 10, 25, 50, 100]

export function families(rooms: { id: string; name: string }[]): Family[] {
  const per: Family[] = []
  for (const r of rooms) {
    per.push({ id: `room:${r.id}`, stat: `room:${r.id}`, title: r.name, icon: '🏆', tiers: ROOM_TIERS, trophy: true,
      name: (n) => n === 1 ? `First clean: ${r.name}` : `${r.name} trophy ×${n}`, how: (n) => n === 1 ? `Clean ${r.name} for the first time` : `Clean ${r.name} ${s(n, 'time')}` })
    per.push({ id: `roomfast:${r.id}`, stat: `roomfast:${r.id}`, title: `${r.name}, quick`, icon: '💨', tiers: FAST_TIERS,
      name: (n) => `${r.name} quick ×${n}`, how: (n) => `Finish ${r.name} within the fast time ${s(n, 'time')}` })
  }
  return [...GENERAL, ...per]
}

const metalOf = (i: number, total: number): Metal => { const f = (i + 1) / total; return f <= 0.25 ? 'bronze' : f <= 0.5 ? 'silver' : f <= 0.75 ? 'gold' : 'diamond' }
export function badgesOf(f: Family): Badge[] {
  return f.tiers.map((n, i) => ({ id: `${f.id}#${n}`, family: f.id, n, name: f.name(n), how: f.how(n), icon: f.id.startsWith('room:') ? (n === 1 ? '🔑' : '🏆') : f.icon, metal: metalOf(i, f.tiers.length), trophy: !!f.trophy && n > 1 }))
}
export const catalog = (rooms: { id: string; name: string }[]): Badge[] => families(rooms).flatMap(badgesOf)
export const badgeCount = (rooms: { id: string; name: string }[]) => families(rooms).reduce((n, f) => n + f.tiers.length, 0)

/** Stats with the one that needs the room list added: the fewest times any room was cleaned. */
export function withAllRooms(stats: Record<string, number>, rooms: { id: string }[]): Record<string, number> {
  return { ...stats, allrooms: rooms.length ? Math.min(...rooms.map((r) => stats[`room:${r.id}`] ?? 0)) : 0 }
}
/** How far along each family is: the tiers reached, and the next one to aim for. */
export interface Progress { family: Family; value: number; got: number; next: number | null }
export function progress(stats: Record<string, number>, rooms: { id: string; name: string }[]): Progress[] {
  const st = withAllRooms(stats, rooms)
  return families(rooms).map((family) => { const value = st[family.stat] ?? 0, got = family.tiers.filter((t) => value >= t).length; return { family, value, got, next: family.tiers.find((t) => value < t) ?? null } })
}
export const earnedCount = (stats: Record<string, number>, rooms: { id: string; name: string }[]) => progress(stats, rooms).reduce((n, p) => n + p.got, 0)
/** Badges earned by going from one set of stats to another. */
export function gained(before: Record<string, number>, after: Record<string, number>, rooms: { id: string; name: string }[]): string[] {
  const a = withAllRooms(before, rooms), b = withAllRooms(after, rooms), out: string[] = []
  for (const f of families(rooms)) for (const n of f.tiers) if ((a[f.stat] ?? 0) < n && (b[f.stat] ?? 0) >= n) out.push(`${f.id}#${n}`)
  return out
}

/** One badge by its id, for naming what was just earned. */
export function findBadge(id: string, rooms: { id: string; name: string }[]): Badge | undefined {
  const fam = id.slice(0, id.lastIndexOf('#')), f = families(rooms).find((x) => x.id === fam)
  return f ? badgesOf(f).find((b) => b.id === id) : undefined
}
/** The goals closest to being reached: how far through the current step of each family the cleaner is. */
export function nearest(stats: Record<string, number>, rooms: { id: string; name: string }[], count = 3): (Progress & { pct: number })[] {
  return progress(stats, rooms).filter((p) => p.next !== null && p.value > 0).map((p) => {
    const prev = p.family.tiers.filter((t) => t <= p.value).pop() ?? 0
    return { ...p, pct: Math.round(((p.value - prev) / (p.next! - prev)) * 100) }
  }).sort((a, b) => b.pct - a.pct || a.next! - b.next!).slice(0, count)
}
