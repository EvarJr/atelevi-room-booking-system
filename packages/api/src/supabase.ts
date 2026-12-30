// The real storage: Supabase's REST interface (PostgREST), called with the service key from the server only.
import type { SecurityEvent } from '@atelevi/domain/security'
import type { ActivityRow } from '@atelevi/domain/activity'
import type { InquiryStatus, Settings } from '@atelevi/domain/types'
import { isJob } from '@atelevi/domain/roles'
import { DEFAULT_HOTEL, blankSettings, defaultHotel, type Hotel } from '@atelevi/domain/hotels'
import { GLOBAL_KEYS, ProfileTaken, RefCodeTaken, RoomAlreadyBooked, selectionFromQuote, type Challenge, type ClosedNight, type InquiryEvent, type InquiryQuery, type InquiryView, type NewInquiry, type NewProfile, type Profile, type ProfilePatch, type PublicRoom, type Repository, type StaffSession, type StoredInquiry } from './repository'

type Fetch = typeof fetch
const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString())
const ms = (v: string | null) => (v ? Date.parse(v) : null)
interface ProfileRow { id: string; username: string; display_name: string; email: string; role: 'admin' | 'super'; job?: string | null; provider: 'password' | 'google'; active: boolean; must_change_password: boolean; auth_user_id: string | null; failed_attempts: number; locked_until: string | null; last_sign_in: string | null; created_at: string }
const toProfile = (r: ProfileRow): Profile => ({ id: r.id, username: r.username, displayName: r.display_name, email: r.email, role: r.role, job: r.role === 'super' ? null : isJob(r.job) ? r.job : null, provider: r.provider, active: r.active, mustChangePassword: r.must_change_password, authUserId: r.auth_user_id, failedAttempts: r.failed_attempts, lockedUntil: ms(r.locked_until), lastSignIn: ms(r.last_sign_in), createdAt: Date.parse(r.created_at) })
const profileCols = (p: ProfilePatch) => ({
  ...(p.username !== undefined && { username: p.username }), ...(p.displayName !== undefined && { display_name: p.displayName }), ...(p.email !== undefined && { email: p.email.toLowerCase() }),
  ...(p.job !== undefined && { job: p.job }), ...(p.active !== undefined && { active: p.active }), ...(p.mustChangePassword !== undefined && { must_change_password: p.mustChangePassword }), ...(p.authUserId !== undefined && { auth_user_id: p.authUserId }),
  ...(p.failedAttempts !== undefined && { failed_attempts: p.failedAttempts }), ...(p.lockedUntil !== undefined && { locked_until: iso(p.lockedUntil) }), ...(p.lastSignIn !== undefined && { last_sign_in: iso(p.lastSignIn) }),
})
const taken = (e: unknown): never => {
  const x = e as { pgCode?: string; message?: string }
  if (x.pgCode === '23505') throw new ProfileTaken(/username/.test(x.message ?? '') ? 'username' : 'email')
  throw e
}
const INQ = 'id,ref_code,status,check_in,check_out,adults,kids,total_pesos,quote,request_text,promo_code,created_at,selection,messenger_name,contact,booked_by,hotel_id,inquiry_rooms(room_id,adults)'
interface InqRow { id: string; ref_code: string; status: string; check_in: string; check_out: string; adults: number; kids: number[]; total_pesos: number; quote: InquiryView['quote']; request_text: string | null; promo_code: string | null; created_at: string; selection: import('@atelevi/domain/types').RoomSelection[] | null; messenger_name: string | null; contact?: import('@atelevi/domain/types').Contact | null; booked_by?: string | null; hotel_id?: string | null; inquiry_rooms: { room_id: string; adults: number }[] }
const toView = (r: InqRow): InquiryView => ({ id: r.id, refCode: r.ref_code, status: API_STATUS[r.status], checkIn: r.check_in, checkOut: r.check_out, adults: r.adults, kids: r.kids, rooms: r.selection?.some((x) => x.slot != null) ? r.selection.map((x) => ({ roomId: x.roomId, adults: x.adults + (x.extra ?? 0), from: x.from, to: x.to })) : r.inquiry_rooms.map((x) => ({ roomId: x.room_id, adults: x.adults })), total: r.total_pesos, request: r.request_text, createdAt: Date.parse(r.created_at), promoCode: r.promo_code, quote: r.quote, messengerName: r.messenger_name ?? null, contact: r.contact ?? null, bookedBy: r.booked_by ?? null, hotelId: r.hotel_id ?? DEFAULT_HOTEL, selection: r.selection ?? selectionFromQuote(r.inquiry_rooms.map((x) => ({ roomId: x.room_id, adults: x.adults })), r.quote, r.kids) })
const DB_STATUS: Record<InquiryStatus, string> = { New: 'new', Replied: 'replied', Quoted: 'quoted', 'Positive inquiry': 'positive', Booked: 'booked', Lost: 'lost', Cancelled: 'cancelled' }
const API_STATUS = Object.fromEntries(Object.entries(DB_STATUS).map(([k, v]) => [v, k])) as Record<string, InquiryStatus>

/** Headers for a server-side call. New-style keys (sb_secret_...) are not tokens, so they go in `apikey` only; old-style JWT keys are also sent as the bearer. */
export const serviceHeaders = (key: string): Record<string, string> => (key.startsWith('eyJ') ? { apikey: key, authorization: `Bearer ${key}` } : { apikey: key })
/** Pasted settings often carry a space, a newline, or a trailing path. Keep only the project address. */
export const cleanUrl = (u: string) => u.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/, '')

/** Whether the hotel columns exist, per database address. Unknown until the first query answers. */
const HOTELS = new Map<string, boolean>()
/** Settings shared by every hotel: the staff's permissions, the maintenance switch and the system's own logs. */
interface HotelRow { id: string; name: string; area: string; address: string; description: string; stars: number | null; photo: string; mode: 'live' | 'request'; markup_pct: number | string; markup_fixed: number; contact: Hotel['contact'] | null; notes: string; active: boolean; sort_order: number }
const toHotel = (r: HotelRow): Hotel => ({ id: r.id, name: r.name, area: r.area, address: r.address, description: r.description, stars: r.stars, photo: r.photo, mode: r.mode, markupPct: Number(r.markup_pct), markupFixed: r.markup_fixed, contact: { person: r.contact?.person ?? '', phone: r.contact?.phone ?? '', email: r.contact?.email ?? '' }, notes: r.notes, active: r.active, sortOrder: r.sort_order })

export class SupabaseRepository implements Repository {
  private url: string
  private serviceKey: string
  private f: Fetch
  // Workers refuse `fetch` called as a method of another object ("Illegal invocation"), so the default is wrapped, not stored bare.
  readonly hotelId: string
  constructor(url: string, serviceKey: string, f?: Fetch, hotelId: string = DEFAULT_HOTEL) { this.url = cleanUrl(url); this.serviceKey = serviceKey.trim(); this.f = f ?? ((input, init) => fetch(input, init)); this.hotelId = hotelId; this.has.hotel_id = HOTELS.get(this.url) !== false }
  forHotel(id: string): Repository { return id === this.hotelId ? this : new SupabaseRepository(this.url, this.serviceKey, this.f, id) }

  // ---- hotels. Until migration 0016 is run there is one hotel and no hotel columns: every query then runs as before.
  /** true once a query showed the hotel columns exist, false once one showed they do not (kept for every request this worker handles). */
  private get ready() { return HOTELS.get(this.url) !== false }
  private noColumn(e: unknown) {
    const x = e as { pgCode?: string; message?: string; status?: number }, m = String(x.message ?? '')
    return /hotel_id|hotels/.test(m) && (x.pgCode === '42703' || x.pgCode === '42P01' || /^PGRST/.test(x.pgCode ?? '') || x.status === 404 || /does not exist|could not find/i.test(m))
  }
  /** Runs a query that is limited to this hotel. `h` is the filter to add ('' before migration 0016). Falls back by itself when the migration is missing. */
  private async inHotel<T>(run: (h: string) => Promise<T>): Promise<T> {
    if (this.ready) {
      try { const r = await run(`&hotel_id=eq.${encodeURIComponent(this.hotelId)}`); HOTELS.set(this.url, true); return r } catch (e) { if (!this.noColumn(e)) throw e; HOTELS.set(this.url, false) }
    }
    if (this.hotelId !== DEFAULT_HOTEL) throw new Error('Hotels are not set up yet: run migration 0016_hotels.sql in Supabase.')
    return run('')
  }
  /** A setting of this hotel. The first hotel keeps its plain keys, so nothing that is saved now has to move. */
  private k(key: string) { return this.hotelId === DEFAULT_HOTEL || GLOBAL_KEYS.has(key) ? key : `h:${this.hotelId}:${key}` }
  async hotels(): Promise<Hotel[]> {
    if (!this.ready) return [defaultHotel()]
    try {
      const rows = await this.req('hotels?select=*&order=sort_order.asc,created_at.asc') as HotelRow[]
      HOTELS.set(this.url, true)
      return rows.length ? rows.map(toHotel) : [defaultHotel()]
    } catch (e) { if (!this.noColumn(e)) throw e; HOTELS.set(this.url, false); return [defaultHotel()] }
  }
  async saveHotel(h: Hotel, _actorId: string | null) {
    if (!this.ready) throw new Error('Hotels are not set up yet: run migration 0016_hotels.sql in Supabase.')
    const known = (await this.req(`hotels?select=id&id=eq.${encodeURIComponent(h.id)}&limit=1`) as unknown[]).length > 0
    await this.req('hotels?on_conflict=id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({
      id: h.id, name: h.name, area: h.area, address: h.address, description: h.description, stars: h.stars, photo: h.photo, mode: h.mode, markup_pct: h.markupPct, markup_fixed: h.markupFixed,
      contact: h.contact, notes: h.notes, active: h.active, sort_order: h.sortOrder }) })
    if (!known) { // a new hotel starts with an empty price list, so its rooms can be priced from the staff area
      const made = await this.req('price_versions', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify({ body: blankSettings(1), note: 'Start', hotel_id: h.id }) }) as { id: number }[]
      await this.req('price_live?on_conflict=hotel_id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ hotel_id: h.id, version_id: made[0].id }) })
    }
  }

  private async req(path: string, init: RequestInit = {}) {
    const res = await this.f(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: { ...serviceHeaders(this.serviceKey), 'content-type': 'application/json', ...(init.headers as object) },
    })
    if (!res.ok) {
      const e = await res.json().catch(() => ({})) as { code?: string; message?: string }
      throw Object.assign(new Error(e.message ?? `database error ${res.status}`), { pgCode: e.code, status: res.status })
    }
    // writes that ask for return=minimal answer 201/204 with no body at all
    const text = res.status === 204 ? '' : await res.text()
    return text ? JSON.parse(text) : null
  }

  async livePrices() {
    const rows = await this.inHotel((h) => this.req(`price_live?select=version_id,price_versions(body)${h}&limit=1`)) as { version_id: number; price_versions: { body: Settings } }[]
    if (!rows.length) throw new Error('no live price version')
    return { version: rows[0].version_id, settings: { ...rows[0].price_versions.body, version: rows[0].version_id } }
  }

  async rooms(): Promise<PublicRoom[]> {
    const rows = await this.inHotel((h) => this.req(`public_rooms?select=*&order=sort_order${h}`)) as { id: string; name: string; floor_note: string | null; description: string | null; capacity: number; max_extra: number }[]
    return rows.map((r) => ({ id: r.id, name: r.name, floorNote: r.floor_note, description: r.description, capacity: r.capacity, maxExtra: r.max_extra }))
  }

  async closedNights(from: string, to: string): Promise<ClosedNight[]> {
    const rows = await this.inHotel((h) => this.req(`public_closed_nights?select=room_id,check_in,check_out&check_in=lt.${to}&check_out=gt.${from}${h}`)) as { room_id: string; check_in: string; check_out: string }[]
    return rows.map((r) => ({ roomId: r.room_id, checkIn: r.check_in, checkOut: r.check_out }))
  }

  async roomNames() {
    const rows = await this.inHotel((h) => this.req(`rooms?select=id,name&deleted_at=is.null&order=sort_order${h}`)) as { id: string; name: string }[]
    return rows
  }
  async replaceSheetBlocks(blocks: { roomId: string; checkIn: string; checkOut: string }[]) {
    const p = blocks.map((b) => ({ room_id: b.roomId, check_in: b.checkIn, check_out: b.checkOut }))
    // with hotels, a sync replaces only this hotel's sheet blocks; before migration 0016 it replaces them all, as it always did
    if (this.ready) {
      try { const n = await this.req('rpc/replace_sheet_blocks', { method: 'POST', body: JSON.stringify({ p, p_hotel: this.hotelId }) }); HOTELS.set(this.url, true); return Number(n) || 0 }
      catch (e) { if (!this.noColumn(e) && !/replace_sheet_blocks|PGRST202|function/i.test(String((e as Error).message))) throw e; HOTELS.set(this.url, false) }
    }
    if (this.hotelId !== DEFAULT_HOTEL) throw new Error('Hotels are not set up yet: run migration 0016_hotels.sql in Supabase.')
    return Number(await this.req('rpc/replace_sheet_blocks', { method: 'POST', body: JSON.stringify({ p }) })) || 0
  }
  async dbUsage() {
    try {
      const r = await this.req('rpc/db_usage', { method: 'POST', body: '{}' }) as { bytes: number | string; tables: { name: string; bytes: number | string; rows: number | string }[] } | null
      if (!r || r.bytes == null) return null
      return { bytes: Number(r.bytes), tables: (r.tables ?? []).map((t) => ({ name: String(t.name), bytes: Number(t.bytes), rows: Number(t.rows) })) }
    } catch { return null }
  }
  async splitReady() { try { await this.req('inquiry_rooms?select=stay_from&limit=1'); return true } catch { return false } }
  async interest(from: string, to: string, sinceMs: number) {
    const open = ['New', 'Replied', 'Quoted', 'Positive inquiry'].map((x) => DB_STATUS[x as keyof typeof DB_STATUS]).join(',')
    const rows = await this.req(`inquiry_rooms?select=room_id,inquiry_id,inquiries!inner(status,check_in,check_out,created_at)&inquiries.check_in=lt.${to}&inquiries.check_out=gt.${from}&inquiries.created_at=gte.${new Date(sinceMs).toISOString()}&inquiries.status=in.(${open})`) as { room_id: string; inquiry_id: string }[]
    const seen = new Set<string>(), out: Record<string, number> = {}
    for (const r of rows) { const k = r.room_id + '/' + r.inquiry_id; if (seen.has(k)) continue; seen.add(k); out[r.room_id] = (out[r.room_id] ?? 0) + 1 }
    return out
  }
  async roomInUse(id: string, today: string) {
    const open = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked'].map((x) => DB_STATUS[x as keyof typeof DB_STATUS]).join(',')
    const rows = await this.req(`inquiry_rooms?select=inquiry_id,inquiries!inner(status,check_out)&room_id=eq.${encodeURIComponent(id)}&inquiries.check_out=gte.${today}&inquiries.status=in.(${open})`) as unknown[]
    return rows.length
  }
  async moveOpenInquiries(from: string, to: string, today: string) {
    const open = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked'].map((x) => DB_STATUS[x as keyof typeof DB_STATUS]).join(',')
    const rows = await this.req(`inquiry_rooms?select=inquiry_id,inquiries!inner(status,check_out)&room_id=eq.${encodeURIComponent(from)}&inquiries.check_out=gte.${today}&inquiries.status=in.(${open})`) as { inquiry_id: string }[]
    const ids = [...new Set(rows.map((r) => r.inquiry_id))]
    if (!ids.length) return 0
    await this.req(`inquiry_rooms?room_id=eq.${encodeURIComponent(from)}&inquiry_id=in.(${ids.join(',')})`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify({ room_id: to }) })
    return ids.length
  }
  async deleteRoom(id: string) {
    const q = encodeURIComponent(id), del = { method: 'DELETE', headers: { prefer: 'return=minimal' } }
    try {
      // everything that belongs to the room alone goes first; sheet and closed-date blocks come back with the next sync anyway
      await this.req(`room_photos?room_id=eq.${q}`, del)
      await this.req(`room_pick_daily?room_id=eq.${q}`, del)
      await this.req(`availability_blocks?room_id=eq.${q}&source=neq.inquiry`, del)
      await this.req(`rooms?id=eq.${q}`, del)
      return true
    } catch (e) {
      if ((e as { pgCode?: string }).pgCode !== '23503') throw e
      // an inquiry (old or open) still points at this room: keep the row, archived and hidden, so that inquiry still shows its room
      await this.req(`rooms?id=eq.${q}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ deleted_at: new Date().toISOString(), visible: false, sheet_key: null }) })
      return false
    }
  }
  async addRoom(r: { id: string; name: string; capacity: number; maxExtra: number }) {
    const last = await this.inHotel((h) => this.req(`rooms?select=sort_order&order=sort_order.desc${h}&limit=1`)) as { sort_order: number }[]
    await this.req('rooms', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ id: r.id, name: r.name, capacity: r.capacity, max_extra: r.maxExtra, sort_order: (last[0]?.sort_order ?? 0) + 1, ...(this.ready ? { hotel_id: this.hotelId } : {}) }) })
  }

  async settingsOf(keys: string[]): Promise<Record<string, unknown>> {
    if (!keys.length) return {}
    const full = new Map(keys.map((k) => [this.k(k), k]))
    const rows = await this.req(`hotel_settings?select=key,value&key=in.(${[...full.keys()].map((k) => encodeURIComponent(k)).join(',')})`) as { key: string; value: unknown }[]
    return Object.fromEntries(rows.map((r) => [full.get(r.key) ?? r.key, r.value]))
  }
  async setting<T>(key: string, fallback: T): Promise<T> {
    const rows = await this.req(`hotel_settings?select=value&key=eq.${encodeURIComponent(this.k(key))}&limit=1`) as { value: T }[]
    return rows.length ? rows[0].value : fallback
  }

  async updateSelection(id: string, i: { checkIn: string; checkOut: string; rooms: import('@atelevi/domain/types').RoomSelection[]; adults: number; kids: number[]; quote: import('@atelevi/domain/types').QuoteOk; priceVersion: number }, actorId: string, note: string) {
    try {
      const ok = await this.req('rpc/update_inquiry_selection', { method: 'POST', body: JSON.stringify({ p_id: id, p_actor: actorId, p_note: note, p: {
        check_in: i.checkIn, check_out: i.checkOut, adults: i.adults, kids: i.kids, price_version: i.priceVersion, total_pesos: i.quote.total, quote: i.quote, selection: i.rooms,
        rooms: i.rooms.map((r) => ({ room_id: r.roomId, adults: r.adults + (r.extra ?? 0), ...(r.slot != null ? { from: r.from, to: r.to } : {}) })),
      } }) }) as boolean | null
      return ok ? 'ok' as const : null
    } catch (e) {
      if (/booked/.test((e as Error).message)) return 'booked' as const
      throw e
    }
  }

  // ---- content a super admin edits
  async putSetting(key: string, value: unknown, actorId: string | null) {
    await this.req('hotel_settings?on_conflict=key', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: this.k(key), value, updated_by: actorId, updated_at: new Date().toISOString() }) })
  }
  async putImage(img: { id: string; mime: string; data: string }, actorId: string) {
    await this.req('site_images', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ id: img.id, mime: img.mime, data: img.data, created_by: actorId }) })
  }
  async getImage(id: string) {
    const rows = await this.req(`site_images?select=mime,data&id=eq.${encodeURIComponent(id)}&limit=1`) as { mime: string; data: string }[]
    return rows[0] ?? null
  }
  async priceDraft() {
    const rows = await this.inHotel((h) => this.req(`price_draft?select=body&${h ? h.slice(1) : 'id=eq.1'}&limit=1`)) as { body: Settings }[]
    return rows[0]?.body ?? null
  }
  async saveDraft(settings: Settings, actorId: string) {
    await this.inHotel((h) => this.req(`price_draft?on_conflict=${h ? 'hotel_id' : 'id'}`, { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ ...(h ? { hotel_id: this.hotelId } : { id: 1 }), body: settings, updated_by: actorId, updated_at: new Date().toISOString() }) }))
  }
  async publishPrices(settings: Settings, note: string, actorId: string) {
    const made = await this.req('price_versions', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify({ body: settings, note, published_by: actorId, ...(this.ready ? { hotel_id: this.hotelId } : {}) }) }) as { id: number }[]
    const version = made[0].id
    const mine = this.ready ? `hotel_id=eq.${encodeURIComponent(this.hotelId)}` : 'id=eq.1'
    await this.req(`price_live?${mine}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ version_id: version }) })
    await this.req(`price_draft?${mine}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } }).catch(() => undefined)
    return version
  }
  async priceVersions() {
    const rows = await this.inHotel((h) => this.req(`price_versions?select=id,note,published_at,profiles(display_name)&order=id.desc${h}&limit=60`)) as { id: number; note: string | null; published_at: string; profiles: { display_name: string } | null }[]
    return rows.map((r) => ({ version: r.id, at: Date.parse(r.published_at), by: r.profiles?.display_name ?? null, note: r.note }))
  }
  async priceVersion(version: number) {
    const rows = await this.inHotel((h) => this.req(`price_versions?select=body&id=eq.${Number(version)}${h}&limit=1`)) as { body: Settings }[]
    return rows[0] ? { ...rows[0].body, version } : null
  }
  async visitsSince(fromDay: string) {
    const rows = await this.req(`visit_daily?select=day,hits&day=gte.${encodeURIComponent(fromDay)}&limit=5000`) as { day: string; hits: number }[]
    const by: Record<string, number> = {}; for (const r of rows) by[r.day] = (by[r.day] ?? 0) + r.hits
    return Object.entries(by).map(([day, hits]) => ({ day, hits }))
  }
  // ---- anonymous guest activity (migration 0017). Failing quietly is right: a missing table must never break a guest page.
  async addActivity(rows: ActivityRow[]) {
    if (!rows.length) return
    const body = rows.map((r) => ({ at: new Date(r.at).toISOString(), hotel_id: this.hotelId, visitor: r.visitor, staff: r.staff, kind: r.kind, page: r.page ?? null, room_id: r.roomId ?? null, check_in: r.checkIn ?? null, check_out: r.checkOut ?? null, adults: r.adults ?? null, kids: r.kids ?? null, rooms: r.rooms ?? null, total: r.total ?? null, reason: r.reason ?? null, src: r.src ?? null }))
    await this.req('guest_activity', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(body) })
  }
  async activitySince(fromMs: number, limit: number) {
    type Row = { at: string; visitor: string; staff: boolean; kind: ActivityRow['kind']; page: ActivityRow['page'] | null; room_id: string | null; check_in: string | null; check_out: string | null; adults: number | null; kids: number | null; rooms: number | null; total: number | null; reason: ActivityRow['reason'] | null; src: string | null }
    const rows = await this.req(`guest_activity?select=at,visitor,staff,kind,page,room_id,check_in,check_out,adults,kids,rooms,total,reason,src&at=gte.${encodeURIComponent(new Date(fromMs).toISOString())}&hotel_id=eq.${encodeURIComponent(this.hotelId)}&order=at.desc&limit=${Math.min(20000, Math.max(1, limit))}`) as Row[]
    return rows.map((r): ActivityRow => ({ at: Date.parse(r.at), visitor: r.visitor, staff: r.staff, kind: r.kind, ...(r.page ? { page: r.page } : {}), ...(r.room_id ? { roomId: r.room_id } : {}), ...(r.check_in ? { checkIn: r.check_in } : {}), ...(r.check_out ? { checkOut: r.check_out } : {}), ...(r.adults != null ? { adults: r.adults } : {}), ...(r.kids != null ? { kids: r.kids } : {}), ...(r.rooms != null ? { rooms: r.rooms } : {}), ...(r.total != null ? { total: r.total } : {}), ...(r.reason ? { reason: r.reason } : {}), ...(r.src ? { src: r.src } : {}) }))
  }
  async pruneActivity(beforeMs: number) {
    await this.req(`guest_activity?at=lt.${encodeURIComponent(new Date(beforeMs).toISOString())}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } })
  }
  // ---- security watch (migration 0022). A missing table must never break a page, so callers catch.
  async addSecurity(rows: SecurityEvent[]) {
    if (!rows.length) return
    await this.req('security_event', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(rows.map((r) => ({ at: new Date(r.at).toISOString(), hotel_id: this.hotelId, kind: r.kind, n: r.n, ips: r.ips, paths: r.paths }))) })
  }
  async securitySince(fromMs: number) {
    const rows = await this.req(`security_event?select=at,kind,n,ips,paths&at=gte.${encodeURIComponent(new Date(fromMs).toISOString())}&hotel_id=eq.${encodeURIComponent(this.hotelId)}&order=at.desc&limit=20000`) as { at: string; kind: SecurityEvent['kind']; n: number; ips: SecurityEvent['ips']; paths: SecurityEvent['paths'] }[]
    return rows.map((r): SecurityEvent => ({ at: Date.parse(r.at), kind: r.kind, n: r.n, ips: r.ips ?? [], paths: r.paths ?? [] }))
  }
  async pruneSecurity(beforeMs: number) {
    await this.req(`security_event?at=lt.${encodeURIComponent(new Date(beforeMs).toISOString())}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } })
  }
  async listAudit(limit: number) {
    const rows = await this.req(`audit_log?select=id,action,target,detail,at,profiles(display_name)&order=id.desc&limit=${Math.min(500, Math.max(1, limit))}`) as { id: number; action: string; target: string | null; detail: unknown; at: string; profiles: { display_name: string } | null }[]
    return rows.map((r) => ({ id: r.id, at: Date.parse(r.at), by: r.profiles?.display_name ?? null, action: r.action, target: r.target, detail: r.detail }))
  }

  async inquiryByKey(key: string): Promise<StoredInquiry | null> {
    const rows = await this.req(`inquiries?select=id,ref_code,quote,status,created_at,idempotency_key&idempotency_key=eq.${encodeURIComponent(key)}&limit=1`) as { id: string; ref_code: string; quote: StoredInquiry['quote']; status: string; created_at: string; idempotency_key: string }[]
    if (!rows.length) return null
    const r = rows[0]
    // the replay path needs only the code and the quote
    return { id: r.id, refCode: r.ref_code, quote: r.quote, status: API_STATUS[r.status], createdAt: Date.parse(r.created_at), idempotencyKey: r.idempotency_key } as StoredInquiry
  }

  async createInquiry(i: NewInquiry): Promise<StoredInquiry> {
    try {
      const id = await this.req('rpc/create_inquiry', { method: 'POST', body: JSON.stringify({ p: {
        ref_code: i.refCode, idempotency_key: i.idempotencyKey, check_in: i.checkIn, check_out: i.checkOut, adults: i.adults, kids: i.kids,
        promo_code: i.promoCode ?? '', request_text: i.request ?? '', price_version: i.priceVersion, total_pesos: i.quote.total, quote: i.quote, source: i.source ?? '',
        rooms: i.rooms.map((r) => ({ room_id: r.roomId, adults: r.adults + (r.extra ?? 0), ...(r.slot != null ? { from: r.from, to: r.to } : {}) })), selection: i.rooms, contact: i.contact ?? null,
      } }) }) as string
      return { ...i, id, status: 'New', createdAt: Date.now() }
    } catch (e) {
      if ((e as { pgCode?: string }).pgCode === '23505' && /ref_code/.test((e as Error).message)) throw new RefCodeTaken()
      throw e
    }
  }

  async setStatus(id: string, status: InquiryStatus, actorId: string, note?: string): Promise<StoredInquiry | null> {
    try {
      const row = await this.req('rpc/set_inquiry_status', { method: 'POST', body: JSON.stringify({ p_id: id, p_status: DB_STATUS[status], p_actor: actorId, p_note: note ?? null }) }) as { id: string | null; status: string; ref_code: string } | null
      if (!row || !row.id) return null
      return { id: row.id, status: API_STATUS[row.status], refCode: row.ref_code } as StoredInquiry
    } catch (e) {
      if ((e as { pgCode?: string }).pgCode === '23P01') throw new RoomAlreadyBooked()
      throw e
    }
  }

  async audit(actorId: string | null, action: string, target: string, detail?: unknown) {
    await this.req('audit_log', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ actor: actorId, action, target, detail: detail ?? null }) })
  }

  async count(day: string, path: string) {
    await this.req('rpc/count_visit', { method: 'POST', body: JSON.stringify({ p_day: day, p_path: path }) }).catch(() => undefined) // never fail a page for a counter
  }

  // ---- staff accounts
  private async profiles(query: string) { return ((await this.req(`profiles?select=*&${query}`)) as ProfileRow[]).map(toProfile) }
  async profileById(id: string) { return (await this.profiles(`id=eq.${encodeURIComponent(id)}&limit=1`))[0] ?? null }
  async profileByUsername(u: string) { return (await this.profiles(`username=eq.${encodeURIComponent(u)}&limit=1`))[0] ?? null }
  async profileByEmail(e: string) { return (await this.profiles(`email=eq.${encodeURIComponent(e.toLowerCase())}&limit=1`))[0] ?? null }
  async listProfiles() { return this.profiles('order=created_at.asc') }
  async createProfile(n: NewProfile) {
    try {
      const rows = await this.req('profiles', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify({ username: n.username, display_name: n.displayName, email: n.email.toLowerCase(), role: n.role, ...(n.job ? { job: n.job } : {}), provider: n.provider ?? (n.role === 'super' ? 'google' : 'password'), auth_user_id: n.authUserId, must_change_password: n.mustChangePassword, setup_done: true }) }) as ProfileRow[]
      return toProfile(rows[0])
    } catch (e) { return taken(e) }
  }
  async updateProfile(id: string, patch: ProfilePatch) {
    try {
      const rows = await this.req(`profiles?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify(profileCols(patch)) }) as ProfileRow[]
      return rows[0] ? toProfile(rows[0]) : null
    } catch (e) { return taken(e) }
  }
  async createChallenge(c: Challenge) { await this.req('staff_challenges', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ id: c.id, profile_id: c.profileId, code_hash: c.codeHash, attempts: c.attempts, expires_at: iso(c.expiresAt) }) }) }
  async challengeById(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null
    const r = (await this.req(`staff_challenges?select=*&id=eq.${id}&limit=1`) as { id: string; profile_id: string; code_hash: string; attempts: number; expires_at: string }[])[0]
    return r ? { id: r.id, profileId: r.profile_id, codeHash: r.code_hash, attempts: r.attempts, expiresAt: Date.parse(r.expires_at) } : null
  }
  async saveChallenge(id: string, p: Partial<Pick<Challenge, 'attempts' | 'codeHash' | 'expiresAt'>>) {
    await this.req(`staff_challenges?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ ...(p.attempts !== undefined && { attempts: p.attempts }), ...(p.codeHash !== undefined && { code_hash: p.codeHash }), ...(p.expiresAt !== undefined && { expires_at: iso(p.expiresAt) }) }) })
  }
  async deleteChallenge(id: string) { await this.req(`staff_challenges?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } }) }
  async createSession(s: StaffSession, ip: string, userAgent: string) { await this.req('staff_sessions', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ token_hash: s.tokenHash, profile_id: s.profileId, expires_at: iso(s.expiresAt), last_seen: iso(s.lastSeen), ip, user_agent: userAgent }) }) }
  async sessionByHash(h: string) {
    if (!/^[0-9a-f]{64}$/.test(h)) return null
    const r = (await this.req(`staff_sessions?select=*&token_hash=eq.${h}&limit=1`) as { token_hash: string; profile_id: string; created_at: string; expires_at: string; last_seen: string }[])[0]
    return r ? { tokenHash: r.token_hash, profileId: r.profile_id, createdAt: Date.parse(r.created_at), expiresAt: Date.parse(r.expires_at), lastSeen: Date.parse(r.last_seen) } : null
  }
  async touchSession(h: string, lastSeen: number) { await this.req(`staff_sessions?token_hash=eq.${encodeURIComponent(h)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ last_seen: iso(lastSeen) }) }) }
  async deleteSession(h: string) { await this.req(`staff_sessions?token_hash=eq.${encodeURIComponent(h)}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } }) }
  async deleteSessionsFor(profileId: string, except?: string) {
    await this.req(`staff_sessions?profile_id=eq.${encodeURIComponent(profileId)}${except ? `&token_hash=neq.${encodeURIComponent(except)}` : ''}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } })
  }

  async setMessengerName(id: string, name: string | null, actorId: string) {
    const rows = await this.req(`inquiries?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ messenger_name: name }) }) as unknown[]
    if (!rows.length) return false
    await this.audit(actorId, 'inquiry.messenger-name', id, { name })
    return true
  }
  async setBookedBy(id: string, profileId: string | null, actorId: string) {
    const rows = await this.req(`inquiries?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ booked_by: profileId }) }) as unknown[]
    if (!rows.length) return false
    await this.audit(actorId, 'inquiry.booked-by', id, { profileId })
    return true
  }
  // ---- inquiries as staff see them
  /** Until migration 0008 is run the column is missing; inquiries still load, just without the Messenger name. */
  /** Columns added by later migrations. If one is missing, the list still works without it. */
  private has = { messenger_name: true, contact: true, booked_by: true, hotel_id: true }
  private cols() { return INQ.replace(',messenger_name', this.has.messenger_name ? ',messenger_name' : '').replace(',contact', this.has.contact ? ',contact' : '').replace(',booked_by', this.has.booked_by ? ',booked_by' : '').replace(',hotel_id', this.has.hotel_id ? ',hotel_id' : '') }
  private async withName<T>(run: (cols: string, named: boolean) => Promise<T>): Promise<T> {
    for (let tries = 0; ; tries++) {
      try { return await run(this.cols(), this.has.messenger_name) }
      catch (e) {
        const msg = String((e as Error).message), code = (e as { pgCode?: string }).pgCode
        const missing = (['contact', 'messenger_name', 'booked_by', 'hotel_id'] as const).find((c) => this.has[c] && new RegExp(c).test(msg))
        if (tries >= 2 || !missing || (code !== '42703' && !/column/i.test(msg))) throw e
        this.has[missing] = false
      }
    }
  }
  async listInquiries(q: InquiryQuery) {
    return this.withName(async (cols, named) => {
    const f = [`select=${cols}`, 'order=created_at.desc', `limit=${q.limit}`]
    if (this.ready && this.has.hotel_id && !q.allHotels) f.push(`hotel_id=eq.${encodeURIComponent(this.hotelId)}`)
    if (q.status) f.push(`status=eq.${DB_STATUS[q.status]}`)
    if (q.before) f.push(`created_at=lt.${encodeURIComponent(new Date(q.before).toISOString())}`)
    const code = (q.search ?? '').replace(/[^\p{L}\p{N} \-.']/gu, '').trim()
    if (code) f.push(named ? `or=(ref_code.ilike.*${encodeURIComponent(code)}*,messenger_name.ilike.*${encodeURIComponent(code)}*)` : `ref_code=ilike.*${encodeURIComponent(code)}*`)
    return ((await this.req(`inquiries?${f.join('&')}`)) as InqRow[]).map(toView)
    })
  }
  async inquiryView(id: string) {
    const r = (await this.withName((cols) => this.req(`inquiries?select=${cols}&id=eq.${encodeURIComponent(id)}&limit=1`) as Promise<InqRow[]>))[0]
    if (!r) return null
    const ev = await this.req(`inquiry_events?select=from_status,to_status,note,at,profiles(display_name)&inquiry_id=eq.${encodeURIComponent(id)}&order=at.asc`) as { from_status: string | null; to_status: string; note: string | null; at: string; profiles: { display_name: string } | null }[]
    const events: InquiryEvent[] = ev.map((e) => ({ from: e.from_status ? API_STATUS[e.from_status] : null, to: API_STATUS[e.to_status], note: e.note, at: Date.parse(e.at), by: e.profiles?.display_name ?? null }))
    return { inquiry: toView(r), events }
  }
}
