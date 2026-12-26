// A hotel the agency sells rooms from. Atelevi Guest House is hotel number 1; others are added by the owners.

export const DEFAULT_HOTEL = 'atelevi'

/** Live: the agency tracks the rooms itself, so guests see real availability. On request: shown as "subject to confirmation" until the hotel confirms. */
export type HotelMode = 'live' | 'request'

export interface Hotel {
  id: string
  name: string
  area: string
  address: string
  description: string
  stars: number | null
  photo: string
  mode: HotelMode
  /** What the agency adds on top of the hotel's net rate. Guests see only the selling price. */
  markupPct: number
  markupFixed: number
  /** Staff only: who to call at the hotel, cancellation rules, the deadline to confirm. */
  contact: { person: string; phone: string; email: string }
  notes: string
  active: boolean
  sortOrder: number
}

/** The price list a new hotel starts with: no rooms, no seasons. Its rooms and rates are filled in from the staff area. */
export const blankSettings = (version = 1): import('./types').Settings => ({ version, rooms: [], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] })

export const defaultHotel = (over: Partial<Hotel> = {}): Hotel => ({
  id: DEFAULT_HOTEL, name: 'Atelevi Guest House', area: '', address: '', description: '', stars: null, photo: '', mode: 'live', markupPct: 0, markupFixed: 0,
  contact: { person: '', phone: '', email: '' }, notes: '', active: true, sortOrder: 0, ...over,
})

/** "Sunset Palms Hotel!" -> "sunset-palms-hotel". Used as the hotel's id and in its web address. */
export const hotelSlug = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)

/** The price a guest pays for a hotel's net rate: percent first, then the fixed amount, rounded to whole pesos. */
export const withMarkup = (net: number, h: Pick<Hotel, 'markupPct' | 'markupFixed'>) => Math.round(net * (1 + h.markupPct / 100)) + h.markupFixed

/** Room ids stay unique across hotels: the first hotel keeps its plain ids, every other hotel's rooms start with its own id. */
export const roomIdFor = (hotel: string, local: string) => (hotel === DEFAULT_HOTEL ? local : `${hotel}--${local}`)
