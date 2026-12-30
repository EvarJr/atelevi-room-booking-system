// "Before you book": what staff must have looked at before an inquiry becomes Booked.
// One class, used by the screen's checklist and by the server when the status changes, so the two can never disagree.
import { AvailabilityService } from '@atelevi/domain/availability'
import { PricingService } from '@atelevi/domain/pricing'
import { toDay } from '@atelevi/domain/dates'
import type { BookedMap, Settings } from '@atelevi/domain/types'
import type { InquiryView, Repository } from './repository'

/** block: Booked is refused until it is fixed. warn: staff must tick that they checked it. ok: nothing to do. */
export type Level = 'ok' | 'warn' | 'block'
export interface PreflightItem { id: string; level: Level; label: string; detail: string }

const OPEN = new Set(['New', 'Replied', 'Quoted', 'Positive inquiry'])
const peso = (n: number) => '₱' + Math.round(n).toLocaleString('en-PH')

/** How many rooms of this inquiry still need staff to pick the real room (an inquiry for a type that has identical rooms). */
export function roomsToChoose(settings: Settings, i: Pick<InquiryView, 'status' | 'selection'>): number {
  if (!OPEN.has(i.status)) return 0
  return i.selection.filter((r) => !r.chosen && groupOf(settings, r.roomId).length > 1).length
}
/** The listing and its identical rooms. */
export function groupOf(settings: Settings, roomId: string): string[] {
  const lead = settings.rooms.find((x) => x.id === roomId) ?? settings.rooms.find((x) => x.units?.includes(roomId))
  return lead ? [lead.id, ...(lead.units ?? [])] : [roomId]
}

import { closedNightsFor } from './overlay'
export class Preflight {
  constructor(private repo: Repository, private today: string) {}

  private servicesOnly(i: InquiryView): PreflightItem[] {
    const items: PreflightItem[] = [
      i.checkIn < this.today
        ? { id: 'dates', level: 'block', label: 'Dates', detail: `The services were asked for ${i.checkIn}, which has already passed.` }
        : { id: 'dates', level: 'ok', label: 'Dates', detail: `Services asked for from ${i.checkIn}${i.checkOut > i.checkIn ? ` to ${i.checkOut}` : ''}. No room is involved.` },
      { id: 'guests', level: 'warn', label: 'Guests', detail: `${i.adults} guest${i.adults > 1 ? 's' : ''}${i.kids.length ? `, kids aged ${i.kids.join(', ')}` : ''}. Confirm who is coming.` },
    ]
    if (i.request) items.push({ id: 'request', level: 'warn', label: 'Guest request', detail: `The guest asked: “${i.request.length > 160 ? i.request.slice(0, 160) + '…' : i.request}”. Make sure it is answered.` })
    if (!i.messengerName && !i.contact?.messenger) items.push({ id: 'name', level: 'warn', label: 'Guest name', detail: 'The guest’s Messenger name is not written down yet. Add it so the team knows who this is.' })
    if (!i.contact || (!i.contact.phone && !i.contact.email && !i.contact.messenger)) items.push({ id: 'contact', level: 'warn', label: 'Contact details', detail: 'No phone, email or Messenger name from the guest. Make sure you can reach the guest.' })
    return items
  }

  async check(i: InquiryView): Promise<PreflightItem[]> {
    const { settings } = await this.repo.livePrices()
    const items: PreflightItem[] = []
    const nights = Math.round((toDay(i.checkOut) - toDay(i.checkIn)))
    // a services-only request has no room to choose, no nights to keep free and no room price to compare: only the day and the people need a look
    if (!i.selection.length) return this.servicesOnly(i)

    // 1. which real room: required whenever the type has identical rooms
    const left = roomsToChoose(settings, { status: 'New', selection: i.selection })
    items.push(left
      ? { id: 'rooms', level: 'block', label: 'Choose the room', detail: `${left} room${left > 1 ? 's' : ''} still need${left > 1 ? '' : 's'} you to pick which real room (floor) the guest gets.` }
      : { id: 'rooms', level: 'ok', label: 'Room chosen', detail: 'The real room for every booking line is picked.' })

    // 2. dates
    items.push(i.checkIn < this.today
      ? { id: 'dates', level: 'block', label: 'Dates', detail: `Check-in ${i.checkIn} has already passed.` }
      : { id: 'dates', level: 'ok', label: 'Dates', detail: `${i.checkIn} to ${i.checkOut}, ${nights} night${nights > 1 ? 's' : ''}.` })

    // 3. are the chosen rooms really free for these nights (closures, the sheet, other booked inquiries)
    const booked: BookedMap = {}
    for (const c of await closedNightsFor(this.repo, i.checkIn, i.checkOut)) (booked[c.roomId] ??= []).push([toDay(c.checkIn), toDay(c.checkOut)])
    const taken = i.selection.map((r) => r.roomId).filter((id) => new AvailabilityService(settings.rooms, booked).freeUnits(id, toDay(i.checkIn), toDay(i.checkOut)).indexOf(id) < 0)
    items.push(taken.length
      ? { id: 'free', level: 'block', label: 'Room availability', detail: 'A chosen room is already taken for some of these nights. Pick another room or change the dates.' }
      : { id: 'free', level: 'ok', label: 'Room availability', detail: 'The chosen rooms are free for every night.' })

    // 4. price: would today's rates give the same total, and can it still be priced at all
    const q = new PricingService(settings).quote({ checkIn: i.checkIn, checkOut: i.checkOut, rooms: i.selection, promoCode: i.promoCode ?? undefined })
    if (!q.ok) items.push({ id: 'price', level: 'block', label: 'Price', detail: 'This selection can no longer be priced. Check the guests per room and the minimum stay.' })
    else if (q.total !== i.total) items.push({ id: 'price', level: 'warn', label: 'Price changed', detail: `Quoted ${peso(i.total)} to the guest, today's rates give ${peso(q.total)}. Confirm the total you told the guest.` })
    else items.push({ id: 'price', level: 'ok', label: 'Price', detail: `Total ${peso(i.total)} matches today's rates.` })

    // 5. things only a person can confirm
    const adults = i.selection.reduce((n, r) => n + r.adults + (r.extra ?? 0), 0)
    items.push({ id: 'guests', level: 'warn', label: 'Guests', detail: `${adults} guest${adults > 1 ? 's' : ''} in ${i.selection.length} room${i.selection.length > 1 ? 's' : ''}${i.kids.length ? `, kids aged ${i.kids.join(', ')}` : ''}. Confirm the headcount with the guest.` })
    if (i.request) items.push({ id: 'request', level: 'warn', label: 'Guest request', detail: `The guest asked: “${i.request.length > 160 ? i.request.slice(0, 160) + '…' : i.request}”. Make sure it is answered.` })
    if (i.promoCode && !(i.quote.discount > 0)) items.push({ id: 'promo', level: 'warn', label: 'Promo code', detail: `The guest typed “${i.promoCode}” but no discount was applied. Check if it should be.` })
    if (!i.messengerName && !i.contact?.messenger) items.push({ id: 'name', level: 'warn', label: 'Guest name', detail: 'The guest’s Messenger name is not written down yet. Add it so the team knows who this is.' })
    if (!i.contact || (!i.contact.phone && !i.contact.email && !i.contact.messenger)) items.push({ id: 'contact', level: 'warn', label: 'Contact details', detail: 'No phone, email or Messenger name from the guest. Make sure you can reach the guest.' })
    return items
  }
}
