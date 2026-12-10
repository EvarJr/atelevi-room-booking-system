// Bookings written into the staff spreadsheet. When staff mark an inquiry Booked, the guest's name, pax and reference code are put
// in the rooms' cells for those nights, like staff do by hand. Opt-in (a super admin switches it on). It never overwrites a cell that
// already has something in it: those bookings are listed for staff instead. Un-booking takes the entry out again.
// The Apps Script feed (docs/apps-script/availability-feed.gs) does the writing; this file decides what should be there.
import type { Repository } from './repository'
import { feedUrl, type SheetConfig, type SheetStatus } from './sheet'
import { fingerprint } from './calendar'

export interface SheetWriteSettings { on: boolean }
export interface SheetBooking { ref: string; room: string; checkIn: string; checkOut: string; text: string }
export interface SheetWriteProblem { ref: string; room: string; detail: string }
export interface SheetWriteStatus { at: number; ok: boolean; bookings: number; written: number; present: number; removed: number; problems: SheetWriteProblem[]; error: string | null; hash: string | null }

const RESEND_MS = 3600_000 // send again now and then, so a cell staff cleared by hand is filled again and a conflict they fixed is retried
const isScript = (u: string) => u.startsWith('https://script.google.com/')

/** What should be in the sheet: one entry per booked room, for stays that have not finished. `all` is every booked reference, so an entry is never removed just because its stay is over. */
export async function collectBookings(repo: Repository, todayIso: string): Promise<{ bookings: SheetBooking[]; all: Set<string>; problems: SheetWriteProblem[] }> {
  const status = await repo.setting<SheetStatus | null>('sheet_status', null)
  const label = new Map<string, string>()
  for (const r of status?.sheetRooms ?? []) if (r.roomId && !label.has(r.roomId)) label.set(r.roomId, r.name)
  const names = new Map((await repo.roomNames()).map((r) => [r.id, r.name]))
  const bookings: SheetBooking[] = [], problems: SheetWriteProblem[] = [], all = new Set<string>()
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      all.add(i.refCode)
      if (i.checkOut <= todayIso) continue
      const guest = (i.contact?.name || i.messengerName || '').trim().toUpperCase().slice(0, 60)
      const text = `${guest ? guest + ' ' : ''}${i.adults + i.kids.length} PAX · ${i.refCode}`
      for (const r of i.rooms) {
        const from = r.from ?? i.checkIn, to = r.to ?? i.checkOut; if (to <= todayIso) continue
        const room = label.get(r.roomId)
        if (!room) { problems.push({ ref: i.refCode, room: names.get(r.roomId) ?? r.roomId, detail: 'This room is not listed in the spreadsheet.' }); continue }
        bookings.push({ ref: i.refCode, room, checkIn: from, checkOut: to, text })
      }
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  bookings.sort((a, b) => (a.checkIn < b.checkIn ? -1 : a.checkIn > b.checkIn ? 1 : a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : a.room < b.room ? -1 : 1))
  return { bookings, all, problems }
}

/** Send what should be in the sheet and remember how it went. Does nothing when switched off, or when nothing changed. */
export async function syncSheetWrites(repo: Repository, fetcher: typeof fetch, nowMs: number, todayIso: string, force = false): Promise<SheetWriteStatus | null> {
  const on = (await repo.setting<SheetWriteSettings>('sheet_write', { on: false })).on === true
  const cfg = await repo.setting<Partial<SheetConfig> | null>('sheet', null)
  if (!on || !cfg?.url || !isScript(cfg.url)) return null
  const { bookings, all, problems: unlisted } = await collectBookings(repo, todayIso)
  const written = await repo.setting<string[]>('sheet_written', [])
  const remove = written.filter((ref) => !all.has(ref)) // written before, no longer booked
  const hash = fingerprint({ bookings, remove })
  const last = await repo.setting<SheetWriteStatus | null>('sheet_write_status', null)
  if (!force && last?.ok && last.hash === hash && nowMs - last.at < RESEND_MS) return null
  const status: SheetWriteStatus = { at: nowMs, ok: false, bookings: bookings.length, written: 0, present: 0, removed: 0, problems: [...unlisted], error: null, hash: null }
  try {
    const full = { url: cfg.url, dateOrder: 'mdy', names: {}, checkout: 'night', textCounts: false, tabs: '', colors: '', ...cfg } as SheetConfig
    const res = await fetcher(feedUrl(full), { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ bookings, remove }), redirect: 'follow', signal: AbortSignal.timeout(25_000) })
    const text = await res.text()
    if (/^\s*forbidden\s*$/i.test(text)) throw new Error('The script refused the key. Check the key in the sheet link matches the SECRET in the script.')
    let out: { ok?: boolean; error?: string; results?: { ref: string; room: string; status: string; detail?: string }[]; removed?: string[] }
    try { out = JSON.parse(text) } catch { throw new Error('The script does not write bookings yet. Paste the newest availability feed script and publish a new version (docs/CALENDAR.md).') }
    if (!res.ok || out.ok !== true) throw new Error(out.error ? String(out.error).slice(0, 200) : `the script did not accept it (${res.status})`)
    const kept = new Set<string>()
    for (const r of out.results ?? []) {
      if (r.status === 'written') { status.written++; kept.add(r.ref) }
      else if (r.status === 'present') { status.present++; kept.add(r.ref) }
      else status.problems.push({ ref: r.ref, room: r.room, detail: String(r.detail ?? r.status).slice(0, 200) })
    }
    status.removed = (out.removed ?? []).length
    status.problems = status.problems.slice(0, 50); status.ok = true; status.hash = hash
    const gone = new Set(out.removed ?? [])
    await repo.putSetting('sheet_written', [...new Set([...written.filter((r) => !gone.has(r) && all.has(r)), ...kept])], null)
  } catch (e) { status.error = e instanceof Error ? e.message.slice(0, 300) : 'The sheet could not be written.' }
  await repo.putSetting('sheet_write_status', status, null)
  return status
}
