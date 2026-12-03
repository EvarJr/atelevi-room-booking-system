import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, CircleHelp, Search, ShieldCheck, Sparkles, Users, X } from 'lucide-react'
import { patchSearch, search } from '../state'
import { fmtRange, nightsBetween } from '@atelevi/domain/dates'
import { Button, Counter, go } from '../ui'
import { DatePicker } from './DatePicker'

export const guestsText = (adults: number, kids: number[]) => `${adults} adult${adults > 1 ? 's' : ''}${kids.length ? `, ${kids.length} kid${kids.length > 1 ? 's' : ''}` : ''}`
const MAX_ADULTS = 100, MAX_KIDS = 30

/** Bring the list of rooms to the top of the screen (used after Search rooms, so the guest lands on the choosing part). */
export function scrollToResults() {
  const el = document.getElementById('choose-rooms')
  if (!el) { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); return }
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
}

/** Bring an element to the middle of the screen, unless it is a bottom sheet (those are already in view). */
export function centerInView(el: Element | null | undefined) {
  if (!el) return
  const h = el as HTMLElement
  if (getComputedStyle(h).position === 'fixed') return
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  h.scrollIntoView({ block: 'center', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' })
}

export function SearchPanel({ compact = false, onDone, hideSubmit = false }: { compact?: boolean; onDone?: () => void; hideSubmit?: boolean }) {
  const s = search.use()
  const [dateOpen, setDateOpen] = useState(false)
  const [guestOpen, setGuestOpen] = useState(false)
  const [error, setError] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const finishDates = useRef<(() => void) | null>(null)
  const hasDates = !!s.checkIn && !!s.checkOut
  const step = !hasDates ? 1 : !s.guestsSeen ? 2 : 3
  const guide = !compact && !s.tipsOff

  // the "Check availability" button asks the main search box to come into view and open its calendar
  useEffect(() => {
    if (compact) return
    const go = () => {
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      panel.current?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
      window.setTimeout(() => setDateOpen(true), calm ? 0 : 450)
    }
    window.addEventListener('atelevi:search', go)
    return () => window.removeEventListener('atelevi:search', go)
  }, [compact])

  // when a box opens, bring it to the middle of the screen
  useEffect(() => {
    if (!dateOpen && !guestOpen) return
    const id = requestAnimationFrame(() => centerInView(panel.current?.querySelector('.popover')))
    return () => cancelAnimationFrame(id)
  }, [dateOpen, guestOpen])
  const closeGuests = () => { setGuestOpen(false); patchSearch({ guestsSeen: true }) }
  // clicking away from the guests box keeps what was set (counters already apply as you change them)
  useEffect(() => {
    if (!guestOpen) return
    const away = (e: Event) => {
      const t = e.target as Element
      if (t.closest?.('.guest-popover') || t.closest?.('.search-grid .field')) return
      setGuestOpen(false); patchSearch({ guestsSeen: true })
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [guestOpen])

  const reset = { selected: [] as string[], split: {} }
  const setKids = (n: number) => patchSearch({ kids: n > s.kids.length ? [...s.kids, ...Array(n - s.kids.length).fill(8)] : s.kids.slice(0, n), ...reset })
  const submit = () => {
    if (!s.checkIn || !s.checkOut) { setError('Choose your check-in and check-out dates first.'); setDateOpen(true); return }
    setError(''); onDone?.(); go('/results')
    if (location.hash.replace(/^#/, '').split('?')[0] === '/results') window.setTimeout(scrollToResults, 40) // already on the results: no page change happens, so move there ourselves
  }
  return (
    <div ref={panel} id={compact ? undefined : 'find-your-room'} className={`search-panel ${compact ? 'search-panel--compact' : ''}`}>
      {!compact && (
        <div className="search-panel__heading">
          <div><span className="eyebrow">Find your room</span><h2>When are you coming?</h2></div>
          <span className="best-rate"><ShieldCheck size={18} /> Clear, real prices</span>
        </div>
      )}
      <div className="search-grid">
        <button className={`field ${guide && step === 1 ? 'field--guide' : ''}`} onClick={() => { if (dateOpen) finishDates.current?.(); else setDateOpen(true); if (guestOpen) closeGuests() }} aria-expanded={dateOpen}>
          <CalendarDays /><span><small>Check-in to check-out</small><strong>{s.checkIn && s.checkOut ? `${fmtRange(s.checkIn, s.checkOut)} · ${nightsBetween(s.checkIn, s.checkOut)} nights` : 'Choose dates'}</strong></span><ChevronDown />
        </button>
        <button className={`field ${guide && step === 2 ? 'field--guide' : ''}`} onClick={() => { if (dateOpen) finishDates.current?.(); if (guestOpen) closeGuests(); else setGuestOpen(true) }} aria-expanded={guestOpen}>
          <Users /><span><small>Guests</small><strong>{guestsText(s.adults, s.kids)}</strong></span><ChevronDown />
        </button>
        <label className="field promo-field" onFocusCapture={(e) => centerInView(e.currentTarget)}><Sparkles /><span><small>Promo code</small><input placeholder="Optional" value={s.promo} onChange={(e) => patchSearch({ promo: e.target.value.toUpperCase() })} /></span></label>
        {!hideSubmit && <Button className={guide && step === 3 ? 'button--guide' : ''} onClick={submit}><Search size={19} /> Search rooms</Button>}
      </div>
      {guide && !dateOpen && !guestOpen && (
        <div className={`guide guide--${step}`} role="status">
          <span className="guide__step">Step {step} of 3</span>
          <p>{step === 1 ? 'Start here. Tap the dates box, pick the day you arrive, then the day you leave.' : step === 2 ? 'Next, check who is coming. We started with 2 adults. Change it if your group is different.' : 'All set. Tap Search rooms to see what is free and the real price.'}</p>
          {step === 2 && <button type="button" onClick={() => patchSearch({ guestsSeen: true })}>Looks right</button>}
          <button type="button" className="guide__skip" onClick={() => patchSearch({ tipsOff: true })}>Hide tips</button>
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      {dateOpen && <DatePicker finishRef={finishDates} checkIn={s.checkIn} checkOut={s.checkOut} onClose={() => setDateOpen(false)} onApply={(a, b) => { patchSearch({ checkIn: a, checkOut: b, ...reset }); setDateOpen(false) }} />}
      {guestOpen && (
        <div className="guest-popover popover" role="dialog" aria-label="Who is staying?">
          <div className="popover__head"><strong>Who is staying?</strong><button className="icon-button" aria-label="Close" onClick={closeGuests}><X size={19} /></button></div>
          <Counter label="Adults" hint="Age 18 and up" value={s.adults} min={1} max={MAX_ADULTS} setValue={(n) => patchSearch({ adults: n, ...reset })} />
          <Counter label="Kids" hint="Age 0 to 17" value={s.kids.length} max={MAX_KIDS} setValue={setKids} />
          {s.kids.map((age, i) => (
            <label className="age-field" key={i}>Kid {i + 1} age
              <select value={age} onChange={(e) => patchSearch({ kids: s.kids.map((k, j) => j === i ? Number(e.target.value) : k), ...reset })}>
                {Array.from({ length: 18 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'Under 1' : n}</option>)}
              </select>
            </label>
          ))}
          <p>Extra persons are added per room on the next page, if a room needs them.</p>
          <Button onClick={closeGuests}>Apply guests</Button>
        </div>
      )}
      {!compact && <p className="helper"><CircleHelp size={15} /> Prices are real and include everything shown in the breakdown.</p>}
    </div>
  )
}
