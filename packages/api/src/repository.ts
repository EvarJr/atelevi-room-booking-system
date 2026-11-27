// The API talks to storage only through this interface. SupabaseRepository is the real one;
// MemoryRepository is for tests. Nothing else in the API knows which database is behind it.
import type { Inquiry as _I, InquiryStatus, QuoteOk, RoomSelection, Settings } from '@atelevi/domain/types'

export interface PublicRoom { id: string; name: string; floorNote: string | null; description: string | null; capacity: number; maxExtra: number }
export interface ClosedNight { roomId: string; checkIn: string; checkOut: string }

export interface NewInquiry {
  refCode: string; idempotencyKey: string; checkIn: string; checkOut: string
  adults: number; kids: number[]; rooms: RoomSelection[]; promoCode?: string
  request?: string; source?: string; quote: QuoteOk; priceVersion: number
}
export interface StoredInquiry extends NewInquiry { id: string; status: InquiryStatus; createdAt: number }

export class RefCodeTaken extends Error {}
export class RoomAlreadyBooked extends Error {}

export interface Repository {
  livePrices(): Promise<{ version: number; settings: Settings }>
  rooms(): Promise<PublicRoom[]>
  closedNights(from: string, to: string): Promise<ClosedNight[]>
  setting<T>(key: string, fallback: T): Promise<T>
  inquiryByKey(idempotencyKey: string): Promise<StoredInquiry | null>
  createInquiry(input: NewInquiry): Promise<StoredInquiry>            // throws RefCodeTaken on a code clash
  setStatus(id: string, status: InquiryStatus, actorId: string, note?: string): Promise<StoredInquiry | null> // throws RoomAlreadyBooked
  audit(actorId: string | null, action: string, target: string, detail?: unknown): Promise<void>
  count(day: string, path: string): Promise<void>
}
