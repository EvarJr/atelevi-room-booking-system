import type { Formats } from '@atelevi/domain/formats'
import type { Catalog } from '@atelevi/domain/services'
import type { Bundle } from '@atelevi/domain/bundles'
import type { Review } from '@atelevi/domain/reviews'
// The staff screens' only way to reach the server. The session lives in an HttpOnly cookie the page cannot read;
// every change-making call carries a header that another website cannot add.
import type { InquiryStatus, QuoteOk, RoomInfo, RoomSelection, Settings } from '@atelevi/domain/types'

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: { message?: string; triesLeft?: number; open?: number }) { super(code) }
  get text() { return this.data.message ?? (this.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Something went wrong. Try again.') }
}

import type { Expense, ExpenseBook } from '@atelevi/domain/expenses'
import type { StayMark } from '@atelevi/domain/staymarks'
import type { Award, Profile, RoomRecord } from '@atelevi/domain/housegame'
import type { CleanState, CleanStatus, TurnoverRow } from '@atelevi/domain/housekeeping'
import type { StockBook } from '@atelevi/domain/stock'
import type { Capital } from '@atelevi/domain/finance'
import type { BookingRow } from '@atelevi/domain/ledger'
import type { Payment, PaymentBook, ZReading } from '@atelevi/domain/payments'
import { chosenHotel } from './hotel'
export type ExpenseBody = { date: string; scope: string; category: string; description: string; amount: number; method: string; receipt: string }
export type { Hotel } from '@atelevi/domain/hotels'
export type HotelInput = Omit<import('@atelevi/domain/hotels').Hotel, 'id'>
import type { Hotel } from '@atelevi/domain/hotels'

export interface StaffUser { id: string; name: string; username: string; email: string; role: 'admin' | 'super'; /** What this admin does (owners have none). */ job: import('@atelevi/domain/roles').Job | null; /** What they may do, area by area. */ grants: import('@atelevi/domain/roles').Grants; /** Signs in with Google (no username or password). */ google?: boolean; mustChangePassword: boolean }
export interface Person { id: string; name: string; username: string; email: string; role: 'admin' | 'super'; job: import('@atelevi/domain/roles').Job | null; google?: boolean; active: boolean; mustChangePassword: boolean; lastSignIn: number | null; locked: boolean; signIn: string }
export interface PreflightItem { id: string; level: 'ok' | 'warn' | 'block'; label: string; detail: string }
export interface InquiryRow {
  /** Which hotel this inquiry is for. */
  hotelId?: string
  id: string; refCode: string; status: InquiryStatus; checkIn: string; checkOut: string; adults: number; kids: number[]
  rooms: { roomId: string; adults: number; from?: string; to?: string }[]; selection: RoomSelection[]; total: number; request: string | null; createdAt: number; promoCode: string | null; quote: QuoteOk
  /** Written by staff to remember the guest. Never shown to guests. */
  messengerName?: string | null
  /** The admin handling this inquiry. Only they and super admins can edit it; everyone signed in can view it. */
  bookedBy?: string | null
  /** How many rooms of this inquiry still need staff to pick the real room (floor). Booked is refused until it is 0. */
  roomsToChoose?: number
  bookedByName?: string | null
  /** Whether the person looking may edit it (the server decides). */
  canEdit?: boolean
  /** may this person record money against it (their job, and not tagged to someone else) */
  canPay?: boolean
  /** The Room booking form the guest filled in on the review page, if they did. Staff only. */
  contact?: import('@atelevi/domain/types').Contact | null
}
export interface SheetWriteStatus { at: number; ok: boolean; bookings: number; written: number; present: number; removed: number; problems: { ref: string; room: string; detail: string }[]; error: string | null }
export interface CalendarStatus { at: number; ok: boolean; events: number; created: number; updated: number; removed: number; pending: number; error: string | null; tries?: number; budget?: number; mode?: 'changes' | 'full' }
export interface BackupStatus { at: number; ok: boolean; tabs: { name: string; rows: number }[]; error: string | null }
export interface SheetConfig { url: string; dateOrder: 'mdy' | 'dmy'; names: Record<string, string>; checkout: 'night' | 'leave'; textCounts: boolean; tabs: string; colors: string ; parking: string }
export interface SheetStatus { at: number; ok: boolean; rows: number; applied: number; parked?: number; detailed?: { withDetails: number; stays: number }; unmatched: string[]; bad: { line: number; reason: string }[]; error: string | null; sheetRooms?: { name: string; roomId: string | null; also?: string[] }[]; missingInSheet?: { id: string; name: string }[]; listsAllRooms?: boolean; coverage?: { from: string; to: string }[] }
export interface GridConfig { url: string; lastDay: 'leave' | 'night'; aliases: Record<string, string>; close: boolean }
export interface GridStatus { at: number; ok: boolean; days: number; stays: number; unmatched: { token: string; count: number; sample: string }[]; seen?: { token: string; count: number; roomId: string | null; roomIds?: string[]; ignored?: boolean }[]; noRoom: number; noRoomList?: { date: string; line: string }[]; coverage: { from: string; to: string }[]; error: string | null }
export interface BoardConfig { url: string }
export interface RoomCheckRow { roomId: string; room: string; system: RoomMark; record: RoomCheckRecord | null; state: CheckState; diff: Field[] }
export interface RoomCheckAlerts { total: number; days: { day: string; mismatches: { room: string; diff: Field[] }[] }[]; unchecked: { today: number; rooms: number } }
export interface RoomCheckSheetStatus { at: number; ok: boolean; days: number; error: string | null }
export interface BoardStatus { at: number; ok: boolean; stays: number; months: number; rebuilt: number; pending: number; error: string | null }
export type ConflictSource = 'site' | 'sheet' | 'grid' | 'board'
export type BoardEdit =
  | { id: string; kind: 'add'; roomId: string; from: string; to: string; text: string; at: number; by: string }
  | { id: string; kind: 'edit'; target: string; text?: string; to?: string; label: string; at: number; by: string }
  | { id: string; kind: 'remove'; target: string; label: string; at: number; by: string }
export interface ConflictSide { src: ConflictSource; label: string; from: string; to: string; id?: string; roomId?: string; moved?: boolean; options?: { id: string; name: string }[] }
export interface StayMove { id: string; src: ConflictSource; roomId: string; from: string; to: string; label: string; toRoom: string; at: number; by: string }
export interface MoveLogEntry { at: number; by: string; text: string }
export interface ConflictReport {
  at: number; sources: { site: number; sheet: number; grid: number | null }
  collisions: { roomId: string; room: string; from: string; to: string; a: ConflictSide; b: ConflictSide }[]
  differences: { kind: 'missing' | 'dates'; found: ConflictSource; other: ConflictSource; roomId: string; room: string; label: string; from: string; to: string; otherFrom?: string; otherTo?: string }[]
}
export interface PriceVersionRow { version: number; at: number; by: string | null; note: string | null }
export interface LogRow { id: number; at: number; by: string | null; action: string; target: string | null; detail: unknown }
export interface SitePayload { hotel: { name: string; tagline: string; address: string; bannerOn: boolean; bannerText: string; logo: string; heroImage: string; blocks: Record<string, boolean>; highlights: import('@atelevi/domain/highlights').Highlight[]; explore: import('@atelevi/domain/explore').Explore }; contact: { messenger: string; whatsapp: string; map: { show: boolean; lat: number; lng: number } } }
import type { ActivityReport } from '@atelevi/domain/activity'
import type { SecurityReport } from '@atelevi/domain/security'
import type { RoomCheckRecord, RoomMark, CheckState, Field } from '@atelevi/domain/roomcheck'
import type { DemandInput } from '@atelevi/domain/demand'
export interface Reports {
  days: number; perDay: { day: string; visits: number; inquiries: number; booked?: number; bookedValue?: number }[]
  totals: { visits: number; inquiries: number; conversion: number; booked: number; bookedValue: number; avgQuote: number; avgNights: number; waiting: number }
  byStatus: Record<string, number>; byRoom: { id: string; name: string; inquiries: number; booked: number }[]; byMonth: { month: string; inquiries: number }[]; note: string | null
}
export interface InquiryEvent { from: InquiryStatus | null; to: InquiryStatus; note: string | null; at: number; by: string | null }

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-atelevi': '1', ...(chosenHotel() ? { 'x-hotel': chosenHotel() } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch { throw new ApiError(0, 'network', { message: 'We could not reach the server. Check your connection and try again.' }) }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'error', data)
  return data as T
}

export const staffApi = {
  me: () => call<{ user: StaffUser }>('GET', '/api/staff/me'),
  login: (username: string, password: string, turnstileToken?: string) => call<{ challengeId?: string; emailHint?: string; user?: StaffUser }>('POST', '/api/staff/login', { username, password, turnstileToken }),
  resend: (challengeId: string) => call<{ ok: true; emailHint: string }>('POST', '/api/staff/resend', { challengeId }),
  verify: (challengeId: string, code: string) => call<{ user: StaffUser }>('POST', '/api/staff/verify', { challengeId, code }),
  google: (accessToken: string) => call<{ user: StaffUser }>('POST', '/api/staff/google', { accessToken }),
  multiHotel: () => call<{ on: boolean }>('GET', '/api/admin/multi-hotel'),
  setMultiHotel: (on: boolean) => call<{ on: boolean }>('PUT', '/api/admin/multi-hotel', { on }),
  hotels: () => call<{ hotels: Hotel[] }>('GET', '/api/admin/hotels'),
  addHotel: (b: HotelInput) => call<{ hotel: Hotel }>('POST', '/api/admin/hotels', b),
  saveHotel: (id: string, b: HotelInput) => call<{ hotel: Hotel }>('PUT', `/api/admin/hotels/${id}`, b),
  logout: () => call<{ ok: true }>('POST', '/api/staff/logout', {}),
  editMe: (patch: { displayName?: string; username?: string }) => call<{ user: StaffUser }>('PATCH', '/api/staff/me', patch),
  changePassword: (current: string, next: string) => call<{ ok: true }>('POST', '/api/staff/password', { current, next }),
  inquiries: (q: { status?: string; q?: string; before?: number; all?: boolean }) => {
    const p = new URLSearchParams(); if (q.all) p.set('all', '1'); if (q.status) p.set('status', q.status); if (q.q) p.set('q', q.q); if (q.before) p.set('before', String(q.before)); p.set('limit', '30')
    return call<{ inquiries: InquiryRow[]; next: number | null }>('GET', `/api/staff/inquiries?${p}`)
  },
  inquiry: (id: string) => call<{ inquiry: InquiryRow; events: InquiryEvent[] }>('GET', `/api/staff/inquiries/${id}`),
  setStatus: (id: string, status: InquiryStatus, note?: string, checked?: boolean) => call<{ id: string; status: InquiryStatus }>('PATCH', `/api/inquiries/${id}/status`, { status, note: note || undefined, checked: checked || undefined }),
  preflight: (id: string) => call<{ items: PreflightItem[] }>('GET', `/api/staff/inquiries/${id}/preflight`),
  assignRooms: (id: string, rooms: string[]) => call<{ inquiry: InquiryRow; events: InquiryEvent[] }>('PUT', `/api/staff/inquiries/${id}/rooms`, { rooms }),
  summary: () => call<{ counts: Record<string, number>; waiting: number; needsRoom: number; arriving: number }>('GET', '/api/staff/inquiries/summary'),
  split: () => call<{ split: { on: boolean; minNights: number }; ready: boolean }>('GET', '/api/admin/split'),
  saveSplit: (b: { on: boolean; minNights: number }) => call<{ ok: true; split: { on: boolean; minNights: number } }>('PUT', '/api/admin/split', b),
  searchListing: () => call<{ listing: Record<string, { title?: string; description?: string }>; auto: Record<string, { title: string; description: string }>; limits: { title: number; description: number }; host: string }>('GET', '/api/admin/search-listing'),
  saveSearchListing: (listing: Record<string, { title: string; description: string }>) => call<{ ok: true }>('PUT', '/api/admin/search-listing', { listing }),
  sheetWrite: () => call<{ on: boolean; status: SheetWriteStatus | null }>('GET', '/api/admin/sheet-write'),
  setSheetWrite: (on: boolean) => call<{ ok: true; on: boolean }>('PUT', '/api/admin/sheet-write', { on }),
  runSheetWrite: () => call<{ on: boolean; status: SheetWriteStatus | null }>('POST', '/api/admin/sheet-write/run'),
  calendar: () => call<{ configured: boolean; status: CalendarStatus | null }>('GET', '/api/admin/calendar'),
  runCalendar: () => call<{ configured: boolean; status: CalendarStatus | null }>('POST', '/api/admin/calendar/run'),
  backup: () => call<{ configured: boolean; status: BackupStatus | null }>('GET', '/api/admin/backup'),
  runBackup: () => call<{ configured: boolean; status: BackupStatus }>('POST', '/api/admin/backup/run'),
  setMessengerName: (id: string, name: string) => call<{ ok: true; messengerName: string | null }>('PUT', `/api/staff/inquiries/${id}/messenger-name`, { name }),
  setBookedBy: (id: string, staffId: string | null) => call<{ inquiry: InquiryRow; events: InquiryEvent[] }>('PUT', `/api/staff/inquiries/${id}/booked-by`, { staffId }),
  updateSelection: (id: string, b: { checkIn: string; checkOut: string; rooms: RoomSelection[]; note?: string }) => call<{ inquiry: InquiryRow }>('PATCH', `/api/staff/inquiries/${id}/selection`, b),
  updatePrices: (id: string, b: { lines: { index: number; amount: number }[]; note?: string }) => call<{ inquiry: InquiryRow }>('PATCH', `/api/staff/inquiries/${id}/prices`, b),
  previewQuote: (b: { checkIn: string; checkOut: string; rooms: RoomSelection[]; promoCode?: string }) => call<{ quote: QuoteOk }>('POST', '/api/quote', b),
  people: () => call<{ people: Person[] }>('GET', '/api/admin/people'),
  addAdmin: (b: { displayName: string; username: string; email: string; password: string; job?: import('@atelevi/domain/roles').Job }, kind: 'admin' | 'super' = 'admin') => call<{ person: Person }>('POST', '/api/admin/people', { kind, ...b }),
  addSuper: (b: { displayName: string; email: string }) => call<{ person: Person }>('POST', '/api/admin/people', { kind: 'super', ...b }),
  saveSite: (b: SitePayload) => call<{ ok: true }>('PUT', '/api/admin/site', b),
  services: () => call<Catalog>('GET', '/api/admin/services'),
  housekeeping: (from?: string) => call<{ today: string; turnovers: TurnoverRow[]; cleaners: string[]; rooms: { id: string; name: string; sqm: number | null }[]; game: { month: string; records: RoomRecord[]; monthRecords: RoomRecord[]; profiles: Profile[]; week: { name: string; xp: number; rooms: number }[] } }>('GET', `/api/staff/housekeeping${from ? `?from=${from}` : ''}`),
  setCleaners: (cleaners: string[]) => call<{ ok: true; cleaners: string[] }>('PUT', '/api/staff/housekeeping/cleaners', { cleaners }),
  setClean: (b: { roomId: string; date: string; cleaner?: string; status?: CleanStatus }) => call<{ ok: true; state: CleanState; canUndo: boolean; cleaners: string[]; celebration: { award: Award; level: number; leveledUp: boolean; newBadges: string[] } | null; profile: Profile | null }>('PUT', '/api/staff/housekeeping', b),
  payments: (id: string) => call<{ payments: Payment[]; methods: string[]; totalCents: number }>('GET', `/api/staff/inquiries/${id}/payments`),
  addPayment: (id: string, b: { date: string; amount: number; method: string; note: string }) => call<{ payments: Payment[]; methods: string[]; totalCents: number }>('POST', `/api/staff/inquiries/${id}/payments`, b),
  removePayment: (id: string, pid: string) => call<{ payments: Payment[]; methods: string[]; totalCents: number }>('DELETE', `/api/staff/inquiries/${id}/payments/${pid}`),
  verifyPayments: (inquiryId: string, on: boolean) => call<PaymentBook>('PUT', '/api/admin/payments/verify', { inquiryId, on }),
  allPayments: () => call<PaymentBook>('GET', '/api/admin/payments'),
  addZReading: (b: { date: string; float: number; counted: number; note: string }) => call<PaymentBook & { reading: ZReading }>('POST', '/api/admin/zreadings', b),
  stock: () => call<StockBook>('GET', '/api/staff/stock'),
  addStockItem: (b: { name: string; category: string; place: string; unit: string; qty: number; par: number }) => call<StockBook>('POST', '/api/staff/stock/items', b),
  editStockItem: (id: string, b: { name?: string; category?: string; place?: string; unit?: string; par?: number }) => call<StockBook>('PUT', `/api/staff/stock/items/${id}`, b),
  deleteStockItem: (id: string) => call<StockBook>('DELETE', `/api/staff/stock/items/${id}`),
  adjustStock: (id: string, b: { mode: 'in' | 'out' | 'set'; amount: number; note: string }) => call<StockBook>('POST', `/api/staff/stock/items/${id}/adjust`, b),
  bookings: () => call<{ rows: BookingRow[]; book: PaymentBook; rooms: { id: string; name: string }[]; cancelled: { from: string; to: string; cents: number }[]; moved: number; redated: number }>('GET', '/api/admin/bookings'),
  setBookingPrice: (key: string, amount: number | null) => call<{ ok: true }>('PUT', '/api/admin/bookings/price', { key, amount }),
  hideBooking: (key: string, hidden: boolean) => call<{ ok: true }>('PUT', '/api/admin/bookings/hide', { key, hidden }),
  addManualBooking: (b: { guest: string; roomId: string; from: string; to: string; amount: number | null; note: string }) => call<{ id: string }>('POST', '/api/admin/bookings/manual', b),
  addBookingPayment: (b: { key: string; date: string; amount: number; method: string; note: string }) => call<PaymentBook>('POST', '/api/admin/bookings/payments', b),
  removeBookingPayment: (pid: string) => call<PaymentBook>('DELETE', `/api/admin/bookings/payments/${pid}`),
  finance: () => call<{ payments: PaymentBook; expenses: ExpenseBook; capital: Capital; sales: Record<string, number> }>('GET', '/api/admin/finance'),
  setCapital: (b: { amount: number; since: string; note: string }) => call<{ capital: Capital }>('PUT', '/api/admin/capital', b),
  planner: () => call<PlannerData>('GET', '/api/staff/planner'),
  plannerStay: (b: { id: string; roomId?: string; from?: string; to?: string }) => call<PlannerDone>('POST', '/api/staff/planner/stay', b),
  plannerAdd: (b: { roomId: string; from: string; to: string; text: string; price?: number | null }) => call<PlannerDone>('POST', '/api/staff/planner/add', b),
  plannerRemove: (id: string) => call<PlannerDone>('POST', '/api/staff/planner/remove', { id }),
  plannerUndo: (editId: string) => call<PlannerDone>('POST', '/api/staff/planner/undo', { editId }),
  roomCalendar: () => call<{ today: string; months: string[]; rooms: { id: string; name: string }[]; stays: { key: string; roomId: string; from: string; to: string; who: string; text: string; pax: string; ref: string; mark: StayMark | null; markBy: string }[] }>('GET', '/api/staff/calendar'),
  markStay: (key: string, status: StayMark | null) => call<{ ok: true; mark: StayMark | null; by: string }>('PUT', '/api/staff/calendar/mark', { key, status }),
  expenses: () => call<ExpenseBook>('GET', '/api/admin/expenses'),
  addExpense: (b: ExpenseBody) => call<ExpenseBook & { item: Expense }>('POST', '/api/admin/expenses', b),
  editExpense: (id: string, b: ExpenseBody) => call<ExpenseBook & { item: Expense }>('PUT', `/api/admin/expenses/${id}`, b),
  deleteExpense: (id: string) => call<{ ok: true }>('DELETE', `/api/admin/expenses/${id}`),
  saveExpenseLists: (b: { categories: string[]; methods: string[] }) => call<{ ok: true }>('PUT', '/api/admin/expenses/lists', b),
  formats: () => call<Formats>('GET', '/api/admin/formats'),
  saveFormats: (f: Formats) => call<{ ok: true; formats: Formats }>('PUT', '/api/admin/formats', f),
  reviews: () => call<{ reviews: Review[] }>('GET', '/api/admin/reviews'),
  saveReviews: (reviews: Review[]) => call<{ ok: true }>('PUT', '/api/admin/reviews', { reviews }),
  bundles: () => call<{ bundles: Bundle[] }>('GET', '/api/admin/bundles'),
  saveBundles: (bundles: Bundle[]) => call<{ ok: true }>('PUT', '/api/admin/bundles', { bundles }),
  saveServices: (c: Catalog) => call<{ ok: true }>('PUT', '/api/admin/services', c),
  saveRooms: (rooms: RoomInfo[]) => call<{ ok: true }>('PUT', '/api/admin/rooms', { rooms }),
  uploadImage: (mime: string, data: string) => call<{ url: string }>('POST', '/api/admin/images', { mime, data }),
  addRoom: (b: { name: string; capacity: number; maxExtra: number; extraFee: number; rate: number; sheetName: string }) => call<{ id: string }>('POST', '/api/admin/rooms', b),
  setUnits: (id: string, units: string[]) => call<{ ok: true }>('PUT', `/api/admin/rooms/${id}/units`, { units }),
  duplicateRoom: (id: string, asUnit = false, sheetNames?: string[]) => call<{ id: string; room: import('@atelevi/domain/types').RoomInfo; ids: string[]; rooms: import('@atelevi/domain/types').RoomInfo[] }>('POST', `/api/admin/rooms/${id}/duplicate`, asUnit ? { asUnit: true, ...(sheetNames?.length ? { sheetNames } : {}) } : undefined),
  deleteRoom: (id: string, moveTo?: string) => call<{ ok: true; permanent?: boolean }>('DELETE', `/api/admin/rooms/${id}`, moveTo ? { moveTo } : undefined),
  closures: () => call<{ closures: Closure[] }>('GET', '/api/admin/closures'),
  saveClosures: (closures: Closure[]) => call<{ ok: true }>('PUT', '/api/admin/closures', { closures }),
  roomMeta: () => call<{ meta: Record<string, { label: string; category: string }> }>('GET', '/api/admin/room-meta'),
  saveRoomMeta: (id: string, m: { label: string; category: string; off?: boolean }) => call<{ ok: true }>('PUT', `/api/admin/room-meta/${id}`, m),
  sheet: () => call<{ config: SheetConfig; status: SheetStatus | null }>('GET', '/api/admin/sheet'),
  saveSheet: (c: SheetConfig) => call<{ ok: true }>('PUT', '/api/admin/sheet', c),
  dbUsage: () => call<DbUsage>('GET', '/api/admin/db-usage'),
  availabilityCheck: (from: string, to: string) => call<AvailabilityCheck>('GET', `/api/admin/availability-check?from=${from}&to=${to}`),
  sheetColors: () => call<{ colors: { hex: string; count: number; room: string; date: string; text: string }[] }>('POST', '/api/admin/sheet/colors', {}),
  syncSheet: () => call<{ status: SheetStatus | null }>('POST', '/api/admin/sheet/sync', {}),
  board: () => call<{ config: BoardConfig; status: BoardStatus | null; edit?: { on: boolean; key: string | null }; seen?: { at: number; date: string; cleared: boolean; ok: boolean; text: string } | null }>('GET', '/api/admin/board'),
  boardEditKey: (on: boolean) => call<{ on: boolean; key: string | null }>('POST', '/api/admin/board/edit-key', { on }),
  saveBoard: (c: BoardConfig) => call<{ ok: true }>('PUT', '/api/admin/board', c),
  syncBoard: () => call<{ status: BoardStatus | null }>('POST', '/api/admin/board/sync', {}),
  grid: () => call<{ config: GridConfig; status: GridStatus | null }>('GET', '/api/admin/grid'),
  saveGrid: (c: GridConfig) => call<{ ok: true }>('PUT', '/api/admin/grid', c),
  syncGrid: () => call<{ status: GridStatus | null; report: ConflictReport | null }>('POST', '/api/admin/grid/sync', {}),
  conflicts: () => call<{ report: ConflictReport | null }>('GET', '/api/admin/conflicts'),
  moves: () => call<{ moves: StayMove[]; edits?: BoardEdit[]; log: MoveLogEntry[] }>('GET', '/api/admin/moves'),
  undoBoardEdit: (id: string) => call<{ moves: StayMove[]; edits: BoardEdit[]; log: MoveLogEntry[] }>('POST', '/api/admin/board-edits/undo', { id }),
  moveStay: (id: string, toRoom: string) => call<{ moves: StayMove[]; log: MoveLogEntry[]; report: ConflictReport | null }>('POST', '/api/admin/moves', { id, toRoom }),
  checkConflicts: () => call<{ report: ConflictReport | null }>('POST', '/api/admin/conflicts/check', {}),
  maintenance: () => call<{ on: boolean; message?: string; returnDate?: string }>('GET', '/api/admin/maintenance'),
  setMaintenance: (b: { on: boolean; message: string; returnDate?: string }) => call<{ ok: true }>('PUT', '/api/admin/maintenance', b),
  prices: () => call<{ published: Settings; draft: Settings; versions: PriceVersionRow[] }>('GET', '/api/admin/prices'),
  saveDraft: (settings: Settings) => call<{ ok: true }>('PUT', '/api/admin/prices/draft', { settings }),
  publishPrices: (settings: Settings, note: string) => call<{ version: number }>('POST', '/api/admin/prices/publish', { settings, note }),
  restorePrices: (version: number) => call<{ version: number }>('POST', '/api/admin/prices/restore', { version }),
  credit: () => call<{ label: string; url: string }>('GET', '/api/admin/credit'),
  setCredit: (b: { password: string; label: string; url: string; newPassword?: string }) => call<{ ok: true; label: string; url: string }>('PUT', '/api/admin/credit', b),
  roomCheck: (day: string) => call<{ day: string; today: string; rows: RoomCheckRow[] }>('GET', `/api/admin/roomcheck?day=${day}`),
  saveRoomCheck: (b: { day: string; roomId: string; manual: RoomMark; note?: string }) => call<{ ok: true; row: RoomCheckRow }>('PUT', '/api/admin/roomcheck', b),
  roomCheckAlerts: () => call<RoomCheckAlerts>('GET', '/api/admin/roomcheck/alerts'),
  roomCheckSheet: () => call<{ config: { url: string }; status: RoomCheckSheetStatus | null }>('GET', '/api/admin/roomcheck/sheet'),
  saveRoomCheckSheet: (c: { url: string }) => call<{ ok: true }>('PUT', '/api/admin/roomcheck/sheet', c),
  syncRoomCheckSheet: () => call<{ status: RoomCheckSheetStatus | null }>('POST', '/api/admin/roomcheck/sheet/sync', {}),
  security: (days: number) => call<{ days: number; report: SecurityReport }>('GET', `/api/admin/security?days=${days}`),
  activity: (days: number, staff: 'exclude' | 'only' | 'all', notSent: boolean) => call<{ days: number; report: ActivityReport; rooms: Record<string, string>; capped: boolean }>('GET', `/api/admin/activity?days=${days}&staff=${staff}${notSent ? '&notsent=1' : ''}`),
  demand: () => call<{ inquiries: DemandInput[]; note: string | null }>('GET', '/api/admin/demand'),
  reports: (days: number) => call<Reports>('GET', `/api/admin/reports?days=${days}`),
  master: () => call<MasterInfo>('GET', '/api/admin/master'),
  setMaster: (on: boolean) => call<MasterInfo & { fresh: { sheet1: boolean | null; sheet2: boolean | null } | null }>('PUT', '/api/admin/master', { on }),
  roles: () => call<{ grants: Record<import('@atelevi/domain/roles').Job, import('@atelevi/domain/roles').Grants>; defaults: Record<import('@atelevi/domain/roles').Job, import('@atelevi/domain/roles').Grants> }>('GET', '/api/admin/roles'),
  saveRoles: (g: Record<import('@atelevi/domain/roles').Job, import('@atelevi/domain/roles').Grants>) => call<{ ok: true }>('PUT', '/api/admin/roles', g),
  log: (limit = 500) => call<{ log: LogRow[] }>('GET', `/api/admin/log?limit=${limit}`),
  editPerson: (id: string, patch: { job?: import('@atelevi/domain/roles').Job; displayName?: string; username?: string; email?: string; active?: boolean; newPassword?: string; unlock?: boolean }) => call<{ person: Person }>('PATCH', `/api/admin/people/${id}`, patch),
}

/** A stretch of nights the guest house is not taking bookings for. from and to are the first and last night that is closed. */
export interface Closure { id: string; from: string; to: string; note: string; on: boolean }

/** Who decides what is booked: the two sheets (off) or the site's own copy (on). */
export interface MasterInfo {
  master: { on: boolean; since: number | null; by: string | null }
  board: { connected: boolean; editing: boolean }
  sheet1: { connected: boolean; lastRead: number | null; healthy: boolean; stays: number }
  sheet2: { connected: boolean; lastRead: number | null; healthy: boolean; stays: number }
}

export interface PlanStay { id: string; roomId: string; was?: string; from: string; to: string; who: string; text: string; pax: number | null; src: 'site' | 'sheet' | 'grid' | 'board'; also: string[]; ref: string; inquiryId: string | null; datesLocked: boolean; finished: boolean; readOnly: boolean }
export interface PlannerData { today: string; /** the earliest day a change can touch */ editFrom: string; floor: string; rooms: { id: string; name: string; category: string | null; fits: number | null }[]; stays: PlanStay[] }
export interface PlannerDone { ok: true; text: string; id: string | null; before: { roomId: string; from: string; to: string } | null; editId: string | null; restore: { roomId: string; from: string; to: string; text: string } | null }

/** How full the free database is. */
export interface DbUsage { available: boolean; usedBytes: number; limitBytes: number; percent: number; level: 'ok' | 'warn' | 'bad'; tables: { name: string; bytes: number; rows: number }[]; perDayBytes: number | null; daysLeft: number | null; history: { day: string; bytes: number }[] }

/** Why each room is free or taken for some dates, as guests are told. */
export interface AvailabilityCheck {
  from: string; to: string
  health: { level: 'ok' | 'warn' | 'bad'; text: string }[]
  rooms: { roomId: string; name: string; verdict: 'free' | 'partly' | 'taken'; takenNights: string[]; sheetStays: { checkIn: string; checkOut: string; note: string }[]; database: { checkIn: string; checkOut: string }[]; boardFreed: { from: string; to: string }[]; boardTaken: { from: string; to: string }[]; closedByDates: boolean; turnedOff: boolean }[]
}
