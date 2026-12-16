import { useEffect, useRef, useState } from 'react'
import { Lock, Minus, Plus, Trash2, X } from 'lucide-react'
import { Button, Notice, go, toast } from '../../ui'
import type { PlanStay, PlannerData } from '../../lib/staffApi'
import { copyText } from '../../guest/Sent'
import { SRC_NAME, addDays, diff, short } from './time'

function Panel({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <aside className="pl-panel" role="dialog" aria-label={title}>
      <header><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div><button type="button" className="pl-x" aria-label="Close" onClick={onClose}><X size={18} /></button></header>
      {children}
    </aside>
  )
}

export function StayPanel({ s, data, free, edit, busy, onClose, onSave, onRemove }: { s: PlanStay; data: PlannerData; free: (r: string, f: string, t: string, i: string[]) => boolean; edit: boolean; busy: boolean; onClose: () => void; onSave: (p: { roomId?: string; from?: string; to?: string }) => void; onRemove: () => void }) {
  const [roomId, setRoomId] = useState(s.roomId), [from, setFrom] = useState(s.from), [to, setTo] = useState(s.to), [sure, setSure] = useState(false)
  const n = diff(from, to), changed = roomId !== s.roomId || from !== s.from || to !== s.to
  const can = edit && !s.readOnly, okDates = n >= 1 && n <= 60 && from >= data.editFrom || (from === s.from && n >= 1)
  const open = free(roomId, from, to, [s.id]) && okDates
  const names = s.text.split('\n').slice(1).map((x) => x.trim()).filter(Boolean)
  return (
    <Panel title={s.who || 'Booking'} sub={`${SRC_NAME[s.src]}${s.also.length ? ' · also in ' + s.also.map((a) => SRC_NAME[a].toLowerCase()).join(', ') : ''}`} onClose={onClose}>
      <dl className="pl-facts">
        <div><dt>Stay</dt><dd>{short(s.from)} to {short(s.to)} · {diff(s.from, s.to)} night{diff(s.from, s.to) === 1 ? '' : 's'}{s.pax ? ` · ${s.pax} guests` : ''}</dd></div>
        {names.length > 0 && <div><dt>Notes</dt><dd>{names.join(' · ')}</dd></div>}
        {s.ref && <div><dt>Reference</dt><dd><button type="button" className="pl-ref" onClick={() => void copyText(s.ref).then(() => toast('Reference copied'))}>{s.ref}</button></dd></div>}
      </dl>
      {s.readOnly && <Notice tone="info" title="This stay ended a while ago">Stays that ended more than 7 days ago are kept for the books. They cannot be changed here.</Notice>}
      {s.finished && !s.readOnly && <p className="pl-note">This stay has ended. You can still correct it for a week after check-out.</p>}
      {can && <>
        <label className="pl-f">Room
          <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            {data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}{r.id === s.roomId ? ' (now)' : free(r.id, from, to, [s.id]) ? ' · free' : ' · taken'}</option>)}
          </select>
        </label>
        <div className="pl-f2">
          <label className="pl-f">Check-in<input type="date" value={from} min={s.datesLocked ? undefined : data.editFrom} disabled={s.datesLocked} onChange={(e) => { setFrom(e.target.value); if (e.target.value >= to) setTo(addDays(e.target.value, 1)) }} /></label>
          <label className="pl-f">Check-out<input type="date" value={to} min={addDays(from, 1)} disabled={s.datesLocked} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        {!s.datesLocked && <div className="pl-step" role="group" aria-label="Nights"><button type="button" aria-label="One night less" disabled={n <= 1} onClick={() => setTo(addDays(to, -1))}><Minus size={15} /></button><span><b>{Math.max(n, 0)}</b> night{n === 1 ? '' : 's'}</span><button type="button" aria-label="One night more" onClick={() => setTo(addDays(to, 1))}><Plus size={15} /></button></div>}
        {s.datesLocked && <p className="pl-note"><Lock size={12} /> This booking came from the site. Its dates are changed on the inquiry, so the price and the books stay right.</p>}
        {changed && <p className={`pl-verdict ${open ? 'ok' : 'no'}`} role="status">{open ? 'Free. Ready to save.' : n < 1 ? 'The check-out must be after the check-in.' : 'These nights are not free in that room.'}</p>}
        <div className="pl-actions">
          <Button onClick={() => onSave({ ...(roomId !== s.roomId ? { roomId } : {}), ...(from !== s.from ? { from } : {}), ...(to !== s.to ? { to } : {}) })} disabled={!changed || !open || busy}>Save changes</Button>
          {s.src === 'site' && <Button variant="secondary" onClick={() => { void copyText(s.ref); toast('Reference copied. Find it in Inquiries.'); go('/staff/inquiries') }}>Open inquiry</Button>}
        </div>
        {!s.datesLocked && s.src !== 'site' && (sure
          ? <div className="pl-sure"><p>Take this booking off the planner? Payments recorded on it must be removed first.</p><div><Button variant="secondary" onClick={() => setSure(false)}>Keep it</Button><button type="button" className="pl-danger" disabled={busy} onClick={onRemove}>Remove booking</button></div></div>
          : <button type="button" className="pl-rm" onClick={() => setSure(true)}><Trash2 size={14} /> Remove from planner</button>)}
        {s.datesLocked && s.src === 'site' && <p className="pl-note">To cancel it, change its status on the inquiry.</p>}
      </>}
    </Panel>
  )
}

export function NewPanel({ draft, data, free, busy, onClose, onSave }: { draft: { roomId: string; from: string; to: string }; data: PlannerData; free: (r: string, f: string, t: string, i: string[]) => boolean; busy: boolean; onClose: () => void; onSave: (b: { roomId: string; from: string; to: string; text: string; price?: number | null }) => void }) {
  const [roomId, setRoomId] = useState(draft.roomId), [from, setFrom] = useState(draft.from), [to, setTo] = useState(draft.to)
  const [name, setName] = useState(''), [pax, setPax] = useState(2), [note, setNote] = useState(''), [price, setPrice] = useState('')
  const n = diff(from, to), open = n >= 1 && n <= 60 && from >= data.editFrom && free(roomId, from, to, []), priceN = price.trim() === '' ? null : Number(price.replace(/,/g, ''))
  const priceBad = priceN !== null && (!Number.isFinite(priceN) || priceN < 0)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return (
    <Panel title="New booking" sub="It closes these nights for guests on the site." onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && open && !priceBad) onSave({ roomId, from, to, text: `${name.trim().toUpperCase()} ${pax} PAX${note.trim() ? '\n' + note.trim() : ''}`, price: priceN }) }}>
        <label className="pl-f">Guest name<input ref={ref} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ana Cruz" /></label>
        <label className="pl-f">Room<select value={roomId} onChange={(e) => setRoomId(e.target.value)}>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}{free(r.id, from, to, []) ? ' · free' : ' · taken'}</option>)}</select></label>
        <div className="pl-f2">
          <label className="pl-f">Check-in<input type="date" value={from} min={data.editFrom} onChange={(e) => { setFrom(e.target.value); if (e.target.value >= to) setTo(addDays(e.target.value, 1)) }} /></label>
          <label className="pl-f">Check-out<input type="date" value={to} min={addDays(from, 1)} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <div className="pl-f2">
          <label className="pl-f">Guests<input type="number" min={1} max={20} value={pax} onChange={(e) => setPax(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></label>
          <label className="pl-f">Total price (optional)<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="₱" aria-invalid={priceBad} /></label>
        </div>
        <label className="pl-f">Note (optional)<input value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="e.g. late arrival" /></label>
        <p className={`pl-verdict ${open ? 'ok' : 'no'}`} role="status">{n < 1 ? 'The check-out must be after the check-in.' : open ? `${n} night${n === 1 ? '' : 's'}, free.` : 'These nights are not free in that room.'}</p>
        <div className="pl-actions"><Button type="submit" disabled={!name.trim() || !open || priceBad || busy}>Add booking</Button><Button variant="secondary" onClick={onClose}>Cancel</Button></div>
      </form>
    </Panel>
  )
}
