import { useEffect, useState, type ReactNode } from 'react'
import { Check, Minus, Plus, Waves, X } from 'lucide-react'
import { createStore } from './lib/store'
import { app } from './state'
import { t } from './i18n'

export const peso = (value: number) => `₱${value.toLocaleString('en-PH')}`

// ---------- hash router: works on any static host and keeps the browser Back button honest ----------
const readHash = () => (window.location.hash.replace(/^#/, '') || '/')
const route = createStore<string>(readHash())
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => route.set(readHash()))
export const usePath = () => route.use()
export const go = (path: string) => {
  if (readHash() === path) { window.scrollTo({ top: 0 }); return }
  window.location.hash = path
  window.scrollTo({ top: 0 })
}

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
  if (!src || bad) return <div className={`photo-fallback ${className}`} role="img" aria-label={alt}><Waves size={28} /><span>{alt}</span></div>
  // zoom 1 fills the frame; above 1 moves in closer; below 1 shows the whole photo, smaller, and a blurred copy of the same photo fills the rest of the frame
  const out = zoom && !!focus?.z && focus.z < 1
  if (out && focus) {
    const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const
    return (
      <span className={className} style={{ position: 'relative', display: 'block', overflow: 'hidden', background: 'var(--sand-100)' }}>
        <img src={src} alt="" aria-hidden style={{ ...fill, objectFit: 'cover', objectPosition: `${focus.x}% ${focus.y}%`, filter: 'blur(18px)', transform: 'scale(1.15)' }} />
        <img src={src} alt={alt} style={{ ...fill, objectFit: 'contain', objectPosition: `${focus.x}% ${focus.y}%`, transform: `scale(${focus.z})`, transformOrigin: `${focus.x}% ${focus.y}%` }} loading="lazy" onError={() => setBad(true)} />
      </span>
    )
  }
  const style = focus ? { objectPosition: `${focus.x}% ${focus.y}%`, ...(zoom && focus.z && focus.z !== 1 ? { transform: `scale(${focus.z})`, transformOrigin: `${focus.x}% ${focus.y}%` } : {}) } : undefined
  return <img className={className} src={src} alt={alt} style={style} loading="lazy" onError={() => setBad(true)} />
}

export function Modal({ title, onClose, children, wide = false, glass = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; glass?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className={`modal-backdrop ${glass ? 'modal-backdrop--glass' : ''}`} onClick={onClose}>
      <div className={`modal ${wide ? 'modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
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
