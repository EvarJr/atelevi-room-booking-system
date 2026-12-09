import { useCallback, useEffect, useRef, useState } from 'react'

// Cloudflare Turnstile: a bot check that stays out of the way. Public site key only; the secret lives on the server.
const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || ''
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface TurnstileApi {
  render(el: HTMLElement, o: Record<string, unknown>): string
  reset(id?: string): void
  remove(id?: string): void
}
declare global { interface Window { turnstile?: TurnstileApi } }

let loading: Promise<void> | null = null
const loadScript = () => (loading ||= new Promise<void>((resolve, reject) => {
  if (window.turnstile) return resolve()
  const s = document.createElement('script')
  s.src = SRC; s.async = true; s.defer = true
  s.onload = () => resolve(); s.onerror = () => { loading = null; reject(new Error('turnstile')) }
  document.head.appendChild(s)
}))

export const turnstileEnabled = SITE_KEY !== ''

/** Returns a box to place in the page, the current token, and a reset for after each send (a token works once). */
export function useTurnstile() {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [code, setCode] = useState('')

  useEffect(() => {
    if (!turnstileEnabled) return
    let gone = false
    loadScript().then(() => {
      if (gone || !box.current || !window.turnstile) return
      widget.current = window.turnstile.render(box.current, {
        sitekey: SITE_KEY, appearance: 'interaction-only', theme: 'light',
        callback: (t: string) => { setToken(t); setFailed(false) },
        'expired-callback': () => setToken(null),
        'error-callback': (c?: string | number) => { setToken(null); setFailed(true); setCode(String(c ?? '')); return true },
      })
    }).catch(() => { setFailed(true); setCode('script') })
    return () => { gone = true; if (widget.current && window.turnstile) window.turnstile.remove(widget.current); widget.current = null }
  }, [])

  const reset = useCallback(() => {
    setToken(null)
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current)
  }, [])

  return { box, token, failed, code, reset }
}

/** What to tell a person when the check fails, by Cloudflare's error code. */
export function checkHelp(code: string): string {
  const base = `The security check could not load${code ? ` (code ${code})` : ''}.`
  if (code.startsWith('110')) return `${base} The website address is probably not added in Cloudflare Turnstile: ask the owner to add it under Hostname management.`
  if (code.startsWith('3') || code.startsWith('6')) return `${base} Something in this browser is blocking it. Turn off ad blockers, privacy shields, antivirus web protection (like Avast) and any VPN, or try another browser or your phone data, then reload the page.`
  return `${base} Reload the page and try again, or use another browser.`
}
