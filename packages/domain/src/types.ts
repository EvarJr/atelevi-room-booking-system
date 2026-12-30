import type { ExtrasQuote } from './services'
export type RateTable = Record<number, number>

/** maxKids: the most kids a room takes, on top of its adults. Left out = no limit.
 *  units: other rooms that are identical to this one and share its listing, price and photos. Guests see one room; it is free
 *  while any of them is free, and a booking goes to a free one. Those rooms have no price entry of their own. */
export interface PriceRoom { id: string; capacity: number; maxExtra: number; extraFee: number; maxKids?: number; units?: string[]; rates: RateTable }
export interface Season { id: string; name: string; start: string; end: string; priority: number; percent?: number; rates?: Record<string, RateTable>; extraFee?: Record<string, number> }
export interface KidRule { from: number; to: number; type: 'free' | 'fixed' | 'percent'; value?: number }
export interface StayRule { scope: 'all' | string; from?: string; to?: string; nights: number }
export interface Promo { id: string; name: string; code?: string; type: 'percent' | 'fixed'; value: number; start: string; end: string; rooms?: string[]; minNights?: number; active?: boolean }

// A tax, service charge or fee. 'added' charges go on top of the room price; 'included' ones are already in it
// and are only shown. Percent charges apply to the price after any promo. Fixed charges are charged per stay,
// per night (once per night of the stay) or per person (each guest, extra persons included, per night).
export interface Charge { id: string; name: string; type: 'percent' | 'fixed'; value: number; per?: 'stay' | 'night' | 'person'; mode: 'added' | 'included'; active?: boolean }

export interface Settings {
  version: number
  rooms: PriceRoom[]
  seasons: Season[]
  kidRules: KidRule[]
  stayRules: StayRule[]
  promos: Promo[]
  charges?: Charge[]
}

/** `chosen`: staff picked which real room (floor) this guest gets, among identical rooms. Set only by staff. */
/** `from`, `to` and `slot`: only for a split stay. The room is used from `from` up to the morning of `to`, inside the stay. `slot` numbers the room the guests asked for: the entries of one slot are the rooms they move through, one after another. Missing on a normal booking, where the room is used for the whole stay. */
export interface RoomSelection { roomId: string; adults: number; extra?: number; kids?: number[]; chosen?: boolean; from?: string; to?: string; slot?: number }
export interface QuoteRequest { checkIn: string; checkOut: string; rooms: RoomSelection[]; promoCode?: string }

export interface QuoteLine { roomId: string; date: string; kind: 'room' | 'kid'; amount: number; /** Room by room stays only: which selection entry (room and nights) the line belongs to. */ piece?: number; adults?: number; extra?: number; seasonName?: string
  /** The part of `amount` that is the extra-person fee (the rest is the room rate for the adults). Missing on quotes saved before it existed. */
  extraAmount?: number }
export type QuoteFail = { ok: false; reason: string; detail?: string | number; settingsVersion: number }
export interface QuoteCharge { id: string; name: string; mode: 'added' | 'included'; amount: number }
export type QuoteOk = {
  ok: true; nights: number; lines: QuoteLine[]; subtotal: number
  promo: string | null; promoName: string | null; discount: number
  charges: QuoteCharge[]; chargesTotal: number  // chargesTotal counts added charges only
  /** The room price only. Extra services are in `extras`; what the guest pays in all is `total + (extras?.total ?? 0)`. */
  total: number; settingsVersion: number
  /** Set when staff changed the price of one or more nights by hand. */
  edited?: boolean
  extras?: ExtrasQuote
}
export type Quote = QuoteOk | QuoteFail

/** How one photo sits inside a card: the point that stays in view (percent from the left and top) and an optional zoom. */
export interface PhotoFocus { x: number; y: number; z?: number }
/** An arrow inside a 360 picture that walks the guest to another spot. `yaw` is left-right, -180 to 180; `pitch` is up-down, -90 to 90. */
export interface TourLink { to: string; yaw: number; pitch: number }
/** One place in a room's 360 walk-through: a flat (2:1) 360 photo and the arrows that lead on from it. */
export interface TourSpot { id: string; name: string; photo: string; links: TourLink[] }
/** At most this many spots in one room's tour, and arrows in one spot. */
export const TOUR_MAX_SPOTS = 12, TOUR_MAX_LINKS = 8

export interface RoomInfo {
  id: string; name: string; tagline: string; floor: string; floorNote: string; description: string
  amenities: string[]; photos: string[]; visible: boolean; bed: string; size: string
  /** Short tag guests see on the room, such as Popular choice. Empty means none. */
  badge?: string
  /** Colour of that tag as #rrggbb. Empty means the standard blue-green mint. */
  badgeColor?: string
  /** Pets are welcome in this room. Guests then see the pet policy on it. */
  pets?: boolean
  /** A link to a video of the room (YouTube, Vimeo, Facebook or a direct .mp4). Empty or missing means none. */
  video?: string
  /** A walk-through of the room in 360 photos. The first spot is where guests start. Missing or empty means no tour. */
  tour?: TourSpot[]
  /** Same order as photos; null or missing means centred. Staff set this per photo. */
  focus?: (PhotoFocus | null)[]
}

export type InquiryStatus = 'New' | 'Replied' | 'Quoted' | 'Positive inquiry' | 'Booked' | 'Lost' | 'Cancelled'
export interface HistoryItem { at: number; by: string; text: string }
/** The optional Room booking form a guest fills on the review page. Staff only. */
export interface Contact { name: string; phone: string; email: string; /** How to find the guest on Messenger, when they gave no number */ messenger?: string }
export interface Inquiry {
  code: string; createdAt: number; checkIn: string; checkOut: string
  rooms: RoomSelection[]; adults: number; kids: number[]; promoCode?: string
  quote: QuoteOk; priceVersion: number; status: InquiryStatus
  request: string; firstName: string; contact?: Contact; internalNote: string; /** Staff only: the guest's Messenger name */ messengerName?: string; history: HistoryItem[]
}

export interface Admin { id: string; name: string; username: string; role: 'super' | 'admin'; active: boolean; lastSignIn: number | null }
export interface AuditEntry { id: number; at: number; actor: string; role: string; action: string; target: string; before?: string; after?: string }
export interface PriceVersion { version: number; at: number; by: string; note: string; settings: Settings }

export type BookedMap = Record<string, [number, number][]>
