import { createStore } from './lib/store'
import { BRAND_NAME } from '@atelevi/domain/brand'
import { t } from './i18n'
import { seedAdmins, seedAudit, seedBooked, seedInquiries, seedRooms, seedSettings, seedVersions } from './data/seed'
import { addDays, nightsBetween, todayIso, toDay } from '@atelevi/domain/dates'
import { guestsOf, readSplit, splitProblem, SPLIT_DEFAULT, type SplitSettings } from '@atelevi/domain/split'
import { AvailabilityService, overlaps, splitKids } from '@atelevi/domain/availability'
import { PricingService } from '@atelevi/domain/pricing'
import { serviceOnlyQuote } from '@atelevi/domain/servicerequest'
import { readReach, hasReach, REACH_DEFAULT, type ReachSettings } from '@atelevi/domain/reach'
import { postInquiry, getServices, getBooking, getFormats } from './lib/api'
import { DEFAULT_FORMATS, type Formats } from '@atelevi/domain/formats'
import { DEFAULT_HIGHLIGHTS, type Highlight } from '@atelevi/domain/highlights'
import { DEFAULT_EXPLORE, type Explore } from '@atelevi/domain/explore'
import { applyBundle, BundleOffering, nightsOf as stayNights, percentOf, type Bundle, type BundleCheck } from '@atelevi/domain/bundles'
import { DEFAULT_CATALOG, emptyCatalog, guestCatalog, priceExtras, type Catalog, type ExtraPick, type ExtrasQuote } from '@atelevi/domain/services'
import type { Admin, AuditEntry, BookedMap, Inquiry, InquiryStatus, PriceVersion, Quote, QuoteOk, RoomInfo, RoomSelection, Settings } from '@atelevi/domain/types'

/** Live = real server data. Set VITE_DEMO=1 at build time for the clickable sample version. */
export const LIVE = import.meta.env.VITE_DEMO !== '1'
const PAGE = (import.meta.env.VITE_MESSENGER_PAGE as string | undefined) || 'YOUR.FACEBOOK.PAGE'
const WHATSAPP = ((import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined) || '').replace(/\D/g, '')

export interface Hotel { name: string; tagline: string; messengerPage: string; whatsapp: string; bannerOn: boolean; bannerText: string; logo: string; heroImage: string; highlights: Highlight[]; explore: Explore; address: string; map: MapPin; blocks: Record<string, boolean> }
export interface MapPin { show: boolean; lat: number; lng: number }
export interface Session { role: 'admin' | 'super'; name: string; username: string }
export interface AppState {
  hotel: Hotel
  rooms: RoomInfo[]
  published: Settings
  draft: Settings
  versions: PriceVersion[]
  sheetBooked: BookedMap
  inquiries: Inquiry[]
  admins: Admin[]
  audit: AuditEntry[]
  maintenance: { on: boolean; message: string; eta: string }
  session: Session | null
  counters: { visits: number; sent: number }
  lastSync: number
  readNotes: string[]
}

/** The hotel name from the guest's last visit, so the loading screen shows the same name as the site. */
export const NAME_KEY = 'atelevi.hotelName'
const savedName = () => { try { return (localStorage.getItem(NAME_KEY) ?? '').slice(0, 80) || null } catch { return null } }

const fresh = (): AppState => {
  const s = seedSettings()
  return {
    hotel: { name: LIVE ? savedName() ?? BRAND_NAME : 'Boracay Rooms', tagline: 'Every Atelevi offer in one place: rooms, tours and transfers. See the real price, then chat with us to book.', messengerPage: LIVE ? PAGE : 'YOUR.FACEBOOK.PAGE', whatsapp: LIVE ? WHATSAPP : '', bannerOn: !LIVE, logo: '/assets/atelevi-logo.png', heroImage: '', highlights: DEFAULT_HIGHLIGHTS.map((x) => ({ ...x })), explore: structuredClone(DEFAULT_EXPLORE), bannerText: 'Save 10% on stays from November to March', address: 'Station 2, Boracay Island, Malay, Aklan', map: { show: !LIVE, lat: 11.9615, lng: 121.9243 }, blocks: { story: true, amenities: true, location: true, dining: true, activities: true, tips: true, rules: true } },
    rooms: seedRooms(),
    published: s,
    draft: JSON.parse(JSON.stringify(s)),
    versions: seedVersions(s),
    sheetBooked: seedBooked(),
    inquiries: seedInquiries(s),
    admins: seedAdmins(),
    audit: seedAudit(),
    maintenance: { on: false, message: 'We are making improvements. Please check back soon, or message us on Messenger.', eta: '' },
    session: null,
    counters: { visits: 1284, sent: 86 },
    lastSync: Date.now() - 9 * 60000,
    readNotes: [],
  }
}

export const app = createStore<AppState>(fresh(), LIVE ? undefined : { key: 'atelevi-demo-v1' })
export const resetDemo = () => { app.set(fresh()); search.set(freshSearch()) }

// ---------- guest search / selection (kept for the browser session) ----------
export interface Search {
  checkIn: string; checkOut: string; adults: number; kids: number[]; promo: string
  /** How many rooms the guest wants (at least what the party needs, at most one per adult). */
  rooms: number
  /** When the guest asked for fewer rooms than the group needs and we raised it: how many they asked for (so a red note can say so). 0 = nothing was raised. */
  raisedFrom?: number
  selected: string[]; split: Record<string, { adults: number; extra: number }>
  /** Room by room booking: the pieces the guest has chosen so far (each room for its own nights, one slot per requested room). Empty = the normal booking. */
  chain: RoomSelection[]
  note: string; firstName: string; /** the optional Room booking form */ contactName: string; contactPhone: string; contactEmail: string; /** the guest's Messenger name */ contactMessenger: string; lastCode: string | null
  /** The extra services the guest added on the review page (ids and their own answers; prices come from the catalog). */
  extras: ExtraPick[]
  /** The package the guest chose on the Packages page (an id; the package itself comes from the catalog). Empty = none. */
  bundleId: string
  /** What the guest chose in the package: the choice's id, then "serviceId/optionId". */
  bundleChoices: Record<string, string>
  /** True while the guest is asking for services (or a services-only package) with no room: the dates are the days the services are for. */
  noRoom: boolean
  /** A service to open straight away on the request page (its choices), set by "Request this" on a service card. Cleared once opened. */
  openService: string
  /** One key per inquiry, so a double tap or a retry never creates two. */
  idem: string | null
  /** Search tips: has the guest looked at the guests box, and have they turned the tips off? */
  guestsSeen: boolean; tipsOff: boolean
  /** The inquiry the server accepted, kept for the "send it in Messenger" page. */
  sent: Inquiry | null
}
// Live starts with no dates and 2 adults, so the page can guide the guest. The demo keeps its fixed sample stay.
const freshSearch = (): Search => ({
  checkIn: LIVE ? '' : '2026-12-18', checkOut: LIVE ? '' : '2026-12-21',
  adults: LIVE ? 2 : 3, kids: LIVE ? [] : [8], promo: '', rooms: 1, selected: [], split: {}, chain: [],
  note: '', firstName: '', contactName: '', contactPhone: '', contactEmail: '', contactMessenger: '', lastCode: null, extras: [], bundleId: '', bundleChoices: {}, noRoom: false, openService: '', idem: null, sent: null, guestsSeen: !LIVE, tipsOff: false,
})
export const search = createStore<Search>(freshSearch(), {
  key: 'atelevi-search-v1', storage: 'session',
  revive: (saved, base) => (!saved.checkIn || saved.checkIn < todayIso() ? { ...base, tipsOff: saved.tipsOff ?? false } : { ...base, ...saved }),
})
/** Changing the stay or the guests drops a half-built room by room choice, since it no longer fits. */
/** The fewest rooms that can hold the adults (the biggest room takes its places plus its extra persons). 1 until the rooms have loaded. */
export function minRooms(st: AppState, adults: number): number {
  const sizes = visibleRooms(st).map((r) => { const p = st.published.rooms.find((x) => x.id === r.id); return p ? p.capacity + p.maxExtra : 0 })
  const big = Math.max(0, ...sizes)
  return big > 0 ? Math.max(1, Math.ceil(adults / big)) : 1
}
export const clampRooms = (st: AppState, adults: number, rooms: number) => Math.min(Math.max(1, adults), Math.max(minRooms(st, adults), Math.floor(rooms) || 1))
/** How many rooms the guest asked for when that is fewer than the group needs (0 when it is enough). Changing only the guests keeps the number they first asked for, so adding adults one by one does not hide the note. */
export function raisedAfter(prev: number, p: { adults?: number; rooms?: number }, next: { adults: number; rooms: number }, st: AppState = app.get()): number {
  const asked = Math.floor(next.rooms) || 1
  if ('rooms' in p) return clampRooms(st, next.adults, next.rooms) > asked ? asked : 0
  if ('adults' in p) { const base = prev > 0 ? prev : asked; return minRooms(st, next.adults) > base ? base : 0 }
  return prev > 0 && minRooms(st, next.adults) > prev ? prev : 0
}
export const patchSearch = (p: Partial<Search>) => search.set((s) => {
  const next = { ...s, ...p, ...(!('chain' in p) && (['checkIn', 'checkOut', 'adults', 'kids', 'rooms'] as const).some((k) => k in p) ? { chain: [] } : {}) }
  const rooms = clampRooms(app.get(), next.adults, next.rooms)
  return { ...next, rooms, raisedFrom: 'raisedFrom' in p ? (p.raisedFrom ?? 0) : raisedAfter(s.raisedFrom ?? 0, p, next) }
})

// ---------- derived ----------
const idsOf = (rooms: { id: string }[]) => rooms.map((r) => r.id)

/** What the staff sheet shows as booked, plus every inquiry staff marked Booked (the sheet sync mirrors it back). */
export function bookedMap(st: AppState): BookedMap {
  const out: BookedMap = {}
  for (const [id, list] of Object.entries(st.sheetBooked)) out[id] = list.map((r) => [...r] as [number, number])
  for (const q of st.inquiries) {
    if (q.status !== 'Booked') continue
    for (const r of q.rooms) (out[r.roomId] ||= []).push([toDay(q.checkIn), toDay(q.checkOut)])
  }
  return out
}
export const availability = (st: AppState) => new AvailabilityService(st.published.rooms, bookedMap(st))
export const pricing = (st: AppState) => new PricingService(st.published)
export const visibleRooms = (st: AppState) => st.rooms.filter((r) => r.visible && st.published.rooms.some((p) => p.id === r.id)) // identical units have no price entry of their own and never show on their own

/** Price entry of a room: an identical room is priced as the listing it belongs to. */
export const leadRoom = (st: AppState, id: string) => st.published.rooms.find((r) => r.id === id) ?? st.published.rooms.find((r) => r.units?.includes(id))
/** Name guests see for a real room: identical rooms show as the listing. */
export const guestRoomName = (st: AppState, id: string) => st.rooms.find((r) => r.id === leadRoom(st, id)?.id)?.name ?? st.rooms.find((r) => r.id === id)?.name ?? id
/** Rooms of one card (the room and its identical rooms) that are free for the guest's dates, and how many of them are picked. */
export function sameRoom(st: AppState, s: Pick<Search, 'checkIn' | 'checkOut' | 'selected'>, roomId: string) {
  const av = availability(st), lead = av.leadOf(roomId)
  const free = s.checkIn && s.checkOut ? av.freeUnits(lead, toDay(s.checkIn), toDay(s.checkOut)) : []
  const picked = s.selected.filter((id) => av.leadOf(id) === lead)
  return { lead, free: free.length, picked }
}
/** Add one more of the same room, or remove one. */
export function changeSameRoom(roomId: string, delta: 1 | -1) {
  const st = app.get(), s = search.get(), av = availability(st), lead = av.leadOf(roomId)
  const picked = s.selected.filter((id) => av.leadOf(id) === lead)
  let selected = s.selected
  if (delta === 1) {
    const next = av.freeUnits(lead, toDay(s.checkIn), toDay(s.checkOut)).find((id) => !picked.includes(id)); if (!next) return
    selected = [...s.selected, next]
  } else {
    const drop = picked[picked.length - 1]; if (!drop || picked.length < 2) return
    selected = s.selected.filter((id) => id !== drop)
  }
  patchSearch({ selected, split: suggestSplit(st, s.adults, selected) })
}

/** Split chosen rooms into per-room guests. Kids stay with the room that has the most adults, and move on to the next
 *  room when a room's kid limit is reached. */
export function buildSelection(st: AppState, s: Search): RoomSelection[] {
  if (s.chain.length) return s.chain
  const sel = s.selected.filter((id) => s.split[id])
  const order = sel.slice().sort((a, b) => s.split[b].adults - s.split[a].adults)
  const shared = splitKids(s.kids, order.map((id) => ({ id, maxKids: leadRoom(st, id)?.maxKids })))
  // when the rooms cannot take every kid, keep them all with the first room so the price check says why
  return sel.map((id) => ({ roomId: id, adults: s.split[id].adults, extra: s.split[id].extra, kids: shared ? shared[id] : id === order[0] ? s.kids : [] }))
}

export type Check = { ok: true; quote: QuoteOk; selection: RoomSelection[] } | { ok: false; reason: string; quote?: Quote }
export function checkSelection(st: AppState, s: Search): Check {
  const selection = buildSelection(st, s)
  if (selection.length === 0) return { ok: false, reason: 'no-rooms' }
  const g = guestsOf(selection)
  if (g.adults + g.extra !== s.adults) return { ok: false, reason: 'guest-mismatch' }
  const av = availability(st)
  if (s.chain.length) {
    if (!booking.get().on || splitProblem(selection, s.checkIn, s.checkOut, booking.get().minNights)) return { ok: false, reason: 'split-invalid' }
    if (!av.placeRanges(selection.map((r) => ({ roomId: r.roomId, from: toDay(r.from!), to: toDay(r.to!) })))) return { ok: false, reason: 'room-unavailable' }
  } else if (!av.placeAll(selection.map((r) => r.roomId), toDay(s.checkIn), toDay(s.checkOut))) return { ok: false, reason: 'room-unavailable' }
  const quote = pricing(st).quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: selection, promoCode: s.promo || undefined })
  if (!quote.ok) return { ok: false, reason: quote.reason, quote }
  return { ok: true, quote, selection }
}

/** What happens when a guest taps "Book room" on one room, given the dates and guests they have set so far. */
/** A request with no room: nothing to price for a stay, so the whole price is the services and the package. */
export function checkRequest(st: AppState, s: Search): Check {
  if (!s.checkIn || s.checkOut <= s.checkIn) return { ok: false, reason: 'dates' }
  return { ok: true, quote: serviceOnlyQuote(st.published.version), selection: [] }
}
/** The booking check for what the guest is doing: a stay with rooms, or a request for services only. */
export const checkBooking = (st: AppState, s: Search): Check => (s.noRoom ? checkRequest(st, s) : checkSelection(st, s))

export type RoomPlan =
  | { kind: 'need-info'; needDates: boolean; needGuests: boolean }
  | { kind: 'unavailable'; free: [number, number][] }
  | { kind: 'min-stay'; nights: number }
  | { kind: 'fits'; quote: QuoteOk; here: number }
  | { kind: 'needs-more'; here: number; options: { id: string; name: string; sleeps: number }[] }
export function planRoom(st: AppState, s: Search, roomId: string): RoomPlan {
  const needDates = !s.checkIn || !s.checkOut, needGuests = !s.guestsSeen
  if (needDates || needGuests) return { kind: 'need-info', needDates, needGuests }
  const av = availability(st), room = st.published.rooms.find((r) => r.id === roomId)!
  const status = av.roomStatus(roomId, toDay(s.checkIn), toDay(s.checkOut))
  if (status.status !== 'available') return { kind: 'unavailable', free: status.status === 'partial' ? status.free : [] }
  const maxHere = room.capacity + room.maxExtra, here = Math.min(s.adults, maxHere)
  const quote = pricing(st).quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: [{ roomId, adults: Math.min(here, room.capacity), extra: Math.max(0, here - room.capacity), kids: s.adults <= maxHere && s.kids.length <= (room.maxKids ?? Infinity) ? s.kids : [] }], promoCode: s.promo || undefined })
  if (!quote.ok) return quote.reason === 'min-stay' ? { kind: 'min-stay', nights: Number(quote.detail) } : { kind: 'unavailable', free: [] }
  if (s.adults <= maxHere && s.kids.length <= (room.maxKids ?? Infinity)) return { kind: 'fits', quote, here }
  const options = visibleRooms(st).filter((r) => r.id !== roomId && av.roomStatus(r.id, toDay(s.checkIn), toDay(s.checkOut)).status === 'available')
    .map((r) => { const x = st.published.rooms.find((p) => p.id === r.id)!; return { id: r.id, name: r.name, sleeps: x.capacity + x.maxExtra } })
  return { kind: 'needs-more', here, options }
}
/** Select these rooms for the current search and split the guests between them. */
export const chooseRooms = (ids: string[]) => patchSearch({ selected: ids, split: suggestSplit(app.get(), search.get().adults, ids) })

export const toggleRoom = (roomId: string) => {
  const st = app.get(), s = search.get()
  const lead = availability(st).leadOf(roomId), av = availability(st)
  const on = s.selected.some((x) => av.leadOf(x) === lead)
  // one choice only: picking a room replaces what was picked (a bigger group picks one of the listed pairings instead)
  const selected = on ? s.selected.filter((x) => av.leadOf(x) !== lead) : [roomId]
  patchSearch({ selected, split: suggestSplit(st, s.adults, selected) })
}
/** Remove exactly this picked room (one of several identical rooms keeps the others). */
export const removeRoom = (id: string) => { const st = app.get(), s = search.get(); const selected = s.selected.filter((x) => x !== id); patchSearch({ selected, split: suggestSplit(st, s.adults, selected) }) }
export function suggestSplit(st: AppState, adults: number, selected: string[]): Search['split'] {
  const r = availability(st).suggestPlacement(adults, selected)
  if (r.ok) return Object.fromEntries(r.split.map((x) => [x.roomId, { adults: x.adults, extra: x.extra }]))
  // not enough room: fill as far as possible so the guest can see what is missing
  let left = adults
  const out: Search['split'] = {}
  for (const id of selected) { const room = leadRoom(st, id)!; const a = Math.max(1, Math.min(room.capacity, left)); out[id] = { adults: a, extra: 0 }; left -= a }
  for (const id of selected) { const room = leadRoom(st, id)!; const e = Math.max(0, Math.min(room.maxExtra, left)); out[id].extra = e; left -= e }
  return out
}

export const nightsOf = (s: Pick<Search, 'checkIn' | 'checkOut'>) => nightsBetween(s.checkIn, s.checkOut)

// ---------- audit ----------
const nextAuditId = (st: AppState) => Math.max(0, ...st.audit.map((a) => a.id)) + 1
const actorOf = (st: AppState) => ({ actor: st.session?.username ?? 'guest', role: st.session ? (st.session.role === 'super' ? 'Super admin' : 'Admin') : 'Guest' })
export function log(action: string, target: string, before?: string, after?: string) {
  app.set((st) => ({ ...st, audit: [{ id: nextAuditId(st), at: Date.now(), ...actorOf(st), action, target, before, after }, ...st.audit] }))
}

// ---------- session ----------
export function signIn(role: 'admin' | 'super', username: string) {
  const st = app.get()
  const person = st.admins.find((a) => a.username === username.trim().toLowerCase() && a.active)
  const name = person?.name ?? (role === 'super' ? 'Mara Santos' : 'Joy Dela Cruz')
  app.set((s) => ({ ...s, session: { role, name, username: person?.username ?? (role === 'super' ? 'mara' : 'joy') } }))
  log('Sign in', role === 'super' ? 'Super admin site' : 'Admin site')
}
export const signOut = () => { log('Sign out', 'Dashboard'); app.set((s) => ({ ...s, session: null })) }

// ---------- inquiries ----------
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function newCode(st: AppState): string {
  for (;;) {
    const c = 'BQ-' + Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
    if (!st.inquiries.some((q) => q.code === c)) return c
  }
}

// ---------- extra services (transfers, activities) ----------
/** What guests can add. Live: loaded from the server, hidden services never arrive. The demo shows the sample catalog. */
export const services = createStore<Catalog>(LIVE ? emptyCatalog() : guestCatalog({ services: DEFAULT_CATALOG.services.map((s) => ({ ...s, visible: true })) }))
/** The wording of the quotation and the forms, set by a super admin. The sample wording until the server's arrives. */
export const formats = createStore<Formats>(DEFAULT_FORMATS)
export const paxOf = (sel: RoomSelection[]) => { const g = guestsOf(sel); return g.adults + g.extra + g.kids.length }

// ---------- room by room booking (split stays) ----------
/** Whether guests may move between rooms during one stay, and the shortest stay in one room. Off until a super admin turns it on. */
export const booking = createStore<SplitSettings>(SPLIT_DEFAULT)
export async function loadBooking() {
  if (!LIVE) return
  try { const r = await getBooking(); booking.set(readSplit(r.split)); reach.set(readReach(r.reach)) } catch { /* stays off */ }
}
/** The package the guest chose, if it is still on offer. */
export const bundleOf = (s: Pick<Search, 'bundleId'>, cat: Catalog = services.get()): Bundle | undefined => (s.bundleId ? (cat.bundles ?? []).find((b) => b.id === s.bundleId) : undefined)
type Stay = Pick<Search, 'checkIn' | 'checkOut' | 'extras' | 'bundleId' | 'adults' | 'kids'> & { noRoom?: boolean; bundleChoices?: Record<string, string> }
/** Who the services are for: the guests in the rooms, or the party of a request with no room. */
export const partyOf = (s: Stay, sel: RoomSelection[]) => s.noRoom ? { adults: s.adults, extra: 0, kids: s.kids } : guestsOf(sel)
export const partyPax = (s: Stay, sel: RoomSelection[]) => { const g = partyOf(s, sel); return g.adults + g.extra + g.kids.length }
/** The services on the booking: the guest's own picks, plus what the chosen package adds. The guest's own answer wins when both name the same one. */
export function picksOf(s: Stay, sel: RoomSelection[], cat: Catalog = services.get()): ExtraPick[] {
  const b = bundleOf(s, cat); if (!b) return s.extras
  const own = new Set(s.extras.map((p) => `${p.serviceId}/${p.optionId}`))
  const added = new BundleOffering(b).picks({ ...bundleCheck(s, sel, cat), lines: [] }).filter((p) => !own.has(`${p.serviceId}/${p.optionId}`))
  return [...added, ...s.extras]
}
const bundleCheck = (s: Stay, sel: RoomSelection[], cat: Catalog, room = { total: 0, discount: 0 }): BundleCheck => {
  const g = partyOf(s, sel)
  return { checkIn: s.checkIn, checkOut: s.checkOut, nights: s.noRoom ? 0 : stayNights(s.checkIn, s.checkOut), rooms: s.noRoom ? [] : sel, roomTotal: room.total, promoDiscount: room.discount, lines: [], choices: s.bundleChoices, adults: g.adults + g.extra, kidAges: g.kids, pax: partyPax(s, sel), catalog: cat, lead: (id) => leadRoom(app.get(), id)?.id ?? id }
}
/** The guest's extras and package, priced with the same code the server uses. A pick that no longer fits (the dates changed, a service was hidden) is left out.
 *  `room` is the room price (after any promo), which a package needs to work out its saving. `missing` says why the chosen package does not fit yet. */
export function packageView(s: Stay, sel: RoomSelection[], cat: Catalog = services.get(), room?: { total: number; discount: number }): { extras?: ExtrasQuote; bundle?: Bundle; saving: number; full: number; /** the saving, and the full package saving, as whole percent of the package's normal price */ percent: number; fullPercent: number; missing: string[] } {
  const bundle = bundleOf(s, cat), picks = picksOf(s, sel, cat)
  let extras: ExtrasQuote | undefined
  if (picks.length) {
    const ctx = { pax: partyPax(s, sel), checkIn: s.checkIn, checkOut: s.checkOut }
    const seen = new Set<string>(), fit = picks.filter((p) => { const k = `${p.serviceId}/${p.optionId}/${p.date ?? ''}`; if (seen.has(k) || !priceExtras(cat, [p], ctx).ok) return false; seen.add(k); return true })
    const r = priceExtras(cat, fit, ctx)
    extras = r.ok && r.extras.lines.length ? r.extras : undefined
  }
  if (!bundle) return { extras, saving: 0, full: 0, percent: 0, fullPercent: 0, missing: [] }
  const r = applyBundle(cat.bundles ?? [], bundle.id, { ...bundleCheck(s, sel, cat, room), lines: extras?.lines ?? [] }, extras)
  if (!r.ok) return { extras, bundle, saving: 0, full: 0, percent: 0, fullPercent: 0, missing: 'missing' in r ? r.missing : ['This package is no longer offered'] }
  return { extras: r.extras.lines.length || r.extras.adjustments?.length ? r.extras : undefined, bundle, saving: r.discount, full: r.full, percent: r.percent, fullPercent: percentOf(r.full, r.worth), missing: [] }
}
/** A package, said per person: what the adults pay each, and what each child adds (often nothing). The lines add up to the total, so nothing is hidden in the rounding. */
export interface PackageShare { adults: { count: number; amount: number; each: number }; kids: { age: number; amount: number }[]; total: number }
export function packageShare(s: Stay & { promo?: string }, sel: RoomSelection[], st: AppState = app.get()): PackageShare | null {
  const bundle = bundleOf(s); if (!bundle) return null
  // a request with no room is priced from the party the guest typed; a stay from the rooms picked
  type Party = { rooms: RoomSelection[]; kids: number[] }
  const party: Party = { rooms: sel, kids: s.kids }
  /** what the whole booking costs for a party: the rooms, the services and the package saving */
  const cost = (p: Party): number | null => {
    if (s.noRoom) { const v = packageView({ ...s, bundleId: bundle.id, kids: p.kids }, [], services.get(), { total: 0, discount: 0 }); return v.missing.length ? null : v.extras?.total ?? 0 }
    const q = pricing(st).quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: p.rooms, promoCode: s.promo || undefined }); if (!q.ok) return null
    // the services are priced for the same party as the rooms (children not in this party are not counted)
    const v = packageView({ ...s, bundleId: bundle.id, kids: p.kids }, p.rooms, services.get(), { total: q.total, discount: q.discount })
    return v.missing.length ? null : q.total + (v.extras?.total ?? 0)
  }
  const bare: Party = { rooms: sel.map((r) => ({ ...r, kids: [] })), kids: [] }
  const total = cost(party), base = cost(bare); if (total == null || base == null) return null
  // every child, and where they are: in a room, or in the request's party
  const kids = s.noRoom ? s.kids.map((age, j) => ({ age, i: -1, j })) : sel.flatMap((r, i) => (r.kids ?? []).map((age, j) => ({ age, i, j })))
  const adds = kids.map((k) => { const only = cost(s.noRoom ? { rooms: [], kids: [s.kids[k.j]] } : { rooms: sel.map((r, i) => ({ ...r, kids: i === k.i ? [r.kids![k.j]] : [] })), kids: [k.age] }); return Math.max(0, (only ?? base) - base) })
  const kidsTotal = total - base, first = adds.findIndex((a) => a > 0), left = kidsTotal - adds.reduce((n, a) => n + a, 0)
  if (left !== 0 && first >= 0) adds[first] += left // keep the lines adding up to the total
  const adultsAmount = total - adds.reduce((n, a) => n + a, 0), g = s.noRoom ? { adults: s.adults, extra: 0 } : guestsOf(sel), count = g.adults + g.extra
  return { adults: { count, amount: adultsAmount, each: count ? Math.round(adultsAmount / count) : 0 }, kids: kids.map((k, n) => ({ age: k.age, amount: adds[n] })), total }
}
/** The per-person split of the chosen package, as the server keeps it with the inquiry. */
function shareToSend(s: Search, sel: RoomSelection[]) { const p = packageShare(s, sel); return p ? { adults: p.adults, kids: p.kids } : undefined }
/** The services the chosen package covers ("serviceId/optionId"), so the page can say "included" instead of showing their prices. */
export function packageIncluded(s: Stay, sel: RoomSelection[], cat: Catalog = services.get()): Set<string> {
  const b = bundleOf(s, cat); if (!b) return new Set()
  return new Set(new BundleOffering(b).picks({ ...bundleCheck(s, sel, cat), lines: [] }).map((p) => `${p.serviceId}/${p.optionId}`))
}
export const extrasOf = (s: Stay, sel: RoomSelection[], cat: Catalog = services.get(), room?: { total: number; discount: number }): ExtrasQuote | undefined => packageView(s, sel, cat, room).extras
/** What the guest pays in all: rooms plus extra services. */
export const grandTotal = (q: { total: number; extras?: ExtrasQuote }) => q.total + (q.extras?.total ?? 0)

export type SendResult =
  | { ok: true; inquiry: Inquiry }
  | { ok: false; reason: 'price-changed' | 'extras-changed' | 'room-unavailable' | 'invalid' | 'bot-check' | 'slow-down' | 'maintenance' | 'network'; quote?: QuoteOk; shown?: number }
export interface SendExtras { turnstileToken?: string; website?: string }

/** The picks that still fit, which is what is sent to the server. */
const usablePicks = (s: Search, sel: RoomSelection[]): ExtraPick[] => { const ex = extrasOf(s, sel), all = picksOf(s, sel); return ex ? ex.lines.map((l) => all.find((p) => p.serviceId === l.serviceId && p.optionId === l.optionId && (p.date ?? undefined) === l.date)!).filter(Boolean) : [] }
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))

/** Demo only: the "server" side of Send, using the sample settings in the browser. */
function sendDemo(shownTotal: number): SendResult {
  const st = app.get(), s = search.get()
  const c = checkBooking(st, s)
  if (!c.ok) return { ok: false, reason: c.reason === 'room-unavailable' ? 'room-unavailable' : 'invalid' }
  const ex = extrasOf(s, c.selection, undefined, { total: c.quote.total, discount: c.quote.discount }), quote: QuoteOk = ex ? { ...c.quote, extras: ex } : c.quote
  if (grandTotal(quote) !== shownTotal) return { ok: false, reason: 'price-changed', quote, shown: shownTotal }
  const code = newCode(st)
  const inquiry = makeInquiry(code, s, quote, c.selection)
  app.set((x) => ({ ...x, inquiries: [inquiry, ...x.inquiries], counters: { ...x.counters, sent: x.counters.sent + 1 } }))
  patchSearch({ lastCode: code, sent: inquiry, extras: [], bundleId: '', bundleChoices: {}, noRoom: false, contactName: '', contactPhone: '', contactEmail: '', contactMessenger: '' })
  return { ok: true, inquiry }
}

/** The optional booking form, or nothing when the guest left it empty. */
type ContactFields = Pick<Search, 'contactName' | 'contactPhone' | 'contactEmail' | 'contactMessenger'>
export function contactOf(s: ContactFields) {
  const messenger = (s.contactMessenger ?? '').replace(/\s+/g, ' ').trim()
  const c = { name: s.contactName.replace(/\s+/g, ' ').trim(), phone: s.contactPhone.trim(), email: s.contactEmail.trim().toLowerCase(), ...(messenger ? { messenger } : {}) }
  return c.name || c.phone || c.email || messenger ? c : undefined
}
/** Whether guests must leave a number or a Messenger name (the server decides; this is only what the page asks for). */
export const reach = createStore<ReachSettings>(REACH_DEFAULT)
/** Set once the guest has pressed Send without one, so the page can point at the missing field. */
export const reachTried = createStore(false)
/** What is wrong with the booking form, if anything. The same rules the server uses. */
export function contactProblem(s: ContactFields): { phone?: string; email?: string; reach?: string } {
  const out: { phone?: string; email?: string; reach?: string } = {}
  if (reach.get().required && !hasReach({ phone: s.contactPhone, messenger: s.contactMessenger })) out.reach = t('Add a mobile number or your Messenger name so we can reach you.')
  const phone = s.contactPhone.trim(), mail = s.contactEmail.trim()
  if (phone && !/^[0-9+()\-.\s]{5,30}$/.test(phone)) out.phone = t('Use numbers only, like 0917 123 4567.')
  if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) out.email = t('Check the email address.')
  return out
}

function makeInquiry(code: string, s: Search, quote: QuoteOk, selection: RoomSelection[]): Inquiry {
  const now = Date.now()
  return {
    code, createdAt: now, checkIn: s.checkIn, checkOut: s.checkOut, rooms: selection, adults: s.adults, kids: s.kids,
    promoCode: s.promo || undefined, quote, priceVersion: quote.settingsVersion, status: 'New',
    request: s.note.trim(), firstName: (s.contactName.trim().split(' ')[0] ?? '').slice(0, 40) || s.firstName.trim(), contact: contactOf(s), internalNote: '', history: [{ at: now, by: 'Guest', text: 'Inquiry sent from the booking page' }],
  }
}

/** Send: the server re-checks availability and the price with the rates that are live right now. */
export async function sendInquiry(shownTotal: number, extras: SendExtras = {}): Promise<SendResult> {
  if (!LIVE) return sendDemo(shownTotal)
  const st = app.get(), s = search.get()
  const c = checkBooking(st, s)
  if (!c.ok) return { ok: false, reason: c.reason === 'room-unavailable' ? 'room-unavailable' : 'invalid' }
  const idem = s.idem ?? newKey()
  if (!s.idem) patchSearch({ idem })
  const view = packageView(s, c.selection, undefined, { total: c.quote.total, discount: c.quote.discount }), bundleToSend = view.bundle && !view.missing.length ? view.bundle.id : undefined
  const r = await postInquiry({
    idempotencyKey: idem, checkIn: s.checkIn, checkOut: s.checkOut, rooms: c.selection, party: s.noRoom ? { adults: s.adults, kids: s.kids } : undefined,
    promoCode: s.noRoom ? undefined : s.promo || undefined, request: s.note.trim() || undefined, contact: contactOf(s), shownTotal, extras: usablePicks(s, c.selection), bundleId: bundleToSend, bundleChoices: bundleToSend ? s.bundleChoices : undefined, bundleShare: bundleToSend ? shareToSend(s, c.selection) : undefined,
    turnstileToken: extras.turnstileToken, website: extras.website, source: 'booking-page',
  })
  if (r.ok) {
    const inquiry = makeInquiry(r.refCode, s, r.quote ?? c.quote, c.selection)
    patchSearch({ lastCode: r.refCode, sent: inquiry, idem: null, extras: [], bundleId: '', bundleChoices: {}, noRoom: false, contactName: '', contactPhone: '', contactEmail: '', contactMessenger: '' })
    return { ok: true, inquiry }
  }
  if (r.error === 'price-changed') { patchSearch({ idem: null }); return { ok: false, reason: 'price-changed', quote: r.quote, shown: shownTotal } }
  if (r.error === 'bad-extras') { patchSearch({ idem: null }); void loadServices(); return { ok: false, reason: 'extras-changed' } }
  if (r.error === 'unavailable') { patchSearch({ idem: null }); return { ok: false, reason: 'room-unavailable' } }
  if (r.error === 'bot-check-failed') return { ok: false, reason: 'bot-check' }
  if (r.error === 'slow-down') return { ok: false, reason: 'slow-down' }
  if (r.error === 'maintenance') return { ok: false, reason: 'maintenance' }
  if (r.error === 'network' || r.error === 'server') return { ok: false, reason: 'network' }
  return { ok: false, reason: 'invalid' }
}

export function setStatus(code: string, status: InquiryStatus, note: string) {
  const st = app.get()
  const q = st.inquiries.find((x) => x.code === code)
  if (!q || q.status === status) return
  const by = st.session?.name ?? 'Staff'
  app.set((x) => ({ ...x, inquiries: x.inquiries.map((i) => i.code === code ? { ...i, status, history: [...i.history, { at: Date.now(), by, text: `Status changed from ${q.status} to ${status}${note ? ': ' + note : ''}` }] } : i) }))
  log('Inquiry status', code, q.status, status)
}
export const saveMessengerName = (code: string, name: string) => app.set((x) => ({ ...x, inquiries: x.inquiries.map((i) => i.code === code ? { ...i, messengerName: name.trim() || undefined } : i) }))
export const saveInternalNote = (code: string, text: string) => app.set((x) => ({ ...x, inquiries: x.inquiries.map((i) => i.code === code ? { ...i, internalNote: text } : i) }))
export const overlapsOf = (st: AppState, q: Inquiry) => st.inquiries.filter((o) => o.code !== q.code && overlaps(q, o))

// ---------- pricing draft and versions ----------
export const hasDraftChanges = (st: AppState) => JSON.stringify({ ...st.draft, version: 0 }) !== JSON.stringify({ ...st.published, version: 0 })
export const editDraft = (fn: (d: Settings) => void) => app.set((st) => { const d = JSON.parse(JSON.stringify(st.draft)) as Settings; fn(d); return { ...st, draft: d } })
export const discardDraft = () => app.set((st) => ({ ...st, draft: JSON.parse(JSON.stringify(st.published)) }))
export function publishDraft(note: string) {
  const st = app.get()
  const version = st.published.version + 1
  const settings = { ...JSON.parse(JSON.stringify(st.draft)), version } as Settings
  app.set((x) => ({ ...x, published: settings, draft: JSON.parse(JSON.stringify(settings)), versions: [...x.versions, { version, at: Date.now(), by: x.session?.name ?? 'Super admin', note: note || 'Prices updated', settings }] }))
  log('Prices published', `Version ${version}`, `Version ${st.published.version}`, `Version ${version}`)
}
export function restoreVersion(version: number) {
  const st = app.get(), v = st.versions.find((x) => x.version === version)
  if (!v) return
  const next = st.published.version + 1
  const settings = { ...JSON.parse(JSON.stringify(v.settings)), version: next } as Settings
  app.set((x) => ({ ...x, published: settings, draft: JSON.parse(JSON.stringify(settings)), versions: [...x.versions, { version: next, at: Date.now(), by: x.session?.name ?? 'Super admin', note: `Restored version ${version}`, settings }] }))
  log('Prices restored', `Version ${version}`, `Version ${st.published.version}`, `Version ${next}`)
}

// ---------- rooms, content, people, system ----------
export function updateRoom(id: string, patch: Partial<RoomInfo>, what: string) {
  app.set((st) => ({ ...st, rooms: st.rooms.map((r) => r.id === id ? { ...r, ...patch } : r) }))
  log('Room edited', st0().rooms.find((r) => r.id === id)?.name ?? id, undefined, what)
}
/** Put a room right before another one (or last). The order here is the order guests see, and the first three shown rooms are the home page favourites. */
export function moveRoom(id: string, beforeId: string | null) {
  app.set((st) => {
    const me = st.rooms.find((r) => r.id === id); if (!me || id === beforeId) return st
    const rest = st.rooms.filter((r) => r.id !== id)
    const at = beforeId ? rest.findIndex((r) => r.id === beforeId) : -1
    const rooms = at < 0 ? [...rest, me] : [...rest.slice(0, at), me, ...rest.slice(at)]
    return { ...st, rooms }
  })
  log('Room order', st0().rooms.find((r) => r.id === id)?.name ?? id, undefined, 'Moved')
}
const st0 = () => app.get()
export const setHotel = (patch: Partial<Hotel>, what: string) => { app.set((st) => ({ ...st, hotel: { ...st.hotel, ...patch } })); log('Content changed', what) }
export function setMaintenance(on: boolean, message?: string) {
  app.set((st) => ({ ...st, maintenance: { ...st.maintenance, on, message: message ?? st.maintenance.message } }))
  log('Maintenance mode', 'Guest site', on ? 'Off' : 'On', on ? 'On' : 'Off')
}
export function addAdmin(name: string, username: string, role: 'admin' | 'super') {
  app.set((st) => ({ ...st, admins: [...st.admins, { id: 'a' + (st.admins.length + 1) + Date.now(), name, username: username.toLowerCase(), role, active: true, lastSignIn: null }] }))
  log('Admin added', `${username} (${role === 'super' ? 'Super admin' : 'Admin'})`)
}
export function toggleAdmin(id: string) {
  const a = app.get().admins.find((x) => x.id === id)
  if (!a) return
  app.set((st) => ({ ...st, admins: st.admins.map((x) => x.id === id ? { ...x, active: !x.active } : x) }))
  log(a.active ? 'Admin disabled' : 'Admin enabled', a.username)
}
export const syncNow = () => { app.set((st) => ({ ...st, lastSync: Date.now() })); log('Sheet sync', 'Staff sheet') }
export const trackVisit = () => { try { if (sessionStorage.getItem('atelevi-visit')) return; sessionStorage.setItem('atelevi-visit', '1') } catch { /* ignore */ } app.set((st) => ({ ...st, counters: { ...st.counters, visits: st.counters.visits + 1 } })) }
export const markRead = (id: string) => app.set((st) => st.readNotes.includes(id) ? st : { ...st, readNotes: [...st.readNotes, id] })

export const lastBookable = () => addDays(todayIso(), 540)
export { idsOf }

/** Fetch the services guests can add. Failing quietly is fine: the page simply shows no extras. */
export async function loadServices() {
  if (!LIVE) return
  try { services.set(await getServices()) } catch { /* no extras section, booking still works */ }
  try { formats.set(await getFormats()) } catch { /* the sample wording stays */ }
}
