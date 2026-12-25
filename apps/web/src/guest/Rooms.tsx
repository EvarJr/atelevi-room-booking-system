import { useMemo, useState } from 'react'
import { BedDouble, Check, Minus, Plus, Users, PawPrint } from 'lucide-react'
import { app, availability, checkSelection, patchSearch, planRoom, search, suggestSplit, visibleRooms, type Search } from '../state'
import { fmtRange, fromDay, toDay } from '@atelevi/domain/dates'
import { Button, Modal, Notice, Photo, RoomBadge, go, peso } from '../ui'
import { SearchPanel, guestsText } from './SearchPanel'
import { RoomDetail } from './RoomDetail'
import { PackageBanner } from './Offers'
import { adultsText, kidsText, nightsText, roomsText, t } from '../i18n'

/** Every room, always. Dates and guests only matter once the guest taps Book room. */
export function RoomsPage() {
  const st = app.use()
  const [detail, setDetail] = useState<string | null>(null)
  const [book, setBook] = useState<string | null>(null)
  const rooms = visibleRooms(st)
  const from = (id: string) => Math.min(...Object.values(st.published.rooms.find((r) => r.id === id)?.rates ?? { 0: 0 }))
  return (
    <main className="results-page">
      <PackageBanner />
      <div className="container results-head">
        <span className="eyebrow">{roomsText(rooms.length)}</span>
        <h1>{t('Our rooms')}</h1>
        <p>{t('Tap a room to see photos, what is included and its nightly rates. When you are ready, press Book room and we will check it for your dates.')}</p>
      </div>
      <div className="container rooms-grid">
        {rooms.map((r) => {
          const p = st.published.rooms.find((x) => x.id === r.id)!
          return (
            <article className="room-tile" key={r.id}>
              <button className="room-tile__open" onClick={() => setDetail(r.id)} aria-label={t('See details of {name}', { name: r.name })}>
                <div className="room-photo"><Photo src={r.photos[0]} focus={r.focus?.[0]} alt={t('{name} room', { name: r.name })} />{r.photos.length > 1 && <span>1 / {r.photos.length}</span>}{r.badge && <RoomBadge text={r.badge} color={r.badgeColor} />}</div>
                <div className="room-tile__body">
                  <div className="room-title"><h3>{r.name}</h3>{r.floorNote && <span>{r.floorNote}</span>}</div>
                  <p>{r.tagline}</p>
                  <div className="room-meta"><span><Users size={16} /> {t('Sleeps {n}', { n: p.capacity })}</span><span><BedDouble size={16} /> {r.bed}</span>{r.pets && <span className="pet-chip"><PawPrint size={16} /> {t('Pets welcome')}</span>}</div>
                  <strong className="room-tile__price">{t('From')} {peso(from(r.id))} <small>{t('/ night')}</small></strong>
                </div>
              </button>
              <div className="room-tile__actions"><Button variant="ghost" onClick={() => setDetail(r.id)}>{t('Details')}</Button><Button onClick={() => setBook(r.id)}>{t('Book room')}</Button></div>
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
  const setPer = (id: string, patch: Partial<{ adults: number; extra: number }>) => {
    const next = { ...(split[id] ?? { adults: 1, extra: 0 }), ...patch }
    if (next.adults < (st.published.rooms.find((r) => r.id === id)?.capacity ?? 1)) next.extra = 0 // extra persons start only once the regular places are full
    setManual({ ...split, [id]: next })
  }
  const nights = s.checkIn && s.checkOut ? (toDay(s.checkOut) - toDay(s.checkIn)) : 0
  const useDates = (a: number, b: number) => patchSearch({ checkIn: fromDay(a), checkOut: fromDay(b), selected: [], split: {} })
  // Continue goes straight to Review and send with these rooms and this split of guests
  const proceed = () => { patchSearch({ selected: all, split }); onClose(); go('/review') }

  const toggleExtra = (id: string) => { setExtra((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])); setManual(null) }
  // looking at a room's details replaces the sheet for a moment; closing the details brings the sheet back as it was
  if (peek) return <RoomDetail roomId={peek} selected={extra.includes(peek)} onSelect={peek !== roomId ? () => toggleExtra(peek) : undefined} onClose={() => setPeek(null)} />
  return (
    <Modal title={t('Book {name}', { name: info.name })} onClose={onClose} wide glass>
      <div className="modal-stack">
        <p className="muted-note">{t('Choose your dates and guests. We will check if this room is free and show the price.')} <button className="link-small" onClick={() => setPeek(roomId)}>{t('See room details')}</button></p>
        <SearchPanel compact hideSubmit hideRooms roomId={roomId} />
        {plan.kind === 'need-info' && (
          <Notice tone="info" title={plan.needDates ? t('Pick your dates to check this room') : t('Check who is coming')}>
            {plan.needDates ? t('Tap Check-in, then choose the day you arrive and the day you leave.') : t('We started with {guests}. Change it if needed, then confirm.', { guests: guestsText(s.adults, s.kids) })}
            {!plan.needDates && plan.needGuests && <span className="notice-action"><Button variant="secondary" onClick={() => patchSearch({ guestsSeen: true })}>{t('Looks right')}</Button></span>}
          </Notice>
        )}
        {plan.kind === 'unavailable' && (
          <Notice tone="danger" title={t('{name} is not free for {dates}', { name: info.name, dates: fmtRange(s.checkIn, s.checkOut) })}>
            {plan.free.length > 0 ? <span className="free-runs">{t('Free on:')} {plan.free.map(([a, b]) => <button key={a} className="chip-link" onClick={() => useDates(a, b)}>{fmtRange(fromDay(a), fromDay(b))}</button>)}</span> : t('Change your dates above, or look at our other rooms.')}
            <span className="notice-action"><Button variant="secondary" onClick={() => { onClose(); go('/results') }}>{t('See rooms free on these dates')}</Button></span>
          </Notice>
        )}
        {plan.kind === 'min-stay' && <Notice tone="warning" title={t('This room needs at least {n} nights on these dates', { n: plan.nights })}>{t('Make your stay longer using the dates box above.')}</Notice>}
        {(plan.kind === 'fits' || plan.kind === 'needs-more') && (
          <>
            {plan.kind === 'fits'
              ? <Notice tone="success" title={t('{name} is free for {dates}', { name: info.name, dates: fmtRange(s.checkIn, s.checkOut) })}>{plan.here > st.published.rooms.find((r) => r.id === roomId)!.capacity ? t('Extra persons are already in the price.') : t('It fits your group.')}</Notice>
              : <Notice tone="warning" title={t('{name} holds up to {here} of your {adults}', { name: info.name, here: plan.here, adults: adultsText(s.adults) })}>{t('Add another free room for the rest. Pick one or more below.')}</Notice>}

            <div className="book-rooms" aria-label={t('Rooms in this booking')}>
              {all.map((id) => {
                const room = st.published.rooms.find((r) => r.id === id)!, sp = split[id] ?? { adults: 1, extra: 0 }, name = st.rooms.find((r) => r.id === id)?.name ?? id
                return (
                  <div className="book-room-row" key={id}>
                    <span className="book-room-row__name"><Check size={16} /> <strong>{name}</strong>{id !== roomId && <button type="button" className="link-small" onClick={() => toggleExtra(id)}>{t('Remove')}</button>}</span>
                    {all.length > 1 && (
                      <span className="book-room-row__guests">
                        <span className="mini-stepper"><span>{t('Adults')}</span><button type="button" aria-label={t('Fewer adults in {name}', { name })} disabled={sp.adults <= 1} onClick={() => setPer(id, { adults: sp.adults - 1 })}><Minus size={14} /></button><b>{sp.adults}</b><button type="button" aria-label={t('More adults in {name}', { name })} disabled={sp.adults >= room.capacity} onClick={() => setPer(id, { adults: sp.adults + 1 })}><Plus size={14} /></button></span>
                        {room.maxExtra > 0 && <span className="mini-stepper"><span>{t('Extra')}</span><button type="button" aria-label={t('Fewer extra persons in {name}', { name })} disabled={sp.extra <= 0} onClick={() => setPer(id, { extra: sp.extra - 1 })}><Minus size={14} /></button><b>{sp.extra}</b><button type="button" aria-label={t('More extra persons in {name}', { name })} disabled={sp.extra >= room.maxExtra || sp.adults < room.capacity} onClick={() => setPer(id, { extra: sp.extra + 1 })}><Plus size={14} /></button></span>}
                      </span>
                    )}
                  </div>
                )
              })}
              {s.kids.length > 0 && all.length > 1 && <p className="muted-note">{t('{kids} stay with the room that has the most adults.', { kids: kidsText(s.kids.length) })}</p>}
            </div>

            {(adding || plan.kind === 'needs-more') ? (
              others.length === 0 ? <p className="empty-row">{t('No other rooms are free on these dates. Try other dates.')}</p> : (
                <div className="option-list">
                  {others.map((o) => (
                    <div key={o.id} className={`option ${extra.includes(o.id) ? 'option--on' : ''}`}>
                      <input type="checkbox" aria-label={t('Add {name}', { name: o.name })} checked={extra.includes(o.id)} onChange={() => toggleExtra(o.id)} />
                      <button type="button" className="option__open" onClick={() => setPeek(o.id)} aria-label={t('See details of {name}', { name: o.name })}><strong>{o.name}</strong><small>{t('Up to {n} adults · tap to see photos and details', { n: o.sleeps })}</small></button>
                    </div>
                  ))}
                </div>
              )
            ) : others.length > 0 && <Button variant="secondary" onClick={() => setAdding(true)}><Plus size={17} /> {t('Add another room')}</Button>}

            {check.ok
              ? <div className="book-total"><span>{t('Total')} · {nightsText(nights)}{all.length > 1 ? ` · ${roomsText(all.length)}` : ''}</span><strong>{peso(check.quote.total)}</strong></div>
              : <p className="field-error">{check.reason === 'guest-mismatch' ? (placed < s.adults ? t('{adults} still without a room. Add another room or extra persons.', { adults: adultsText(s.adults - placed) }) : t('{adults} too many placed. Remove some from a room.', { adults: adultsText(placed - s.adults) })) : check.reason === 'kids-limit' ? t('One of these rooms takes fewer kids than you added. Add another room.') : check.reason === 'min-stay' ? t('These dates are shorter than the minimum stay.') : t('These rooms cannot be booked together for these dates.')}</p>}
            <div className="modal__foot"><Button variant="ghost" onClick={onClose}>{t('Close')}</Button><Button disabled={!check.ok} onClick={proceed}><Check size={18} /> {all.length === 1 ? t('Continue with this room') : t('Continue with {rooms}', { rooms: roomsText(all.length) })}</Button></div>
          </>
        )}
      </div>
    </Modal>
  )
}
