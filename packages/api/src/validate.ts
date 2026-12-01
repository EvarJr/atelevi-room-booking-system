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

// ---------- staff ----------
const USERNAME = /^[a-z0-9._-]{3,32}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const username = (v: unknown, field = 'username') => { const t = text(v, field, 32)!.trim().toLowerCase(); if (!USERNAME.test(t)) throw new BadRequest(field, 'use 3 to 32 letters, numbers, dots, dashes or underscores'); return t }
const email = (v: unknown, field = 'email') => { const t = text(v, field, 120)!.trim().toLowerCase(); if (!EMAIL.test(t)) throw new BadRequest(field, 'expected an email address'); return t }
const name = (v: unknown, field = 'displayName') => { const t = text(v, field, 60)!.trim(); if (t.length < 1) throw new BadRequest(field, 'required'); return t }
const pw = (v: unknown, field: string) => text(v, field, 200)!

export function loginBody(b: unknown) { const o = obj(b, 'body'); only(o, ['username', 'password', 'turnstileToken']); return { username: username(o.username), password: pw(o.password, 'password'), turnstileToken: text(o.turnstileToken, 'turnstileToken', 2048, true) } }
export function verifyBody(b: unknown) { const o = obj(b, 'body'); only(o, ['challengeId', 'code']); const code = text(o.code, 'code', 6)!; if (!/^\d{6}$/.test(code)) throw new BadRequest('code', 'expected 6 digits'); return { challengeId: text(o.challengeId, 'challengeId', 64)!, code } }
export function resendBody(b: unknown) { const o = obj(b, 'body'); only(o, ['challengeId']); return { challengeId: text(o.challengeId, 'challengeId', 64)! } }
export function googleBody(b: unknown) { const o = obj(b, 'body'); only(o, ['accessToken']); return { accessToken: text(o.accessToken, 'accessToken', 4096)! } }
export function passwordBody(b: unknown) { const o = obj(b, 'body'); only(o, ['current', 'next']); return { current: pw(o.current, 'current'), next: pw(o.next, 'next') } }
export function meBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['displayName', 'username'])
  const out: { displayName?: string; username?: string } = {}
  if (o.displayName !== undefined) out.displayName = name(o.displayName)
  if (o.username !== undefined) out.username = username(o.username)
  if (!Object.keys(out).length) throw new BadRequest('body', 'nothing to change')
  return out
}
export function personCreateBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['kind', 'displayName', 'username', 'email', 'password'])
  if (o.kind === 'super') return { kind: 'super' as const, displayName: name(o.displayName), email: email(o.email) }
  if (o.kind !== 'admin') throw new BadRequest('kind', 'expected admin or super')
  return { kind: 'admin' as const, displayName: name(o.displayName), username: username(o.username), email: email(o.email), password: pw(o.password, 'password') }
}
export function personPatchBody(b: unknown) {
  const o = obj(b, 'body'); only(o, ['displayName', 'username', 'email', 'active', 'newPassword'])
  const out: { displayName?: string; username?: string; email?: string; active?: boolean; newPassword?: string } = {}
  if (o.displayName !== undefined) out.displayName = name(o.displayName)
  if (o.username !== undefined) out.username = username(o.username)
  if (o.email !== undefined) out.email = email(o.email)
  if (o.active !== undefined) { if (typeof o.active !== 'boolean') throw new BadRequest('active', 'expected true or false'); out.active = o.active }
  if (o.newPassword !== undefined) out.newPassword = pw(o.newPassword, 'newPassword')
  if (!Object.keys(out).length) throw new BadRequest('body', 'nothing to change')
  return out
}
export function inquiryListQuery(q: URLSearchParams) {
  const status = q.get('status')
  if (status && !STATUSES.includes(status as InquiryStatus)) throw new BadRequest('status', 'unknown status')
  const limit = q.get('limit') == null ? 50 : int(Number(q.get('limit')), 'limit', 1, 100)
  const before = q.get('before') == null ? undefined : int(Number(q.get('before')), 'before', 1, 9_999_999_999_999)
  const search = (q.get('q') ?? '').slice(0, 20)
  return { status: (status as InquiryStatus | null) ?? undefined, limit, before, search: search || undefined }
}
