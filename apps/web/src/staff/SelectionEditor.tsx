// Staff view of what the guest picked, with the tools to change it after talking with them:
// dates, adults and extra persons per room, kids' ages, remove a room, add a room. The price is recalculated
// on the server every time, so what staff see here is what gets saved.
import { useEffect, useMemo, useState } from 'react'
import { Check, Minus, Plus, Trash2 } from 'lucide-react'
import type { QuoteOk, RoomSelection } from '@atelevi/domain/types'
import { fmtRange, toDay } from '@atelevi/domain/dates'
import { app, bookedMap, pricing } from '../state'
import { dropDraft, useDraft } from '../lib/drafts'
import { sheetNames, withSheet } from '../lib/sheetNames'
import { roomMeta, staffNameFull } from '../lib/roomMeta'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { Button, Notice, peso, toast } from '../ui'
import { Field } from '../admin/kit'

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const norm = (s: RoomSelection[]) => s.map((r) => ({ roomId: r.roomId, adults: r.adults, extra: r.extra ?? 0, kids: r.kids ?? [] }))

/** A small − n + control. */
function Step({ label, who, value, min = 0, max, on }: { label: string; who: string; value: number; min?: number; max: number; on: (n: number) => void }) {
  return (
    <span className="sel-step"><small>{label}</small>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()} in ${who}`} disabled={value <= min} onClick={() => on(value - 1)}><Minus size={14} /></button><b>{value}</b>
      <button type="button" aria-label={`More ${label.toLowerCase()} in ${who}`} disabled={value >= max} onClick={() => on(value + 1)}><Plus size={14} /></button></span>
  )
}

export function SelectionEditor({ inquiry, locked, onSaved }: { inquiry: InquiryRow; locked: boolean; onSaved: () => void }) {
  const st = app.use()
  const sheet = sheetNames.use()
  const meta = roomMeta.use()
  const name = (id: string) => withSheet(staffNameFull(st.rooms.find((r) => r.id === id)?.name ?? id, meta[id]), sheet[id])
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
  // the real rooms that are free for the edited dates (names only), so staff can only pick what can actually be booked
  const raw = useMemo(() => bookedMap(st), [st.sheetBooked, st.inquiries]) // eslint-disable-line react-hooks/exhaustive-deps
  const datesOk = !!checkIn && !!checkOut && checkOut > checkIn
  const nights = Math.max(0, Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000))
  const isFree = (id: string) => !datesOk || !(raw[id] ?? []).some(([a, b]) => a < toDay(checkOut) && toDay(checkIn) < b)
  const bookable = useMemo(() => st.rooms.filter((r) => st.published.rooms.some((p) => p.id === r.id || p.units?.includes(r.id)) && (r.visible || st.published.rooms.some((p) => p.units?.includes(r.id)))).sort((a, b) => name(a.id).localeCompare(name(b.id))), [st.rooms, st.published.rooms, meta, sheet]) // eslint-disable-line react-hooks/exhaustive-deps
  const sleeps = (id: string) => { const x = info(id); return x ? x.capacity + x.maxExtra : 0 }
  // a suggestion must be free for every night AND be able to take the guests, with a price: the same test the guest page uses
  const priceable = (id: string, line: { adults: number; extra?: number; kids?: number[] }) =>
    !datesOk || pricing(st).quote({ checkIn, checkOut, rooms: [{ roomId: id, adults: line.adults, extra: line.extra ?? 0, kids: line.kids ?? [] }] }).ok
  // the guests of the inquiry: a room added here starts with the guests that are not placed yet, so it is one tap per room
  const party = useMemo(() => { const n = norm(inquiry.selection); return { adults: n.reduce((a, r) => a + r.adults + r.extra, 0), kids: n.flatMap((r) => r.kids) } }, [inquiry])
  const placed = rooms.reduce((a, r) => a + r.adults + (r.extra ?? 0), 0), placedKids = rooms.reduce((a, r) => a + (r.kids ?? []).length, 0)
  const next = (id: string): RoomSelection => {
    const x = info(id), left = Math.max(1, party.adults - placed), cap = x?.capacity ?? 2
    const adults = Math.min(left, cap), extra = Math.min(Math.max(0, left - adults), x?.maxExtra ?? 0)
    return { roomId: id, adults, extra, kids: party.kids.slice(placedKids, placedKids + Math.min(party.kids.length - placedKids, x?.maxKids ?? 6)) }
  }
  const [onlyFree, setOnlyFree] = useState(true), [find, setFind] = useState('')
  const listed = bookable.filter((r) => rooms.some((x) => x.roomId === r.id) || ((!onlyFree || isFree(r.id)) && name(r.id).toLowerCase().includes(find.trim().toLowerCase())))
  /** One tap picks a room or takes it out again. A taken room cannot be picked. */
  const toggle = (id: string) => setRooms((rs) => (rs.some((r) => r.roomId === id) ? rs.filter((r) => r.roomId !== id) : [...rs, next(id)]))
  const perNight = (id: string) => { const l = next(id); const q = datesOk ? pricing(st).quote({ checkIn, checkOut, rooms: [l] }) : null; return q?.ok ? peso(Math.round(q.total / Math.max(1, nights))) : '' }

  const save = async () => {
    if (!changed || !valid || busy) return
    setBusy(true); setError('')
    try { await staffApi.updateSelection(inquiry.id, { checkIn, checkOut, rooms, note: note.trim() || undefined }); toast('Selection saved'); dropDraft(`sel:${inquiry.id}`); setEditing(false); onSaved() }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save the selection.') }
    finally { setBusy(false) }
  }

  return (
    <section className="sel-editor" aria-label="Guest selection">
      <div className="sel-head">
        <strong>Guest selection</strong>
        {!editing && !locked && <Button variant="ghost" onClick={() => setEditing(true)}>Edit selection</Button>}
      </div>
      {locked && !editing && <p className="row-sub">{inquiry.canEdit === false ? 'Only the admin it is tagged to, or a super admin, can change the selection.' : 'This inquiry is booked. Move it back to Replied to change the selection.'}</p>}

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
          <div className="sel-picker">
            <div className="sel-picker__bar">
              <input type="search" aria-label="Find a room" placeholder="Find a room" value={find} onChange={(e) => setFind(e.target.value)} />
              <label className="sel-check"><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> Free only</label>
              <span className={`sel-placed ${placed === party.adults ? 'sel-placed--ok' : ''}`}>{placed} of {party.adults} guest{party.adults === 1 ? '' : 's'} placed</span>
            </div>
            <ul className="sel-opts" aria-label="Rooms">
              {listed.map((r) => {
                const on = rooms.some((x) => x.roomId === r.id), free = isFree(r.id), price = perNight(r.id)
                return (
                  <li key={r.id}>
                    <button type="button" className={`sel-opt ${on ? 'sel-opt--on' : ''}`} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${name(r.id)}`} disabled={!on && !free} onClick={() => toggle(r.id)}>
                      <span className="sel-opt__tick">{on && <Check size={14} aria-hidden />}</span>
                      <span className="sel-opt__name">{name(r.id)}<small>sleeps {sleeps(r.id)}</small></span>
                      <span className="sel-opt__price">{price && <>{price}<small>/night</small></>}</span>
                      <span className={`sel-opt__state ${free ? 'is-free' : 'is-taken'}`}>{free ? 'Free' : 'Taken'}</span>
                    </button>
                  </li>
                )
              })}
              {datesOk && listed.length === 0 && <li className="row-sub">No room matches. Try another name, or untick Free only.</li>}
            </ul>
          </div>
          {rooms.map((r) => {
            const room = info(r.roomId); const cap = room?.capacity ?? 2, maxExtra = room?.maxExtra ?? 0, extra = r.extra ?? 0, kids = r.kids ?? [], maxKids = room?.maxKids ?? 6
            return (
              <div className="sel-room" key={r.roomId}>
                <div className="sel-room-top"><strong>{name(r.roomId)}</strong><button type="button" className="sel-remove" onClick={() => toggle(r.roomId)} disabled={rooms.length <= 1}><Trash2 size={14} /> Remove</button></div>
                <div className="sel-steps">
                  <Step who={name(r.roomId)} label="Adults" value={r.adults} min={1} max={cap} on={(n) => patch(r.roomId, { adults: n })} />
                  {maxExtra > 0 && <Step who={name(r.roomId)} label="Extra persons" value={extra} max={r.adults >= cap ? maxExtra : 0} on={(n) => patch(r.roomId, { extra: n })} />}
                  <Step who={name(r.roomId)} label="Kids" value={kids.length} max={maxKids} on={(n) => patch(r.roomId, { kids: n > kids.length ? [...kids, 8] : kids.slice(0, n) })} />
                </div>
                {!isFree(r.roomId) && <p className="sel-taken">This room is taken for these dates. Pick another room or change the dates.</p>}
                {kids.length > 0 && <div className="sel-kids">{kids.map((a, i) => <label key={i}>Age<input type="number" min={0} max={17} value={a} aria-label={`Age of kid ${i + 1} in ${name(r.roomId)}`} onChange={(e) => setKid(r.roomId, i, Math.min(17, Math.max(0, Math.round(Number(e.target.value) || 0))))} /></label>)}</div>}
              </div>
            )
          })}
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
