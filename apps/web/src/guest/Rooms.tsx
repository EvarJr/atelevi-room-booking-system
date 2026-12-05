import { useMemo, useState } from 'react'
import { BedDouble, Check, Users } from 'lucide-react'
import { app, availability, chooseRooms, patchSearch, planRoom, search, visibleRooms } from '../state'
import { fmtRange, fromDay, toDay } from '@atelevi/domain/dates'
import { Button, Modal, Notice, Photo, go, peso } from '../ui'
import { SearchPanel, guestsText } from './SearchPanel'
import { RoomDetail } from './RoomDetail'

/** Every room, always. Dates and guests only matter once the guest taps Book room. */
export function RoomsPage() {
  const st = app.use()
  const [detail, setDetail] = useState<string | null>(null)
  const [book, setBook] = useState<string | null>(null)
  const rooms = visibleRooms(st)
  const from = (id: string) => Math.min(...Object.values(st.published.rooms.find((r) => r.id === id)?.rates ?? { 0: 0 }))
  return (
    <main className="results-page">
      <div className="container results-head">
        <span className="eyebrow">{rooms.length} rooms</span>
        <h1>Our rooms</h1>
        <p>Tap a room to see photos, what is included and its nightly rates. When you are ready, press Book room and we will check it for your dates.</p>
      </div>
      <div className="container rooms-grid">
        {rooms.map((r) => {
          const p = st.published.rooms.find((x) => x.id === r.id)!
          return (
            <article className="room-tile" key={r.id}>
              <button className="room-tile__open" onClick={() => setDetail(r.id)} aria-label={`See details of ${r.name}`}>
                <div className="room-photo"><Photo src={r.photos[0]} focus={r.focus?.[0]} alt={`${r.name} room`} />{r.photos.length > 1 && <span>1 / {r.photos.length}</span>}</div>
                <div className="room-tile__body">
                  <div className="room-title"><h3>{r.name}</h3>{r.floorNote && <span>{r.floorNote}</span>}</div>
                  <p>{r.tagline}</p>
                  <div className="room-meta"><span><Users size={16} /> Sleeps {p.capacity}</span><span><BedDouble size={16} /> {r.bed}</span></div>
                  <strong className="room-tile__price">From {peso(from(r.id))} <small>/ night</small></strong>
                </div>
              </button>
              <div className="room-tile__actions"><Button variant="ghost" onClick={() => setDetail(r.id)}>Details</Button><Button onClick={() => setBook(r.id)}>Book room</Button></div>
            </article>
          )
        })}
      </div>
      {detail && <RoomDetail roomId={detail} onBook={() => { setBook(detail); setDetail(null) }} onClose={() => setDetail(null)} />}
      {book && <BookRoom roomId={book} onClose={() => setBook(null)} />}
    </main>
  )
}

/** Checks one room against the dates and guests, asking for them first if they are not set. */
function BookRoom({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const st = app.use(), s = search.use()
  const info = st.rooms.find((r) => r.id === roomId)!
  const plan = useMemo(() => planRoom(st, s, roomId), [st, s, roomId])
  const [extra, setExtra] = useState<string[]>([])
  const [peek, setPeek] = useState<string | null>(null)
  const nights = s.checkIn && s.checkOut ? (toDay(s.checkOut) - toDay(s.checkIn)) : 0
  const useDates = (a: number, b: number) => patchSearch({ checkIn: fromDay(a), checkOut: fromDay(b), selected: [], split: {} })
  const placement = plan.kind === 'needs-more' ? availability(st).suggestPlacement(s.adults, [roomId, ...extra]) : null
  const proceed = (ids: string[]) => { chooseRooms(ids); onClose(); go('/results') }

  const toggleExtra = (id: string) => setExtra((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))
  // looking at a room's details replaces the sheet for a moment; closing the details brings the sheet back as it was
  if (peek) return <RoomDetail roomId={peek} selected={extra.includes(peek)} onSelect={peek !== roomId ? () => toggleExtra(peek) : undefined} onClose={() => setPeek(null)} />
  return (
    <Modal title={`Book ${info.name}`} onClose={onClose} wide glass>
      <div className="modal-stack">
        <p className="muted-note">Choose your dates and guests. We will check if this room is free and show the price. <button className="link-small" onClick={() => setPeek(roomId)}>See room details</button></p>
        <SearchPanel compact hideSubmit roomId={roomId} />
        {plan.kind === 'need-info' && (
          <Notice tone="info" title={plan.needDates ? 'Pick your dates to check this room' : 'Check who is coming'}>
            {plan.needDates ? 'Tap the dates box, then choose the day you arrive and the day you leave.' : `We started with ${guestsText(s.adults, s.kids)}. Change it if needed, then confirm.`}
            {!plan.needDates && plan.needGuests && <span className="notice-action"><Button variant="secondary" onClick={() => patchSearch({ guestsSeen: true })}>Looks right</Button></span>}
          </Notice>
        )}
        {plan.kind === 'unavailable' && (
          <Notice tone="danger" title={`${info.name} is not free for ${fmtRange(s.checkIn, s.checkOut)}`}>
            {plan.free.length > 0 ? <span className="free-runs">Free on: {plan.free.map(([a, b]) => <button key={a} className="chip-link" onClick={() => useDates(a, b)}>{fmtRange(fromDay(a), fromDay(b))}</button>)}</span> : 'Change your dates above, or look at our other rooms.'}
            <span className="notice-action"><Button variant="secondary" onClick={() => { onClose(); go('/results') }}>See rooms free on these dates</Button></span>
          </Notice>
        )}
        {plan.kind === 'min-stay' && <Notice tone="warning" title={`This room needs at least ${plan.nights} nights on these dates`}>Make your stay longer using the dates box above.</Notice>}
        {plan.kind === 'fits' && (
          <>
            <Notice tone="success" title={`${info.name} is free for ${fmtRange(s.checkIn, s.checkOut)}`}>
              {plan.here > st.published.rooms.find((r) => r.id === roomId)!.capacity ? 'Extra persons are already in the price.' : 'It fits your group.'}
            </Notice>
            <div className="book-total"><span>Total · {nights} night{nights > 1 ? 's' : ''}</span><strong>{peso(plan.quote.total)}</strong></div>
            <div className="modal__foot"><Button variant="ghost" onClick={onClose}>Close</Button><Button onClick={() => proceed([roomId])}><Check size={18} /> Continue with this room</Button></div>
          </>
        )}
        {plan.kind === 'needs-more' && (
          <>
            <Notice tone="warning" title={`${info.name} holds up to ${plan.here} of your ${s.adults} adults`}>Add another free room for the rest. Pick one or more below.</Notice>
            {plan.options.length === 0 ? <p className="empty-row">No other rooms are free on these dates. Try other dates.</p> : (
              <div className="option-list">
                {plan.options.map((o) => (
                  <div key={o.id} className={`option ${extra.includes(o.id) ? 'option--on' : ''}`}>
                    <input type="checkbox" aria-label={`Add ${o.name}`} checked={extra.includes(o.id)} onChange={() => toggleExtra(o.id)} />
                    <button type="button" className="option__open" onClick={() => setPeek(o.id)} aria-label={`See details of ${o.name}`}><strong>{o.name}</strong><small>Up to {o.sleeps} adults · tap to see photos and details</small></button>
                  </div>
                ))}
              </div>
            )}
            {placement && !placement.ok && extra.length > 0 && <p className="field-error">{placement.reason === 'short' ? `${placement.short} adult${(placement.short ?? 0) > 1 ? 's' : ''} still without a room. Add another room.` : 'Too many rooms for this many adults.'}</p>}
            <div className="modal__foot"><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={!placement?.ok} onClick={() => proceed([roomId, ...extra])}>Continue with {1 + extra.length} room{extra.length ? 's' : ''}</Button></div>
          </>
        )}
      </div>
    </Modal>
  )
}
