import { chosenHotel, switchHotel } from '../lib/hotel'
import { DEFAULT_HOTEL } from '@atelevi/domain/hotels'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, Copy, DoorOpen, PlaneLanding, RefreshCw, Search, UserCheck, X } from 'lucide-react'
import type { InquiryStatus } from '@atelevi/domain/types'
import { describeExtra, howWithFees } from '@atelevi/domain/services'
import { addDays, fmtRange, fmtStamp, fmtWeekday, timeAgo, todayIso } from '@atelevi/domain/dates'
import { nextStep, whenIs } from '../lib/nextStep'
import { app, formats, LIVE } from '../state'
import { ApiError, staffApi, type InquiryEvent, type InquiryRow, type Person, type PreflightItem } from '../lib/staffApi'
import { RoomChoice } from './RoomChoice'
import { inboxSummary, needRoom, refreshNeedRoom } from './needRoom'
import { staffSession } from './session'
import { Button, Modal, Notice, peso, statusClass, toast } from '../ui'
import { Card, Field } from '../admin/kit'
import { dropDraft, hasDraft, readDraft, writeDraft } from '../lib/drafts'
import { loadSheetNames, sheetNames, withSheet } from '../lib/sheetNames'
import { SelectionEditor } from './SelectionEditor'
import { NightlyPrices } from './NightlyPrices'
import { buildBookingForm, buildQuotation } from '../lib/quotation'
import { buildActivityForm, buildTransferForm } from '../lib/serviceForms'
import { copyText } from '../guest/Sent'
import { ConflictsAlert, useReport } from '../admin/Conflicts'
import { PaymentBox } from './Payments'

/** The inquiry to open the next time this page shows (set by the staff card after an inquiry is made). */
export const OPEN_ONCE = 'atelevi.openInquiry'
const STATUSES: InquiryStatus[] = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked', 'Lost', 'Cancelled']

export function StaffInquiries() {
  const st = app.use()
  const [hotels, setHotels] = useState<{ id: string; name: string }[]>([]), [allHotels, setAllHotels] = useState(false)
  const here = chosenHotel() || DEFAULT_HOTEL
  useEffect(() => { staffApi.multiHotel().then((m) => (m.on ? staffApi.hotels().then((r) => setHotels(r.hotels.map((h) => ({ id: h.id, name: h.name })))) : undefined)).catch(() => undefined) }, [])
  const hotelName = (id?: string) => hotels.find((h) => h.id === id)?.name ?? id ?? ''
  const [status, setStatus] = useState(''), [q, setQ] = useState(''), [rows, setRows] = useState<InquiryRow[]>([])
  const [next, setNext] = useState<number | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(() => {
    // the staff card on the "Inquiry ready" page sends staff straight to one inquiry, to confirm the booking there
    try { const go = sessionStorage.getItem(OPEN_ONCE); if (go) { sessionStorage.removeItem(OPEN_ONCE); return go } } catch { /* private mode */ }
    const id = readDraft<string>('inq:open'); return id && hasDraft(`sel:${id}`) ? id : null
  })
  useEffect(() => { if (open) writeDraft('inq:open', open); else dropDraft('inq:open') }, [open])
  const seq = useRef(0)
  const sheet = sheetNames.use()
  useEffect(() => { void loadSheetNames() }, [])
  const roomName = (id: string) => withSheet(st.rooms.find((r) => r.id === id)?.name ?? id, sheet[id])

  const [spin, setSpin] = useState(false)
  const load = useCallback(async (more = false) => {
    const my = ++seq.current
    setLoading(true); setError('')
    try {
      const r = await staffApi.inquiries({ status, q, all: allHotels, before: more ? next ?? undefined : undefined })
      if (my !== seq.current) return
      setRows((prev) => (more ? [...prev, ...r.inquiries] : r.inquiries)); setNext(r.next)
    } catch (e) { if (my === seq.current) setError(e instanceof ApiError ? e.text : 'Could not load inquiries.') } finally { if (my === seq.current) setLoading(false) }
  }, [status, q, next, allHotels])

  // reload when a filter changes (after a short pause while typing), and quietly every minute
  useEffect(() => { const t = setTimeout(() => void load(false), q ? 300 : 0); return () => clearTimeout(t) }, [status, q, allHotels]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && !open) void load(false) }, 60_000); return () => clearInterval(t) }, [load, open])

  const need = needRoom.use(), sum = inboxSummary.use(), [onlyRoom, setOnlyRoom] = useState(false)
  const today = todayIso(Date.now())
  useEffect(() => { void refreshNeedRoom() }, [rows])
  const [recv, setRecv] = useState<'' | 'today' | '7' | '30'>('')
  const since = recv === 'today' ? Date.parse(today + 'T00:00:00+08:00') : recv ? Date.now() - Number(recv) * 86_400_000 : 0
  const shown = rows.filter((i) => (!onlyRoom || i.roomsToChoose) && i.createdAt >= since)
  const filtered = !!(status || q || onlyRoom || recv)
  const clear = () => { setStatus(''); setQ(''); setOnlyRoom(false); setRecv('') }
  const conflicts = useReport(), [showClash, setShowClash] = useState(false), clashes = LIVE ? conflicts[0]?.collisions.length ?? 0 : 0
  return (
    <div className="inq-page">
      <section aria-label="What needs attention">
        <h2 className="inq-h">Needs attention</h2>
        <div className="attention attention--tiles">
          <button type="button" className={`attention__tile ${sum.waiting ? 'is-hot' : 'is-info'} ${status === 'New' ? 'on' : ''}`} disabled={!sum.counts.New} onClick={() => { setOnlyRoom(false); setStatus(status === 'New' ? '' : 'New') }}><Clock size={20} /><b>{sum.counts.New ?? 0}</b><span>New, waiting for a reply{sum.waiting > 0 && <em>{sum.waiting} over 2 hours</em>}</span></button>
          <button type="button" className={`attention__tile ${sum.needsRoom ? 'is-warn' : ''} ${onlyRoom ? 'on' : ''}`} disabled={!sum.needsRoom} onClick={() => { setStatus(''); setOnlyRoom(!onlyRoom) }}><DoorOpen size={20} /><b>{sum.needsRoom}</b><span>Need a room chosen</span></button>
          <button type="button" className={`attention__tile ${sum.arriving ? 'is-ok' : ''} ${status === 'Booked' ? 'on' : ''}`} disabled={!sum.arriving} onClick={() => { setOnlyRoom(false); setStatus(status === 'Booked' ? '' : 'Booked') }}><PlaneLanding size={20} /><b>{sum.arriving}</b><span>Booked guests arriving in 3 days</span></button>
          {LIVE && <button type="button" className={`attention__tile ${clashes ? 'is-hot' : ''} ${showClash ? 'on' : ''}`} disabled={!clashes} onClick={() => setShowClash(!showClash)}><AlertTriangle size={20} /><b>{clashes}</b><span>Room collisions{clashes === 0 && <em>None. All clear</em>}</span></button>}
        </div>
      </section>
      {LIVE && <ConflictsAlert shared={conflicts} open={showClash} onToggle={() => setShowClash(!showClash)} />}

      <section className="dash-card inq-card" aria-label="Inquiries">
        <div className="inq-card__head">
          <div><h2 className="inq-h">Inquiries</h2><span className="inq-count" aria-live="polite">{loading && rows.length === 0 ? 'Loading…' : `${shown.length} shown${next !== null ? ', more below' : ''}`}</span></div>
          <div className="inq-card__tools"><Button variant="ghost" disabled={spin} onClick={() => { setSpin(true); const t0 = Date.now(); void load(false).finally(() => window.setTimeout(() => setSpin(false), Math.max(0, 700 - (Date.now() - t0)))) }} title="Refresh"><RefreshCw size={16} className={spin ? 'spin-once' : ''} aria-hidden="true" /> {spin ? 'Refreshing…' : 'Refresh'}</Button>{filtered && <Button variant="secondary" onClick={clear}><X size={15} /> Clear filters</Button>}</div>
        </div>
        <div className="inq-filters">
          <label className="search-box"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a reference or Messenger name" aria-label="Search by reference code or Messenger name" /></label>
          <div className="inq-filter"><span id="f-status">Status</span>
            <div className="chip-filters" role="group" aria-labelledby="f-status">
              <button className={status === '' ? 'active' : ''} aria-pressed={status === ''} onClick={() => setStatus('')}>All</button>
              {STATUSES.map((s) => <button key={s} className={status === s ? 'active' : ''} aria-pressed={status === s} onClick={() => setStatus(status === s ? '' : s)}>{s}{!!sum.counts[s] && <b className="chip-count">{sum.counts[s]}</b>}</button>)}
            </div></div>
          {hotels.length > 1 && <div className="inq-filter"><span id="f-hotel">Hotel</span>
            <div className="chip-filters" role="group" aria-labelledby="f-hotel">
              <button className={!allHotels ? 'active' : ''} aria-pressed={!allHotels} onClick={() => setAllHotels(false)}>{hotelName(here)}</button>
              <button className={allHotels ? 'active' : ''} aria-pressed={allHotels} onClick={() => setAllHotels(true)}>All hotels</button>
            </div></div>}
          <div className="inq-filter"><span id="f-recv">Received</span>
            <div className="chip-filters" role="group" aria-labelledby="f-recv">
              {([['', 'Any time'], ['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']] as const).map(([v, label]) => <button key={v} className={recv === v ? 'active' : ''} aria-pressed={recv === v} onClick={() => setRecv(v)}>{label}</button>)}
            </div></div>
        </div>
      {error && <Notice tone="danger" title={error} />}
      <div className="table-card inq-table">
        <div className="table-head"><span>Reference</span><span>Stay</span><span>Rooms</span><span>Total</span><span>Status</span><span>Received</span></div>
        {shown.map((i) => (
          <button className="table-row" key={i.id} onClick={() => { if (i.hotelId && i.hotelId !== here) { try { sessionStorage.setItem(OPEN_ONCE, i.id) } catch { /* private mode */ } switchHotel(i.hotelId === DEFAULT_HOTEL ? '' : i.hotelId) } else setOpen(i.id) }}>
            <span><strong>{i.refCode}</strong>{allHotels && <small className="row-sub hotel-tag">{hotelName(i.hotelId)}</small>}{(i.messengerName || i.contact?.messenger) && <small className="row-sub messenger-name">{i.messengerName || i.contact?.messenger}</small>}{!!i.roomsToChoose && <small className="row-sub need-room-tag"><DoorOpen size={12} /> Choose room</small>}{i.bookedByName && <small className="row-sub booked-by-tag"><UserCheck size={12} /> {i.bookedByName}</small>}</span>
            <span>{fmtRange(i.checkIn, i.checkOut)}{!['Lost', 'Cancelled'].includes(i.status) && i.checkOut >= today && <small className="row-sub row-when">Arrives {whenIs(i.checkIn, today)}</small>}<small className="row-sub">{i.quote.nights} night{i.quote.nights > 1 ? 's' : ''}, {i.adults} adult{i.adults > 1 ? 's' : ''}{i.kids.length ? `, ${i.kids.length} kid${i.kids.length > 1 ? 's' : ''}` : ''}</small></span>
            <span>{i.rooms.length ? i.rooms.map((r) => roomName(r.roomId)).join(i.rooms.some((r) => r.from) ? ' → ' : ', ') : <em className="services-only-tag">Services only</em>}</span>
            <span><strong>{peso(i.total + (i.quote.extras?.total ?? 0))}</strong>{i.quote.extras && i.quote.extras.lines.length > 0 && <small className="row-sub">+ {i.quote.extras.lines.length} extra{i.quote.extras.lines.length > 1 ? 's' : ''}</small>}</span>
            <span><span className={statusClass(i.status)}>{i.status}</span></span>
            <span>{timeAgo(i.createdAt)}<small className="row-sub">{fmtStamp(i.createdAt)}</small>{i.status === 'New' && Date.now() - i.createdAt > 2 * 3_600_000 && <small className="row-sub row-late">Waiting {Math.floor((Date.now() - i.createdAt) / 3_600_000)}h</small>}</span>
          </button>
        ))}
        {!loading && rows.length === 0 && !error && <div className="empty-row">{status || q ? 'No inquiries match this filter.' : 'No inquiries yet. New ones appear here after a guest sends one.'}</div>}
        {loading && <div className="empty-row" aria-busy="true">Loading…</div>}
      </div>
      {next !== null && !loading && <div className="load-more"><Button variant="secondary" onClick={() => void load(true)}>Show older inquiries</Button></div>}
      </section>
      {open && <InquiryDetail id={open} ids={shown.map((i) => i.id)} onGo={setOpen} onClose={() => setOpen(null)} onChanged={() => void load(false)} roomName={roomName} />}
    </div>
  )
}

function InquiryDetail({ id, ids, onGo, onClose, onChanged, roomName }: { id: string; ids: string[]; onGo: (id: string) => void; onClose: () => void; onChanged: () => void; roomName: (id: string) => string }) {
  const [data, setData] = useState<{ inquiry: InquiryRow; events: InquiryEvent[] } | null>(null)
  const [status, setStatus] = useState<InquiryStatus>('New'), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [checks, setChecks] = useState<PreflightItem[] | null>(null), [ticked, setTicked] = useState<string[]>([])
  const refresh = useCallback(async () => {
    try { const r = await staffApi.inquiry(id); setData(r); setStatus(r.inquiry.status) } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not load this inquiry.') }
  }, [id])
  useEffect(() => { void refresh() }, [refresh])

  // the system rechecks the important details whenever staff move an inquiry to Booked
  const booking = !!data && status === 'Booked' && data.inquiry.status !== 'Booked'
  const roomsKey = data ? JSON.stringify(data.inquiry.selection) + data.inquiry.checkIn + data.inquiry.checkOut + data.inquiry.total + (data.inquiry.messengerName ?? '') : ''
  useEffect(() => {
    if (!booking) { setChecks(null); return }
    let dead = false; setChecks(null); setTicked([])
    staffApi.preflight(id).then((r) => { if (!dead) setChecks(r.items) }).catch(() => { if (!dead) setChecks([]) })
    return () => { dead = true }
  }, [booking, id, roomsKey])
  const blocked = !!checks?.some((c) => c.level === 'block')
  const warns = checks?.filter((c) => c.level === 'warn') ?? []
  const allTicked = warns.every((w) => ticked.includes(w.id))
  const notReady = booking && (checks === null || blocked || !allTicked)

  const save = async () => {
    if (!data || busy || status === data.inquiry.status || notReady) return
    setBusy(true); setError('')
    try { await staffApi.setStatus(id, status, note.trim(), booking); setNote(''); toast(`Marked ${status}`); await refresh(); onChanged(); void refreshNeedRoom() }
    catch (e) {
      if (e instanceof ApiError && (e.code === 'not-ready' || e.code === 'needs-check')) { setError(e.text); void staffApi.preflight(id).then((r) => setChecks(r.items)).catch(() => undefined) }
      else setError(e instanceof ApiError && e.code === 'room-already-booked' ? 'Another booking already holds these nights. Check the other inquiry first.' : e instanceof ApiError ? e.text : 'Could not save.')
    }
    finally { setBusy(false) }
  }

  const today = todayIso(Date.now())
  const sess = staffSession.use(), superNow = sess.phase === 'in' && sess.user.role === 'super'
  const q = data?.inquiry.quote
  const canEdit = data?.inquiry.canEdit !== false // the server says who may edit; tagged to another admin means view only
  const group = (roomId: string, piece?: number) => {
    const lines = q!.lines.filter((l) => l.roomId === roomId && (piece == null || l.piece == null || l.piece === piece))
    return { room: lines.filter((l) => l.kind === 'room').reduce((a, l) => a + l.amount, 0), kids: lines.filter((l) => l.kind === 'kid').reduce((a, l) => a + l.amount, 0) }
  }
  const step = data ? nextStep(data.inquiry, today) : null
  const at = ids.indexOf(id), prev = at > 0 ? ids[at - 1] : null, nextId = at >= 0 && at < ids.length - 1 ? ids[at + 1] : null
  // arrow keys move through the inbox, unless the cursor is in a box
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' && prev) onGo(prev)
      if (e.key === 'ArrowRight' && nextId) onGo(nextId)
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [prev, nextId, onGo])
  return (
    <Modal title={data ? `Inquiry ${data.inquiry.refCode}` : 'Inquiry'} onClose={onClose} wide>
      {!data ? (error ? <Notice tone="danger" title={error} /> : <p aria-busy="true">Loading…</p>) : (
        <div className="inq-detail">
          <div className="inq-head"><span className={statusClass(data.inquiry.status)}>{data.inquiry.status}</span><span>{fmtRange(data.inquiry.checkIn, data.inquiry.checkOut)} · {q!.nights} night{q!.nights > 1 ? 's' : ''}</span><span>Received {timeAgo(data.inquiry.createdAt)}</span>
            {ids.length > 1 && at >= 0 && <span className="inq-nav" role="group" aria-label="Move through the inbox"><button type="button" className="icon-button" aria-label="Previous inquiry" disabled={!prev} onClick={() => prev && onGo(prev)}><ChevronLeft size={18} /></button><small>{at + 1} of {ids.length}</small><button type="button" className="icon-button" aria-label="Next inquiry" disabled={!nextId} onClick={() => nextId && onGo(nextId)}><ChevronRight size={18} /></button></span>}
          </div>
          {step && <div className={`next-step next-step--${step.tone}`}><strong>{step.title}</strong><span>{step.text}</span></div>}
          <div className="inq-cols">
            <div className="inq-col inq-col--do">
              <BookedBy inquiry={data.inquiry} onChanged={(r) => { setData(r); onChanged() }} />
              {data.inquiry.status !== 'Booked' && !data.inquiry.selection.some((x) => x.slot != null) && <RoomChoice inquiry={data.inquiry} disabled={!canEdit} onSaved={(r) => { setData(r); onChanged() }} />}
              <section className="inq-status-card" aria-label="Status">
                <strong>Status</strong>
                <div className="status-pills inq-status" role="radiogroup" aria-label="Change status">
                  {STATUSES.map((s) => <button key={s} type="button" role="radio" aria-checked={status === s} disabled={!canEdit} className={`${status === s ? 'on' : ''} ${s === data.inquiry.status ? 'current' : ''}`} onClick={() => setStatus(s)}>{s}{s === data.inquiry.status && <small>now</small>}</button>)}
                </div>
                <Field label="Note (optional)"><input disabled={!canEdit} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="For example: confirmed by phone" /></Field>
          {booking && (
            <div className="preflight" aria-label="Before you book">
              <strong>Before you book</strong>
              <p className="row-sub">The system rechecked this inquiry. Booking closes these nights, so other guests can no longer pick the room.</p>
              {checks === null ? <p aria-busy="true">Checking…</p> : checks.map((c) => (
                <div key={c.id} className={`preflight__row preflight__row--${c.level}`}>
                  {c.level === 'warn'
                    ? <label><input type="checkbox" checked={ticked.includes(c.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, c.id] : ticked.filter((x) => x !== c.id))} /><span><b>{c.label}</b><small>{c.detail}</small></span></label>
                    : <div><i aria-hidden="true">{c.level === 'ok' ? '✓' : '✕'}</i><span><b>{c.label}</b><small>{c.detail}</small></span></div>}
                </div>
              ))}
              {blocked && <Notice tone="danger" title="Fix the red items first">Booked stays locked until they are done.</Notice>}
              {!blocked && !allTicked && <p className="row-sub">Tick each item once you have checked it.</p>}
            </div>
          )}
                {error && <Notice tone="danger" title={error} />}
                <Button className="inq-save" onClick={() => void save()} disabled={!canEdit || busy || status === data.inquiry.status || notReady}>{busy ? 'Saving…' : status === data.inquiry.status ? 'Choose a new status' : `Mark ${status}`}</Button>
              </section>
              <div className="timeline"><strong>History</strong>
            <ul>
              <li><b>Inquiry sent</b> from the booking page · {fmtStamp(data.inquiry.createdAt)} ({timeAgo(data.inquiry.createdAt)})</li>
              {data.events.map((e, i) => <li key={i}><b>{e.from === e.to ? 'Selection changed' : `${e.from ?? 'New'} → ${e.to}`}</b>{e.by ? ` by ${e.by}` : ''} · {fmtStamp(e.at)}{e.note ? <em>“{e.note}”</em> : null}</li>)}
            </ul>
          </div>
            </div>
            <div className="inq-col inq-col--info">
              {data.inquiry.selection.some((x) => x.slot != null) && <Notice tone="info" title="Room by room stay">The guest moves between rooms: {chainText(data.inquiry.rooms, roomName)}. To change the rooms, ask the guest to send a new inquiry and cancel this one.</Notice>}
              {data.inquiry.rooms.length === 0 && <Notice tone="info" title="Services only, no room">The guest asked for services for {fmtRange(data.inquiry.checkIn, addDays(data.inquiry.checkOut, -1) > data.inquiry.checkIn ? addDays(data.inquiry.checkOut, -1) : data.inquiry.checkIn)} ({data.inquiry.adults} adult{data.inquiry.adults > 1 ? 's' : ''}{data.inquiry.kids.length ? `, kids aged ${data.inquiry.kids.join(', ')}` : ''}). No room is held when you book it.</Notice>}
              {data.inquiry.rooms.length > 0 && !data.inquiry.selection.some((x) => x.slot != null) && <SelectionEditor inquiry={data.inquiry} locked={data.inquiry.status === 'Booked' || !canEdit} onSaved={() => { void refresh(); onChanged(); void refreshNeedRoom() }} />}
              {data.inquiry.rooms.length > 0 && <NightlyPrices key={data.inquiry.total + ':' + data.inquiry.quote.lines.length} inquiry={data.inquiry} roomName={roomName} locked={data.inquiry.status === 'Booked' || !canEdit} onSaved={() => { void refresh(); onChanged() }} />}
              <div className="price-list">
            {data.inquiry.rooms.map((r, n) => { const g = group(r.roomId, r.from ? n : undefined); return (
              <div key={`${r.roomId}-${r.from ?? ''}-${n}`}>
                <div className="price-line"><span>{roomName(r.roomId)}<small>{r.from ? `${fmtRange(r.from, r.to!)} · ` : ''}{r.adults} adult{r.adults > 1 ? 's' : ''}</small></span><strong>{peso(g.room)}</strong></div>
                {g.kids > 0 && <div className="price-line"><span>Kids in {roomName(r.roomId)}</span><strong>{peso(g.kids)}</strong></div>}
              </div>
            ) })}
            {q!.discount > 0 && <div className="price-line discount"><span>{q!.promoName}</span><strong>−{peso(q!.discount)}</strong></div>}
            {q!.charges.map((c) => <div className="price-line" key={c.id}><span>{c.name}{c.mode === 'included' && <small>Included in the price</small>}</span><strong>{c.mode === 'added' ? `+${peso(c.amount)}` : peso(c.amount)}</strong></div>)}
            {q!.extras && (q!.extras.lines.length > 0 || (q!.extras.adjustments ?? []).length > 0) && <>
              {q!.extras.package && <div className="price-line pkg-person"><span>{q!.extras.package.name}: per person<small>{peso(q!.extras.package.adults.each)} per adult × {q!.extras.package.adults.count}{q!.extras.package.kids.length ? ` · ${q!.extras.package.kids.map((k) => `child ${k.age}yo ${k.amount ? peso(k.amount) : 'free'}`).join(', ')}` : ''}</small></span><strong>{peso(q!.extras.package.adults.amount + q!.extras.package.kids.reduce((n, k) => n + k.amount, 0))}</strong></div>}
              <div className="price-sub"><span>Rooms and stay</span><strong>{peso(data.inquiry.total)}</strong></div>
              {q!.extras.lines.map((l, k) => <div className="price-line" key={k}><span>{l.service}: {l.option}<small>{[...describeExtra(l, fmtWeekday, (h) => h, false), ...howWithFees(l, peso)].filter(Boolean).join(' · ')}</small></span><strong>+{peso(l.amount)}</strong></div>)}
              {(q!.extras.adjustments ?? []).map((a) => <div className="price-line discount" key={a.id}><span>{a.label}</span><strong>−{peso(-a.amount)}</strong></div>)}
            </>}
            <div className="total-line"><span>Total quoted</span><strong>{peso(data.inquiry.total + (q!.extras?.total ?? 0))}</strong></div>
          </div>
              {LIVE && <PaymentBox inquiry={data.inquiry} isSuper={superNow} disabled={data.inquiry.canPay === false} />}
              <Quotation inquiry={data.inquiry} roomName={roomName} />
              <ServiceForms inquiry={data.inquiry} />
              <GuestForm inquiry={data.inquiry} />
              <MessengerName inquiry={data.inquiry} disabled={!canEdit} onSaved={(n) => { setData({ ...data, inquiry: { ...data.inquiry, messengerName: n } }); onChanged() }} />
              {data.inquiry.kids.length > 0 && <p className="row-sub">Kids: ages {data.inquiry.kids.join(', ')}</p>}
              {data.inquiry.promoCode && <p className="row-sub">Promo code typed: {data.inquiry.promoCode}</p>}
              <p className="inq-request"><strong>Guest request</strong>{data.inquiry.request || 'None'}</p>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

/** "Booked by": the admin who handles this inquiry. Tagged to an admin, only that admin and super admins can edit it; everyone else can view and copy the quotation. */
function BookedBy({ inquiry, onChanged }: { inquiry: InquiryRow; onChanged: (r: { inquiry: InquiryRow; events: InquiryEvent[] }) => void }) {
  const ss = staffSession.use(), me = ss.phase === 'in' ? ss.user : null, isSuper = me?.role === 'super'
  const [busy, setBusy] = useState(false), [people, setPeople] = useState<Person[]>([])
  useEffect(() => { if (isSuper) staffApi.people().then((r) => setPeople(r.people.filter((p) => p.active))).catch(() => undefined) }, [isSuper])
  const mine = !!me && inquiry.bookedBy === me.id
  const set = async (staffId: string | null) => {
    if (busy) return
    setBusy(true)
    try { const r = await staffApi.setBookedBy(inquiry.id, staffId); toast(staffId ? `Tagged to ${r.inquiry.bookedByName ?? 'admin'}` : 'Tag removed'); onChanged(r) }
    catch (e) { toast(e instanceof ApiError ? e.text : 'Could not change the tag. Try again.') }
    finally { setBusy(false) }
  }
  return (
    <div className={`booked-by ${inquiry.canEdit === false ? 'is-locked' : ''}`}>
      <div className="booked-by__row">
        <UserCheck size={17} />
        <span><small>Booked by</small><strong>{inquiry.bookedByName ?? 'Not tagged yet'}</strong></span>
        <span className="booked-by__actions">
          {!inquiry.bookedBy && me && <Button variant="secondary" disabled={busy} onClick={() => void set(me.id)}>Tag me</Button>}
          {mine && !isSuper && <Button variant="ghost" disabled={busy} onClick={() => void set(null)}>Remove my tag</Button>}
          {isSuper && <select aria-label="Tag this inquiry to" disabled={busy} value={inquiry.bookedBy ?? ''} onChange={(e) => void set(e.target.value || null)}><option value="">Not tagged</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role === 'super' ? ' (super admin)' : ''}</option>)}</select>}
        </span>
      </div>
      {inquiry.canEdit === false
        ? <p className="row-sub">View only. This inquiry is tagged to {inquiry.bookedByName}, so only they or a super admin can change it. You can still copy the quotation.</p>
        : !inquiry.bookedBy ? <p className="row-sub">Tag yourself to handle this inquiry. Other admins can then view it but not change it. Marking it Booked tags you automatically.</p> : null}
    </div>
  )
}

/** Staff-only: who this guest is on Messenger, so the team remembers them. Never shown to guests. */
/** What the guest typed in the optional Room booking form. Staff only. */
function GuestForm({ inquiry }: { inquiry: InquiryRow }) {
  const c = inquiry.contact
  if (!c) return <p className="row-sub guest-form-none">The guest did not fill in the booking form. The quotation below has the blanks to complete.</p>
  return (
    <dl className="guest-form">
      <div><dt>Lead guest</dt><dd>{c.name || 'Not given'}</dd></div>
      {c.messenger && <div><dt>Messenger</dt><dd>{c.messenger}</dd></div>}
      <div><dt>CP#</dt><dd>{c.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a> : 'Not given'}</dd></div>
      <div><dt>Email</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : 'Not given'}</dd></div>
    </dl>
  )
}

/** A ready message: staff copy it and paste it in the guest's Messenger chat to confirm. They can change it first. */
export function Quotation({ inquiry, roomName }: { inquiry: InquiryRow; roomName: (id: string) => string }) {
  const hotel = app.use().hotel.name, fmt = formats.use()
  const [withForm, setWithForm] = useState(true)
  const base = useMemo(() => buildQuotation({ ref: inquiry.refCode, checkIn: inquiry.checkIn, checkOut: inquiry.checkOut, adults: inquiry.adults, kids: inquiry.kids, selection: inquiry.selection, quote: inquiry.quote, contact: inquiry.contact, request: inquiry.request }, roomName, hotel, withForm, fmt), [inquiry, roomName, hotel, withForm, fmt])
  const [text, setText] = useState(base)
  useEffect(() => setText(base), [base])
  const copy = async (what: string, t: string) => toast((await copyText(t)) ? `${what} copied. Paste it in the guest's chat.` : 'Could not copy. Select the text and copy it.')
  return (
    <section className="quotation">
      <div className="quotation__head"><h3>Quotation to send</h3><label className="check-row"><input type="checkbox" checked={withForm} onChange={(e) => setWithForm(e.target.checked)} /> Include the booking form</label></div>
      <textarea aria-label="Quotation text" value={text} rows={Math.min(28, text.split('\n').length + 1)} onChange={(e) => setText(e.target.value)} />
      <div className="quotation__actions">
        <Button onClick={() => void copy('Quotation', text)}><Copy size={16} /> Copy quotation</Button>
        <Button variant="secondary" onClick={() => void copy('Booking form', buildBookingForm({ ref: inquiry.refCode, checkIn: inquiry.checkIn, checkOut: inquiry.checkOut, adults: inquiry.adults, kids: inquiry.kids, selection: inquiry.selection, quote: inquiry.quote, contact: inquiry.contact }, fmt))}>Copy booking form only</Button>
        {text !== base && <Button variant="ghost" onClick={() => setText(base)}>Undo my changes</Button>}
      </div>
    </section>
  )
}

/** The transfer and activity forms the team sends, filled in from the guest's answers. One box per form, so each can be edited and copied. */
function ServiceForms({ inquiry }: { inquiry: InquiryRow }) {
  const hotel = app.use().hotel.name, fmt = formats.use()
  const lines = (inquiry.quote.extras?.lines ?? []).filter((l) => l.kind === 'transfer' || l.kind === 'activity')
  const src = { checkIn: inquiry.checkIn, adults: inquiry.adults, kids: inquiry.kids, contact: inquiry.contact, lines: inquiry.quote.extras?.lines ?? [] }
  if (!lines.length) return null
  return (
    <section className="quotation service-forms">
      <div className="quotation__head"><h3>Forms to send</h3></div>
      {lines.map((l, k) => <ServiceForm key={`${l.serviceId}/${l.optionId}/${l.date ?? ''}/${k}`} title={`${l.service}: ${l.option}`} base={l.kind === 'transfer' ? buildTransferForm(src, l, hotel, fmt, lines.findIndex((x) => x.kind === 'transfer') === k) : buildActivityForm(src, l, hotel, fmt)} />)}
    </section>
  )
}
function ServiceForm({ title, base }: { title: string; base: string }) {
  const [text, setText] = useState(base)
  useEffect(() => setText(base), [base])
  return (
    <div className="service-form">
      <h4>{title}</h4>
      <textarea aria-label={`${title} form`} value={text} rows={Math.min(24, text.split('\n').length + 1)} onChange={(e) => setText(e.target.value)} />
      <div className="quotation__actions"><Button onClick={async () => toast((await copyText(text)) ? 'Form copied. Paste it in the guest\'s chat.' : 'Could not copy. Select the text and copy it.')}><Copy size={16} /> Copy form</Button>{text !== base && <Button variant="ghost" onClick={() => setText(base)}>Undo my changes</Button>}</div>
    </div>
  )
}

function MessengerName({ inquiry, onSaved, disabled }: { inquiry: InquiryRow; onSaved: (name: string | null) => void; disabled?: boolean }) {
  const saved = inquiry.messengerName ?? ''
  const [v, setV] = useState(saved), [busy, setBusy] = useState(false)
  useEffect(() => setV(saved), [saved, inquiry.id])
  const dirty = v.trim() !== saved
  const save = async () => {
    if (!dirty || busy) return
    setBusy(true)
    try { const r = await staffApi.setMessengerName(inquiry.id, v.trim()); toast(r.messengerName ? 'Guest name saved' : 'Guest name cleared'); onSaved(r.messengerName) }
    catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save the name. Try again.') }
    finally { setBusy(false) }
  }
  return (
    <form className="messenger-name-field" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <Field label="Guest Messenger name" hint="Only staff see this. Write the name on their Messenger profile so you remember who they are.">
        <div className="messenger-name-row"><input value={v} maxLength={80} disabled={disabled} onChange={(e) => setV(e.target.value)} placeholder="For example: Maria Santos" /><Button type="submit" variant="secondary" disabled={disabled || !dirty || busy}>{busy ? 'Saving…' : 'Save name'}</Button></div>
      </Field>
    </form>
  )
}

/** "Twin 3 Jan – 7 Jan, then Family 7 Jan – 10 Jan" for a stay that moves between rooms. */
const chainText = (rooms: { roomId: string; from?: string; to?: string }[], name: (id: string) => string) => rooms.filter((r) => r.from).map((r) => `${name(r.roomId)} ${fmtRange(r.from!, r.to!)}`).join(', then ')
