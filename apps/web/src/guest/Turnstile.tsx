import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'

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

// The check is started as soon as the guest opens the site, in a box the page keeps off screen, so by the time they press Send the answer is
// already there. The review page then adopts that same box (in case the check ever needs a tap) and sends at once. A token lasts a few minutes
// and renews itself; it works once, so reset() asks for the next.
type Snap = { token: string | null; failed: boolean; code: string }
let snap: Snap = { token: null, failed: false, code: '' }
const listeners = new Set<() => void>()
const publish = (p: Partial<Snap>) => { snap = { ...snap, ...p }; listeners.forEach((f) => f()) }
const holder: HTMLDivElement | null = typeof document === 'undefined' ? null : document.createElement('div')
let widget: string | null = null, started = false
if (holder) holder.className = 'bot-holder'

function start() {
  if (!turnstileEnabled || !holder || started) return
  started = true
  if (!holder.isConnected) document.body.appendChild(holder)
  loadScript().then(() => {
    if (!window.turnstile || widget) return
    widget = window.turnstile.render(holder, {
      sitekey: SITE_KEY, appearance: 'interaction-only', theme: 'light', 'refresh-expired': 'auto',
      callback: (t: string) => publish({ token: t, failed: false, code: '' }),
      'expired-callback': () => publish({ token: null }),
      'before-interactive-callback': () => holder.classList.add('bot-holder--ask'), // only when the check needs a tap: show it
      'after-interactive-callback': () => holder.classList.remove('bot-holder--ask'),
      'error-callback': (c?: string | number) => { publish({ token: null, failed: true, code: String(c ?? '') }); return true },
    })
  }).catch(() => publish({ failed: true, code: 'script' }))
}
/** Begin the check early (the home page does this once the page is idle). Safe to call again. */
export function warmTurnstile() {
  if (!turnstileEnabled || started) return
  const go = () => start()
  if ('requestIdleCallback' in window) (window as unknown as { requestIdleCallback: (f: () => void, o?: object) => void }).requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 300)
}
/** After a failure, forget it and try again from the start. */
function restart() {
  if (widget && window.turnstile) window.turnstile.remove(widget)
  widget = null; started = false; loading = null; publish({ token: null, failed: false, code: '' }); start()
}

/** Ask for a new check now (used when the first one is taking too long). */
export function retryCheck() { if (turnstileEnabled) restart() }

/** Returns a box to place in the page, the current token, and a reset for after each send (a token works once). */
export function useTurnstile() {
  const box = useRef<HTMLDivElement>(null)
  const s = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => snap, () => snap)
  useEffect(() => {
    if (!turnstileEnabled || !holder) return
    if (snap.failed) restart(); else start()
    const el = box.current; if (el) { el.appendChild(holder); holder.classList.add('bot-holder--inline') }
    return () => { holder.classList.remove('bot-holder--inline'); document.body.appendChild(holder) }
  }, [])
  const reset = useCallback(() => {
    publish({ token: null })
    if (widget && window.turnstile) window.turnstile.reset(widget)
  }, [])
  return { box, token: s.token, failed: s.failed, code: s.code, reset }
}

/** What to tell a person when the check fails, by Cloudflare's error code. */
export function checkHelp(code: string): string {
  const base = `The security check could not load${code ? ` (code ${code})` : ''}.`
  if (code.startsWith('110')) return `${base} The website address is probably not added in Cloudflare Turnstile: ask the owner to add it under Hostname management.`
  if (code.startsWith('3') || code.startsWith('6')) return `${base} Something in this browser is blocking it. Turn off ad blockers, privacy shields, antivirus web protection (like Avast) and any VPN, or try another browser or your phone data, then reload the page.`
  return `${base} Reload the page and try again, or use another browser.`
}
