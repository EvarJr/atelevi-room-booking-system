// The second staff spreadsheet: a calendar page per month with each guest's name, pax and room written inside the day's box.
// It is only read (docs/apps-script/month-grid-feed.gs runs as a staff member, so the sheet can stay private). Its stays are compared with the
// site's bookings and the first booking sheet (conflicts.ts); nothing from it closes dates for guests and nothing is ever written back.
import type { Repository } from './repository'
import { masterOn } from './master'
import { canonRoom, csvRows, keepPast, makeMatcher, sheetUrlOk } from './sheet'

export interface GridConfig {
  url: string
  /** the last day a guest is listed in the boxes: the day they leave ('leave') or their last night ('night') */
  lastDay: 'leave' | 'night'
  /** how a room is written in the boxes -> the system room ('' = not a room, ignore). Keys are the room text in lower case, like "room 1". */
  aliases: Record<string, string>
  /** also close these dates for guests on the site, like the first sheet does */
  close: boolean
}
export interface GridStay { roomId: string; checkIn: string; checkOut: string; name: string; pax: number | null }
export interface GridStatus {
  at: number; ok: boolean; days: number; stays: number
  /** room texts found in the boxes that match no room yet, with how often and an example line */
  unmatched: { token: string; count: number; sample: string }[]
  /** every room text found in the boxes with how often and the room it went to (null = none yet), so a room can be linked by choosing from this list */
  seen: { token: string; count: number; roomId: string | null; roomIds?: string[]; ignored?: boolean }[]
  /** people listed with no room at all (nothing to compare) */
  noRoom: number
  /** a few of those people (date and what is written), so a room written in a way nothing recognises can be spotted and added */
  noRoomList?: { date: string; line: string }[]
  coverage: { from: string; to: string }[]
  error: string | null
}
export const DEFAULT_GRID: GridConfig = { url: '', lastDay: 'leave', aliases: {}, close: false }

const key = (s: string) => canonRoom(s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
const PAX = /(\d+)(?:\s*\+\s*(\d+))?\s*(?:pax|persons?|guests?|ppl|people|adults?)\b/i
const PAX_ONLY = /^(\d+)\s*(?:\+\s*(\d+))?$/ // "3+1" on its own line: 3 adults and 1 child
const heads = (a: string, b?: string) => +a + (b ? +b : 0)
// "ROOM 4", "RM2", and the codes a new room is usually written as: "B12", "F-3", "Suite 2", "Villa 1"
const ROOMLIKE = /^(?:rm|rms|room|rooms)\b|\b(?:rm|rms|room|rooms)\.?\s*#?\s*\d|^[a-z]{1,2}\s?-?\s?\d{1,3}$|^[a-z]\d{1,2}\b[-–\s]|^(?:suite|villa|cottage|cabin|unit|bungalow|loft|studio)\s*#?\s*\d*$/i
const NOISE = /^(?:available|vacant|free|arrival|arriving|departure|departing|check[ -]?in|check[ -]?out|no[ -]?show|☐|☑|☒|✓|✔)$/i

export interface DayEntry { name: string; pax: number | null; rooms: string[]; line: string }

/** "ROOM 1 & 2" -> ["room 1", "room 2"]; "RM 3" -> ["room 3"]; anything else stays as written (lower case). */
export function roomTokens(text: string): string[] {
  const parts = text.split(/\s*(?:&|,|\/|\+|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean)
  let prefix = ''
  return parts.map((p, i) => {
    const m = /^(\D*?)\s*\d/.exec(p)
    if (m && m[1].trim()) prefix = m[1].trim()
    else if (i > 0 && /^\d/.test(p) && prefix) p = `${prefix} ${p}`
    return key(p)
  }).filter(Boolean)
}

/** What is written in one day's box -> the guests listed in it (name line(s), a pax line, a room line, in any order of the last two). */
export function parseDay(text: string, isRoom: (line: string) => boolean = () => false): DayEntry[] {
  const out: DayEntry[] = []
  let cur: { name: string[]; pax: number | null; rooms: string[]; lines: string[] } | null = null
  const flush = () => { if (cur && (cur.name.length || cur.rooms.length)) out.push({ name: key(cur.name.join(' ')).toUpperCase(), pax: cur.pax, rooms: cur.rooms, line: cur.lines.join(' / ') }); cur = null }
  const fresh = () => ({ name: [] as string[], pax: null as number | null, rooms: [] as string[], lines: [] as string[] })
  for (const raw of text.split('\n')) {
    let line = raw.replace(/["“”]/g, '').trim()
    if (!line || NOISE.test(line)) continue
    const po = PAX_ONLY.exec(line), pm = PAX.exec(line)
    const pax = po ? heads(po[1], po[2]) : pm ? heads(pm[1], pm[2]) : null
    if (po) line = ''; else if (pm) line = line.replace(pm[0], ' ').replace(/[·|,-]\s*$/, '').trim()
    if (!line) { cur ??= fresh(); if (pax !== null) cur.pax = pax; cur.lines.push(raw.trim()); continue } // a line with only the pax
    if (ROOMLIKE.test(line) || isRoom(line)) { cur ??= fresh(); cur.rooms.push(...roomTokens(line)); if (pax !== null) cur.pax = pax; cur.lines.push(raw.trim()); continue }
    if (cur && (cur.rooms.length || cur.pax !== null)) flush() // a new name after a finished guest starts the next guest
    cur ??= fresh(); cur.name.push(line); if (pax !== null) cur.pax = pax; cur.lines.push(raw.trim())
  }
  flush()
  return out
}

/** The feed: "Date,Text" rows, plus "@covered" rows naming the months the sheet has pages for. */
export function parseGridCsv(csv: string): { days: { date: string; text: string }[]; coverage: { from: string; to: string }[] } {
  const days: { date: string; text: string }[] = [], coverage: { from: string; to: string }[] = []
  for (const r of csvRows(csv).slice(1)) {
    const d = (r[0] ?? '').trim(), t = (r[1] ?? '').replace(/\r/g, '').trim()
    if (d === '@covered') { const [from, to] = t.split(/\s+/); if (/^\d{4}-\d\d-\d\d$/.test(from ?? '') && /^\d{4}-\d\d-\d\d$/.test(to ?? '')) coverage.push({ from, to }); continue }
    if (/^\d{4}-\d\d-\d\d$/.test(d) && t) days.push({ date: d, text: t })
  }
  coverage.sort((a, b) => (a.from < b.from ? -1 : 1))
  return { days, coverage }
}

const addDay = (iso: string, n = 1) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)

/** Days -> stays: a guest in the same room on following days is one stay. */
export function buildGridStays(days: { date: string; text: string }[], rooms: { id: string; name: string }[], sheetNames: Record<string, string>, config: Pick<GridConfig, 'aliases' | 'lastDay'>, today: string) {
  let cfg = config
  // a link to a room that no longer exists is not a link
  const alive = new Set(rooms.map((r) => r.id))
  // a text can mean several rooms: "id1,id2"
  const idsOf = (v: string | undefined) => (v ? v.split(',').filter(Boolean) : [])
  cfg = { ...cfg, aliases: Object.fromEntries(Object.entries(cfg.aliases).flatMap(([t, v]) => { if (!v) return [[t, '']]; const ok = idsOf(v).filter((i) => alive.has(i)); return ok.length ? [[t, ok.join(',')]] : [] })) }
  const linked = new Set(Object.values(cfg.aliases).flatMap(idsOf))
  // a room's own name stands for it when no other room has the same name
  const nameOk = (r: { id: string; name: string }) => rooms.filter((x) => key(x.name) === key(r.name)).length === 1
  const match = makeMatcher(rooms, sheetNames, linked)
  // a short way of writing a room ("B2", "room 1") that is part of exactly one room's longer name in the sheet ("Standard Single B2(2-3pax) (2ND FLOOR)")
  const words = rooms.map((r) => ({ id: r.id, w: new Set([...(nameOk(r) ? [r.name] : []), ...(sheetNames[r.id] ?? '').split(';')].flatMap((l) => key(l).split(' ').filter(Boolean))) }))
  const part = (token: string): string | null => {
    const tw = token.split(' ').filter(Boolean); if (!tw.length || !tw.some((x) => /\d/.test(x))) return null
    const hits = words.filter((x) => tw.every((t) => x.w.has(t)))
    return hits.length === 1 ? hits[0].id : null
  }
  // "BIGROOM" for "Big Room": the same letters with no spaces, when only one room has them
  const squeezed = new Map<string, string | null>()
  for (const r of rooms) for (const l of [...(nameOk(r) ? [r.name] : []), ...(sheetNames[r.id] ?? '').split(';')]) { const k = key(l).replace(/ /g, ''); if (!k) continue; squeezed.set(k, squeezed.has(k) && squeezed.get(k) !== r.id ? null : r.id) }
  const resolveAll = (token: string): string[] => {
    if (token in cfg.aliases) return idsOf(cfg.aliases[token])
    const one = match(token) ?? part(token) ?? (squeezed.get(token.replace(/ /g, '')) || null)
    return one ? [one] : []
  }
  const resolve = (token: string): string | null => resolveAll(token)[0] ?? null
  const per = new Map<string, { roomId: string; name: string; set: Set<string>; pax: number | null }>()
  const unmatched = new Map<string, { token: string; count: number; sample: string }>()
  const seen = new Map<string, { token: string; count: number; roomId: string | null; roomIds?: string[]; ignored?: boolean }>()
  let noRoom = 0
  const noRoomList: { date: string; line: string }[] = [], noRoomSeen = new Set<string>()
  for (const d of days) {
    for (const e of parseDay(d.text, (l) => { const ts = roomTokens(l); return ts.length > 0 && ts.every((t) => resolve(t) !== null || t in cfg.aliases) })) {
      if (!e.rooms.length) { noRoom++; if (noRoomList.length < 30 && !noRoomSeen.has(e.line)) { noRoomSeen.add(e.line); noRoomList.push({ date: d.date, line: e.line.slice(0, 120) }) } continue }
      for (const t of e.rooms) {
        const ids = resolveAll(t), id = ids[0] ?? null
        { const x = seen.get(t) ?? { token: t, count: 0, roomId: id, ...(ids.length > 1 ? { roomIds: ids } : {}), ...(!id && t in cfg.aliases ? { ignored: true } : {}) }; x.count++; seen.set(t, x) } // every text is listed, even one marked "not a room", so nothing is hidden
        if (!id) { if (!(t in cfg.aliases)) { const u = unmatched.get(t) ?? { token: t, count: 0, sample: e.line.slice(0, 80) }; u.count++; unmatched.set(t, u) } continue }
        for (const rid of ids) {
          const k = `${rid}|${e.name}`, p = per.get(k) ?? { roomId: rid, name: e.name, set: new Set<string>(), pax: null }
          p.set.add(d.date); if (e.pax !== null) p.pax = Math.max(p.pax ?? 0, e.pax); per.set(k, p)
        }
      }
    }
  }
  const stays: GridStay[] = [], past: GridStay[] = []
  for (const p of per.values()) {
    const dates = [...p.set].sort()
    let from = dates[0], prev = dates[0]
    const close = () => { let to = cfg.lastDay === 'leave' ? prev : addDay(prev); if (to <= from) to = addDay(from); (to >= today ? stays : past).push({ roomId: p.roomId, checkIn: from, checkOut: to, name: p.name, pax: p.pax }) }
    for (const x of dates.slice(1)) { if (addDay(prev) === x) prev = x; else { close(); from = x; prev = x } }
    close()
  }
  stays.sort((a, b) => (a.checkIn < b.checkIn ? -1 : a.checkIn > b.checkIn ? 1 : a.roomId < b.roomId ? -1 : 1))
  return { stays, past, unmatched: [...unmatched.values()].sort((a, b) => b.count - a.count).slice(0, 40), seen: [...seen.values()].sort((a, b) => (a.token < b.token ? -1 : 1)).slice(0, 400), noRoom, noRoomList }
}

const SYNC_GAP_MS = 50_000 // the job runs every minute

/** Read the second spreadsheet and keep its stays for the comparison. Does nothing when no link is set, and at most once a minute unless forced. */
export async function syncGrid(repo: Repository, fetcher: typeof fetch, nowMs: number, todayIso: string, force = false): Promise<GridStatus | null> {
  const cfg = { ...DEFAULT_GRID, ...(await repo.setting<Partial<GridConfig>>('grid', {})) }
  if (!cfg.url) return null
  if (await masterOn(repo)) return null // the site is the final truth: the sheet is not read any more
  const last = await repo.setting<GridStatus | null>('grid_status', null)
  if (!force && last && nowMs - last.at < SYNC_GAP_MS) return null
  const status: GridStatus = { at: nowMs, ok: false, days: 0, stays: 0, unmatched: [], seen: [], noRoom: 0, noRoomList: [], coverage: [], error: null }
  try {
    if (!cfg.url.startsWith('https://script.google.com/') || !sheetUrlOk(cfg.url)) throw new Error('Use your Apps Script web app link (https://script.google.com/...).')
    const res = await fetcher(cfg.url, { redirect: 'follow', headers: { accept: 'text/csv' }, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`Google answered ${res.status}. Check the script is deployed for Anyone.`)
    const text = await res.text()
    if (/^\s*forbidden\s*$/i.test(text)) throw new Error('The script refused the key. Check the key in the link matches the SECRET in the script.')
    if (/^\s*error:/i.test(text)) throw new Error(`The script could not open the sheet: ${text.replace(/^\s*error:\s*/i, '').slice(0, 200)}`)
    if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Google sent a web page, not the data. Check the script link and key.')
    if (text.length > 2_000_000) throw new Error('The sheet is too large.')
    if (!/^\s*date\s*,\s*text/i.test(text)) throw new Error('This is not the month-grid script. Paste docs/apps-script/month-grid-feed.gs.')
    const { days, coverage } = parseGridCsv(text)
    const rooms = await repo.roomNames()
    const sheetNames = (await repo.setting<{ names?: Record<string, string> } | null>('sheet', null))?.names ?? {}
    const built = buildGridStays(days, rooms, sheetNames, cfg, todayIso)
    Object.assign(status, { ok: true, days: days.length, stays: built.stays.length, unmatched: built.unmatched, seen: built.seen, noRoomList: built.noRoomList, noRoom: built.noRoom, coverage })
    const before = await repo.setting<GridStay[]>('grid_stays', [])
    await repo.putSetting('grid_stays', built.stays, null)
    await keepPast(repo, 'grid_past', [...built.past, ...before.filter((x) => x.checkOut < todayIso)])
  } catch (e) { status.error = e instanceof Error ? e.message.slice(0, 300) : 'The sheet could not be read.' }
  await repo.putSetting('grid_status', status, null)
  return status
}
