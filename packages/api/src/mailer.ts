// Sends the sign-in codes. The pilot uses a small Google Apps Script web app (free, sends from your own Gmail);
// later this can be swapped for any email service without touching the rest of the API.
export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(m: Mail): Promise<void> }

export function scriptMailer(url: string | undefined, secret: string | undefined, f: typeof fetch = (i, n) => fetch(i, n)): Mailer {
  return {
    async send(m) {
      if (!url || !secret) throw new Error('mailer not configured')
      const res = await f(url.trim(), { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: secret.trim(), ...m }), redirect: 'follow' })
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean }
      if (!res.ok || out.ok !== true) throw new Error('mail not sent')
    },
  }
}
