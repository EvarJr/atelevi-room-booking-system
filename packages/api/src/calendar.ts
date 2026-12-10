// Booked rooms in Google Calendar, through a small Google Apps Script web app (docs/apps-script/calendar-sync.gs).
// Staff see one calendar per room and one "All rooms" calendar. The site is the source of truth: the script makes the calendars match
// the list sent here, so a booking that is changed or cancelled moves or disappears, and nothing is ever read back.
// Guest names are never sent: an event is titled with the room and the inquiry reference code.
import type { Repository } from './repository'

export interface CalendarTarget { url: string; secret: string }
export interface CalendarEvent { key: string; roomId: string; title: string; from: string; to: string }
export interface CalendarStatus { at: number; ok: boolean; events: number; created: number; updated: number; removed: number; pending: number; error: string | null; hash: string | null }

const RESEND_MS = 6 * 3600_000 // even when nothing changed, send again now and then so a hand-deleted event comes back

/** A short fingerprint of what was sent, to skip the call when nothing changed. */
export function fingerprint(v: unknown): string {
  const s = JSON.stringify(v); let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36) + ':' + s.length
}

/** One event per booked room, for stays that have not finished: bookings marked Booked in the CRM, and the stays kept in the booking sheet. */
export async function collectEvents(repo: Repository, todayIso: string): Promise<{ rooms: { id: string; name: string }[]; events: CalendarEvent[] }> {
  const rooms = await repo.roomNames()
  const name = new Map(rooms.map((r) => [r.id, r.name]))
  const events: CalendarEvent[] = []
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      if (i.checkOut <= todayIso) continue
      for (const r of i.rooms) { const from = r.from ?? i.checkIn, to = r.to ?? i.checkOut; if (to <= todayIso) continue; events.push({ key: `${i.id}:${r.roomId}${r.from ? ':' + r.from : ''}`, roomId: r.roomId, title: `${name.get(r.roomId) ?? r.roomId} · ${i.refCode}`, from, to }) } // a split stay: one event per room and its own nights
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  // the stays staff keep in the booking sheet are on the calendars too (the sheet has no guest details to show)
  for (const b of await repo.sheetBlocks(todayIso)) events.push({ key: `sheet:${b.roomId}:${b.checkIn}:${b.checkOut}`, roomId: b.roomId, title: `${name.get(b.roomId) ?? b.roomId} · Sheet`, from: b.checkIn, to: b.checkOut })
  events.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.key < b.key ? -1 : 1))
  return { rooms, events }
}

/** Send the booked rooms and remember how it went. The old calendars stay as they were if this fails. */
export async function syncCalendar(repo: Repository, target: CalendarTarget | undefined, nowMs: number, todayIso: string, f: typeof fetch = (i, n) => fetch(i, n), force = false): Promise<CalendarStatus | null> {
  if (!target?.url || !target.secret) return null
  const { rooms, events } = await collectEvents(repo, todayIso)
  const hash = fingerprint({ rooms, events })
  const last = await repo.setting<CalendarStatus | null>('calendar_status', null)
  if (!force && last?.ok && last.hash === hash && nowMs - last.at < RESEND_MS) return null
  const status: CalendarStatus = { at: nowMs, ok: false, events: events.length, created: 0, updated: 0, removed: 0, pending: 0, error: null, hash: null }
  try {
    const res = await f(target.url.trim(), { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: target.secret.trim(), from: todayIso, rooms, events }), redirect: 'follow', signal: AbortSignal.timeout(25_000) })
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; created?: number; updated?: number; removed?: number; pending?: number }
    if (!res.ok || out.ok !== true) throw new Error(out.error ? String(out.error).slice(0, 200) : `the calendar script did not accept it (${res.status})`)
    Object.assign(status, { ok: true, created: out.created ?? 0, updated: out.updated ?? 0, removed: out.removed ?? 0, pending: out.pending ?? 0 })
    status.hash = status.pending > 0 ? null : hash // a big first run is finished over the next minutes
  } catch (e) { status.error = e instanceof Error ? e.message.slice(0, 300) : 'The calendar could not be updated.' }
  await repo.putSetting('calendar_status', status, null)
  return status
}
