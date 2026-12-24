import { warmTurnstile } from './Turnstile'
import { CapacityAlert } from './CapacityAlert'
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, CalendarCheck, ChevronDown, CircleHelp, Search, ShieldCheck, Sparkles, Users, X } from 'lucide-react'
import { app, clampRooms, minRooms, patchSearch, raisedAfter, search, type Search as SearchState } from '../state'
import { fmtWeekday, nightsBetween } from '@atelevi/domain/dates'
import { Button, Counter, go, withLoading } from '../ui'
import { DatePicker } from './DatePicker'
import { refreshAvailability } from '../live'
import { guestsText, nightsText, roomsText, t } from '../i18n'

export { guestsText }
type Stay = Pick<SearchState, 'checkIn' | 'checkOut' | 'adults' | 'kids' | 'rooms' | 'raisedFrom'>
const stayOf = (x: SearchState): Stay => ({ checkIn: x.checkIn, checkOut: x.checkOut, adults: x.adults, kids: x.kids, rooms: x.rooms, raisedFrom: x.raisedFrom ?? 0 })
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

const ageText = (n: number) => (n === 0 ? t('Under 1') : t(n === 1 ? '1 year' : '{n} years', { n }))

/** A child's age: shows the chosen age, and opens a short list that scrolls (never all 18 at once). */
function AgePicker({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { warmTurnstile() }, []) // start the security check now, so Send is instant later
  useEffect(() => { // show the chosen age in the middle of the list, without moving the page
    const box = list.current, on = box?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (open && box && on) box.scrollTop = on.offsetTop - box.clientHeight / 2 + on.clientHeight / 2
  }, [open])
  return (
    <div className="age-field" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}>
      <span>{label}</span>
      <button type="button" className="age-button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>{ageText(value)}<ChevronDown size={16} /></button>
      {open && (
        <div className="age-list" role="listbox" aria-label={label} ref={list}>
          {Array.from({ length: 18 }, (_, n) => <button key={n} type="button" role="option" aria-selected={n === value} className={n === value ? 'on' : ''} onClick={() => { onChange(n); setOpen(false) }}>{ageText(n)}</button>)}
        </div>
      )}
    </div>
  )
}

/** `roomId`: the calendar shows only that one room's availability. */
export function SearchPanel({ compact = false, onDone, hideSubmit = false, applyOnly = false, deferred = applyOnly, roomId, hideRooms = false }: { applyOnly?: boolean; /** edits wait for the search button (the results and package pages, where a change reloads the page) */ deferred?: boolean; compact?: boolean; onDone?: () => void; hideSubmit?: boolean; roomId?: string; /** the package page and a single room's page choose rooms their own way */ hideRooms?: boolean }) {
  const live = search.use()
  // What the guest is changing (dates and guests) waits here until they press the search button, so nothing reloads while they edit.
  const [d, setD] = useState(() => stayOf(live))
  const stamp = JSON.stringify(stayOf(live))
  useEffect(() => { setD(stayOf(live)) }, [stamp]) // the page changed the stay itself (an open date, a chip): follow it
  const s = deferred ? { ...live, ...d } : live
  const edit = (p: Partial<Stay>) => !deferred ? patchSearch({ ...p, selected: [], split: {} }) : setD((prev) => { const n = { ...prev, ...p }; return { ...n, rooms: clampRooms(app.get(), n.adults, n.rooms), raisedFrom: raisedAfter(prev.raisedFrom ?? 0, p, n) } })
  const [dateOpen, setDateOpen] = useState(false)
  const [want, setWant] = useState<{ step: 'in' | 'out'; n: number }>({ step: 'in', n: 0 })
  const [draft, setDraft] = useState({ a: '', b: '' }) // what is picked in the open calendar, shown in the boxes straight away
  const pick: 'in' | 'out' = !draft.a || draft.b ? 'in' : 'out' // which of the two date boxes the calendar is waiting for
  const shownIn = dateOpen ? draft.a : s.checkIn, shownOut = dateOpen ? draft.b : s.checkOut
  const [guestOpen, setGuestOpen] = useState(false)
  const [error, setError] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const finishDates = useRef<(() => void) | null>(null)
  const hasDates = !!s.checkIn && !!s.checkOut
  const step = !hasDates ? 1 : !s.guestsSeen ? 2 : 3
  const guide = !compact && !s.tipsOff

  // the "Check availability" button asks the main search box to come into view and open its calendar; a page with its own date box (a package) asks the same with atelevi:dates
  useEffect(() => {
    const name = compact ? 'atelevi:dates' : 'atelevi:search'
    const go = () => {
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      panel.current?.scrollIntoView({ block: compact ? 'center' : 'start', behavior: calm ? 'auto' : 'smooth' })
      window.setTimeout(() => { setWant((w) => ({ step: 'in', n: w.n + 1 })); setDateOpen(true) }, calm ? 0 : 450)
    }
    window.addEventListener(name, go)
    return () => window.removeEventListener(name, go)
  }, [compact])

  // when a box opens, bring it to the middle of the screen
  useEffect(() => {
    if (!dateOpen && !guestOpen) return
    const id = requestAnimationFrame(() => centerInView(panel.current?.querySelector('.popover')))
    return () => cancelAnimationFrame(id)
  }, [dateOpen, guestOpen])
  // Check-in and Check-out are two boxes for one calendar. The box that is waiting is highlighted, and picking a check-in moves on to the check-out.
  const openDate = (which: 'in' | 'out') => {
    if (guestOpen) closeGuests()
    if (!dateOpen) { setWant((w) => ({ step: which, n: w.n + 1 })); setDateOpen(true) }
    else if (which === pick) finishDates.current?.()
    else setWant((w) => ({ step: which, n: w.n + 1 }))
  }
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
  const commit = () => { if (deferred && JSON.stringify(d) !== stamp) patchSearch({ ...d, ...reset }) }
  const setKids = (n: number) => edit({ kids: n > s.kids.length ? [...s.kids, ...Array(n - s.kids.length).fill(8)] : s.kids.slice(0, n), })
  const submit = () => {
    if (!s.checkIn || !s.checkOut) { setError(t('Choose your check-in and check-out dates first.')); setDateOpen(true); return }
    setError(''); commit()
    if (applyOnly) { setGuestOpen(false); return }
    onDone?.()
    void refreshAvailability() // look at the latest booked nights, in case this page has been open for a while
    withLoading(t('Checking rooms for your dates'), () => {
      go('/results')
      if (location.hash.replace(/^#/, '').split('?')[0] === '/results') window.setTimeout(scrollToResults, 40) // already on the results: no page change happens, so move there ourselves
    })
  }
  return (
    <div ref={panel} id={compact ? undefined : 'find-your-room'} className={`search-panel ${compact ? 'search-panel--compact' : ''}`}>
      {!compact && (
        <div className="search-panel__heading">
          <div><span className="eyebrow">{t('Find your room')}</span><h2>{t('When are you coming?')}</h2></div>
          <span className="best-rate"><ShieldCheck size={18} /> {t('Clear, real prices')}</span>
        </div>
      )}
      <div className="search-grid">
        <div className="date-pair">
          <button type="button" data-tour="checkin" className={`field ${guide && step === 1 ? 'field--guide' : ''} ${dateOpen && pick === 'in' ? 'field--active' : ''}`} onClick={() => openDate('in')} aria-expanded={dateOpen}>
            <CalendarDays /><span><small>{t('Check-in')}</small><strong>{shownIn ? fmtWeekday(shownIn) : t('Choose a date')}</strong></span>
          </button>
          <button type="button" className={`field ${dateOpen && pick === 'out' ? 'field--active' : ''}`} onClick={() => openDate('out')} aria-expanded={dateOpen}>
            <CalendarCheck /><span><small>{t('Check-out')}{shownIn && shownOut ? ` · ${nightsText(nightsBetween(shownIn, shownOut))}` : ''}</small><strong>{shownOut ? fmtWeekday(shownOut) : t('Choose a date')}</strong></span>
          </button>
        </div>
        <button data-tour="guests" className={`field ${guide && step === 2 ? 'field--guide' : ''}`} onClick={() => { if (dateOpen) finishDates.current?.(); if (guestOpen) closeGuests(); else setGuestOpen(true) }} aria-expanded={guestOpen}>
          <Users /><span><small>{t('Guests')}</small><strong>{guestsText(s.adults, s.kids)}{!hideRooms && ` · ${roomsText(s.rooms)}`}</strong></span><ChevronDown />
        </button>
        <label className="field promo-field" onFocusCapture={(e) => centerInView(e.currentTarget)}><Sparkles /><span><small>{t('Promo code')}</small><input placeholder={t('Optional')} value={s.promo} onChange={(e) => patchSearch({ promo: e.target.value.toUpperCase() })} /></span></label>
        {(!hideSubmit || applyOnly) && <Button className={`${guide && step === 3 ? 'button--guide' : ''}${compact ? (applyOnly ? ' tour-apply' : '') : ' tour-search'}`} onClick={submit}><Search size={19} /> {applyOnly ? t('Search dates') : t('Search rooms')}</Button>}
      </div>
      {guide && step < 3 && !dateOpen && !guestOpen && (
        <div className={`guide guide--${step}`} role="status">
          <span className="guide__step">{t('Step {step} of 3', { step })}</span>
          <p>{step === 1 ? t('Start here. Tap Check-in, pick the day you arrive, then the day you leave.') : step === 2 ? t('Next, check who is coming. We started with 2 adults. Change it if your group is different.') : t('All set. Tap Search rooms to see what is free and the real price.')}</p>
          {step === 2 && <button type="button" onClick={() => patchSearch({ guestsSeen: true })}>{t('Looks right')}</button>}
          <button type="button" className="guide__skip" onClick={() => patchSearch({ tipsOff: true })}>{t('Hide tips')}</button>
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      {dateOpen && <DatePicker roomId={roomId} want={want} onDraft={(a, b) => setDraft({ a, b })} finishRef={finishDates} checkIn={s.checkIn} checkOut={s.checkOut} onClose={() => setDateOpen(false)} onApply={(a, b) => { edit({ checkIn: a, checkOut: b }); setDateOpen(false) }} />}
      {guestOpen && (
        <div className="guest-popover popover" data-tour="guestbox" role="dialog" aria-label={t('Who is staying?')}>
          <div className="popover__head"><strong>{t('Who is staying?')}</strong><button className="icon-button" aria-label={t('Close')} onClick={closeGuests}><X size={19} /></button></div>
          {!hideRooms && <Counter label={t('Rooms')} hint={s.rooms > 1 ? t('We will suggest the best rooms') : t('How many rooms do you need?')} value={s.rooms} min={minRooms(app.get(), s.adults)} max={Math.min(6, Math.max(1, s.adults))} setValue={(n) => edit({ rooms: n })} />}
          {!hideRooms && <CapacityAlert asked={s.raisedFrom ?? 0} rooms={s.rooms} adults={s.adults} kids={s.kids} small />}
          <Counter label={t('Adults')} hint={t('Age 18 and up')} value={s.adults} min={1} max={MAX_ADULTS} setValue={(n) => edit({ adults: n })} />
          <Counter label={t('Kids')} hint={t('Age 0 to 17')} value={s.kids.length} max={MAX_KIDS} setValue={setKids} />
          {s.kids.map((age, i) => (
            <AgePicker key={i} label={t('Kid {n} age', { n: i + 1 })} value={age} onChange={(n) => edit({ kids: s.kids.map((k, j) => (j === i ? n : k)), })} />
          ))}
          <p>{t('Extra persons are added per room on the next page, if a room needs them.')}</p>
          <Button onClick={closeGuests}>{t('Apply guests')}</Button>
        </div>
      )}
      {!compact && <p className="helper"><CircleHelp size={15} /> {t('Prices are real and include everything shown in the breakdown.')}</p>}
    </div>
  )
}
