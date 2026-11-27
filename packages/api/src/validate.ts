// Strict input checks: every field has a type and range, unknown fields are rejected.
import type { InquiryStatus, RoomSelection } from '@atelevi/domain/types'

export class BadRequest extends Error { constructor(public field: string, msg: string) { super(msg) } }

const iso = /^\d{4}-\d{2}-\d{2}$/
const only = (o: Record<string, unknown>, allowed: string[]) => {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) throw new BadRequest(k, 'unknown field')
}
const obj = (v: unknown, field: string): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequest(field, 'expected an object')
  return v as Record<string, unknown>
}
const date = (v: unknown, field: string) => {
  if (typeof v !== 'string' || !iso.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new BadRequest(field, 'expected a date like 2026-12-20')
  return v
}
const int = (v: unknown, field: string, min: number, max: number) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new BadRequest(field, `expected a whole number from ${min} to ${max}`)
  return v
}
const text = (v: unknown, field: string, max: number, optional = false) => {
  if (v == null || v === '') { if (optional) return undefined; throw new BadRequest(field, 'required') }
  if (typeof v !== 'string' || v.length > max) throw new BadRequest(field, `expected text up to ${max} characters`)
  return v
}

export function rooms(v: unknown): RoomSelection[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 10) throw new BadRequest('rooms', 'expected 1 to 10 rooms')
  return v.map((r, i) => {
    const o = obj(r, `rooms[${i}]`); only(o, ['roomId', 'adults', 'extra', 'kids'])
    const kids = o.kids == null ? [] : o.kids
    if (!Array.isArray(kids) || kids.length > 10) throw new BadRequest(`rooms[${i}].kids`, 'expected up to 10 ages')
    return { roomId: text(o.roomId, `rooms[${i}].roomId`, 40)!, adults: int(o.adults, `rooms[${i}].adults`, 1, 20), extra: int(o.extra ?? 0, `rooms[${i}].extra`, 0, 10), kids: kids.map((k, j) => int(k, `rooms[${i}].kids[${j}]`, 0, 17)) }
  })
}

export function quoteBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['checkIn', 'checkOut', 'rooms', 'promoCode'])
  return { checkIn: date(o.checkIn, 'checkIn'), checkOut: date(o.checkOut, 'checkOut'), rooms: rooms(o.rooms), promoCode: text(o.promoCode, 'promoCode', 40, true) }
}

export function inquiryBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['idempotencyKey', 'checkIn', 'checkOut', 'rooms', 'promoCode', 'request', 'shownTotal', 'turnstileToken', 'source', 'website'])
  return {
    ...quoteBody({ checkIn: o.checkIn, checkOut: o.checkOut, rooms: o.rooms, promoCode: o.promoCode }),
    idempotencyKey: text(o.idempotencyKey, 'idempotencyKey', 64)!,
    request: text(o.request, 'request', 200, true),
    shownTotal: o.shownTotal == null ? undefined : int(o.shownTotal, 'shownTotal', 0, 10_000_000),
    turnstileToken: text(o.turnstileToken, 'turnstileToken', 2048, true),
    source: text(o.source, 'source', 80, true),
    trap: typeof o.website === 'string' && o.website.length > 0, // hidden field: only bots fill it
  }
}

export const STATUSES: InquiryStatus[] = ['New', 'Replied', 'Positive inquiry', 'Booked', 'Lost', 'Cancelled']
export function statusBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['status', 'note'])
  if (!STATUSES.includes(o.status as InquiryStatus)) throw new BadRequest('status', 'unknown status')
  return { status: o.status as InquiryStatus, note: text(o.note, 'note', 500, true) }
}
export const dateParam = date
