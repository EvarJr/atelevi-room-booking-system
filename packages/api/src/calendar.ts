// Booked rooms in Google Calendar, through a small Google Apps Script web app (docs/apps-script/calendar-sync.gs).
// Staff see one calendar per room and one "All rooms" calendar. The site is the source of truth: the script makes the calendars match
// the list sent here, so a booking that is changed or cancelled moves or disappears, and nothing is ever read back.
// The calendars are for staff only, so an event shows the lead guest, the pax and the rooms, like the booking sheet.
import type { Repository } from './repository'

export interface CalendarTarget { url: string; secret: string }
export interface CalendarEvent { key: string; roomId: string; title: string; description?: string; from: string; to: string }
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
  const events: CalendarEvent[] = [], booked = new Set<string>()
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      booked.add(i.refCode)
      if (i.checkOut <= todayIso) continue
      const guest = (i.contact?.name || i.messengerName || '').trim().toUpperCase().slice(0, 60)
      const pax = i.adults + i.kids.length
      for (const r of i.rooms) {
        const from = r.from ?? i.checkIn, to = r.to ?? i.checkOut; if (to <= todayIso) continue
        // a normal booking lists all its rooms, like the staff sheet ("10 PAX, RM 1 & 2"); a room by room piece lists its own room
        const roomsText = (r.from ? [r.roomId] : [...new Set(i.rooms.map((x) => x.roomId))]).map((id) => name.get(id) ?? id).join(' & ')
        const nights = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
        const kids = i.kids.length ? `, ${i.kids.length} kid${i.kids.length > 1 ? 's' : ''} (age ${i.kids.join(', ')})` : ''
        events.push({
          key: `${i.id}:${r.roomId}${r.from ? ':' + r.from : ''}`, roomId: r.roomId, from, to,
          title: guest ? `${guest} · ${pax} PAX · ${roomsText}` : `${roomsText} · ${pax} PAX · ${i.refCode}`,
          description: [guest ? `Guest: ${guest}` : '', `Pax: ${i.adults} adult${i.adults > 1 ? 's' : ''}${kids}`, `Room: ${roomsText}`, `Stay: ${from} to ${to} (${nights} night${nights > 1 ? 's' : ''})`, `Ref: ${i.refCode}`].filter(Boolean).join('\n'),
        })
      }
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  // the stays kept in the booking sheet, one event per family and room, with the details written in its cells
  const sheetStays = await repo.setting<{ roomId: string; checkIn: string; checkOut: string; note?: string }[]>('sheet_stays', [])
  sheetStays.forEach((b, n) => {
    if (b.checkOut <= todayIso) return
    if ([...(b.note ?? '').matchAll(/\bBQ-[A-Z0-9]+\b/g)].some((m) => booked.has(m[0]))) return // written by this site: the booking already has its own event
    const room = name.get(b.roomId) ?? b.roomId, note = (b.note ?? '').trim()
    events.push({
      key: `sheet:${b.roomId}:${b.checkIn}:${b.checkOut}:${n}`, roomId: b.roomId, from: b.checkIn, to: b.checkOut,
      title: note ? `${note} · ${room}` : `${room} · Sheet`,
      description: [note ? `Details: ${note}` : '', `Room: ${room}`, `Stay: ${b.checkIn} to ${b.checkOut}`, 'From the booking sheet'].filter(Boolean).join('\n'),
    })
  })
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
