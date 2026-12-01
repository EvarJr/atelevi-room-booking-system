// Supabase Auth, used only as a safe place to keep passwords (it hashes them with bcrypt on its own servers).
// The browser never receives a Supabase session: after the password is checked, our server issues its own.
import { cleanUrl, serviceHeaders } from './supabase'

export interface GoogleUser { id: string; email: string; verified: boolean; provider: string }
export interface Identity {
  passwordLogin(email: string, password: string): Promise<boolean>
  createUser(email: string, password: string): Promise<string>
  setPassword(authUserId: string, password: string): Promise<void>
  setEmail(authUserId: string, email: string): Promise<void>
  deleteUser(authUserId: string): Promise<void>
  userFromToken(accessToken: string): Promise<GoogleUser | null>
}

export function supabaseIdentity(rawUrl: string, rawKey: string, f: typeof fetch = (i, n) => fetch(i, n)): Identity {
  const url = cleanUrl(rawUrl), key = rawKey.trim()
  const admin = (path: string, method: string, body?: unknown) =>
    f(`${url}/auth/v1/admin/users${path}`, { method, headers: { ...serviceHeaders(key), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const must = async (res: Response, what: string) => { if (!res.ok) throw Object.assign(new Error(`${what} failed`), { status: res.status }) }
  return {
    async passwordLogin(email, password) {
      const res = await f(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { ...serviceHeaders(key), 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
      return res.ok
    },
    async createUser(email, password) {
      const res = await admin('', 'POST', { email, password, email_confirm: true })
      await must(res, 'create user')
      return ((await res.json()) as { id: string }).id
    },
    async setPassword(id, password) { await must(await admin(`/${id}`, 'PUT', { password }), 'set password') },
    async setEmail(id, email) { await must(await admin(`/${id}`, 'PUT', { email, email_confirm: true }), 'set email') },
    async deleteUser(id) { await must(await admin(`/${id}`, 'DELETE'), 'delete user') },
    async userFromToken(token) {
      const res = await f(`${url}/auth/v1/user`, { headers: { ...serviceHeaders(key), authorization: `Bearer ${token}` } })
      if (!res.ok) return null
      const u = (await res.json()) as { id?: string; email?: string; email_confirmed_at?: string | null; app_metadata?: { provider?: string }; user_metadata?: { email_verified?: boolean } }
      if (!u.id || !u.email) return null
      return { id: u.id, email: u.email.toLowerCase(), verified: Boolean(u.email_confirmed_at) || u.user_metadata?.email_verified === true, provider: u.app_metadata?.provider ?? '' }
    },
  }
}
