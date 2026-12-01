// Small functions that talk to outside services. Each takes `fetch` as a parameter so tests can fake it.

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
