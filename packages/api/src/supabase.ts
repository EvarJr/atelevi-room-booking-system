// The real storage: Supabase's REST interface (PostgREST), called with the service key from the server only.
import type { InquiryStatus, Settings } from '@atelevi/domain/types'
import { RefCodeTaken, RoomAlreadyBooked, type ClosedNight, type NewInquiry, type PublicRoom, type Repository, type StoredInquiry } from './repository'

type Fetch = typeof fetch
const DB_STATUS: Record<InquiryStatus, string> = { New: 'new', Replied: 'replied', 'Positive inquiry': 'positive', Booked: 'booked', Lost: 'lost', Cancelled: 'cancelled' }
const API_STATUS = Object.fromEntries(Object.entries(DB_STATUS).map(([k, v]) => [v, k])) as Record<string, InquiryStatus>

/** Headers for a server-side call. New-style keys (sb_secret_...) are not tokens, so they go in `apikey` only; old-style JWT keys are also sent as the bearer. */
export const serviceHeaders = (key: string): Record<string, string> => (key.startsWith('eyJ') ? { apikey: key, authorization: `Bearer ${key}` } : { apikey: key })
/** Pasted settings often carry a space, a newline, or a trailing path. Keep only the project address. */
export const cleanUrl = (u: string) => u.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/, '')

export class SupabaseRepository implements Repository {
  private url: string
  private serviceKey: string
  private f: Fetch
  // Workers refuse `fetch` called as a method of another object ("Illegal invocation"), so the default is wrapped, not stored bare.
  constructor(url: string, serviceKey: string, f?: Fetch) { this.url = cleanUrl(url); this.serviceKey = serviceKey.trim(); this.f = f ?? ((input, init) => fetch(input, init)) }

  private async req(path: string, init: RequestInit = {}) {
    const res = await this.f(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: { ...serviceHeaders(this.serviceKey), 'content-type': 'application/json', ...(init.headers as object) },
    })
    if (!res.ok) {
      const e = await res.json().catch(() => ({})) as { code?: string; message?: string }
      throw Object.assign(new Error(e.message ?? `database error ${res.status}`), { pgCode: e.code, status: res.status })
    }
    return res.status === 204 ? null : res.json()
  }

  async livePrices() {
    const rows = await this.req('price_live?select=version_id,price_versions(body)&limit=1') as { version_id: number; price_versions: { body: Settings } }[]
    if (!rows.length) throw new Error('no live price version')
    return { version: rows[0].version_id, settings: { ...rows[0].price_versions.body, version: rows[0].version_id } }
  }

  async rooms(): Promise<PublicRoom[]> {
    const rows = await this.req('public_rooms?select=*&order=sort_order') as { id: string; name: string; floor_note: string | null; description: string | null; capacity: number; max_extra: number }[]
    return rows.map((r) => ({ id: r.id, name: r.name, floorNote: r.floor_note, description: r.description, capacity: r.capacity, maxExtra: r.max_extra }))
  }

  async closedNights(from: string, to: string): Promise<ClosedNight[]> {
    const rows = await this.req(`public_closed_nights?select=room_id,check_in,check_out&check_in=lt.${to}&check_out=gt.${from}`) as { room_id: string; check_in: string; check_out: string }[]
    return rows.map((r) => ({ roomId: r.room_id, checkIn: r.check_in, checkOut: r.check_out }))
  }

  async setting<T>(key: string, fallback: T): Promise<T> {
    const rows = await this.req(`hotel_settings?select=value&key=eq.${encodeURIComponent(key)}&limit=1`) as { value: T }[]
    return rows.length ? rows[0].value : fallback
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
        rooms: i.rooms.map((r) => ({ room_id: r.roomId, adults: r.adults + (r.extra ?? 0) })),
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
}
