import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Flame, Minus, Plus, Sparkles, Star, Users, Waves, X } from 'lucide-react'
import { createStore } from './lib/store'
import { app } from './state'
import { t } from './i18n'

export const peso = (value: number) => `₱${value.toLocaleString('en-PH')}`

// ---------- hash router: works on any static host and keeps the browser Back button honest ----------
// a search result or shared link can be a plain address like /rooms: the app keeps its pages after the # (so the staff pages and old links keep working)
if (typeof window !== 'undefined' && !window.location.hash && ['/rooms', '/services', '/transfers', '/activities', '/packages', '/explore'].includes(window.location.pathname.replace(/\/+$/, ''))) window.history.replaceState(null, '', '/#' + window.location.pathname.replace(/\/+$/, ''))
const readHash = () => (window.location.hash.replace(/^#/, '') || '/')
const route = createStore<string>(readHash())
// the pages the guest has been through, so Back and X can return to where they came from (and fall back to a sensible page after a shared link)
const trail: string[] = [readHash()]
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => {
  const p = readHash()
  if (trail.length > 1 && trail[trail.length - 2] === p) trail.pop(); else if (trail[trail.length - 1] !== p) trail.push(p)
  route.set(p)
})
/** Back / X: return to the page the guest came from; with no earlier page (a shared link, a refresh) go to `fallback`. */
export const goBack = (fallback: string) => { if (trail.length > 1) { window.history.back(); window.scrollTo({ top: 0 }) } else go(fallback) }
export const usePath = () => route.use()
export const go = (path: string) => {
  if (readHash() === path) { window.scrollTo({ top: 0 }); return }
  window.location.hash = path
  window.scrollTo({ top: 0 })
}

/** Glide the page down to an element, slowly enough to follow with the eye (it just jumps when the guest prefers less motion). */
export function slowScrollTo(el: Element, ms = 1500) {
  const header = (document.querySelector('.site-header') as HTMLElement | null)?.offsetHeight ?? 0
  const from = window.scrollY, to = Math.max(0, el.getBoundingClientRect().top + from - header - 16)
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || Math.abs(to - from) < 4) { window.scrollTo({ top: to }); return }
  const t0 = performance.now(), ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
  const stop = () => { cancelled = true }
  let cancelled = false
  window.addEventListener('wheel', stop, { once: true, passive: true }); window.addEventListener('touchstart', stop, { once: true, passive: true })
  const step = (now: number) => {
    if (cancelled) return
    const k = Math.min(1, (now - t0) / ms)
    window.scrollTo({ top: from + (to - from) * ease(k) })
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
/** Set when a guest taps "Book this package": the package page then glides down to the date picker. */
export const glideToDates = { pending: false }

// ---------- toast ----------
const toastStore = createStore<{ msg: string; id: number } | null>(null)
export const toast = (msg: string) => { const id = Date.now(); toastStore.set({ msg, id }); setTimeout(() => { if (toastStore.get()?.id === id) toastStore.set(null) }, 2200) }
// ---------- loading moment between a search and its results ----------
const loadingStore = createStore<string | null>(null)
/** Shows the three-dot loader for a moment, then runs the step. Used after a search so the change of page never feels abrupt. */
export function withLoading(message: string, then: () => void, ms = 850) {
  loadingStore.set(message)
  window.setTimeout(() => { then(); window.setTimeout(() => loadingStore.set(null), 160) }, ms)
}
/** The loader shows again when what the list depends on changes (dates, guests), and, with `onOpen`, when the page opens. The list is redrawn behind it. */
export function useReloadOn(key: string, message: string, onOpen = false) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; if (!onOpen) return }
    withLoading(message, () => {}, 650)
  }, [key])   // eslint-disable-line react-hooks/exhaustive-deps
}
export function LoadingOverlay() {
  const m = loadingStore.use()
  if (!m) return null
  return (
    <div className="loading-overlay" role="status" aria-live="polite">
      <div className="loading-overlay__box">
        <img src="/assets/atelevi-logo.png" alt="" width="64" height="64" />
        <div className="dots" aria-hidden="true"><i /><i /><i /></div>
        <p>{m}</p>
      </div>
    </div>
  )
}

export function Toaster() {
  const t = toastStore.use()
  return t ? <div className="toast" role="status"><Check size={16} /> {t.msg}</div> : null
}

export function Button({ children, variant = 'primary', onClick, disabled, className = '', type = 'button', title, 'aria-label': ariaLabel }: {
  children: ReactNode; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; onClick?: () => void; disabled?: boolean; className?: string; type?: 'button' | 'submit'; title?: string; 'aria-label'?: string
}) {
  return <button type={type} title={title} aria-label={ariaLabel} className={`button button--${variant} ${className}`} onClick={onClick} disabled={disabled}>{children}</button>
}

export function Brand({ compact = false, name = 'Boracay Rooms', onClick }: { compact?: boolean; name?: string; onClick?: () => void }) {
  const logo = app.use().hotel.logo
  return (
    <button className="brand" aria-label={t('Go to guest home')} onClick={onClick}>
      <span className={`brand__mark ${logo ? 'brand__mark--img' : ''}`}>{logo ? <img src={logo} alt="" /> : <Waves size={21} />}</span>
      {!compact && <span>{name}</span>}
    </button>
  )
}

export function Counter({ label, value, setValue, min = 0, max = 999, hint }: { label: string; value: number; setValue: (n: number) => void; min?: number; max?: number; hint?: string }) {
  return (
    <div className="counter">
      <span>{label}{hint && <small className="counter__hint">{hint}</small>}</span>
      <div className="counter__controls">
        <button type="button" aria-label={t('Decrease {label}', { label })} disabled={value <= min} onClick={() => setValue(Math.max(min, value - 1))}><Minus size={17} /></button>
        <strong aria-live="polite">{value}</strong>
        <button type="button" aria-label={t('Increase {label}', { label })} disabled={value >= max} onClick={() => setValue(Math.min(max, value + 1))}><Plus size={17} /></button>
      </div>
    </div>
  )
}

/** Photo with a calm fallback, so a slow or blocked image never leaves a broken icon on the page. */
export function Photo({ src, alt, className = '', focus, zoom = true }: { src?: string; alt: string; className?: string; focus?: { x: number; y: number; z?: number } | null; zoom?: boolean }) {
  const [bad, setBad] = useState(false)
  useEffect(() => setBad(false), [src])
  const [k, setK] = useState(1)
  const box = useRef<HTMLSpanElement>(null)
  const nat = useRef({ w: 0, h: 0 })
  const measure = () => { const el = box.current, { w, h } = nat.current; if (el && w && h && el.clientWidth && el.clientHeight) setK(coverFactor(w, h, el.clientWidth, el.clientHeight)) }
  useEffect(() => { const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return; const o = new ResizeObserver(measure); o.observe(el); return () => o.disconnect() }, [src, focus?.z])
  if (!src || bad) return <div className={`photo-fallback ${className}`} role="img" aria-label={alt}><Waves size={28} /><span>{alt}</span></div>
  // zoom 100% fills the frame (the photo is cropped to fit); lower shows more of it, down to the whole photo; higher moves in closer.
  // The photo is always drawn "whole" and scaled by zoom x k, where k is how much bigger "fills the frame" is than "whole photo", so the slider is smooth.
  // Where the whole photo does not fill the frame, a soft blur of the same photo fills the rest.
  if (zoom && focus?.z && focus.z !== 1) {
    const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const
    const pos = `${focus.x}% ${focus.y}%`
    return (
      <span ref={box} className={className} style={{ position: 'relative', display: 'block', overflow: 'hidden', background: 'var(--sand-100)' }}>
        {focus.z * k < k && <img src={src} alt="" aria-hidden style={{ ...fill, objectFit: 'cover', objectPosition: pos, filter: 'blur(18px)', transform: 'scale(1.15)' }} />}
        <img src={src} alt={alt} style={{ ...fill, objectFit: 'contain', objectPosition: pos, transform: `scale(${focus.z * k})`, transformOrigin: pos }} loading="lazy" onError={() => setBad(true)}
          onLoad={(e) => { nat.current = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }; measure() }} />
      </span>
    )
  }
  const style = focus ? { objectPosition: `${focus.x}% ${focus.y}%` } : undefined
  return <img className={className} src={src} alt={alt} style={style} loading="lazy" onError={() => setBad(true)} />
}

/** How much bigger the photo is when it fills a frame than when the whole photo is shown in it. */
export function coverFactor(imgW: number, imgH: number, boxW: number, boxH: number) {
  const r = imgW / imgH, f = boxW / boxH
  return Math.max(f / r, r / f)
}

/** Windows open on top of each other (a room's details over a package): Esc closes only the one on top. */
const openModals: object[] = []
export function Modal({ title, onClose, children, wide = false, glass = false, full = false, narrow = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; glass?: boolean; full?: boolean; /** keep the title and the content in one centred column */ narrow?: boolean }) {
  const me = useRef({}).current
  useEffect(() => { openModals.push(me); return () => { openModals.splice(openModals.indexOf(me), 1) } }, [me])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && openModals[openModals.length - 1] === me) onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose, me])
  // a full-screen window starts under the site header (wherever it is right now, with or without the banner above it) so the menu is always in reach
  const [top, setTop] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!full) return
    const head = document.querySelector('.site-header'), before = document.body.style.overflow
    if (head) window.scrollBy({ top: head.getBoundingClientRect().top, behavior: 'instant' }) // bring the header to the top of the screen, where it stays
    setTop(Math.max(0, Math.round(head?.getBoundingClientRect().bottom ?? 0))); document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [full])
  return (
    <div className={`modal-backdrop ${glass ? 'modal-backdrop--glass' : ''}${full ? ' modal-backdrop--full' : ''}`} style={top !== undefined ? { top } : undefined} onClick={onClose}>
      <div className={`modal ${wide ? 'modal--wide' : ''}${full ? ' modal--full' : ''}${narrow ? ' modal--narrow' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal__head"><h2>{title}</h2><button className="icon-button" aria-label={t('Close')} onClick={onClose}><X /></button></div>
        {children}
      </div>
    </div>
  )
}

export function Notice({ tone, title, children, icon }: { tone: 'info' | 'warning' | 'danger' | 'success'; title: string; children?: ReactNode; icon?: ReactNode }) {
  return <div className={`notice ${tone}`}>{icon}<span><strong>{title}</strong>{children}</span></div>
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><i /><span>{label}</span></label>
  )
}

export const statusClass = (s: string) => `status status--${s.toLowerCase().replace(/ .*/, '')}`

/** The small tag on a room photo (Popular choice, Family favorite...). It carries a matching icon so it reads at a glance, and is translated when the text is one the site knows. */
const badgeIcon = (text: string) => /favou?rite|best value|top|recommend/i.test(text) ? Star : /group|barkada|family|big/i.test(text) ? Users : /popular|hot|best ?seller|trending/i.test(text) ? Flame : Sparkles
/** Style variables for a tag of the given colour: the fill (a little see-through), readable text (dark on light colours, white on dark ones) and the glow. */
export function badgeVars(hex?: string): CSSProperties | undefined {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return undefined
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  const dark = `rgb(${Math.round(r * .18)}, ${Math.round(g * .18)}, ${Math.round(b * .18)})`
  return { ['--bb' as string]: `rgba(${r}, ${g}, ${b}, .9)`, ['--bt' as string]: lum > 0.5 ? dark : '#fff', ['--bglow' as string]: `rgba(${r}, ${g}, ${b}, .45)` }
}
export function RoomBadge({ text, color }: { text: string; color?: string }) {
  const Icon = badgeIcon(text)
  return <em className="room-badge" style={badgeVars(color)}><Icon size={13} aria-hidden /><span>{t(text)}</span></em>
}
