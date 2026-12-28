import { useEffect, useMemo, useRef, useState } from 'react'
import { BedDouble, ChevronLeft, ChevronRight, Copy, LogIn, LogOut, Moon, X } from 'lucide-react'
import { Button, Notice, toast } from '../ui'
import { ApiError, staffApi } from '../lib/staffApi'
import { copyText } from '../guest/Sent'
import { RoomGrid, type Cal } from './RoomCalendars'
import { useAccess } from './access'
import { MARK_LABEL, STAY_MARKS, type StayMark } from '@atelevi/domain/staymarks'

type Stay = Cal['stays'][number]
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const nights = (s: Stay) => Math.round((Date.parse(s.to) - Date.parse(s.from)) / 86_400_000)
const longDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const shortDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
const monthLabel = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const shift = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number), t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}` }
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** What is happening on one day, from the stays. A stay covers its check-in night up to, not including, its check-out day. */
export function dayInfo(stays: Stay[], d: string) {
  return {
    arriving: stays.filter((s) => s.from === d), leaving: stays.filter((s) => s.to === d),
    staying: stays.filter((s) => s.from < d && d < s.to), inHouse: stays.filter((s) => s.from <= d && d < s.to),
  }
}

function StayCard({ s, roomName, kind, today, onMark }: { s: Stay; roomName: string; kind: 'in' | 'out' | 'stay'; today: string; onMark?: (s: Stay, m: StayMark | null) => void }) {
  const extra = s.text.split('\n').slice(1).map((x) => x.trim()).filter(Boolean)
  return (
    <article className={`cal-stay cal-stay--${kind} ${s.mark ? `is-${s.mark}` : ''}`}>
      <header><strong>{s.who || 'Booked'}</strong><span className="cal-room"><BedDouble size={13} /> {roomName}</span></header>
      {s.mark && <p className={`cal-mark cal-mark--${s.mark}`}>{MARK_LABEL[s.mark]}{s.markBy ? ` · ${s.markBy}` : ''}</p>}
      <p>{shortDay(s.from)} to {shortDay(s.to)} · {nights(s)} night{nights(s) === 1 ? '' : 's'}{s.pax ? ` · ${s.pax}` : ''}</p>
      {extra.length > 0 && <p className="cal-note">{extra.join(' · ')}</p>}
      {onMark && (
        <div className="cal-marks" role="group" aria-label={`Mark ${s.who || 'booking'}`}>
          {STAY_MARKS.map((m) => <button key={m} type="button" className={`cal-markbtn cal-markbtn--${m} ${s.mark === m ? 'on' : ''}`} aria-pressed={s.mark === m} disabled={s.from > today} title={s.from > today ? 'Available from the arrival day' : s.mark === m ? 'Tap again to clear' : undefined} onClick={() => onMark(s, s.mark === m ? null : m)}>{MARK_LABEL[m]}</button>)}
        </div>
      )}
      {s.ref && <button type="button" className="cal-ref" onClick={() => void copyText(s.ref).then(() => toast('Reference copied'))} aria-label={`Copy reference ${s.ref}`}>{s.ref} <Copy size={12} /></button>}
    </article>
  )
}

/** The staff calendar: a month at a glance, and everything about a day when you click it. */
export function StaffCalendar() {
  const [cal, setCal] = useState<Cal | null>(null), [bad, setBad] = useState(''), [month, setMonth] = useState(''), [day, setDay] = useState(''), [view, setView] = useState<'month' | 'rooms'>('month')
  const panel = useRef<HTMLElement>(null), access = useAccess(), canMark = access.can('inquiries', 'edit') || access.can('planner', 'edit')
  const mark = async (s: Stay, m: StayMark | null) => {
    try { const r = await staffApi.markStay(s.key, m); setCal((c) => c && { ...c, stays: c.stays.map((x) => (x.key === s.key ? { ...x, mark: r.mark, markBy: r.by } : x)) }) }
    catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save. Try again.') }
  }
  useEffect(() => { staffApi.roomCalendar().then((c) => { setCal(c); setMonth(c.today.slice(0, 7)); setDay(c.today) }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the calendar.')) }, [])
  const rooms = cal?.rooms ?? [], names = useMemo(() => new Map(rooms.map((r) => [r.id, r.name])), [rooms])
  const cells = useMemo(() => {
    if (!month) return []
    const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1).getDay(), n = new Date(y, m, 0).getDate()
    return [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => iso(y, m, i + 1))] as (string | null)[]
  }, [month])
  if (bad) return <Notice tone="danger" title="That did not work">{bad}</Notice>
  if (!cal) return <p className="muted-note" aria-busy="true">Loading…</p>
  const pick = (d: string) => { setDay(d); if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7)); if (window.innerWidth < 900) setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }
  const info = day ? dayInfo(cal.stays, day) : null, total = rooms.length
  const busyRooms = new Set(info?.inHouse.map((s) => s.roomId)), free = rooms.filter((r) => !busyRooms.has(r.id))
  return (
    <div className="cal">
      <div className="cal-bar">
        <div className="cal-nav">
          <Button variant="secondary" aria-label="Previous month" onClick={() => setMonth(shift(month, -1))}><ChevronLeft size={16} /></Button>
          <h2>{monthLabel(month)}</h2>
          <Button variant="secondary" aria-label="Next month" onClick={() => setMonth(shift(month, 1))}><ChevronRight size={16} /></Button>
          <Button variant="secondary" onClick={() => { setMonth(cal.today.slice(0, 7)); setDay(cal.today) }}>Today</Button>
        </div>
        <div className="seg" role="group" aria-label="Calendar view"><button type="button" className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Month</button><button type="button" className={view === 'rooms' ? 'on' : ''} onClick={() => setView('rooms')}>By room</button></div>
      </div>
      <div className="cal-legend"><span><i className="dot dot--in" /> Arriving</span><span><i className="dot dot--out" /> Leaving</span><span><i className="dot dot--stay" /> Staying</span></div>
      <div className="cal-body">
        <div className="cal-main">
          {view === 'month' ? (
            <div className="cal-month" role="grid" aria-label={monthLabel(month)}>
              {WEEK.map((w) => <div key={w} className="cal-dow" role="columnheader">{w}</div>)}
              {cells.map((d, i) => {
                if (!d) return <div key={`b${i}`} className="cal-cell is-blank" />
                const x = dayInfo(cal.stays, d), pct = total ? Math.round((x.inHouse.length / total) * 100) : 0
                return (
                  <button key={d} type="button" role="gridcell" className={`cal-cell ${d === cal.today ? 'is-today' : ''} ${d === day ? 'is-picked' : ''}`} onClick={() => pick(d)} aria-label={`${longDay(d)}: ${x.arriving.length} arriving, ${x.leaving.length} leaving, ${x.inHouse.length} of ${total} rooms occupied`}>
                    <span className="cal-num">{Number(d.slice(8))}</span>
                    <span className="cal-chips">
                      {x.arriving.length > 0 && <span className="chip-in"><LogIn size={11} /> {x.arriving.length}</span>}
                      {x.leaving.length > 0 && <span className="chip-out"><LogOut size={11} /> {x.leaving.length}</span>}
                    </span>
                    <span className="cal-occ" aria-hidden><i style={{ width: `${pct}%` }} /></span>
                    <small>{x.inHouse.length}/{total}</small>
                  </button>
                )
              })}
            </div>
          ) : <RoomGrid cal={cal} month={month} onDay={pick} picked={day} />}
        </div>
        <aside className="cal-panel" ref={panel} aria-label="Selected day">
          {info ? (
            <>
              <header><div><h3>{longDay(day)}</h3><p className="row-sub"><Moon size={13} /> {info.inHouse.length} of {total} rooms occupied · {total - info.inHouse.length} free</p></div><button type="button" className="icon-btn" aria-label="Close day" onClick={() => setDay('')}><X size={16} /></button></header>
              <div className="cal-occ cal-occ--big" aria-hidden><i style={{ width: `${total ? (info.inHouse.length / total) * 100 : 0}%` }} /></div>
              <div className="cal-counts"><span><strong>{info.arriving.length}</strong> arriving</span><span><strong>{info.leaving.length}</strong> leaving</span><span><strong>{info.staying.length}</strong> staying</span></div>
              {info.arriving.length > 0 && <section><h4>Arriving</h4>{info.arriving.map((s) => <StayCard key={s.key} s={s} roomName={names.get(s.roomId) ?? s.roomId} kind="in" today={cal.today} onMark={canMark ? mark : undefined} />)}</section>}
              {info.leaving.length > 0 && <section><h4>Leaving</h4>{info.leaving.map((s) => <StayCard key={s.key} s={s} roomName={names.get(s.roomId) ?? s.roomId} kind="out" today={cal.today} onMark={canMark ? mark : undefined} />)}</section>}
              {info.staying.length > 0 && <section><h4>Staying</h4>{info.staying.map((s) => <StayCard key={s.key} s={s} roomName={names.get(s.roomId) ?? s.roomId} kind="stay" today={cal.today} onMark={canMark ? mark : undefined} />)}</section>}
              {info.inHouse.length + info.leaving.length === 0 && <p className="muted-note">No bookings on this day.</p>}
              <section><h4>Free rooms</h4>{free.length ? <p className="cal-free">{free.map((r) => <span key={r.id}>{r.name}</span>)}</p> : <p className="muted-note">Every room is taken.</p>}</section>
            </>
          ) : <p className="muted-note">Click a day to see who is arriving, leaving and staying, and which rooms are free.</p>}
        </aside>
      </div>
    </div>
  )
}
