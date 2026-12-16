import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, MessageCircle, Search, X } from 'lucide-react'
import { app, bookedMap, overlapsOf, saveInternalNote, saveMessengerName, setStatus } from '../state'
import { addDays, fmtRange, fmtShort, fromDay, timeAgo, todayIso, toDay } from '@atelevi/domain/dates'
import type { Inquiry, InquiryStatus } from '@atelevi/domain/types'
import { Button, Notice, peso, statusClass, toast, usePath } from '../ui'
import { Card } from './kit'
import { buildMessage } from '../guest/message'

const STATUSES: InquiryStatus[] = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked', 'Lost']

export function Inquiries() {
  const st = app.use()
  const path = usePath()
  const initialQ = decodeURIComponent((path.split('?q=')[1] ?? '')).toUpperCase()
  const [tab, setTab] = useState<'All' | InquiryStatus>('All')
  const [q, setQ] = useState(initialQ)
  const [onlyOverlap, setOnlyOverlap] = useState(false)
  const [active, setActive] = useState<string | null>(initialQ && st.inquiries.some((i) => i.code === initialQ) ? initialQ : null)
  const rows = st.inquiries
    .filter((i) => tab === 'All' || i.status === tab)
    .filter((i) => !q || i.code.includes(q.toUpperCase()) || (i.messengerName ?? '').toUpperCase().includes(q.toUpperCase()))
    .filter((i) => !onlyOverlap || overlapsOf(st, i).length > 0)
    .sort((a, b) => b.createdAt - a.createdAt)
  const count = (s: InquiryStatus) => st.inquiries.filter((i) => i.status === s).length
  const roomName = (id: string) => st.rooms.find((r) => r.id === id)?.name ?? id
  return (
    <>
      <div className="toolbar">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'All'} className={tab === 'All' ? 'active' : ''} onClick={() => setTab('All')}>All <b>{st.inquiries.length}</b></button>
          {STATUSES.map((s) => <button role="tab" aria-selected={tab === s} key={s} className={tab === s ? 'active' : ''} onClick={() => setTab(s)}>{s} <b>{count(s)}</b></button>)}
        </div>
        <div>
          <label className="search-mini"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Reference or name" aria-label="Filter by reference or Messenger name" /></label>
          <button className={`chip-toggle ${onlyOverlap ? 'on' : ''}`} aria-pressed={onlyOverlap} onClick={() => setOnlyOverlap(!onlyOverlap)}><AlertTriangle size={14} /> Overlaps only</button>
        </div>
      </div>
      <Card className="table-card">
        <div className="table-head"><span>Reference</span><span>Received</span><span>Stay</span><span>Rooms</span><span>Total</span><span>Status</span></div>
        {rows.length === 0 && <div className="empty-row">No inquiries match. Try another status or clear the search.</div>}
        {rows.map((i) => {
          const ov = overlapsOf(st, i).length > 0 && i.status !== 'Booked' && i.status !== 'Lost'
          return (
            <button className="table-row" key={i.code} onClick={() => setActive(i.code)}>
              <span><b>{i.code}</b>{i.messengerName && <small className="row-sub messenger-name">{i.messengerName}</small>}{ov && <em className="ov-flag" title="Overlaps another inquiry"><AlertTriangle size={13} /></em>}</span>
              <span title={new Date(i.createdAt).toLocaleString()}>{timeAgo(i.createdAt)}</span>
              <span>{fmtRange(i.checkIn, i.checkOut)}</span>
              <span>{i.rooms.map((r) => roomName(r.roomId)).join(' + ')}</span>
              <span>{peso(i.quote.total)}</span>
              <span className={statusClass(i.status)}>{i.status}</span>
            </button>
          )
        })}
      </Card>
      {active && <Detail code={active} onClose={() => setActive(null)} />}
    </>
  )
}

function Detail({ code, onClose }: { code: string; onClose: () => void }) {
  const st = app.use()
  const i = st.inquiries.find((x) => x.code === code) as Inquiry
  const [status, setS] = useState<InquiryStatus>(i.status)
  const [note, setNote] = useState('')
  const [internal, setInternal] = useState(i.internalNote)
  const [mname, setMname] = useState(i.messengerName ?? '')
  const [confirm, setConfirm] = useState(false)
  const ov = overlapsOf(st, i)
  const roomName = (id: string) => st.rooms.find((r) => r.id === id)?.name ?? id
  const changed = i.priceVersion !== st.published.version
  const save = () => {
    if (status === 'Booked' && i.status !== 'Booked' && !confirm) { setConfirm(true); return }
    setStatus(i.code, status, note); saveInternalNote(i.code, internal); saveMessengerName(i.code, mname); setNote(''); setConfirm(false); toast('Saved and written to the log')
  }
  return (
    <div className="detail-backdrop" onClick={onClose}>
      <aside className="detail-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Inquiry ${i.code}`}>
        <div className="drawer-head"><div><span className="eyebrow">Inquiry detail</span><h2>{i.code}</h2></div><button className="icon-button" aria-label="Close" onClick={onClose}><X /></button></div>
        {ov.length > 0 && i.status !== 'Booked' && i.status !== 'Lost' && (
          <Notice tone="danger" title="Overlap warning" icon={<AlertTriangle />}>
            {ov.map((o) => <span key={o.code}>{o.code} ({o.status}) shares {o.rooms.filter((r) => i.rooms.some((x) => x.roomId === r.roomId)).map((r) => roomName(r.roomId)).join(', ')} on {fmtRange(o.checkIn, o.checkOut)}</span>)}
          </Notice>
        )}
        <section><h3>Stay</h3><p>{fmtRange(i.checkIn, i.checkOut)}, {i.checkOut.slice(0, 4)} · {i.quote.nights} night{i.quote.nights > 1 ? 's' : ''}</p>
          {i.rooms.map((r) => <p key={r.roomId}><strong>{roomName(r.roomId)}</strong>: {r.adults} adult{r.adults > 1 ? 's' : ''}{r.extra ? `, ${r.extra} extra` : ''}{r.kids?.length ? `, ${r.kids.length} kid${r.kids.length > 1 ? 's' : ''} (age ${r.kids.join(', ')})` : ''}</p>)}
          {i.firstName && <p>First name: {i.firstName}</p>}
        </section>
        <section><h3>Guest Messenger name</h3>
          <label className="input-label">Only staff see this<input value={mname} maxLength={80} onChange={(e) => setMname(e.target.value)} placeholder="For example: Maria Santos" /></label>
          <small>Write the name on their Messenger profile so you remember who they are. Press Save changes below.</small>
        </section>
        <section><h3>Guest’s request</h3><p>{i.request || 'No request typed.'}</p></section>
        <section><h3>Quoted total</h3><strong className="drawer-price">{peso(i.quote.total)}</strong>
          <small>{i.quote.discount > 0 ? `Includes ${i.quote.promoName} (−${peso(i.quote.discount)}). ` : ''}{i.quote.charges?.filter((c) => c.mode === 'added').map((c) => `${c.name} +${peso(c.amount)}. `).join('')}Quoted on price version {i.priceVersion}.</small>
          {changed && <p className="muted-note">Current prices are version {st.published.version}. This quote keeps the version the guest saw.</p>}
        </section>
        <section><h3>Update status</h3>
          <label className="input-label">Status<select value={status} onChange={(e) => setS(e.target.value as InquiryStatus)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
          {status === 'Booked' && <p className="muted-note">Booked blocks these rooms and nights on the guest page. Positive inquiry keeps them open.</p>}
          <label className="input-label">Reason for the change (optional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Paid deposit by GCash" /></label>
          <label className="input-label">Internal note (staff only)<textarea value={internal} onChange={(e) => setInternal(e.target.value)} placeholder="Add context for the team" /></label>
          {confirm && <Notice tone="warning" title="Mark as Booked?">These rooms will show as booked to guests from now on.</Notice>}
          <Button onClick={save}>{confirm ? 'Yes, mark as booked' : 'Save changes'}</Button>
          <Button variant="secondary" onClick={() => { navigator.clipboard?.writeText(buildMessage(i, st.rooms, st.hotel.name)); toast('Guest message copied') }}><MessageCircle /> Copy guest’s message</Button>
        </section>
        <section><h3>Activity</h3><ol className="timeline">{[...i.history].reverse().map((h, n) => <li key={n}><b>{h.by}</b><span>{h.text}</span><small>{new Date(h.at).toLocaleString()}</small></li>)}</ol></section>
      </aside>
    </div>
  )
}

export function CalendarView() {
  const st = app.use()
  const [start, setStart] = useState(todayIso())
  const days = useMemo(() => Array.from({ length: 30 }, (_, n) => addDays(start, n)), [start])
  const booked = bookedMap(st)
  const sheetOnly = st.sheetBooked
  const cell = (roomId: string, d: string) => {
    const t = toDay(d)
    const inSheet = (sheetOnly[roomId] || []).some(([a, b]) => t >= a && t < b)
    const inq = st.inquiries.filter((q) => q.rooms.some((r) => r.roomId === roomId) && d >= q.checkIn && d < q.checkOut)
    const bookedInq = inq.find((q) => q.status === 'Booked')
    const pos = inq.find((q) => q.status === 'Positive inquiry')
    const pend = inq.find((q) => q.status === 'New' || q.status === 'Replied' || q.status === 'Quoted')
    if (inSheet) return { cls: 'cal-booked', title: 'Booked (staff sheet)' }
    if (bookedInq) return { cls: 'cal-booked cal-from-inq', title: `Booked: ${bookedInq.code}` }
    if (pos) return { cls: 'cal-positive', title: `Positive inquiry: ${pos.code}` }
    if (pend) return { cls: 'cal-pending', title: `${pend.status} inquiry: ${pend.code}` }
    return { cls: '', title: 'Free' }
  }
  void booked
  return (
    <Card title="Availability" sub="From the staff sheet and the inquiries. Guest names are never shown here." action={<div className="cal-nav"><button className="icon-button" aria-label="Back 2 weeks" onClick={() => setStart(addDays(start, -14))}><ChevronLeft /></button><span>{fmtShort(days[0])} to {fmtShort(days[29])}</span><button className="icon-button" aria-label="Forward 2 weeks" onClick={() => setStart(addDays(start, 14))}><ChevronRight /></button></div>}>
      <div className="cal-scroll">
        <table className="cal">
          <thead><tr><th>Room</th>{days.map((d) => <th key={d} className={new Date(d + 'T00:00:00Z').getUTCDay() % 6 === 0 ? 'wk' : ''}><span>{fromDay(toDay(d)).slice(8)}</span><small>{new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' })}</small></th>)}</tr></thead>
          <tbody>{st.rooms.map((r) => <tr key={r.id}><th>{r.name}</th>{days.map((d) => { const c = cell(r.id, d); return <td key={d} className={c.cls} title={`${r.name}, ${fmtShort(d)}: ${c.title}`} /> })}</tr>)}</tbody>
        </table>
      </div>
      <div className="legend cal-legend"><span><i className="cal-booked" /> Booked</span><span><i className="cal-positive" /> Positive inquiry (still open)</span><span><i className="cal-pending" /> New or replied inquiry</span><span><i /> Free</span></div>
    </Card>
  )
}
