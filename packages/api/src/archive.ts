import type { Repository } from './repository'
import type { BoardStay } from './calendar'
import { boardPayload } from './board'

/**
 * Every booking the system knows, past months included: the board's stays (kept for good once finished), plus every Booked inquiry from the site
 * and every stay the two sheets ever listed, so nothing falls out of the books when a month ends. Duplicates (same room and dates, or same reference and start) appear once.
 */
export async function archiveStays(repo: Repository, todayIso: string) {
  const base = await boardPayload(repo, todayIso, undefined, undefined, false, true)
  const stays: BoardStay[] = [...base.stays], seen = new Set(stays.map((s) => `${s.roomId}|${s.from}|${s.to}`)), refs = new Set(stays.filter((s) => s.ref).map((s) => `${s.ref}|${s.from}`))
  const add = (s: BoardStay) => { const k = `${s.roomId}|${s.from}|${s.to}`; if (s.to <= s.from || seen.has(k) || (s.ref && refs.has(`${s.ref}|${s.from}`))) return; seen.add(k); if (s.ref) refs.add(`${s.ref}|${s.from}`); stays.push(s) }
  for (let before: number | undefined; ;) {
    const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
    for (const i of page) {
      const who = (i.contact?.name || i.messengerName || '').trim() || i.refCode
      for (const r of i.rooms) add({ key: `site:${i.id}:${r.roomId}`, roomId: r.roomId, from: r.from ?? i.checkIn, to: r.to ?? i.checkOut, src: 'site', text: `${who}\n${i.adults + i.kids.length} PAX`, who, pax: `${i.adults + i.kids.length} PAX`, ref: i.refCode })
    }
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  const cfg = await repo.settingsOf(['sheet_stays', 'grid_stays', 'sheet_past', 'grid_past'])
  for (const s of [...((cfg.sheet_past ?? []) as unknown[]), ...((cfg.sheet_stays ?? []) as unknown[])] as { roomId: string; checkIn: string; checkOut: string; note?: string }[]) { const t = (s.note ?? '').trim(); add({ key: `sheet:${s.roomId}:${s.checkIn}`, roomId: s.roomId, from: s.checkIn, to: s.checkOut, src: 'sheet', text: t, who: t.split('\n')[0], pax: '', ref: '' }) }
  for (const s of [...((cfg.grid_past ?? []) as unknown[]), ...((cfg.grid_stays ?? []) as unknown[])] as { roomId: string; checkIn: string; checkOut: string; name: string; pax?: number | string }[]) add({ key: `grid:${s.roomId}:${s.checkIn}`, roomId: s.roomId, from: s.checkIn, to: s.checkOut, src: 'grid', text: s.name, who: s.name, pax: s.pax ? `${s.pax} PAX` : '', ref: '' })
  for (const [k, e] of Object.entries((await repo.setting<Record<string, { manual?: { guest: string; roomId: string; from: string; to: string; note: string } }>>('ledger', {})) ?? {})) {
    const m = e.manual; if (m) add({ key: `manual:${k}`, roomId: m.roomId, from: m.from, to: m.to, src: 'board', text: m.guest + (m.note ? `\n${m.note}` : ''), who: m.guest, pax: '', ref: '' })
  }
  stays.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.key < b.key ? -1 : 1))
  const thisMonth = todayIso.slice(0, 7), months: string[] = []
  let [y, m] = (stays.length && stays[0].from.slice(0, 7) < thisMonth ? stays[0].from.slice(0, 7) : thisMonth).split('-').map(Number)
  const last = base.months[base.months.length - 1]
  while (`${y}-${String(m).padStart(2, '0')}` <= last) { months.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++ } }
  return { today: base.today, months, rooms: base.rooms, stays }
}
