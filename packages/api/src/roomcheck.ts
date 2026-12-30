import { addDays } from '@atelevi/domain/dates'
import { agreedMark, checkState, differences, needsAttention, paxOf, type CheckState, type Field, type RoomCheckRecord, type RoomMark } from '@atelevi/domain/roomcheck'
import { boardPayload } from './board'
import { fingerprint, type BoardStay, type collectEvents } from './calendar'
import type { Closure } from './closures'
import type { Repository } from './repository'
import { sheetUrlOk } from './sheet'

/** Room check: for each room and day, the system's record, the front desk's manual record, and the final (proofed) record. Kept as one setting per day, so a day is read and saved on its own. */
export type DayChecks = Record<string, RoomCheckRecord>
const KEY = (day: string) => `roomcheck:${day}`
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY_RE.test(v) && !Number.isNaN(Date.parse(v))
/** How many days back and ahead the alerts and the sheet look. */
export const CHECK_BACK_DAYS = 14, CHECK_SHEET_DAYS = 45, CHECK_AHEAD_DAYS = 1

type Collect = (todayIso: string) => ReturnType<typeof collectEvents>
export interface RoomCheckRow { roomId: string; room: string; system: RoomMark; record: RoomCheckRecord | null; state: CheckState; diff: Field[] }

/** The system's record for one night: a stay covers it (occupied), or the room is turned off or closed by dates (closed), or vacant. */
export function systemMark(stays: BoardStay[], closed: boolean, roomId: string, day: string): RoomMark {
  const s = stays.find((b) => b.roomId === roomId && b.from <= day && day < b.to)
  if (s) return { status: 'occupied', guest: (s.who || s.text.split('\n')[0] || '').trim(), pax: paxOf(s.pax), checkIn: s.from, checkOut: s.to }
  return { status: closed ? 'closed' : 'vacant', guest: '', pax: null, checkIn: '', checkOut: '' }
}

/** What the system holds for each room on each of these days. One read of the books for all of them. */
export async function systemDays(repo: Repository, todayIso: string, days: string[], collect?: Collect): Promise<{ rooms: { id: string; name: string }[]; marks: Map<string, Map<string, RoomMark>> }> {
  const [{ rooms, stays }, closures, meta] = await Promise.all([boardPayload(repo, todayIso, collect, undefined, false, true), repo.setting<Closure[]>('closures', []), repo.setting<Record<string, { off?: boolean }>>('room_meta', {})])
  const marks = new Map<string, Map<string, RoomMark>>()
  for (const day of days) {
    const shut = closures.some((c) => c.on && c.from <= day && day <= c.to)
    marks.set(day, new Map(rooms.map((r) => [r.id, systemMark(stays, shut || meta[r.id]?.off === true, r.id, day)])))
  }
  return { rooms, marks }
}

/** One day, room by room. A record that was waiting for the system to be corrected becomes final as soon as the two agree. */
export async function dayRows(repo: Repository, todayIso: string, day: string, by: string, nowMs: number, collect?: Collect): Promise<RoomCheckRow[]> {
  const [{ rooms, marks }, saved] = await Promise.all([systemDays(repo, todayIso, [day], collect), repo.setting<DayChecks>(KEY(day), {})])
  let changed = false
  const rows = rooms.map((r) => {
    const system = marks.get(day)!.get(r.id)!
    let record = saved[r.id] ?? null
    if (record && !record.final && !differences(system, record.manual.mark).length) {
      record = { ...record, final: { mark: agreedMark(system, record.manual.mark), by, at: nowMs, how: 'fixed' } }
      saved[r.id] = record; changed = true
    }
    const state = checkState(system, record)
    return { roomId: r.id, room: r.name, system, record, state, diff: record ? differences(system, record.manual.mark) : [] }
  })
  if (changed) await repo.putSetting(KEY(day), saved, null)
  return rows
}

/** The front desk's manual record for a room: saved, and final straight away when it agrees with the system. */
export async function saveManual(repo: Repository, todayIso: string, day: string, roomId: string, mark: RoomMark, note: string, by: string, userId: string, nowMs: number, collect?: Collect): Promise<RoomCheckRow | null> {
  const { rooms, marks } = await systemDays(repo, todayIso, [day], collect)
  if (!rooms.some((r) => r.id === roomId)) return null
  const system = marks.get(day)!.get(roomId)!, saved = await repo.setting<DayChecks>(KEY(day), {})
  const agree = !differences(system, mark).length
  const record: RoomCheckRecord = { manual: { mark, by, at: nowMs, note }, final: agree ? { mark: agreedMark(system, mark), by, at: nowMs, how: 'agreed' } : null }
  saved[roomId] = record
  await repo.putSetting(KEY(day), saved, userId)
  return { roomId, room: rooms.find((r) => r.id === roomId)!.name, system, record, state: checkState(system, record), diff: differences(system, mark) }
}

export interface RoomCheckAlerts { total: number; days: { day: string; mismatches: { room: string; diff: Field[] }[] }[]; unchecked: { today: number; rooms: number } }
/** What needs a person: rooms whose manual and system records disagree on any of the last days, and how many rooms nobody has checked yet today. */
export async function roomCheckAlerts(repo: Repository, todayIso: string, collect?: Collect): Promise<RoomCheckAlerts> {
  const days = Array.from({ length: CHECK_BACK_DAYS + 1 }, (_, i) => addDays(todayIso, -i))
  const [saved, { rooms, marks }] = await Promise.all([repo.settingsOf(days.map(KEY)), systemDays(repo, todayIso, days, collect)])
  const out: RoomCheckAlerts = { total: 0, days: [], unchecked: { today: 0, rooms: rooms.length } }
  for (const day of days) {
    const store = (saved[KEY(day)] ?? {}) as DayChecks, list: { room: string; diff: Field[] }[] = []
    for (const r of rooms) {
      const system = marks.get(day)!.get(r.id)!, rec = store[r.id] ?? null
      if (needsAttention(checkState(system, rec))) list.push({ room: r.name, diff: rec ? differences(system, rec.manual.mark) : [] })
      if (day === todayIso && !rec) out.unchecked.today++
    }
    if (list.length) { out.days.push({ day, mismatches: list }); out.total += list.length }
  }
  return out
}

// ---------- the room check sheet ----------
export interface RoomCheckSheetConfig { url: string }
export interface RoomCheckSheetStatus { at: number; ok: boolean; days: number; error: string | null }
const SYNC_GAP_MS = 50_000

/** What the sheet gets for one day: every room's system, manual and final record. */
const sheetDay = (day: string, rows: RoomCheckRow[]) => ({
  day,
  rows: rows.map((r) => ({
    roomId: r.roomId, room: r.room, state: r.state, differs: r.diff, system: r.system,
    manual: r.record ? { ...r.record.manual.mark, by: r.record.manual.by, at: r.record.manual.at, note: r.record.manual.note } : null,
    final: r.record?.final ? { ...r.record.final.mark, by: r.record.final.by, at: r.record.final.at, how: r.record.final.how } : null,
  })),
})

/** Send the days that changed to the room check sheet's script. Days nobody has checked are not sent. A day is sent again when the system's record of it changes too, so the sheet shows the disagreement. */
export async function syncRoomChecks(repo: Repository, fetcher: typeof fetch, nowMs: number, todayIso: string, force = false, collect?: Collect): Promise<RoomCheckSheetStatus | null> {
  const all = await repo.settingsOf(['roomcheck_sheet', 'roomcheck_status', 'roomcheck_sent'])
  const cfg = (all.roomcheck_sheet ?? {}) as Partial<RoomCheckSheetConfig>
  if (!cfg.url) return null
  const last = (all.roomcheck_status ?? null) as RoomCheckSheetStatus | null
  if (!force && last && nowMs - last.at < SYNC_GAP_MS) return null
  const days = Array.from({ length: CHECK_SHEET_DAYS + CHECK_AHEAD_DAYS }, (_, i) => addDays(todayIso, CHECK_AHEAD_DAYS - i))
  const stores = await repo.settingsOf(days.map(KEY)), used = days.filter((d) => Object.keys((stores[KEY(d)] ?? {}) as DayChecks).length)
  if (!used.length && !force) return null
  const sent = { ...((all.roomcheck_sent ?? {}) as Record<string, string>) }
  const status: RoomCheckSheetStatus = { at: nowMs, ok: false, days: 0, error: null }
  try {
    if (!cfg.url.startsWith('https://script.google.com/') || !sheetUrlOk(cfg.url)) throw new Error('Use your Apps Script web app link (https://script.google.com/...).')
    const { rooms, marks } = await systemDays(repo, todayIso, used, collect)
    const payload: ReturnType<typeof sheetDay>[] = []
    for (const day of used) {
      const store = (stores[KEY(day)] ?? {}) as DayChecks
      const rows: RoomCheckRow[] = rooms.map((r) => { const system = marks.get(day)!.get(r.id)!, record = store[r.id] ?? null; return { roomId: r.id, room: r.name, system, record, state: checkState(system, record), diff: record ? differences(system, record.manual.mark) : [] } })
      const d = sheetDay(day, rows)
      if (force || sent[day] !== fingerprint(d)) payload.push(d)
    }
    if (payload.length) {
      const batch = payload.slice(0, 10)
      const res = await fetcher(cfg.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ kind: 'roomcheck', days: batch }), redirect: 'follow', signal: AbortSignal.timeout(25_000) })
      const text = await res.text()
      if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Google sent a web page, not an answer. Check the script link and that it is deployed for Anyone.')
      const out = (() => { try { return JSON.parse(text) as { ok?: boolean; error?: string } } catch { return {} as { ok?: boolean; error?: string } } })()
      if (!res.ok || out.ok !== true) throw new Error(out.error ? String(out.error).slice(0, 200) : `the room check script did not accept it (${res.status})`)
      for (const d of batch) sent[d.day] = fingerprint(d)
      status.days = batch.length
      await repo.putSetting('roomcheck_sent', sent, null)
    }
    status.ok = true
  } catch (e) { status.error = e instanceof Error ? e.message.slice(0, 300) : 'The room check sheet could not be updated.' }
  await repo.putSetting('roomcheck_status', status, null)
  return status
}
