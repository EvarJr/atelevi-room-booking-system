import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CircleHelp, X } from 'lucide-react'
import { app, bundleOf, checkSelection, search, services, type Search } from '../state'
import { choicesDone } from './PackageChoices'
import { pageStops } from './TourPages'
import { firstServicesPath, isServicesPath, SERVICE_PATHS } from './servicePages'
import { roomsText } from '../i18n'
import { go, usePath } from '../ui'
import { t } from '../i18n'
import { useStaffMode } from './useStaffMode'

/**
 * The guided tour: the page goes dim, only the thing to do next stays bright, and an arrow says what to tap.
 * Each step knows what "done" looks like, so the tour follows the guest (and finds its place again if they go back).
 */
/** What the guest wants to book. The guide follows that path: rooms, a package, or services without a room. */
type Track = 'rooms' | 'package' | 'services'
interface Ctx { path: string; s: Search; /** the steps the guest finished with the Proceed button (the language step, a read-only step) */ seen: string[] }
interface Focus { el: HTMLElement | null; /** a second thing that stays bright with the first (the highlight covers both) */ also?: HTMLElement | null; /** a window on top of the page: it stays where it is, the page does not scroll to it */ fixed?: boolean; text: string }
interface TourStep {
  id: string
  /** where this step can be done; anywhere else the tour offers to take the guest there */
  routes: string[]
  /** a step the guest can skip */
  optional?: boolean
  /** the guest taps Proceed on the card to carry on (no action on the page is needed) */
  proceed?: boolean
  /** buttons on the card that do the tap for the guest */
  actions?: { label: () => string; run(): void }[]
  done(c: Ctx): boolean
  focus(c: Ctx): Focus
}

const q = (sel: string) => document.querySelector<HTMLElement>(sel)
const never = () => false

const LANGUAGE: TourStep = {
  // first the language: both languages in one card, because the guest has not chosen yet
  id: 'language', routes: [], proceed: true, done: ({ seen }) => seen.includes('language'),
  focus: () => ({ el: q('[data-tour="lang"]'), text: 'Which language do you want? Tap Tagalog or English here, then tap Proceed.\nAnong wika ang gusto mo? I-tap ang Tagalog o English dito, saka i-tap ang Magpatuloy.' }),
}
/** Asked once the language is set and the page does not say what the guest is booking: the three things the site does. */
const topicStep = (choose: (t: Track) => void, tourPage: () => void): TourStep => ({
  id: 'what', routes: [], done: never,
  actions: [
    { label: () => t('Book a room'), run: () => choose('rooms') },
    { label: () => t('Book a package'), run: () => { choose('package'); go('/packages') } },
    { label: () => t('Request services'), run: () => { choose('services'); go(firstServicesPath(services.get())) } },
    { label: () => t('Tour this page'), run: tourPage },
  ],
  focus: () => ({ el: null, text: t('What would you like to do? Book a room, a package (room + transfer or activity, at a saving), services only (no room), or a tour of this page.') }),
})
/** The same dates and guests steps for a room search and for a package page (both use the same search panel). */
const datesStep = (routes: string[]): TourStep => ({
  id: 'dates', routes, done: ({ s }) => !!s.checkIn && !!s.checkOut,
  focus: () => {
    const cal = q('[data-tour="calendar"]')
    const apply = q('.tour-apply'), chosen = q('[data-tour="checkin"] strong')?.textContent ?? ''
    if (!cal && apply && chosen && chosen !== t('Choose a date')) return { el: apply, text: t('Tap Search dates to see the package on your dates.') }
    if (!cal) return { el: q('[data-tour="checkin"]'), text: t('Tap here to choose your check-in and check-out dates.') }
    const picked = cal.querySelectorAll('.selected').length
    return picked >= 2 ? { el: q('[data-tour="apply"]'), text: t('Tap Apply dates to keep them.') } : { el: cal, text: picked === 1 ? t('Now tap the day you leave (check-out).') : t('Tap the day you arrive (check-in).') }
  },
})
const guestsStep = (routes: string[]): TourStep => ({
  id: 'guests', routes, done: ({ s }) => s.guestsSeen,
  actions: [{ label: () => t('Done'), run: () => q('[data-tour="guestbox"] .icon-button')?.click() }],
  focus: () => q('[data-tour="guestbox"]') ? { el: q('[data-tour="guestbox"]'), text: t('Set how many adults, kids and rooms, and the age of each kid. Tap Done when you are finished.') } : { el: q('[data-tour="guests"]'), text: t('Tap here to tell us who is staying.') },
})
const formStep = (routes: string[], text: () => string): TourStep => ({
  // typing never moves the guide on: the guest taps Proceed when the details are in (or Skip when there are none)
  id: 'form', routes, optional: true, proceed: true, done: ({ seen }) => seen.includes('form'),
  focus: () => ({ el: q('[data-tour="bookingform"]'), text: text() }),
})
const sendStep = (routes: string[], text: () => string): TourStep => ({
  id: 'send', routes, done: ({ path }) => path === '/sent',
  focus: () => ({ el: q('.tour-send')?.closest<HTMLElement>('.price-panel') ?? q('.tour-send'), text: text() }),
})

const ROOMS: TourStep[] = [
  datesStep(['/']),
  guestsStep(['/']),
  { id: 'search', routes: ['/'], done: ({ path }) => path !== '/', focus: () => ({ el: q('.tour-search'), text: t('Tap Search rooms to see what is free on your dates.') }) },
  // the guest decides which rooms: the whole list stays bright, and a group can take as many rooms as it needs
  { id: 'room', routes: ['/results'], done: ({ s }) => s.selected.length >= Math.max(1, s.rooms), focus: () => ({ el: q('[data-tour="rooms"]'), text: search.get().rooms >= 2 ? t('You asked for {rooms}. Tap Select these rooms under Best fit, or choose the rooms yourself below.', { rooms: roomsText(search.get().rooms) }) : t('Choose your room. Booking for a group? Tap Select on as many rooms as you like: you decide which ones.') }) },
  {
    id: 'place', routes: ['/results'], done: ({ s }) => s.selected.length === 0 || (() => { const c = checkSelection(app.get(), s); return c.ok || c.reason !== 'guest-mismatch' })(),
    focus: () => ({ el: q('[data-tour="selection"]'), also: q('[data-tour="rooms"]'), text: t('Your group is not fully placed yet. Select another room from the list, or use the + and − buttons to set who sleeps in each room.') }),
  },
  {
    id: 'review', routes: ['/results'], done: ({ path }) => path === '/review' || path === '/sent',
    focus: () => q('.tour-review') ? { el: q('[data-tour="selection"]') ?? q('.tour-review'), text: t('Check the price breakdown, then tap {button}.', { button: t('Review and send') }) } : { el: q('[data-tour="tray"]'), text: t('Tap here to see your rooms and the total.') },
  },
  formStep(['/review'], () => t('Optional: add your name and mobile number so we can prepare your booking faster. Tap Proceed when you are done.')),
  sendStep(['/review'], () => t('Tap here to send your inquiry. Messenger or WhatsApp opens with your details ready.')),
]

const PACKAGE: TourStep[] = [
  { id: 'pick', routes: ['/packages'], done: ({ path }) => path !== '/packages', focus: () => ({ el: q('[data-tour="packages"]'), text: t('Choose a package and tap “Customize your date and pax for this package”. The saving is already in the price.') }) },
  datesStep(['/package']),
  guestsStep(['/package']),
  // dates and guests may be left over from an earlier search: the guest checks them before choosing a room
  { id: 'recheck', routes: ['/package'], proceed: true, done: ({ seen }) => seen.includes('recheck'), focus: () => ({ el: q('[data-tour="pkgdates"]'), text: t('Check that your dates and number of guests are right. Change them here if not, then tap Proceed.') }) },
  {
    // some packages let the guest choose (an activity, a transfer): the price waits until they do
    id: 'choice', routes: ['/package'], done: ({ s }) => { const b = bundleOf(s); return !b || choicesDone(b, s.bundleChoices) },
    focus: () => ({ el: q('[data-tour="pkgchoice"]'), text: t('This package lets you choose what is included. Pick one in each group.') }),
  },
  {
    // a group that does not fit in one room: the suggested rooms (shown above the list) put the right rooms together
    id: 'room', routes: ['/package'], done: ({ s }) => s.selected.length > 0,
    focus: () => ({ el: q('[data-tour="pkgrooms"]'), also: q('[data-tour="pkgcombos"]'), text: t('Choose your room. Booking for a group? Use the suggested rooms, or tap Select room on as many rooms as you like.') }),
  },
  {
    id: 'proceed', routes: ['/package'], done: ({ path }) => path === '/review' || path === '/sent',
    focus: () => ({ el: q('[data-tour="pkgproceed"]'), text: q('[data-tour="pkgproceed"] button:disabled') ? t('Not ready yet: place every adult in a room (tap Adjust guests per room), then tap Proceed.') : t('Check the package total, then tap Proceed.') }),
  },
  formStep(['/review'], () => t('Optional: add your name and mobile number so we can prepare your booking faster.')),
  sendStep(['/review'], () => t('Tap here to send your inquiry. Messenger or WhatsApp opens with your details ready.')),
]

const SERVICES: TourStep[] = [
  { id: 'pick', routes: SERVICE_PATHS, done: ({ path }) => !isServicesPath(path), focus: () => ({ el: q('[data-tour="services"]'), text: t('Tap Request this on a service you want. Not sure? Tap Request services at the top.') }) },
  { id: 'when', routes: ['/request'], proceed: true, done: ({ seen }) => seen.includes('when'), focus: () => ({ el: q('[data-tour="reqwhen"]'), text: t('Set the first and last day, how many adults are coming, and the age of each kid. Then tap Proceed.') }) },
  {
    id: 'choice', routes: ['/request'], done: ({ s }) => { const b = bundleOf(s); return !b || choicesDone(b, s.bundleChoices) },
    focus: () => ({ el: q('[data-tour="reqchoice"]'), text: t('This package lets you choose what is included. Pick one in each group.') }),
  },
  { id: 'service', routes: ['/request'], done: ({ s }) => s.extras.length > 0 || !!bundleOf(s), focus: () => ({ el: q('[data-tour="extras"]'), text: t('Tap a service to see its choices, then add it to your request.') }) },
  formStep(['/request'], () => t('Optional: add your name and mobile number so we can prepare your request faster. Tap Proceed when you are done.')),
  sendStep(['/request'], () => t('Tap here to send your request. Messenger or WhatsApp opens with your details ready.')),
]

/** Which path the guest is on, when the page says so (a package page is a package; the request page is services). Home and the others do not say: the guest is asked. */
function trackOf(path: string, s: Search): Track | null {
  if (path === '/packages' || path === '/package') return 'package'
  if (isServicesPath(path) || path === '/request') return 'services'
  if ((path === '/results' || path === '/review') && s.bundleId && !s.noRoom) return 'package'
  if (path === '/results' || path === '/review') return 'rooms'
  return null
}
const place = (route: string) => (route === '/results' ? t('the rooms list') : route === '/review' ? t('the review page') : route === '/package' ? t('the package page') : route === '/packages' ? t('the packages page') : isServicesPath(route) ? t('the services page') : route === '/request' ? t('the request page') : t('the home page'))

const PAD = 8

/** Scrolls the page slowly (about 0.9 s, easing out) so the guest sees where it is going. Any touch, wheel or key from the guest stops it. */
let slow = 0
function slowScrollTo(top: number) {
  cancelAnimationFrame(slow)
  const from = window.scrollY, to = Math.max(0, top), calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (calm || Math.abs(to - from) < 4) { window.scrollTo(0, to); return }
  const t0 = performance.now(), ms = Math.min(1400, 600 + Math.abs(to - from) * 0.5)
  const stop = () => cancelAnimationFrame(slow)
  for (const ev of ['wheel', 'touchstart', 'keydown']) window.addEventListener(ev, stop, { once: true, passive: true })
  const step = (now: number) => { const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3); window.scrollTo(0, from + (to - from) * e); if (k < 1) slow = requestAnimationFrame(step) }
  slow = requestAnimationFrame(step)
}
/** Is the thing the guest should tap outside the screen? Then the page moves to it. */
const offscreen = (r: DOMRect) => r.bottom < 56 || r.top > window.innerHeight - 56
interface View { page?: { i: number; n: number }; proceed?: boolean; actions?: { label: string; run(): void }[]; total?: number; stepId: string; text: string; rect: { x: number; y: number; w: number; h: number } | null; away?: string; finished?: boolean; optional?: boolean; n: number }

function useTour(on: boolean, skipped: string[], seen: string[], topic: Track | null, choose: (t: Track) => void, pageTour: number | null, tourPage: () => void): View | null {
  const path = usePath().split('?')[0].replace(/\/+$/, '') || '/'
  const s = search.use()
  const [view, setView] = useState<View | null>(null)
  const last = useRef<HTMLElement | null>(null), lastScroll = useRef(0)
  const measure = useCallback(() => {
    const ctx: Ctx = { path, s: search.get(), seen }
    if (path === '/sent') { setView({ stepId: 'end', text: '', rect: null, finished: true, n: 0 }); return }
  /** Show one thing bright with its words, moving the page to it when it is out of sight. */
  const showFocus = (f: Focus, base: Omit<View, 'text' | 'rect'>) => {
    if (!f.el) { setView({ ...base, text: f.text, rect: null }); return }
    const rectOf = () => { let a = f.el!.getBoundingClientRect(); const lists = [...f.el!.querySelectorAll('.age-list, .popover, .calendar-popover')].map((e) => e.getBoundingClientRect()); for (const l of lists) { const x0 = Math.min(a.left, l.left), y0 = Math.min(a.top, l.top); a = new DOMRect(x0, y0, Math.max(a.right, l.right) - x0, Math.max(a.bottom, l.bottom) - y0) } const b = f.also?.getBoundingClientRect(); if (!b) return a; const x = Math.min(a.left, b.left), y = Math.min(a.top, b.top); return new DOMRect(x, y, Math.max(a.right, b.right) - x, Math.max(a.bottom, b.bottom) - y) }
    let r = rectOf()
    const changed = f.el !== last.current
    last.current = f.el
    // a new thing to tap, or one the guest scrolled away from: move there slowly, with the target near the middle (or its top when it is taller than the screen)
    const typing = !!f.el && f.el.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement!.tagName)
    if (!f.fixed && !typing && changed) {   // only when the guide moves to a new thing; a guest who scrolls away is never pulled back
      lastScroll.current = Date.now()
      const h = window.innerHeight
      if (changed || offscreen(r)) slowScrollTo(window.scrollY + r.top - (r.height > h * 0.7 ? 70 : Math.max(60, (h - r.height) / 2)))
    }
    r = rectOf()
    setView({ ...base, text: f.text, rect: { x: r.left, y: r.top, w: r.width, h: r.height } })
  }
    // a tour of this page: the guest is shown each part of it, one after the other
    if (pageTour != null) {
      const stops = pageStops(path)
      if (!stops.length) { setView({ stepId: 'page', text: t('There is nothing to point at on this page yet.'), rect: null, n: 0, page: { i: 0, n: 0 } }); return }
      const i = Math.min(pageTour, stops.length - 1)
      showFocus({ el: stops[i].el, also: stops[i].also, text: stops[i].text }, { stepId: `page-${i}`, n: i + 1, total: stops.length, page: { i, n: stops.length } }); return
    }
    // the steps of what the guest is booking; until we know that (home page, no choice yet) the guide asks
    const track = trackOf(path, ctx.s) ?? topic
    const list = [LANGUAGE, ...(track === 'package' ? PACKAGE : track === 'services' ? SERVICES : track === 'rooms' ? ROOMS : [topicStep(choose, tourPage)])]
    const i = list.findIndex((x) => !skipped.includes(x.id) && !x.done(ctx))
    if (i < 0) { setView({ stepId: 'end', text: '', rect: null, finished: true, n: 0 }); return }
    const step = list[i], total = track ? list.length : 0
    if (step.routes.length && !step.routes.includes(path)) { setView({ stepId: step.id, text: t('Next step: go to {place}.', { place: place(step.routes[0]) }), rect: null, away: step.routes[0], n: i + 1, total }); return }
    // a window that opened on its own (the "Add to your stay?" offer, a room's details): the guide shows it instead of hiding behind it
    const win = document.querySelector<HTMLElement>('.modal-backdrop .modal, .svc-sheet')
    const f: Focus = win
      ? { el: win, fixed: true, text: win.matches('.svc-sheet') ? t('Choose your options, then tap {button} at the bottom of this window.', { button: t(search.get().noRoom ? "Add to my request" : "Add to my stay") }) : win.querySelector('.offer-pop__actions') ? t('Optional: add a transfer or an activity to your stay, or tap {later} to carry on.', { later: t('Maybe later') }) : t('Have a look, then close this window to carry on.') }
      : step.focus(ctx)
    showFocus(f, { stepId: step.id, n: i + 1, total, optional: step.optional, proceed: step.proceed && !win, actions: win ? undefined : step.actions?.map((a) => ({ label: a.label(), run: a.run })) })
  }, [path, skipped, s, seen, topic, choose, pageTour, tourPage])
  useEffect(() => {
    if (!on) { setView(null); last.current = null; return }
    measure()
    const id = window.setInterval(measure, 180)
    window.addEventListener('resize', measure); window.addEventListener('scroll', measure, true)
    return () => { window.clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true) }
  }, [on, measure])
  return view
}

function Overlay({ v, onExit, onSkip, onProceed, onPage, onPageMove }: { v: View; onExit: () => void; onSkip: () => void; onProceed: () => void; /** start the tour of this page */ onPage: () => void; /** move along the page tour (-1 back, +1 next); past the end it returns to the guide */ onPageMove: (by: number) => void }) {
  const vw = window.innerWidth, vh = window.innerHeight
  const box = useRef<HTMLDivElement>(null), [CARD_H, setH] = useState(150)
  useLayoutEffect(() => { const h = box.current?.offsetHeight; if (h && h !== CARD_H) setH(h) })
  const r = v.rect && { x: Math.max(0, v.rect.x - PAD), y: Math.max(0, v.rect.y - PAD), w: v.rect.w + PAD * 2, h: v.rect.h + PAD * 2 }
  const stop = (e: React.SyntheticEvent) => e.stopPropagation() // taps on the dim area do nothing, and never close a calendar behind it
  const cardW = Math.min(330, vw - 24)
  let top = vh - CARD_H - 16, left = (vw - cardW) / 2, arrow: 'up' | 'down' | null = null, ax = cardW / 2
  if (r) {
    const below = r.y + r.h + 16 + CARD_H <= vh, above = r.y - 16 - CARD_H >= 0
    if (below) { top = r.y + r.h + 16; arrow = 'up' } else if (above) { top = r.y - 16 - CARD_H; arrow = 'down' }
    left = Math.min(Math.max(12, r.x + r.w / 2 - cardW / 2), vw - cardW - 12)
    ax = Math.min(Math.max(22, r.x + r.w / 2 - left), cardW - 22)
  } else { top = Math.max(16, vh / 2 - CARD_H / 2) }
  const dim = (style: React.CSSProperties) => <div className="tour-dim" style={style} onPointerDown={stop} onClick={stop} />
  return createPortal(
    <div className="tour" role="dialog" aria-live="polite" aria-label={t('Booking guide')}>
      {r ? <>
        {dim({ left: 0, top: 0, width: vw, height: r.y })}
        {dim({ left: 0, top: r.y + r.h, width: vw, height: Math.max(0, vh - r.y - r.h) })}
        {dim({ left: 0, top: r.y, width: r.x, height: r.h })}
        {dim({ left: r.x + r.w, top: r.y, width: Math.max(0, vw - r.x - r.w), height: r.h })}
        <div className="tour-ring" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
      </> : dim({ inset: 0 })}
      <div ref={box} className="tour-card" style={{ top, left, width: cardW }}>
        {arrow && <span className={`tour-arrow tour-arrow--${arrow}`} style={{ left: ax }} aria-hidden />}
        {v.finished ? (
          <>
            <strong>{t('You are all set!')}</strong>
            <p>{t('That is everything: your choices, then send. We reply on Messenger or WhatsApp to confirm.')}</p>
            <div className="tour-actions"><button className="tour-btn tour-btn--main" onClick={onExit}>{t('Close guide')}</button></div>
          </>
        ) : v.page ? (
          <>
            <small>{v.page.n ? t('Tour of this page: {n} of {m}', { n: v.n, m: v.total ?? 0 }) : t('Tour of this page')}</small>
            <p>{v.text}</p>
            <div className="tour-actions">
              {v.page.n > 0 && v.page.i < v.page.n - 1 && <button className="tour-btn tour-btn--main" onClick={() => onPageMove(1)}>{t('Next')}</button>}
              {v.page.n > 0 && v.page.i === v.page.n - 1 && <button className="tour-btn tour-btn--main" onClick={() => onPageMove(1)}>{t('Back to the guide')}</button>}
              {v.page.i > 0 && <button className="tour-btn" onClick={() => onPageMove(-1)}>{t('Back')}</button>}
              {v.page.n === 0 && <button className="tour-btn tour-btn--main" onClick={() => onPageMove(1)}>{t('Back to the guide')}</button>}
              <button className="tour-btn tour-btn--exit" onClick={onExit}><X size={15} aria-hidden /> {t('Exit guide')}</button>
            </div>
          </>
        ) : (
          <>
            {v.total ? <small>{t('Step {n} of {m}', { n: v.n, m: v.total })}</small> : null}
            <p>{v.text}</p>
            <div className="tour-actions">
              {v.proceed && <button className="tour-btn tour-btn--main" onClick={onProceed}>{t('Proceed')}</button>}
              {v.actions?.map((a) => <button key={a.label} className="tour-btn tour-btn--main" onClick={a.run}>{a.label}</button>)}
              {v.away && <button className="tour-btn tour-btn--main" onClick={() => go(v.away!)}>{t('Take me there')}</button>}
              {v.optional && !v.proceed && <button className="tour-btn" onClick={onSkip}>{t('Skip this step')}</button>}
              {v.stepId !== 'what' && v.stepId !== 'language' && <button className="tour-btn" onClick={onPage}>{t('Tour this page')}</button>}
              <button className="tour-btn tour-btn--exit" onClick={onExit}><X size={15} aria-hidden /> {t('Exit guide')}</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

/** The Guide me button (on every guest page) and the guide itself. */
export const OPEN_GUIDE = 'atelevi:open-guide'
const FAB_KEY = 'atelevi.guidePos'
const readPos = (): { x: number; y: number } | null => { try { const v = JSON.parse(localStorage.getItem(FAB_KEY) ?? 'null'); return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : null } catch { return null } }

/** The round "Guide me" button. A guest can drag it anywhere on the screen when it is in the way; it remembers where it was left. */
function GuideButton({ onOpen, blink }: { onOpen: () => void; blink: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState(readPos), drag = useRef<{ dx: number; dy: number; x0: number; y0: number; moved: boolean } | null>(null), justDragged = useRef(false)
  const clamp = (x: number, y: number) => { const r = ref.current?.getBoundingClientRect(); const w = r?.width ?? 48, h = r?.height ?? 48; return { x: Math.min(window.innerWidth - w - 4, Math.max(4, x)), y: Math.min(window.innerHeight - h - 4, Math.max(4, y)) } }
  useEffect(() => { // a turned phone or a smaller window must not leave it off screen
    const fit = () => setPos((p) => (p ? clamp(p.x, p.y) : p))
    window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit)
  }, [])
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect(); drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current; if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return
    d.moved = true; setPos(clamp(e.clientX - d.dx, e.clientY - d.dy))
  }
  const up = () => {
    const d = drag.current; drag.current = null
    if (d?.moved) { justDragged.current = true; window.setTimeout(() => { justDragged.current = false }, 50); setPos((p) => { if (p) try { localStorage.setItem(FAB_KEY, JSON.stringify(p)) } catch { /* private mode: it just resets next visit */ } return p }) }
  }
  return (
    <button ref={ref} type="button" className={`tour-fab${blink ? ' tour-fab--blink' : ''}${pos ? ' tour-fab--moved' : ''}`} style={pos ? { left: pos.x, top: pos.y, bottom: 'auto' } : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={() => { if (!justDragged.current) onOpen() }}
      aria-label={t('Guide me through booking')} title={t('Tap to open the guide. Drag to move this button.')}><CircleHelp size={22} aria-hidden /><span>{t('Guide me')}</span></button>
  )
}

/** The Guide button in the phone header, next to the Messenger icon. It tells the guide (TourHost) to open. */
export function GuideHeaderButton() {
  const staff = useStaffMode(), st = app.use()
  if (staff || st.session) return null
  return <button type="button" className="icon-button mobile-guide" aria-label={t('Guide me through booking')} onClick={() => window.dispatchEvent(new Event(OPEN_GUIDE))}><CircleHelp size={22} aria-hidden /></button>
}

export function TourHost() {
  const [on, setOn] = useState(false), [skipped, setSkipped] = useState<string[]>([]), [seen, setSeen] = useState<string[]>([]), [topic, setTopic] = useState<Track | null>(null), [page, setPage] = useState<{ path: string; i: number } | null>(null), [left, setLeft] = useState(false) // left: the guest closed the guide, so its button blinks
  const staff = useStaffMode(), st = app.use()
  const here = usePath().split('?')[0].replace(/\/+$/, '') || '/'
  const tourPage = useCallback(() => setPage({ path: here, i: 0 }), [here])
  const view = useTour(on, skipped, seen, topic, setTopic, page && page.path === here ? page.i : null, tourPage)
  // the tour of a page ends when the guest goes to another page
  useEffect(() => { if (page && page.path !== here) setPage(null) }, [here, page])
  // the guide opens by itself after every page load (a test switches that off with the noTour flag); leaving it only closes it for this load
  useEffect(() => {
    let off = false; try { off = localStorage.getItem('atelevi.noTour') === '1' } catch { /* storage blocked: open it */ }
    if (off || staff || st.session) return
    const id = window.setTimeout(() => { if (!location.hash.includes('/sent')) setOn(true) }, 1200)
    return () => window.clearTimeout(id)
  }, [staff, st.session])
  useEffect(() => { // the phone header button
    const open = () => { setSkipped([]); setSeen([]); setTopic(null); setPage(null); setLeft(false); setOn(true) }
    window.addEventListener(OPEN_GUIDE, open); return () => window.removeEventListener(OPEN_GUIDE, open)
  }, [])
  useEffect(() => {
    if (!on) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '')) { setOn(false); setLeft(true) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [on])
  if (staff || st.session) return null
  return (
    <>
      {!on && <GuideButton blink={left} onOpen={() => { setSkipped([]); setSeen([]); setTopic(null); setPage(null); setLeft(false); setOn(true) }} />}
      {on && view && <Overlay v={view} onProceed={() => setSeen((x) => [...x, view.stepId])} onExit={() => { setOn(false); setLeft(true) }} onSkip={() => setSkipped((x) => [...x, view.stepId])} onPage={tourPage} onPageMove={(by) => setPage((p) => { if (!p) return p; const n = p.i + by; return n < 0 ? p : view.page && n >= view.page.n ? null : { ...p, i: n } })} />}
    </>
  )
}
