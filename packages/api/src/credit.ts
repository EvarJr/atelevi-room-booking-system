// The "Developed by" credit in the guest footer. A super admin may change its name and link only with the credit password.
// The password is never stored as text: only a salted PBKDF2 hash, here as the starting one and in settings once it is changed.
import type { Repository } from './repository'
import { safeEqual } from './staff'

export interface Credit { label: string; url: string }
export interface CreditSaved extends Credit { salt?: string; hash?: string }
export const CREDIT_ITERATIONS = 100_000
export const CREDIT_LOCK = { tries: 5, ms: 15 * 60_000 }
const START = { salt: 'fa1208e971dc6628131e9b0b15a63f16', hash: '785cdf8ac20af3e39c62a72c9c3a0214a8db1410cd66975daa972bd4e5ae34b9' }
export const CREDIT_DEFAULT: Credit = { label: 'Developed by Evar', url: '' }

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, '0')).join('')
const bytes = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16))

export async function hashCredit(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(saltHex), iterations: CREDIT_ITERATIONS }, key, 256))
}

/** What guests see: the name and the link. No hash ever leaves the server. */
export function readCredit(raw: unknown): Credit {
  const c = (raw ?? {}) as Partial<CreditSaved>
  const label = typeof c.label === 'string' && c.label.trim() ? c.label.trim().slice(0, 40) : CREDIT_DEFAULT.label
  return { label, url: typeof c.url === 'string' ? safeUrl(c.url) : '' }
}
/** Only web links (https, or http) are allowed, never javascript: or data: ones. An empty string means no link. */
export function safeUrl(s: string): string {
  const t = s.trim(); if (!t) return ''
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t); return (u.protocol === 'https:' || u.protocol === 'http:') && t.length <= 300 ? u.toString() : '' } catch { return '' }
}

export async function creditPasswordOk(repo: Repository, password: string): Promise<boolean> {
  const saved = await repo.setting<CreditSaved | null>('credit', null)
  const salt = saved?.salt && saved.hash ? saved.salt : START.salt, want = saved?.salt && saved.hash ? saved.hash : START.hash
  return safeEqual(await hashCredit(password, salt), want)
}
