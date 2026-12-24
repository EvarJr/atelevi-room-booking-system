import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { app, availability, booking, search, visibleRooms } from '../state'
import { splitOptions } from '@atelevi/domain/split'
import { addDays, fmtMonth, fmtRange, fromDay, nightsBetween, todayIso, toDay } from '@atelevi/domain/dates'
import { Button } from '../ui'
import { activeLang, nightsText, t } from '../i18n'

const weekdays = () => (activeLang() === 'tl' ? ['Li', 'Lu', 'Ma', 'Mi', 'Hu', 'Bi', 'Sa'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'])
const monthStart = (iso: string) => iso.slice(0, 7) + '-01'
const nextMonth = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n, 1); return d.toISOString().slice(0, 10) }

/** `roomId`: show only that room's own availability (used when booking one specific room). Without it, a night counts as full only when every room is taken. */
export function DatePicker({ checkIn, checkOut, onApply, onClose, finishRef, roomId, want, onDraft }: { roomId?: string; checkIn: string; checkOut: string; onApply: (a: string, b: string) => void; onClose: () => void; finishRef?: { current: (() => void) | null }; want?: { step: 'in' | 'out'; n: number }; onDraft?: (a: string, b: string) => void }) {
  const st = app.use()
  const today = todayIso()
  const [a, setA] = useState(checkIn), [b, setB] = useState(checkOut)
  const [view, setView] = useState(monthStart(checkIn >= today ? checkIn : today))
  // months slide in from the side they came from; the box keeps the height of the tallest month seen so the popup does not jump
  const dir = useRef(0), monthsEl = useRef<HTMLDivElement>(null), tallest = useRef(0)
  const flip = (by: number) => { dir.current = by; setView(nextMonth(view, by)) }
  useLayoutEffect(() => { const el = monthsEl.current; if (!el) return; el.style.minHeight = ''; tallest.current = Math.max(tallest.current, el.offsetHeight); el.style.minHeight = `${tallest.current}px` }, [view])
  const rooms = visibleRooms(st).filter((r) => !roomId || r.id === roomId)
  const root = useRef<HTMLDivElement>(null)
  const av = useMemo(() => availability(st), [st])
  const cfg = booking.use(), guests = search.use()

  // how many rooms are taken on a given night (from the sheet plus rooms staff marked Booked)
  const takenCount = (iso: string) => rooms.filter((r) => av.isBookedOn(r.id, toDay(iso))).length

  // Room by room booking: a stay no single room can hold is still bookable when rooms can follow each other.
  const free = (x: string, y: string) => rooms.some((r) => av.roomStatus(r.id, toDay(x), toDay(y)).status === 'available')
  const movable = (x: string, y: string) => {
    if (!cfg.on || roomId || free(x, y)) return false
    const maxHere = Math.max(1, ...st.published.rooms.map((r) => r.capacity + r.maxExtra)), n = Math.max(1, Math.ceil(guests.adults / maxHere))
    return splitOptions(av, st.published.rooms, { adults: Math.ceil(guests.adults / n), kids: Math.ceil(guests.kids.length / n) }, x, y, cfg.minNights).length > 0
  }

  const cleared = useRef(false) // Clear was pressed and nothing picked since: closing the box clears the dates in the search too
  const click = (iso: string) => {
    cleared.current = false
    if (!a || (a && b)) { setA(iso); setB(''); return }
    if (iso > a) setB(iso); else { setA(iso); setB('') }
  }

  // The Check-in and Check-out boxes above tell the calendar which day to pick next.
  useEffect(() => {
    if (!want) return
    if (want.step === 'out') { if (a && b) setB('') }   // keep the check-in, pick a new check-out
    else if (a && !b) setA('')                          // start again from the check-in
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.n, want?.step])
  // after a check-in is picked the calendar moves on to the check-out by itself; the boxes above follow
  useEffect(() => { onDraft?.(a, b) }, [a, b]) // eslint-disable-line react-hooks/exhaustive-deps

  const minAll = st.published.stayRules.filter((r) => r.scope === 'all' && (!r.from || a >= r.from) && (!r.to || a <= r.to)).reduce((m, r) => Math.max(m, r.nights), 0)
  const nights = a && b ? nightsBetween(a, b) : 0
  const short = nights > 0 && nights < minAll
  const needsMove = !!a && !!b && movable(a, b)

  // Closing in any way (clicking outside, the X, another box) applies a complete choice.
  // A half-picked stay is left as it was and the box just closes.
  const latest = useRef({ a, b, short, onApply, onClose, cleared: false })
  latest.current = { a, b, short, onApply, onClose, cleared: cleared.current }
  const finish = () => {
    const { a: x, b: y, short: tooShort, onApply: apply, onClose: close, cleared: wiped } = latest.current
    if (x && y && !tooShort) apply(x, y); else if (wiped && !x && !y) apply('', ''); else close()
  }
  const finishRefLatest = useRef(finish); finishRefLatest.current = finish
  useEffect(() => {
    if (finishRef) finishRef.current = () => finishRefLatest.current()
    const away = (e: Event) => {
      const t = e.target as Element
      if (root.current?.contains(t) || t.closest?.('.search-grid .field')) return // the search boxes call finish themselves
      finishRefLatest.current()
    }
    document.addEventListener('pointerdown', away)
    return () => { document.removeEventListener('pointerdown', away); if (finishRef) finishRef.current = null }
  }, [finishRef])

  const month = (first: string) => {
    const lead = new Date(first + 'T00:00:00Z').getUTCDay()
    const count = new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0)).getUTCDate()
    return (
      <div className="dp-month" key={first}>
        <strong className="dp-title">{fmtMonth(first)}</strong>
        <div className="calendar-week">{weekdays().map((d) => <span key={d}>{d}</span>)}</div>
        <div className="calendar-grid">
          {Array.from({ length: lead }, (_, i) => <i key={'x' + i} />)}
          {Array.from({ length: count }, (_, i) => {
            const iso = fromDay(toDay(first) + i), n = takenCount(iso)
            const past = iso < today
            const full = rooms.length > 0 && n === rooms.length
            // a fully booked night cannot start a stay, but its morning can still be a check-out.
            // While picking the check-out, a day only counts if one room is free for every night of the stay (check-in to the night before it).
            const picking = !!a && !b && iso > a
            const move = picking && !free(a, iso) && movable(a, iso)
            const unreachable = picking && !free(a, iso) && !move
            const blocked = past || unreachable || (full && (!a || !!b || iso <= a))
            const cls = [
              iso === a || iso === b ? 'selected' : '',
              a && b && iso > a && iso < b ? 'range' : '',
              full ? 'booked' : n > 0 ? 'partial' : '',
              unreachable ? 'unreachable' : '',
              move ? 'move' : '',
              iso === today ? 'today' : '',
            ].join(' ')
            return <button key={iso} type="button" className={cls} disabled={blocked} onClick={() => click(iso)} aria-label={`${iso}${full ? (roomId ? ', ' + t('booked') : ', ' + t('fully booked')) : unreachable ? ', ' + t('cannot check out on this day') : n ? ', ' + t('some rooms booked') : ''}`} aria-pressed={iso === a || iso === b}>{i + 1}</button>
          })}
        </div>
      </div>
    )
  }

  return (
    <div ref={root} data-tour="calendar" className="calendar-popover popover" role="dialog" aria-label={t('Choose your dates')}>
      <div className="popover__head">
        <div><span className="eyebrow">{t('Choose your stay')}</span><strong>{!a ? t('Pick your check-in day') : !b ? t('Now pick your check-out day') : fmtRange(a, b)}</strong></div>
        <button className="icon-button" aria-label={t('Close')} onClick={finish}><X size={19} /></button>
      </div>
      <div className="dp-nav">
        <button type="button" className="icon-button" aria-label={t('Previous month')} disabled={view <= monthStart(today)} onClick={() => flip(-1)}><ChevronLeft /></button>
        <button type="button" className="icon-button" aria-label={t('Next month')} disabled={view >= monthStart(addDays(today, 540))} onClick={() => flip(1)}><ChevronRight /></button>
      </div>
      <div className={`dp-months${dir.current ? (dir.current > 0 ? ' dp-months--next' : ' dp-months--prev') : ''}`} key={view} ref={monthsEl}>{month(view)}<div className="dp-second">{month(nextMonth(view, 1))}</div></div>
      <div className="legend">{!roomId && <span><i className="legend-partial" /> {t('Some rooms booked')}</span>}{cfg.on && !roomId && <span><i className="legend-move" /> {t('Needs a room change')}</span>}<span><i className="legend-booked" /> {roomId ? t('Booked') : t('All rooms booked')}</span><span><i className="legend-selected" /> {t('Your stay')}</span></div>
      {needsMove && <p className="dp-move"><b>{t('You will change rooms during this stay.')}</b> {t('No single room is free for all these nights, so we will show you the rooms to move between. Days marked with a dot need a room change.')}</p>}
      {short && <p className="dp-warn">{t('These dates need at least {n} nights.', { n: minAll })}</p>}
      <div className="calendar-foot">
        <strong>{nights ? `${fmtRange(a, b)} · ${nightsText(nights)}` : t('No dates yet')}</strong>
        <div><Button variant="ghost" onClick={() => { cleared.current = true; setA(''); setB('') }}>{t('Clear')}</Button><span data-tour="apply" className="dp-apply"><Button disabled={!a || !b || short} onClick={() => onApply(a, b)}>{t('Apply dates')}</Button></span></div>
      </div>
    </div>
  )
}
