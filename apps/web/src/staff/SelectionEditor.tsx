// Staff view of what the guest picked, with the tools to change it after talking with them:
// dates, adults and extra persons per room, kids' ages, remove a room, add a room. The price is recalculated
// on the server every time, so what staff see here is what gets saved.
import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, Trash2 } from 'lucide-react'
import type { QuoteOk, RoomSelection } from '@atelevi/domain/types'
import { fmtRange } from '@atelevi/domain/dates'
import { app } from '../state'
import { dropDraft, useDraft } from '../lib/drafts'
import { sheetNames, withSheet } from '../lib/sheetNames'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { Button, Notice, peso, toast } from '../ui'
import { Field } from '../admin/kit'

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const norm = (s: RoomSelection[]) => s.map((r) => ({ roomId: r.roomId, adults: r.adults, extra: r.extra ?? 0, kids: r.kids ?? [] }))

export function SelectionEditor({ inquiry, locked, onSaved }: { inquiry: InquiryRow; locked: boolean; onSaved: () => void }) {
  const st = app.use()
  const sheet = sheetNames.use()
  const name = (id: string) => withSheet(st.rooms.find((r) => r.id === id)?.name ?? id, sheet[id])
  // an identical room (B3 inside the B1 group) is sized and priced as its listing
  const info = (id: string) => st.published.rooms.find((r) => r.id === id) ?? st.published.rooms.find((r) => r.units?.includes(id))
  const start: { editing: boolean; checkIn: string; checkOut: string; rooms: RoomSelection[]; note: string } = { editing: false, checkIn: inquiry.checkIn, checkOut: inquiry.checkOut, rooms: norm(inquiry.selection), note: '' }
  // kept while unsaved, so closing this window or opening another menu never loses the edit
  const [d, setD] = useDraft(`sel:${inquiry.id}`, start)
  const { editing, checkIn, checkOut, rooms, note } = d
  const setEditing = (v: boolean) => setD((x) => ({ ...x, editing: v }))
  const setCheckIn = (v: string) => setD((x) => ({ ...x, checkIn: v }))
  const setCheckOut = (v: string) => setD((x) => ({ ...x, checkOut: v }))
  const setRooms = (v: RoomSelection[] | ((r: RoomSelection[]) => RoomSelection[])) => setD((x) => ({ ...x, rooms: typeof v === 'function' ? v(x.rooms) : v }))
  const setNote = (v: string) => setD((x) => ({ ...x, note: v }))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [preview, setPreview] = useState<QuoteOk | null>(null), [previewMsg, setPreviewMsg] = useState('')

  const reset = () => { dropDraft(`sel:${inquiry.id}`); setD(start); setError(''); setPreview(null); setPreviewMsg('') }
  useEffect(() => { if (!editing) reset() }, [inquiry]) // eslint-disable-line react-hooks/exhaustive-deps

  const changed = editing && (checkIn !== inquiry.checkIn || checkOut !== inquiry.checkOut || !sameJson(norm(rooms), norm(inquiry.selection)))
  const valid = rooms.length > 0 && checkOut > checkIn

  // live price for the edited selection (public quote route: same maths the guest saw)
  useEffect(() => {
    if (!editing || !valid) { setPreview(null); return }
    let dead = false
    const t = setTimeout(() => {
      staffApi.previewQuote({ checkIn, checkOut, rooms, promoCode: inquiry.promoCode ?? undefined })
        .then((r) => { if (!dead) { setPreview(r.quote); setPreviewMsg('') } })
        .catch((e) => { if (!dead) { setPreview(null); setPreviewMsg(e instanceof ApiError && e.status === 422 ? 'This selection cannot be priced. Check the guests per room and the minimum stay.' : 'Could not work out the price.') } })
    }, 300)
    return () => { dead = true; clearTimeout(t) }
  }, [editing, valid, checkIn, checkOut, rooms, inquiry.promoCode])

  const patch = (id: string, p: Partial<RoomSelection>) => setRooms((rs) => rs.map((r) => (r.roomId === id ? { ...r, ...p } : r)))
  const setKid = (id: string, i: number, age: number) => setRooms((rs) => rs.map((r) => (r.roomId === id ? { ...r, kids: (r.kids ?? []).map((a, j) => (j === i ? age : a)) } : r)))
  const addable = useMemo(() => st.rooms.filter((r) => !rooms.some((x) => x.roomId === r.id)), [st.rooms, rooms])

  const save = async () => {
    if (!changed || !valid || busy) return
    setBusy(true); setError('')
    try { await staffApi.updateSelection(inquiry.id, { checkIn, checkOut, rooms, note: note.trim() || undefined }); toast('Selection saved'); dropDraft(`sel:${inquiry.id}`); setEditing(false); onSaved() }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save the selection.') }
    finally { setBusy(false) }
  }

  const nights = Math.max(0, Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000))
  return (
    <section className="sel-editor" aria-label="Guest selection">
      <div className="sel-head">
        <strong>Guest selection</strong>
        {!editing && !locked && <Button variant="ghost" onClick={() => setEditing(true)}>Edit selection</Button>}
      </div>
      {locked && !editing && <p className="row-sub">This inquiry is booked. Move it back to Replied to change the selection.</p>}

      {!editing ? (
        <ul className="sel-list">
          {inquiry.selection.map((r) => (
            <li key={r.roomId}><b>{name(r.roomId)}</b><span>{r.adults} adult{r.adults > 1 ? 's' : ''}{r.extra ? ` + ${r.extra} extra person${r.extra > 1 ? 's' : ''}` : ''}{r.kids?.length ? ` · kids ages ${r.kids.join(', ')}` : ''}</span></li>
          ))}
          <li className="sel-dates"><b>Dates</b><span>{fmtRange(inquiry.checkIn, inquiry.checkOut)}</span></li>
        </ul>
      ) : (
        <div className="sel-edit">
          <div className="sel-dates-edit">
            <Field label="Check-in"><input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></Field>
            <Field label="Check-out"><input type="date" value={checkOut} min={checkIn} onChange={(e) => setCheckOut(e.target.value)} /></Field>
          </div>
          {checkOut <= checkIn && <Notice tone="danger" title="Check-out must be after check-in." />}
          {rooms.map((r) => {
            const room = info(r.roomId); const cap = room?.capacity ?? 2, maxExtra = room?.maxExtra ?? 0, extra = r.extra ?? 0, kids = r.kids ?? []
            return (
              <div className="sel-room" key={r.roomId}>
                <div className="sel-room-top"><b>{name(r.roomId)}</b><button type="button" className="sel-remove" aria-label={`Remove ${name(r.roomId)}`} disabled={rooms.length === 1} onClick={() => setRooms((rs) => rs.filter((x) => x.roomId !== r.roomId))}><Trash2 size={15} /> Remove</button></div>
                <div className="mini-stepper"><span>Adults</span><button type="button" aria-label={`Fewer adults in ${name(r.roomId)}`} disabled={r.adults <= 1} onClick={() => patch(r.roomId, { adults: r.adults - 1 })}><Minus size={14} /></button><b>{r.adults}</b><button type="button" aria-label={`More adults in ${name(r.roomId)}`} disabled={r.adults >= cap} onClick={() => patch(r.roomId, { adults: r.adults + 1 })}><Plus size={14} /></button></div>
                {maxExtra > 0 && <div className="mini-stepper"><span>Extra persons</span><button type="button" aria-label={`Fewer extra persons in ${name(r.roomId)}`} disabled={extra <= 0} onClick={() => patch(r.roomId, { extra: extra - 1 })}><Minus size={14} /></button><b>{extra}</b><button type="button" aria-label={`More extra persons in ${name(r.roomId)}`} disabled={extra >= maxExtra} onClick={() => patch(r.roomId, { extra: extra + 1 })}><Plus size={14} /></button></div>}
                <div className="mini-stepper"><span>Kids</span><button type="button" aria-label={`Fewer kids in ${name(r.roomId)}`} disabled={!kids.length} onClick={() => patch(r.roomId, { kids: kids.slice(0, -1) })}><Minus size={14} /></button><b>{kids.length}</b><button type="button" aria-label={`More kids in ${name(r.roomId)}`} disabled={kids.length >= 6} onClick={() => patch(r.roomId, { kids: [...kids, 5] })}><Plus size={14} /></button></div>
                {kids.length > 0 && <div className="sel-kids">{kids.map((a, i) => <label key={i}>Age<input type="number" min={0} max={17} value={a} aria-label={`Age of kid ${i + 1} in ${name(r.roomId)}`} onChange={(e) => setKid(r.roomId, i, Math.min(17, Math.max(0, Math.round(Number(e.target.value) || 0))))} /></label>)}</div>}
              </div>
            )
          })}
          {addable.length > 0 && (
            <Field label="Add a room">
              <select value="" onChange={(e) => { const id = e.target.value; if (id) setRooms((rs) => [...rs, { roomId: id, adults: 1, extra: 0, kids: [] }]) }}>
                <option value="">Choose a room to add…</option>
                {addable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
          )}
          <div className="sel-price" aria-live="polite">
            {preview ? <><span>{nights} night{nights > 1 ? 's' : ''} · new total</span><strong>{peso(preview.total)}</strong>{preview.total !== inquiry.total && <small>was {peso(inquiry.total)}</small>}</> : <span>{previewMsg || 'Working out the price…'}</span>}
          </div>
          <Field label="Note for the history (optional)"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="For example: guest asked to add a family room" /></Field>
          {error && <Notice tone="danger" title={error} />}
          <div className="sel-actions">
            <Button onClick={() => void save()} disabled={!changed || !valid || !preview || busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
            <Button variant="ghost" onClick={() => { setEditing(false); reset() }} disabled={busy}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  )
}
