import type { Repository } from './repository'
import { archiveStays } from './archive'
import { readLedger, stayKey, type BookingRow, type BookingSource, type Ledger } from '@atelevi/domain/ledger'

/**
 * Every booking from every source as one list: site inquiries that are Booked (priced from their quote), and every stay from the sheets, the second sheet, the board
 * and the books themselves (priced by whoever enters it). A sheet stay that is the same booking as a site inquiry is listed once, as the inquiry.
 */
export async function bookingRows(repo: Repository, todayIso: string): Promise<{ rows: BookingRow[]; ledger: Ledger }> {
  const [ledger, profiles, arch] = await Promise.all([repo.setting('ledger', {}).then(readLedger), repo.listProfiles(), archiveStays(repo, todayIso)])
  const staff = new Map(profiles.map((p) => [p.id, p.displayName])), room = new Map(arch.rooms.map((r) => [r.id, r.name]))
  const rows: BookingRow[] = [], held = new Set<string>(), refs: string[] = []
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      refs.push(i.refCode.toLowerCase())
      for (const r of i.rooms) held.add(`${r.roomId}|${r.from ?? i.checkIn}|${r.to ?? i.checkOut}`)
      rows.push({ id: i.id, kind: 'inquiry', source: 'site', ref: i.refCode, guest: (i.contact?.name || i.messengerName || '').trim(), staff: i.bookedBy ? staff.get(i.bookedBy) ?? 'a former admin' : '', rooms: i.rooms.map((r) => room.get(r.roomId) ?? r.roomId), from: i.checkIn, to: i.checkOut, totalCents: (i.total + (i.quote.extras?.total ?? 0)) * 100, note: '' })
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  const seen = new Set<string>()
  for (const s of arch.stays) {
    if (s.src === 'site' || s.key.startsWith('manual:')) continue
    const text = s.text.toLowerCase()
    if (held.has(`${s.roomId}|${s.from}|${s.to}`) || refs.some((r) => text.includes(r))) continue
    const who = (s.who || s.text.split('\n')[0] || '').trim(), key = stayKey(s.roomId, s.from, s.to, who)
    if (seen.has(key)) continue; seen.add(key)
    rows.push({ id: key, kind: 'stay', source: s.src as BookingSource, ref: '', guest: who, staff: '', rooms: [room.get(s.roomId) ?? s.roomId], from: s.from, to: s.to, totalCents: ledger[key]?.cents ?? null, note: s.text.split('\n').slice(1).join(' · ').trim() })
  }
  for (const [key, e] of Object.entries(ledger)) {
    if (!e.manual) continue
    rows.push({ id: key, kind: 'stay', source: 'manual', ref: '', guest: e.manual.guest, staff: e.by, rooms: [room.get(e.manual.roomId) ?? e.manual.roomId], from: e.manual.from, to: e.manual.to, totalCents: e.cents, note: e.manual.note })
  }
  rows.sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : 0))
  return { rows, ledger }
}
