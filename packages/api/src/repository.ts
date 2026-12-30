// The API talks to storage only through this interface. SupabaseRepository is the real one;
// MemoryRepository is for tests. Nothing else in the API knows which database is behind it.
import type { SecurityEvent } from '@atelevi/domain/security'
import type { ActivityRow } from '@atelevi/domain/activity'
import type { Hotel } from '@atelevi/domain/hotels'
import type { Inquiry as _I, InquiryStatus, QuoteOk, RoomSelection, Settings } from '@atelevi/domain/types'

export interface PublicRoom { id: string; name: string; floorNote: string | null; description: string | null; capacity: number; maxExtra: number }
export interface ClosedNight { roomId: string; checkIn: string; checkOut: string }

export interface NewInquiry {
  refCode: string; idempotencyKey: string; checkIn: string; checkOut: string
  adults: number; kids: number[]; rooms: RoomSelection[]; promoCode?: string
  request?: string; source?: string; quote: QuoteOk; priceVersion: number
  contact?: import('@atelevi/domain/types').Contact
}
export interface StoredInquiry extends NewInquiry { id: string; status: InquiryStatus; createdAt: number; messengerName?: string | null; bookedBy?: string | null }

// ---------- staff ----------
export type Role = 'admin' | 'super'
export type Job = import('@atelevi/domain/roles').Job
export interface Profile {
  id: string; username: string; displayName: string; email: string; role: Role; /** What an admin does here (manager, front desk...). Owners (super) have none. */ job: Job | null; provider: 'password' | 'google'
  active: boolean; mustChangePassword: boolean; authUserId: string | null
  failedAttempts: number; lockedUntil: number | null; lastSignIn: number | null; createdAt: number
}
export interface NewProfile { username: string; displayName: string; email: string; role: Role; job?: Job | null; /** How they sign in. Unset: super admins use Google, admins a password. */ provider?: 'password' | 'google'; authUserId: string | null; mustChangePassword: boolean }
export type ProfilePatch = Partial<Pick<Profile, 'username' | 'displayName' | 'email' | 'active' | 'mustChangePassword' | 'authUserId' | 'failedAttempts' | 'lockedUntil' | 'lastSignIn' | 'job'>>
export interface StaffSession { tokenHash: string; profileId: string; createdAt: number; expiresAt: number; lastSeen: number }
export interface Challenge { id: string; profileId: string; codeHash: string; attempts: number; expiresAt: number }
export interface InquiryView {
  id: string; refCode: string; status: InquiryStatus; checkIn: string; checkOut: string; adults: number; kids: number[]
  rooms: { roomId: string; adults: number; from?: string; to?: string }[]; total: number; request: string | null; createdAt: number; promoCode: string | null
  quote: QuoteOk
  /** what the guest picked, with extra persons and kids per room; rebuilt from the quote for older inquiries */
  selection: RoomSelection[]
  /** The guest's Messenger name, written by staff to remember who this is. Staff only. */
  messengerName: string | null
  /** The Room booking form the guest filled in, if any. Staff only. */
  contact: import('@atelevi/domain/types').Contact | null
  /** The admin who handles this inquiry (profile id). Only they and super admins can edit it. */
  bookedBy: string | null
  /** The hotel the rooms belong to. */
  hotelId: string
}
export interface InquiryEvent { from: InquiryStatus | null; to: InquiryStatus; note: string | null; at: number; by: string | null }
/** `allHotels`: list across every hotel (each row says which one). Only for browsing; changing an inquiry always happens inside its own hotel. */
/** Settings that belong to the whole agency, not to one hotel: every hotel reads and writes the same value. */
export const GLOBAL_KEYS = new Set(['role_perms', 'maintenance', 'db_usage_log', 'backup_status', 'multi_hotel', 'credit', 'credit_lock'])

export interface InquiryQuery { status?: InquiryStatus; search?: string; limit: number; before?: number; allHotels?: boolean }

export interface PriceVersionRow { version: number; at: number; by: string | null; note: string | null }
export interface AuditRow { id: number; at: number; by: string | null; action: string; target: string | null; detail: unknown }
export class RefCodeTaken extends Error {}
export class RoomAlreadyBooked extends Error {}
export class ProfileTaken extends Error { constructor(public field: 'username' | 'email') { super(field + ' taken') } }

export interface Repository {
  /** Which hotel this repository works on. Everything below that belongs to one hotel (rooms, prices, settings, inquiries) is that hotel's alone. */
  readonly hotelId: string
  /** The same storage, working on another hotel. Staff, sessions and the activity log are shared by all hotels. */
  forHotel(id: string): Repository
  /** Every hotel, active or not. Before migration 0016 only Atelevi Guest House. */
  hotels(): Promise<Hotel[]>
  /** Adds a hotel (with an empty price list) or changes one. */
  saveHotel(h: Hotel, actorId: string | null): Promise<void>
  livePrices(): Promise<{ version: number; settings: Settings }>
  rooms(): Promise<PublicRoom[]>
  closedNights(from: string, to: string): Promise<ClosedNight[]>
  /** id and name of every room (the sheet is matched against these) */
  roomNames(): Promise<{ id: string; name: string }[]>
  /** Replaces every closed night that came from the sheet, all at once. Returns how many blocks are now stored. */
  replaceSheetBlocks(blocks: { roomId: string; checkIn: string; checkOut: string }[]): Promise<number>
  /** How many different inquiries (still open, not booked yet) were sent since `sinceMs` for nights inside [from, to), per room. Counts only: never who asked. */
  interest(from: string, to: string, sinceMs: number): Promise<Record<string, number>>
  /** How many open inquiries (new, replied, positive or booked, not yet past) include this room. */
  roomInUse(id: string, today: string): Promise<number>
  /** Points every open inquiry that includes room `from` at room `to` instead (so `from` can be deleted). Returns how many inquiries moved. */
  moveOpenInquiries(from: string, to: string, today: string): Promise<number>
  /** Can the database keep a room for only some nights of a stay (migration 0011 applied)? Split stays are only switched on when it can. */
  splitReady(): Promise<boolean>
  /** Removes a room for good. Returns false when old inquiries still point at it: the row then stays, archived and hidden, so their history keeps its room. */
  deleteRoom(id: string): Promise<boolean>
  /** Stores a new room (sorted last). Prices and guest-facing details are saved separately. */
  addRoom(room: { id: string; name: string; capacity: number; maxExtra: number }): Promise<void>
  setting<T>(key: string, fallback: T): Promise<T>
  /** Several settings in one request (the every-minute jobs read many, and each request counts against the worker's limit). Missing keys are left out. */
  settingsOf(keys: string[]): Promise<Record<string, unknown>>
  inquiryByKey(idempotencyKey: string): Promise<StoredInquiry | null>
  createInquiry(input: NewInquiry): Promise<StoredInquiry>            // throws RefCodeTaken on a code clash
  setStatus(id: string, status: InquiryStatus, actorId: string, note?: string): Promise<StoredInquiry | null> // throws RoomAlreadyBooked
  audit(actorId: string | null, action: string, target: string, detail?: unknown): Promise<void>
  count(day: string, path: string): Promise<void>

  // staff accounts, sign-in codes and sessions
  profileById(id: string): Promise<Profile | null>
  profileByUsername(username: string): Promise<Profile | null>
  profileByEmail(email: string): Promise<Profile | null>
  listProfiles(): Promise<Profile[]>
  createProfile(p: NewProfile): Promise<Profile>                       // throws ProfileTaken('username' | 'email')
  updateProfile(id: string, patch: ProfilePatch): Promise<Profile | null> // throws ProfileTaken
  createChallenge(c: Challenge): Promise<void>
  challengeById(id: string): Promise<Challenge | null>
  saveChallenge(id: string, patch: Partial<Pick<Challenge, 'attempts' | 'codeHash' | 'expiresAt'>>): Promise<void>
  deleteChallenge(id: string): Promise<void>
  createSession(s: StaffSession, ip: string, userAgent: string): Promise<void>
  sessionByHash(hash: string): Promise<StaffSession | null>
  touchSession(hash: string, lastSeen: number): Promise<void>
  deleteSession(hash: string): Promise<void>
  deleteSessionsFor(profileId: string, exceptHash?: string): Promise<void>

  /** Staff change dates, rooms or guests. Returns 'booked' when the inquiry is already booked, null when it does not exist. */
  updateSelection(id: string, input: { checkIn: string; checkOut: string; rooms: RoomSelection[]; adults: number; kids: number[]; quote: QuoteOk; priceVersion: number }, actorId: string, note: string): Promise<'ok' | 'booked' | null>

  // content a super admin edits: settings, pictures and prices
  /** Size of the database and its biggest tables, or null when the usage function is not installed yet (migration 0015). */
  dbUsage(): Promise<{ bytes: number; tables: { name: string; bytes: number; rows: number }[] } | null>
  putSetting(key: string, value: unknown, actorId: string | null): Promise<void>
  putImage(img: { id: string; mime: string; data: string }, actorId: string): Promise<void>
  getImage(id: string): Promise<{ mime: string; data: string } | null>
  priceDraft(): Promise<Settings | null>
  saveDraft(settings: Settings, actorId: string): Promise<void>
  publishPrices(settings: Settings, note: string, actorId: string): Promise<number>   // returns the new live version
  priceVersions(): Promise<PriceVersionRow[]>
  priceVersion(version: number): Promise<Settings | null>
  visitsSince(fromDay: string): Promise<{ day: string; hits: number }[]>   // page loads per day, no personal data
  /** Anonymous guest activity (searched dates, rooms looked at, pages reached). */
  addActivity(rows: ActivityRow[]): Promise<void>
  activitySince(fromMs: number, limit: number): Promise<ActivityRow[]>
  /** Delete what is older than the keeping time. Returns nothing: the count does not matter. */
  pruneActivity(beforeMs: number): Promise<void>
  /** Security watch: what the site refused, counted per minute (see security.ts). */
  addSecurity(rows: SecurityEvent[]): Promise<void>
  securitySince(fromMs: number): Promise<SecurityEvent[]>
  pruneSecurity(beforeMs: number): Promise<void>
  listAudit(limit: number): Promise<AuditRow[]>

  // inquiries as staff see them
  /** Staff note: the guest's Messenger name (empty clears it). Returns false when the inquiry does not exist. */
  setMessengerName(id: string, name: string | null, actorId: string): Promise<boolean>
  /** Tags the inquiry to an admin (or removes the tag with null). */
  setBookedBy(id: string, profileId: string | null, actorId: string): Promise<boolean>
  listInquiries(q: InquiryQuery): Promise<InquiryView[]>
  inquiryView(id: string): Promise<{ inquiry: InquiryView; events: InquiryEvent[] } | null>
}

/** Old inquiries have no stored selection: rebuild it from the quote lines (kids go to the first room that was charged for kids). */
export function selectionFromQuote(rooms: { roomId: string; adults: number }[], quote: QuoteOk, kidAges: number[]): RoomSelection[] {
  const withKids = quote.lines.find((l) => l.kind === 'kid')?.roomId
  return rooms.map((r) => {
    const l = quote.lines.find((x) => x.roomId === r.roomId && x.kind === 'room')
    const extra = l?.extra ?? 0
    return { roomId: r.roomId, adults: l?.adults ?? Math.max(1, r.adults - extra), extra, kids: r.roomId === (withKids ?? rooms[0]?.roomId) ? kidAges : [] }
  })
}
