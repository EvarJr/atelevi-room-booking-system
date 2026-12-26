// The guest page's only way to talk to the server. Same-origin /api, JSON in and out.
import type { Formats } from '@atelevi/domain/formats'
import type { Catalog, ExtraPick } from '@atelevi/domain/services'
import type { QuoteOk, RoomSelection, Settings } from '@atelevi/domain/types'
import { hotelPath } from './hotel'

export interface ApiRoom { id: string; name: string; floorNote: string | null; description: string | null; capacity: number; maxExtra: number }
export interface ApiClosed { roomId: string; checkIn: string; checkOut: string }
export interface InquiryRequest {
  idempotencyKey: string; checkIn: string; checkOut: string; rooms: RoomSelection[]; /** only when there are no rooms: who the services are for */ party?: { adults: number; kids: number[] }; promoCode?: string
  request?: string; contact?: { name: string; phone: string; email: string }; shownTotal: number; extras?: ExtraPick[]; bundleId?: string; bundleChoices?: Record<string, string>; bundleShare?: { adults: { count: number; each: number; amount: number }; kids: { age: number; amount: number }[] }; turnstileToken?: string; website?: string; source?: string
}
export type InquiryReply =
  | { ok: true; refCode: string; quote?: QuoteOk; replayed?: boolean }
  | { ok: false; error: 'price-changed'; quote: QuoteOk }
  | { ok: false; error: 'unavailable' | 'bot-check-failed' | 'slow-down' | 'maintenance' | 'no-quote' | 'bad-extras' | 'network' | 'server' | 'bad-request' }

export class MaintenanceError extends Error { constructor(public info: { message: string | null; returnDate: string | null }) { super('maintenance') } }

async function read<T>(path: string): Promise<T> {
  const res = await fetch(hotelPath(path), { headers: { accept: 'application/json' } })
  if (res.status === 503) {
    const b = await res.json().catch(() => ({}))
    if (b?.error === 'maintenance') throw new MaintenanceError({ message: b.message ?? null, returnDate: b.returnDate ?? null })
  }
  if (!res.ok) throw new Error(`${path} ${res.status}`)
  return res.json() as Promise<T>
}

export const getRooms = () => read<{ rooms: ApiRoom[] }>('/api/rooms').then((r) => r.rooms)
export const getContact = () => read<{ messenger: string | null; whatsapp: string | null; map?: { lat: number; lng: number } | null }>('/api/contact')
export const getBooking = () => read<{ split: unknown }>('/api/booking')
export const getFormats = () => read<Formats>('/api/formats')
export const getServices = () => read<Catalog>('/api/services')
export const getReviews = () => read<{ reviews: { text: string; label: string; month: string }[] }>('/api/reviews').then((r) => r.reviews)
export const getPrices = () => read<{ version: number; settings: Settings }>('/api/prices')
/** How many guests asked about each room for nights inside these dates in the last week. Counts only. */
export const getInterest = (from: string, to: string) => read<{ rooms: Record<string, number> }>(`/api/interest?from=${from}&to=${to}`).then((r) => r.rooms)
export const getClosed = (from: string, to: string) => read<{ closed: ApiClosed[] }>(`/api/availability?from=${from}&to=${to}`).then((r) => r.closed)

export async function postInquiry(body: InquiryRequest): Promise<InquiryReply> {
  let res: Response
  try {
    // never wait for ever: after 25 seconds say so. Sending again is safe, the same key never makes a second inquiry.
    res = await fetch(hotelPath('/api/inquiries'), { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) })
  } catch { return { ok: false, error: 'network' } }
  const b = await res.json().catch(() => ({} as Record<string, unknown>))
  if (res.ok) return { ok: true, refCode: String(b.refCode), quote: b.quote as QuoteOk | undefined, replayed: Boolean(b.replayed) }
  if (res.status === 409 && b.error === 'price-changed') return { ok: false, error: 'price-changed', quote: b.quote as QuoteOk }
  if (res.status === 409) return { ok: false, error: 'unavailable' }
  if (res.status === 403) return { ok: false, error: 'bot-check-failed' }
  if (res.status === 429) return { ok: false, error: 'slow-down' }
  if (res.status === 503) return { ok: false, error: 'maintenance' }
  if (res.status === 422) return { ok: false, error: b.error === 'bad-extras' || b.error === 'bad-bundle' ? 'bad-extras' : 'no-quote' }
  if (res.status === 400) return { ok: false, error: 'bad-request' }
  return { ok: false, error: 'server' }
}

export interface SiteContent { hotel: { name: string; tagline: string; address: string; bannerOn: boolean; bannerText: string; logo: string; heroImage: string; blocks: Record<string, boolean>; highlights?: import('@atelevi/domain/highlights').Highlight[]; explore?: Partial<import('@atelevi/domain/explore').Explore> } | null; rooms: import('@atelevi/domain/types').RoomInfo[] }
export const getSite = () => read<SiteContent>('/api/site')
