import { useMemo, useState } from 'react'
import { BedDouble, Check, Minus, Plus, Users } from 'lucide-react'
import { app, availability, checkSelection, patchSearch, planRoom, search, suggestSplit, visibleRooms, type Search } from '../state'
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
                <div className="room-photo"><Photo src={r.photos[0]} focus={r.focus?.[0]} alt={`${r.name} room`} />{r.photos.length > 1 && <span>1 / {r.photos.length}</span>}{r.badge && <em className="room-badge">{r.badge}</em>}</div>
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
  const [adding, setAdding] = useState(false)
  const [manual, setManual] = useState<Search['split'] | null>(null)
  const [peek, setPeek] = useState<string | null>(null)
  const all = [roomId, ...extra]
  // who sleeps where: our suggestion until the guest changes a number
  const split = useMemo(() => manual ?? suggestSplit(st, s.adults, all), [manual, st, s.adults, all.join()])
  const check = checkSelection(st, { ...s, selected: all, split })
  const placed = all.reduce((n, id) => n + (split[id]?.adults ?? 0) + (split[id]?.extra ?? 0), 0)
  const others = useMemo(() => {
    const av = availability(st)
    return visibleRooms(st).filter((r) => r.id !== roomId && av.roomStatus(r.id, toDay(s.checkIn), toDay(s.checkOut)).status === 'available')
      .map((r) => { const x = st.published.rooms.find((p) => p.id === r.id)!; return { id: r.id, name: r.name, sleeps: x.capacity + x.maxExtra } })
  }, [st, s.checkIn, s.checkOut, roomId])
  const setPer = (id: string, patch: Partial<{ adults: number; extra: number }>) => setManual({ ...split, [id]: { ...split[id], ...patch } })
  const nights = s.checkIn && s.checkOut ? (toDay(s.checkOut) - toDay(s.checkIn)) : 0
  const useDates = (a: number, b: number) => patchSearch({ checkIn: fromDay(a), checkOut: fromDay(b), selected: [], split: {} })
  // Continue goes straight to Review and send with these rooms and this split of guests
  const proceed = () => { patchSearch({ selected: all, split }); onClose(); go('/review') }

  const toggleExtra = (id: string) => { setExtra((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])); setManual(null) }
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
        {(plan.kind === 'fits' || plan.kind === 'needs-more') && (
          <>
            {plan.kind === 'fits'
              ? <Notice tone="success" title={`${info.name} is free for ${fmtRange(s.checkIn, s.checkOut)}`}>{plan.here > st.published.rooms.find((r) => r.id === roomId)!.capacity ? 'Extra persons are already in the price.' : 'It fits your group.'}</Notice>
              : <Notice tone="warning" title={`${info.name} holds up to ${plan.here} of your ${s.adults} adults`}>Add another free room for the rest. Pick one or more below.</Notice>}

            <div className="book-rooms" aria-label="Rooms in this booking">
              {all.map((id) => {
                const room = st.published.rooms.find((r) => r.id === id)!, sp = split[id] ?? { adults: 1, extra: 0 }, name = st.rooms.find((r) => r.id === id)?.name ?? id
                return (
                  <div className="book-room-row" key={id}>
                    <span className="book-room-row__name"><Check size={16} /> <strong>{name}</strong>{id !== roomId && <button type="button" className="link-small" onClick={() => toggleExtra(id)}>Remove</button>}</span>
                    {all.length > 1 && (
                      <span className="book-room-row__guests">
                        <span className="mini-stepper"><span>Adults</span><button type="button" aria-label={`Fewer adults in ${name}`} disabled={sp.adults <= 1} onClick={() => setPer(id, { adults: sp.adults - 1 })}><Minus size={14} /></button><b>{sp.adults}</b><button type="button" aria-label={`More adults in ${name}`} disabled={sp.adults >= room.capacity} onClick={() => setPer(id, { adults: sp.adults + 1 })}><Plus size={14} /></button></span>
                        {room.maxExtra > 0 && <span className="mini-stepper"><span>Extra</span><button type="button" aria-label={`Fewer extra persons in ${name}`} disabled={sp.extra <= 0} onClick={() => setPer(id, { extra: sp.extra - 1 })}><Minus size={14} /></button><b>{sp.extra}</b><button type="button" aria-label={`More extra persons in ${name}`} disabled={sp.extra >= room.maxExtra} onClick={() => setPer(id, { extra: sp.extra + 1 })}><Plus size={14} /></button></span>}
                      </span>
                    )}
                  </div>
                )
              })}
              {s.kids.length > 0 && all.length > 1 && <p className="muted-note">{s.kids.length} kid{s.kids.length > 1 ? 's' : ''} stay{s.kids.length > 1 ? '' : 's'} with the room that has the most adults.</p>}
            </div>

            {(adding || plan.kind === 'needs-more') ? (
              others.length === 0 ? <p className="empty-row">No other rooms are free on these dates. Try other dates.</p> : (
                <div className="option-list">
                  {others.map((o) => (
                    <div key={o.id} className={`option ${extra.includes(o.id) ? 'option--on' : ''}`}>
                      <input type="checkbox" aria-label={`Add ${o.name}`} checked={extra.includes(o.id)} onChange={() => toggleExtra(o.id)} />
                      <button type="button" className="option__open" onClick={() => setPeek(o.id)} aria-label={`See details of ${o.name}`}><strong>{o.name}</strong><small>Up to {o.sleeps} adults · tap to see photos and details</small></button>
                    </div>
                  ))}
                </div>
              )
            ) : others.length > 0 && <Button variant="secondary" onClick={() => setAdding(true)}><Plus size={17} /> Add another room</Button>}

            {check.ok
              ? <div className="book-total"><span>Total · {nights} night{nights > 1 ? 's' : ''}{all.length > 1 ? ` · ${all.length} rooms` : ''}</span><strong>{peso(check.quote.total)}</strong></div>
              : <p className="field-error">{check.reason === 'guest-mismatch' ? (placed < s.adults ? `${s.adults - placed} adult${s.adults - placed > 1 ? 's' : ''} still without a room. Add another room or extra persons.` : `${placed - s.adults} too many adults placed. Remove some from a room.`) : check.reason === 'kids-limit' ? 'One of these rooms takes fewer kids than you added. Add another room.' : check.reason === 'min-stay' ? 'These dates are shorter than the minimum stay.' : 'These rooms cannot be booked together for these dates.'}</p>}
            <div className="modal__foot"><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={!check.ok} onClick={proceed}><Check size={18} /> Continue with {all.length === 1 ? 'this room' : `${all.length} rooms`}</Button></div>
          </>
        )}
      </div>
    </Modal>
  )
}
