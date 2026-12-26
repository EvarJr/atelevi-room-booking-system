// "Which hotels have a room for these dates, and from how much?" Names, rooms left and prices only. Never who booked.
import { AvailabilityService } from '@atelevi/domain/availability'
import type { BookedMap } from '@atelevi/domain/types'
import { toDay } from '@atelevi/domain/dates'
import type { Hotel } from '@atelevi/domain/hotels'
import { PricingService } from '@atelevi/domain/pricing'
import { guestClosed } from './availability-check'
import type { Repository } from './repository'
import { sellingPrices } from './selling'

export interface HotelOffer {
  id: string
  /** Live hotels: rooms free for every night. On-request hotels: null, because the hotel confirms. */
  freeRooms: number | null
  /** The lowest selling total for the stay for one room that fits the guests, in pesos. Null when no room is priced for them. */
  from: number | null
  nights: number
}

/** One hotel, one stay. `repo` is that hotel's own repository. */
export async function offerFor(repo: Repository, hotel: Hotel, checkIn: string, checkOut: string, adults: number): Promise<HotelOffer> {
  const { settings } = await sellingPrices(repo)
  const nights = toDay(checkOut) - toDay(checkIn)
  const live = hotel.mode === 'live'
  let avail: AvailabilityService | null = null
  if (live) {
    const booked: BookedMap = {}
    for (const b of await guestClosed(repo, checkIn, checkOut)) (booked[b.roomId] ??= []).push([toDay(b.checkIn), toDay(b.checkOut)])
    avail = new AvailabilityService(settings.rooms, booked)
  }
  const pricing = new PricingService(settings)
  let free = 0, from: number | null = null
  for (const r of settings.rooms) {
    if (adults > r.capacity + r.maxExtra) continue
    const units = avail ? avail.freeUnits(r.id, toDay(checkIn), toDay(checkOut)).length : 1
    if (!units) continue
    const q = pricing.quote({ checkIn, checkOut, rooms: [{ roomId: r.id, adults: Math.min(adults, r.capacity), extra: Math.max(0, adults - r.capacity) }] })
    if (!q.ok) continue
    free += units
    if (from === null || q.total < from) from = q.total
  }
  return { id: hotel.id, freeRooms: live ? free : null, from, nights }
}
