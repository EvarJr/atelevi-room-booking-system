import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, Minus, Pencil, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react'
import { addDays, todayIso } from '@atelevi/domain/dates'
import { FIELD_NAME, ROOM_STATUSES, STATUS_NAME, markText, type CheckState, type RoomMark, type RoomStatus } from '@atelevi/domain/roomcheck'
import { go, Notice, toast } from '../ui'
import { ApiError, staffApi, type RoomCheckRow } from '../lib/staffApi'
import { useAccess } from './access'
import { refreshRoomAlerts } from './roomCheckAlerts'

type Filter = 'all' | 'todo' | 'bad'
const FILTERS: [Filter, string][] = [['all', 'All rooms'], ['todo', 'Not checked'], ['bad', 'Does not match']]
const longDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const shortDay = (d: string) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '')
const clock = (ms: number) => new Date(ms).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
const line = (m: RoomMark) => markText({ ...m, checkOut: m.checkOut ? shortDay(m.checkOut) : '' })

/** The words and the icon for each state: never colour alone. */
const STATE: Record<CheckState, { text: string; tone: 'ok' | 'bad' | 'warn' | 'todo'; Icon: typeof CheckCircle2 }> = {
  agreed: { text: 'Matches the system', tone: 'ok', Icon: CheckCircle2 },
  mismatch: { text: 'Does not match', tone: 'bad', Icon: AlertTriangle },
  changed: { text: 'The system changed after this was proofed', tone: 'warn', Icon: ShieldAlert },
  unchecked: { text: 'Not checked yet', tone: 'todo', Icon: CircleDashed },
}

/** Room check: the front desk looks at each room and writes what is really there. The system's record sits beside it; when they agree it becomes the final record. */
export function StaffRoomCheck() {
  const access = useAccess(), canEdit = access.can('roomcheck', 'edit')
  const [today, setToday] = useState(todayIso()), [day, setDay] = useState(todayIso())
  const [rows, setRows] = useState<RoomCheckRow[] | null>(null), [bad, setBad] = useState(''), [filter, setFilter] = useState<Filter>('all'), [open, setOpen] = useState(''), [busy, setBusy] = useState('')
  const live = useRef<HTMLParagraphElement>(null)
  const load = useCallback((d: string) => { setBad(''); return staffApi.roomCheck(d).then((r) => { setRows(r.rows); setToday(r.today) }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the rooms. Try again.')) }, [])
  useEffect(() => { setRows(null); setOpen(''); void load(day) }, [day, load])
  const say = (m: string) => { if (live.current) live.current.textContent = m }
  const put = async (row: RoomCheckRow, manual: RoomMark, note = '') => {
    setBusy(row.roomId)
    try {
      const r = await staffApi.saveRoomCheck({ day, roomId: row.roomId, manual, note })
      setRows((all) => all && all.map((x) => (x.roomId === row.roomId ? r.row : x))); setOpen('')
      const msg = r.row.state === 'agreed' ? `${row.room}: matches the system. Final record saved.` : `${row.room}: does not match the system. Correct the manual record or the system record.`
      toast(msg); say(msg); void refreshRoomAlerts()
    } catch (e) { const m = e instanceof ApiError ? e.text : 'Could not save. Try again.'; toast(m); say(m) } finally { setBusy('') }
  }
  const count = useMemo(() => {
    const r = rows ?? [], c = { all: r.length, checked: 0, bad: 0 }
    for (const x of r) { if (x.record) c.checked++; if (x.state === 'mismatch' || x.state === 'changed') c.bad++ }
    return c
  }, [rows])
  const shown = (rows ?? []).filter((r) => (filter === 'all' ? true : filter === 'todo' ? !r.record : r.state === 'mismatch' || r.state === 'changed'))
  const isToday = day === today
  return (
    <div className="rc">
      <h2 className="rc__title">Room check</h2>
      <p className="muted-note rc__intro">Look at each room and say what is really there. The system's record is shown beside yours. When they agree it becomes the final record. When they do not, correct the manual record or the system record.</p>
      <nav className="rc__days" aria-label="Choose the day">
        <button type="button" className="rc__nav" onClick={() => setDay(addDays(day, -1))}><ChevronLeft aria-hidden="true" /><span>Earlier day</span></button>
        <div className="rc__day"><strong>{longDay(day)}</strong><small>{isToday ? 'Tonight' : `The night of this day${day > today ? ' (not yet)' : ''}`}</small></div>
        <button type="button" className="rc__nav" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}><span>Later day</span><ChevronRight aria-hidden="true" /></button>
        {!isToday && <button type="button" className="rc__today" onClick={() => setDay(today)}>Back to today</button>}
      </nav>
      <p className="rc__summary" role="status" aria-label="Progress"><b>{count.checked} of {count.all}</b> rooms checked{count.bad > 0 && <> · <b className="rc__badtext">{count.bad} {count.bad === 1 ? 'does' : 'do'} not match</b></>}</p>
      <div className="rc__bar" aria-hidden="true"><i style={{ width: `${count.all ? (count.checked / count.all) * 100 : 0}%` }} /></div>
      <div className="rc__filters" role="radiogroup" aria-label="Show">
        {FILTERS.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={filter === id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}{id === 'bad' && count.bad > 0 ? ` (${count.bad})` : ''}</button>)}
        <button type="button" className="rc__refresh" onClick={() => void load(day)} aria-label="Refresh the rooms"><RefreshCw aria-hidden="true" /><span>Refresh</span></button>
      </div>
      <p className="sr-only" aria-live="polite" ref={live} />
      {bad && <Notice tone="danger" title={bad} />}
      {!rows && !bad && <p className="muted-note" aria-busy="true">Loading the rooms…</p>}
      {rows && shown.length === 0 && <p className="muted-note">{filter === 'bad' ? 'Nothing is out of step. Every room that was checked matches the system.' : filter === 'todo' ? 'Every room has been checked.' : 'There are no rooms to check.'}</p>}
      <ul className="rc__list">
        {shown.map((r) => <RoomCard key={r.roomId} row={r} day={day} canEdit={canEdit} editing={open === r.roomId} busy={busy === r.roomId} onOpen={() => setOpen(r.roomId)} onClose={() => setOpen('')} onSave={(m, note) => void put(r, m, note)} />)}
      </ul>
    </div>
  )
}

function RoomCard({ row, day, canEdit, editing, busy, onOpen, onClose, onSave }: { row: RoomCheckRow; day: string; canEdit: boolean; editing: boolean; busy: boolean; onOpen: () => void; onClose: () => void; onSave: (m: RoomMark, note: string) => void }) {
  const st = STATE[row.state], rec = row.record, hid = `rc-${row.roomId}`
  const attention = row.state === 'mismatch' || row.state === 'changed'
  return (
    <li className={`rc-card rc-card--${st.tone}`} aria-labelledby={hid}>
      <div className="rc-card__head"><h3 id={hid}>{row.room}</h3><span className={`rc-state rc-state--${st.tone}`}><st.Icon aria-hidden="true" />{st.text}</span></div>
      <div className="rc-card__cols">
        <div><small>System says</small><p>{line(row.system)}</p></div>
        <div><small>Front desk says</small>{rec ? <><p>{line(rec.manual.mark)}</p><span className="rc-card__who">{rec.manual.by} · {clock(rec.manual.at)}{rec.manual.note ? ` · “${rec.manual.note}”` : ''}</span></> : <p className="rc-card__none">Nobody has checked this room yet.</p>}</div>
      </div>
      {attention && <div className="rc-card__problem" role="alert">
        <p><b>{row.state === 'changed' ? 'The system record was changed after this room was proofed.' : 'The two records differ.'}</b>{row.diff.length > 0 && <> Different: {row.diff.map((f) => FIELD_NAME[f].toLowerCase()).join(', ')}.</>}</p>
        <p>Which one is wrong? {canEdit ? 'Correct the manual record here, or correct the system record in the Planner.' : 'A person with Room check access must correct one of them.'}</p>
      </div>}
      {rec?.final && <p className="rc-card__final"><b>Final record:</b> {line(rec.final.mark)}<span> · proofed by {rec.final.by}, {clock(rec.final.at)}{rec.final.how === 'fixed' ? ' (after a correction)' : ''}</span></p>}
      {canEdit && !editing && <div className="rc-card__actions">
        {(!rec || attention) && <button type="button" className="rc-btn rc-btn--primary" disabled={busy} onClick={() => onSave(row.system, '')}><CheckCircle2 aria-hidden="true" />{busy ? 'Saving…' : 'It is the same as the system'}</button>}
        <button type="button" className="rc-btn" disabled={busy} onClick={onOpen}><Pencil aria-hidden="true" />{rec ? 'Correct the manual record' : 'It is different'}</button>
        {attention && <button type="button" className="rc-btn" onClick={() => go('/staff/planner')}>Correct the system record in the Planner</button>}
      </div>}
      {canEdit && editing && <Editor row={row} day={day} busy={busy} onClose={onClose} onSave={onSave} />}
    </li>
  )
}

function Editor({ row, busy, onClose, onSave }: { row: RoomCheckRow; day: string; busy: boolean; onClose: () => void; onSave: (m: RoomMark, note: string) => void }) {
  const start = row.record?.manual.mark ?? row.system
  const [status, setStatus] = useState<RoomStatus>(start.status), [guest, setGuest] = useState(start.guest), [pax, setPax] = useState<number>(start.pax ?? 1)
  const [checkIn, setCheckIn] = useState(start.checkIn), [checkOut, setCheckOut] = useState(start.checkOut), [note, setNote] = useState(row.record?.manual.note ?? '')
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => { first.current?.focus() }, [])
  const occ = status === 'occupied', id = `rc-e-${row.roomId}`
  const problem = occ && checkIn && checkOut && checkOut <= checkIn ? 'Check-out must be after check-in.' : ''
  const save = () => { if (problem) return; onSave({ status, guest: occ ? guest : '', pax: occ ? pax : null, checkIn: occ ? checkIn : '', checkOut: occ ? checkOut : '' }, note) }
  return (
    <form className="rc-edit" onSubmit={(e) => { e.preventDefault(); save() }} aria-label={`What is in ${row.room}`}>
      <fieldset><legend>What is in {row.room} tonight?</legend>
        <div className="rc-edit__status" role="radiogroup">
          {ROOM_STATUSES.map((s, i) => <label key={s} className={status === s ? 'on' : ''}><input ref={i === 0 ? first : undefined} type="radio" name={id} checked={status === s} onChange={() => setStatus(s)} />{STATUS_NAME[s]}</label>)}
        </div>
      </fieldset>
      {occ && <div className="rc-edit__fields">
        <label>Guest name<input value={guest} maxLength={80} autoComplete="off" onChange={(e) => setGuest(e.target.value)} placeholder="As written in the book" /></label>
        <div className="rc-edit__pax"><span id={`${id}-p`}>Number of guests</span><div role="group" aria-labelledby={`${id}-p`}><button type="button" aria-label="One fewer guest" disabled={pax <= 1} onClick={() => setPax(pax - 1)}><Minus aria-hidden="true" /></button><strong aria-live="polite">{pax}</strong><button type="button" aria-label="One more guest" disabled={pax >= 99} onClick={() => setPax(pax + 1)}><Plus aria-hidden="true" /></button></div></div>
        <label>Check-in<input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></label>
        <label>Check-out<input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></label>
      </div>}
      <label className="rc-edit__note">Note (optional)<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="For example: guest left a bag, door unlocked" /></label>
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <div className="rc-card__actions"><button type="submit" className="rc-btn rc-btn--primary" disabled={busy || !!problem}><CheckCircle2 aria-hidden="true" />{busy ? 'Saving…' : 'Save what I found'}</button><button type="button" className="rc-btn" onClick={onClose}><X aria-hidden="true" />Cancel</button></div>
    </form>
  )
}
