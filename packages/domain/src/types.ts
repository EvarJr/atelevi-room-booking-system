export type RateTable = Record<number, number>

export interface PriceRoom { id: string; capacity: number; maxExtra: number; extraFee: number; rates: RateTable }
export interface Season { id: string; name: string; start: string; end: string; priority: number; percent?: number; rates?: Record<string, RateTable>; extraFee?: Record<string, number> }
export interface KidRule { from: number; to: number; type: 'free' | 'fixed' | 'percent'; value?: number }
export interface StayRule { scope: 'all' | string; from?: string; to?: string; nights: number }
export interface Promo { id: string; name: string; code?: string; type: 'percent' | 'fixed'; value: number; start: string; end: string; rooms?: string[]; minNights?: number; active?: boolean }

export interface Settings {
  version: number
  rooms: PriceRoom[]
  seasons: Season[]
  kidRules: KidRule[]
  stayRules: StayRule[]
  promos: Promo[]
}

export interface RoomSelection { roomId: string; adults: number; extra?: number; kids?: number[] }
export interface QuoteRequest { checkIn: string; checkOut: string; rooms: RoomSelection[]; promoCode?: string }

export interface QuoteLine { roomId: string; date: string; kind: 'room' | 'kid'; amount: number; adults?: number; extra?: number; seasonName?: string }
export type QuoteFail = { ok: false; reason: string; detail?: string | number; settingsVersion: number }
export type QuoteOk = {
  ok: true; nights: number; lines: QuoteLine[]; subtotal: number
  promo: string | null; promoName: string | null; discount: number; total: number; settingsVersion: number
}
export type Quote = QuoteOk | QuoteFail

export interface RoomInfo {
  id: string; name: string; tagline: string; floor: string; floorNote: string; description: string
  amenities: string[]; photos: string[]; visible: boolean; bed: string; size: string
}

export type InquiryStatus = 'New' | 'Replied' | 'Positive inquiry' | 'Booked' | 'Lost' | 'Cancelled'
export interface HistoryItem { at: number; by: string; text: string }
export interface Inquiry {
  code: string; createdAt: number; checkIn: string; checkOut: string
  rooms: RoomSelection[]; adults: number; kids: number[]; promoCode?: string
  quote: QuoteOk; priceVersion: number; status: InquiryStatus
  request: string; firstName: string; internalNote: string; history: HistoryItem[]
}

export interface Admin { id: string; name: string; username: string; role: 'super' | 'admin'; active: boolean; lastSignIn: number | null }
export interface AuditEntry { id: number; at: number; actor: string; role: string; action: string; target: string; before?: string; after?: string }
export interface PriceVersion { version: number; at: number; by: string; note: string; settings: Settings }

export type BookedMap = Record<string, [number, number][]>
