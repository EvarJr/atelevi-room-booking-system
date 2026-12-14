import type { Repository } from './repository'
import { archiveStays } from './archive'
import { readLedger, stayKey, type BookingRow, type BookingSource, type Ledger } from '@atelevi/domain/ledger'
import { readPayments } from '@atelevi/domain/payments'
import { sameBooking, type Item } from './conflicts'

export interface InquirySpan { ref: string; label: string; spans: { roomId: string; from: string; to: string }[] }
export interface LooseStay { src: BookingSource; roomId: string; from: string; to: string; who: string; text: string }
const overlap = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from < b.to && b.from < a.to
const PRIORITY: Record<string, number> = { sheet: 0, grid: 1, board: 2, site: 3, manual: 4 }
const asItem = (s: { src: string; roomId: string; from: string; to: string; label: string; ref?: string }): Item => ({ src: s.src as Item['src'], roomId: s.roomId, from: s.from, to: s.to, label: s.label, ...(s.ref ? { ref: s.ref } : {}) })

/**
 * One row per real booking. A stay is dropped when it is the same booking as a site inquiry (its reference is written in it, or, in the same room on overlapping nights, it shares the guest's name or the exact dates).
 * Stays from different sheets that are the same booking (same room, overlapping nights, same name or dates) become one row, taken from the first place in the order Sheet 1, Sheet 2, board.
 * The row keeps the key that already has a price or a payment, so a booking never loses its money when another source stops listing it.
 */
export function groupStays(stays: LooseStay[], inquiries: InquirySpan[], used: Set<string>, roomName: (id: string) => string, ledger: Ledger): BookingRow[] {
  const mine = stays.filter((s) => {
    const label = s.text.replace(/\n/g, ' '), low = label.toLowerCase()
    return !inquiries.some((q) => low.includes(q.ref.toLowerCase()) || q.spans.some((sp) => sp.roomId === s.roomId && overlap(sp, s) && sameBooking(asItem({ src: 'site', roomId: sp.roomId, from: sp.from, to: sp.to, label: q.label, ref: q.ref }), asItem({ src: s.src, roomId: s.roomId, from: s.from, to: s.to, label }))))
  }).sort((a, b) => (PRIORITY[a.src] ?? 9) - (PRIORITY[b.src] ?? 9) || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
  const groups: LooseStay[][] = []
  for (const s of mine) {
    const it = asItem({ ...s, label: s.text.replace(/\n/g, ' ') })
    const g = groups.find((m) => m[0].roomId === s.roomId && m.some((x) => overlap(x, s) && sameBooking(asItem({ ...x, label: x.text.replace(/\n/g, ' ') }), it)))
    if (g) g.push(s); else groups.push([s])
  }
  return groups.map((g) => {
    const lead = g[0], who = (lead.who || lead.text.split('\n')[0] || '').trim()
    const keys = g.map((m) => stayKey(m.roomId, m.from, m.to, (m.who || m.text.split('\n')[0] || '').trim()))
    const id = keys.find((k) => used.has(k)) ?? keys[0]
    return { id, kind: 'stay' as const, source: lead.src, ref: '', guest: who, staff: '', rooms: [roomName(lead.roomId)], from: lead.from, to: lead.to, totalCents: ledger[id]?.cents ?? null, note: lead.text.split('\n').slice(1).join(' · ').trim(), ...(ledger[id]?.hidden ? { hidden: true } : {}) }
  })
}

/**
 * Every booking from every source as one list: site inquiries that are Booked (priced from their quote), and every stay from the sheets, the second sheet, the board
 * and the books themselves (priced by whoever enters it). A sheet stay that is the same booking as a site inquiry is listed once, as the inquiry.
 */
export async function bookingRows(repo: Repository, todayIso: string): Promise<{ rows: BookingRow[]; ledger: Ledger }> {
  const [ledger, profiles, arch] = await Promise.all([repo.setting('ledger', {}).then(readLedger), repo.listProfiles(), archiveStays(repo, todayIso, true)])
  const staff = new Map(profiles.map((p) => [p.id, p.displayName])), room = new Map(arch.rooms.map((r) => [r.id, r.name]))
  const rows: BookingRow[] = [], inquiries: InquirySpan[] = []
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      inquiries.push({ ref: i.refCode, label: `${(i.contact?.name || i.messengerName || '').trim()} ${i.refCode}`, spans: i.rooms.map((r) => ({ roomId: r.roomId, from: r.from ?? i.checkIn, to: r.to ?? i.checkOut })) })
      rows.push({ id: i.id, kind: 'inquiry', source: 'site', ref: i.refCode, guest: (i.contact?.name || i.messengerName || '').trim(), staff: i.bookedBy ? staff.get(i.bookedBy) ?? 'a former admin' : '', rooms: i.rooms.map((r) => room.get(r.roomId) ?? r.roomId), from: i.checkIn, to: i.checkOut, totalCents: (i.total + (i.quote.extras?.total ?? 0)) * 100, note: '' })
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  const paid = new Set(readPayments(await repo.setting('payments', {})).items.map((x) => x.inquiryId))
  rows.push(...groupStays(arch.stays.filter((s) => s.src !== 'site' && !s.key.startsWith('manual:')).map((s) => ({ src: s.src as BookingSource, roomId: s.roomId, from: s.from, to: s.to, who: s.who, text: s.text })), inquiries, new Set([...Object.keys(ledger), ...paid]), (id) => room.get(id) ?? id, ledger))
  for (const [key, e] of Object.entries(ledger)) {
    if (!e.manual) continue
    rows.push({ id: key, kind: 'stay', source: 'manual', ref: '', guest: e.manual.guest, staff: e.by, rooms: [room.get(e.manual.roomId) ?? e.manual.roomId], from: e.manual.from, to: e.manual.to, totalCents: e.cents, note: e.manual.note, ...(e.hidden ? { hidden: true } : {}) })
  }
  rows.sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : 0))
  return { rows, ledger }
}
