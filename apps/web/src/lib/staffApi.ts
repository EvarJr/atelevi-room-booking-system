// The staff screens' only way to reach the server. The session lives in an HttpOnly cookie the page cannot read;
// every change-making call carries a header that another website cannot add.
import type { InquiryStatus, QuoteOk } from '@atelevi/domain/types'

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: { message?: string; triesLeft?: number }) { super(code) }
  get text() { return this.data.message ?? (this.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Something went wrong. Try again.') }
}

export interface StaffUser { id: string; name: string; username: string; email: string; role: 'admin' | 'super'; mustChangePassword: boolean }
export interface Person { id: string; name: string; username: string; email: string; role: 'admin' | 'super'; active: boolean; mustChangePassword: boolean; lastSignIn: number | null; locked: boolean; signIn: string }
export interface InquiryRow {
  id: string; refCode: string; status: InquiryStatus; checkIn: string; checkOut: string; adults: number; kids: number[]
  rooms: { roomId: string; adults: number }[]; total: number; request: string | null; createdAt: number; promoCode: string | null; quote: QuoteOk
}
export interface InquiryEvent { from: InquiryStatus | null; to: InquiryStatus; note: string | null; at: number; by: string | null }

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-atelevi': '1' }, body: body === undefined ? undefined : JSON.stringify(body) })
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
  logout: () => call<{ ok: true }>('POST', '/api/staff/logout', {}),
  editMe: (patch: { displayName?: string; username?: string }) => call<{ user: StaffUser }>('PATCH', '/api/staff/me', patch),
  changePassword: (current: string, next: string) => call<{ ok: true }>('POST', '/api/staff/password', { current, next }),
  inquiries: (q: { status?: string; q?: string; before?: number }) => {
    const p = new URLSearchParams(); if (q.status) p.set('status', q.status); if (q.q) p.set('q', q.q); if (q.before) p.set('before', String(q.before)); p.set('limit', '30')
    return call<{ inquiries: InquiryRow[]; next: number | null }>('GET', `/api/staff/inquiries?${p}`)
  },
  inquiry: (id: string) => call<{ inquiry: InquiryRow; events: InquiryEvent[] }>('GET', `/api/staff/inquiries/${id}`),
  setStatus: (id: string, status: InquiryStatus, note?: string) => call<{ id: string; status: InquiryStatus }>('PATCH', `/api/inquiries/${id}/status`, { status, note: note || undefined }),
  people: () => call<{ people: Person[] }>('GET', '/api/admin/people'),
  addAdmin: (b: { displayName: string; username: string; email: string; password: string }) => call<{ person: Person }>('POST', '/api/admin/people', { kind: 'admin', ...b }),
  addSuper: (b: { displayName: string; email: string }) => call<{ person: Person }>('POST', '/api/admin/people', { kind: 'super', ...b }),
  editPerson: (id: string, patch: { displayName?: string; username?: string; email?: string; active?: boolean; newPassword?: string }) => call<{ person: Person }>('PATCH', `/api/admin/people/${id}`, patch),
}
