// Small functions that talk to outside services. Each takes `fetch` as a parameter so tests can fake it.
import type { Staff } from './handler'
import { cleanUrl, serviceHeaders } from './supabase'

// Cloudflare Turnstile: the invisible bot check on the inquiry form.
export function turnstileVerifier(rawSecret: string | undefined, f: typeof fetch = fetch) {
  const secret = rawSecret?.trim()
  return async (token: string | undefined, ip: string): Promise<boolean> => {
    if (!secret) return false // not configured means closed, never open
    if (!token) return false
    const form = new URLSearchParams({ secret, response: token, remoteip: ip })
    const res = await f('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    if (!res.ok) return false
    return ((await res.json()) as { success?: boolean }).success === true
  }
}

// Staff sign-in: the browser sends the session token Supabase gave it. We ask Supabase who it belongs to,
// then look the person up in `profiles` to get the role and make sure the account is still active.
export function supabaseAuth(rawUrl: string, rawKey: string, f: typeof fetch = fetch) {
  const url = cleanUrl(rawUrl), serviceKey = rawKey.trim()
  return async (req: Request): Promise<Staff | null> => {
    const header = req.headers.get('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (!token) return null
    const who = await f(`${url}/auth/v1/user`, { headers: { apikey: serviceKey, authorization: `Bearer ${token}` } })
    if (!who.ok) return null
    const user = (await who.json()) as { id?: string }
    if (!user.id) return null
    const res = await f(`${url}/rest/v1/profiles?select=id,role,active,setup_done&id=eq.${encodeURIComponent(user.id)}&limit=1`, { headers: serviceHeaders(serviceKey) })
    if (!res.ok) return null
    const rows = (await res.json()) as { id: string; role: 'admin' | 'super'; active: boolean; setup_done: boolean }[]
    const p = rows[0]
    return p && p.active && p.setup_done ? { id: p.id, role: p.role } : null
  }
}
