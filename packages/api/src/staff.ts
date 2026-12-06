// Staff sessions, sign-in codes and password rules. Nothing here knows about the database or the web framework.
import type { Repository } from './repository'
import type { Staff } from './handler'

export const COOKIE = '__Host-atelevi'
export const SESSION_HOURS = 12      // hard stop
export const IDLE_MINUTES = 120      // signed out after two quiet hours
export const CODE_MINUTES = 10
export const CODE_TRIES = 5
export const LOCK_TRIES = 5
export const LOCK_MINUTES = 15

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)))
export async function sha256(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('')
}
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
/** Six digits, with no bias toward low numbers. */
export function newCode() {
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0]
    if (n < 4_294_000_000) return String(n % 1_000_000).padStart(6, '0')
  }
}
/** An admin may have no email. Sign-in still needs one inside the login service, so we give them a private placeholder that is never shown and never mailed. */
export const NO_EMAIL_DOMAIN = 'staff.atelevi.com'
export const placeholderEmail = () => `u-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}@${NO_EMAIL_DOMAIN}`
export const hasEmail = (email: string) => !email.endsWith(`@${NO_EMAIL_DOMAIN}`)
export const shownEmail = (email: string) => (hasEmail(email) ? email : '')
export const codeHash = (challengeId: string, code: string) => sha256(`${challengeId}:${code}`)
export const maskEmail = (e: string) => { const [u, d] = e.split('@'); return `${u.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}` }

export function sessionCookie(token: string, hours = SESSION_HOURS) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${hours * 3600}`
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
export function readCookie(header: string | null, name: string) {
  for (const part of (header ?? '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('=') }
  return ''
}

/** Who is signed in, from the cookie. A change-making request must also carry our header, which another website cannot add. */
export function sessionAuth(repo: Repository, now: () => number = Date.now) {
  return async (req: Request): Promise<Staff | null> => {
    const token = readCookie(req.headers.get('cookie'), COOKIE)
    if (!token) return null
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.get('x-atelevi') !== '1') return null
    const hash = await sha256(token)
    const s = await repo.sessionByHash(hash)
    if (!s) return null
    const t = now()
    if (t > s.expiresAt || t - s.lastSeen > IDLE_MINUTES * 60_000) { await repo.deleteSession(hash); return null }
    const p = await repo.profileById(s.profileId)
    if (!p || !p.active) { await repo.deleteSession(hash); return null }
    if (t - s.lastSeen > 60_000) await repo.touchSession(hash, t)
    return { id: p.id, role: p.role, name: p.displayName, username: p.username, email: p.email, mustChangePassword: p.mustChangePassword, sessionHash: hash }
  }
}

const COMMON = ['password', 'qwerty', '123456', '12345678', 'letmein', 'welcome', 'atelevi', 'boracay', 'iloveyou', 'admin']
/** Returns what is wrong with a password, or null if it is fine. */
export function passwordProblem(pw: string, username: string): string | null {
  if (pw.length < 10) return 'Use at least 10 characters.'
  if (new TextEncoder().encode(pw).length > 72) return 'Use at most 72 characters.'
  const low = pw.toLowerCase()
  if (username && low.includes(username.toLowerCase())) return 'The password should not contain the username.'
  if (COMMON.some((c) => low.includes(c))) return 'That password is too easy to guess. Try a few unrelated words.'
  if (new Set(pw).size < 5) return 'Use a mix of different characters.'
  return null
}
