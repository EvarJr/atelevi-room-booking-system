// What the planner draws: every stay from today's month on, one bar per real booking (the same booking written in two places is one bar),
// with the rooms in the order guests see them. Guest names are for staff only.
import { editFloor, monthStart, nightsOverlap } from '@atelevi/domain/dates'
import { gatherStays, sameBooking, type Item } from './conflicts'
import type { Repository } from './repository'

export interface PlanStay {
  /** names the stay for edits */
  id: string; roomId: string; /** the room its source says, when it was moved */ was?: string; from: string; to: string
  who: string; text: string; pax: number | null; src: Item['src']
  /** the other places that list the same booking */ also: Item['src'][]; ref: string; inquiryId: string | null
  /** dates cannot be changed here (a site booking) */ datesLocked: boolean; finished: boolean
  /** ended too long ago to change (see EDIT_BACK_DAYS) */ readOnly: boolean
}
const RANK: Record<string, number> = { site: 4, board: 3, grid: 2, sheet: 1 }
const overlaps = nightsOverlap
const paxOf = (i: Item): number | null => i.pax ?? (Number(i.label.match(/(\d{1,2})\s*PAX/i)?.[1]) || null)

export async function plannerView(repo: Repository, today: string) {
  const g = await gatherStays(repo, today, true)
  const items = [...g.site, ...g.sheet, ...g.grid, ...g.typed, ...g.past].sort((a, b) => (RANK[b.src] ?? 0) - (RANK[a.src] ?? 0) || (a.from < b.from ? -1 : 1))
  const groups: Item[][] = []
  for (const it of items) {
    const grp = groups.find((m) => m[0].roomId === it.roomId && m.some((x) => overlaps(x, it) && sameBooking(it, x)))
    if (grp) grp.push(it); else groups.push([it])
  }
  const ids = new Map<string, string>()
  if (groups.some((m) => m[0].src === 'site')) {
    for (let before: number | undefined; ;) {
      const page = await repo.listInquiries({ status: 'Booked', limit: 500, before })
      for (const i of page) ids.set(i.refCode, i.id)
      if (page.length < 500) break
      before = page[page.length - 1].createdAt
    }
  }
  const stays: PlanStay[] = groups.map((m) => {
    const lead = m[0]
    return {
      id: lead.oid ?? '', roomId: lead.roomId, ...(lead.was ? { was: lead.was } : {}), from: lead.from, to: lead.to,
      who: (lead.first || lead.label).trim(), text: lead.label, pax: paxOf(lead), src: lead.src,
      also: [...new Set(m.slice(1).map((x) => x.src).filter((s) => s !== lead.src))] as Item['src'][], ref: lead.ref ?? '', inquiryId: lead.ref ? ids.get(lead.ref) ?? null : null,
      datesLocked: m.some((x) => x.src === 'site'), finished: lead.to <= today, readOnly: lead.to <= editFloor(today),
    }
  }).filter((s) => s.id).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.id < b.id ? -1 : 1))
  return { today, /** the earliest day a change can touch */ editFrom: editFloor(today), floor: monthStart(editFloor(today)), rooms: g.roomInfo.map((r) => ({ id: r.id, name: r.name, category: r.category ?? null, fits: r.fits ?? null })), stays }
}
