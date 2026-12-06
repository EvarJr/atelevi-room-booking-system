import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, BedDouble, Check, ChevronUp, CircleHelp, Clock3, Minus, Plus, Sparkles, Users } from 'lucide-react'
import { app, availability, changeSameRoom, checkSelection, guestRoomName, leadRoom, nightsOf, patchSearch, pricing, removeRoom, sameRoom, search, suggestSplit, toggleRoom, visibleRooms } from '../state'
import { fmtRange, fromDay, toDay } from '@atelevi/domain/dates'
import { Button, Notice, Photo, go, peso } from '../ui'
import { SearchPanel, guestsText } from './SearchPanel'
import { RoomDetail } from './RoomDetail'

export function ResultsPage() {
  const st = app.use(), s = search.use()
  const [detail, setDetail] = useState<string | null>(null)
  const [onlyFree, setOnlyFree] = useState(true)
  const [lowFloor, setLowFloor] = useState(false)
  const [sort, setSort] = useState<'recommended' | 'price'>('recommended')
  const [tray, setTray] = useState(false)

  const av = useMemo(() => availability(st), [st])
  const pr = useMemo(() => pricing(st), [st])
  const ci = toDay(s.checkIn), co = toDay(s.checkOut), nights = nightsOf(s)

  if (!s.checkIn || !s.checkOut) {
    return (
      <main className="results-page"><div className="container narrow">
        <div className="empty-state"><CircleHelp /><h2>Pick your dates first</h2><p>Choose when you arrive and leave, and we will show what is free and the real price.</p></div>
        <div className="edit-search"><SearchPanel /></div>
      </div></main>
    )
  }

  const cards = visibleRooms(st).map((info) => {
    const room = st.published.rooms.find((r) => r.id === info.id)!
    const status = av.roomStatus(info.id, ci, co)
    const maxHere = room.capacity + room.maxExtra
    const kidsFit = s.kids.length <= (room.maxKids ?? Infinity)
    const fitsAlone = s.adults <= maxHere && kidsFit
    const here = Math.min(s.adults, maxHere)
    const solo = pr.quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: [{ roomId: info.id, adults: Math.min(here, room.capacity), extra: Math.max(0, here - room.capacity), kids: kidsFit ? s.kids : [] }], promoCode: s.promo || undefined })
    return { info, room, status, maxHere, fitsAlone, kidsFit, here, solo }
  })
  const anyFitsAlone = cards.some((c) => c.status.status === 'available' && c.fitsAlone)
  const nobody = (c: (typeof cards)[number]) => c.status.status !== 'available' || (!c.solo.ok && c.solo.reason === 'min-stay')
  // guests the picked rooms cannot hold at their normal size: the rooms below are ordered to cover them
  const pickedCap = cards.reduce((n, c) => n + c.room.capacity * sameRoom(st, s, c.info.id).picked.length, 0)
  const remaining = s.selected.length ? Math.max(0, s.adults - pickedCap) : 0
  const restCache = new Map<string, number>()
  const restPrice = (c: (typeof cards)[number]) => {
    let v = restCache.get(c.info.id)
    if (v === undefined) {
      const n = Math.max(1, Math.min(remaining, c.maxHere))
      const q = pr.quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: [{ roomId: c.info.id, adults: Math.min(n, c.room.capacity), extra: Math.max(0, n - c.room.capacity), kids: [] }], promoCode: s.promo || undefined })
      v = q.ok ? q.total : 1e9; restCache.set(c.info.id, v)
    }
    return v
  }
  const total = (c: (typeof cards)[number]) => (c.solo.ok ? c.solo.total : 1e9)
  // 0 holds everyone at normal size, 1 holds everyone with extra beds, 2 needs another room too
  const fitRank = (c: (typeof cards)[number]) => (!c.kidsFit || c.maxHere < s.adults ? 2 : c.room.capacity >= s.adults ? 0 : 1)
  const coversRest = (c: (typeof cards)[number]) => c.kidsFit && c.maxHere >= remaining
  const picked = (c: (typeof cards)[number]) => sameRoom(st, s, c.info.id).picked.length > 0
  const byFit = (a: (typeof cards)[number], b: (typeof cards)[number]) => {
    const ra = fitRank(a), rb = fitRank(b)
    if (ra !== rb) return ra - rb
    if (ra === 0) return a.room.capacity - b.room.capacity || total(a) - total(b)           // the tightest fit first
    if (ra === 1) return (s.adults - a.room.capacity) - (s.adults - b.room.capacity) || total(a) - total(b) // fewest extra beds first
    return (b.maxHere - a.maxHere) || total(a) - total(b)                                    // fills the most guests first
  }
  const byRest = (a: (typeof cards)[number], b: (typeof cards)[number]) => {
    if (remaining > 0 && coversRest(a) !== coversRest(b)) return coversRest(a) ? -1 : 1
    return restPrice(a) - restPrice(b)
  }
  const shown = cards
    .filter((c) => (onlyFree ? c.status.status === 'available' : true))
    .filter((c) => (lowFloor ? /ground|lower/i.test(c.info.floorNote) : true))
    .sort((a, b) => {
      if (nobody(a) !== nobody(b)) return nobody(a) ? 1 : -1 // rooms you cannot book go last
      if (picked(a) !== picked(b)) return picked(a) ? -1 : 1 // the rooms you picked stay at the top
      if (picked(a)) return 0
      if (sort === 'price') return (remaining > 0 ? restPrice(a) - restPrice(b) : total(a) - total(b))
      return s.selected.length ? byRest(a, b) : byFit(a, b)
    })

  const check = checkSelection(st, s)
  const selCount = s.selected.length
  const placed = s.selected.reduce((n, id) => n + (s.split[id]?.adults ?? 0) + (s.split[id]?.extra ?? 0), 0)
  const setSplit = (id: string, patch: Partial<{ adults: number; extra: number }>) => patchSearch({ split: { ...s.split, [id]: { ...s.split[id], ...patch } } })
  const biggest = s.selected.slice().sort((a, b) => (s.split[b]?.adults ?? 0) - (s.split[a]?.adults ?? 0))[0]
  const roomName = (id: string) => guestRoomName(st, id)

  const useDates = (a: number, b: number) => patchSearch({ checkIn: fromDay(a), checkOut: fromDay(b), selected: [], split: {} })
  const hasDates = !!s.checkIn && !!s.checkOut

  return (
    <main className="results-page">
      <div className="summary-bar summary-bar--search"><div className="container">
        <button aria-label="Back to all rooms" onClick={() => go('/rooms')}><ArrowLeft /></button>
        <SearchPanel compact />
      </div></div>

      <div className="container results-head" id="choose-rooms">
        <span className="eyebrow">{shown.length} of {cards.length} rooms shown</span>
        <h1>Choose your island base</h1>
        <p>All prices are for your full stay of {nights} night{nights > 1 ? 's' : ''}, with extras and offers already included.</p>
        <div className="filter-row">
          <button className={onlyFree ? 'active' : ''} aria-pressed={onlyFree} onClick={() => setOnlyFree(!onlyFree)}>Available only</button>
          <button className={sort === 'price' ? 'active' : ''} aria-pressed={sort === 'price'} onClick={() => setSort(sort === 'price' ? 'recommended' : 'price')}>Price low to high</button>
          <button className={lowFloor ? 'active' : ''} aria-pressed={lowFloor} onClick={() => setLowFloor(!lowFloor)}>Ground or lower floor</button>
        </div>
      </div>

      <div className="container results-layout">
        <aside className="filter-panel">
          <strong>Filter rooms</strong>
          <label><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> Available only</label>
          <label><input type="checkbox" checked={lowFloor} onChange={(e) => setLowFloor(e.target.checked)} /> Ground or lower floor</label>
          <label><input type="checkbox" checked={sort === 'price'} onChange={(e) => setSort(e.target.checked ? 'price' : 'recommended')} /> Cheapest first</label>
        </aside>

        <section className="room-list" aria-label="Rooms">
          {!anyFitsAlone && s.adults > 1 && <div className="group-banner"><Users /><div><strong>Your group needs more than one room.</strong><span>Select several rooms below. We will suggest how to split your guests, and you can change it.</span></div></div>}
          {s.selected.length > 0 && remaining > 0 && <div className="group-banner"><Users /><div><strong>{remaining} more guest{remaining > 1 ? 's' : ''} still need{remaining > 1 ? '' : 's'} a room.</strong><span>Rooms that can hold them are listed first, cheapest first.</span></div></div>}
          {shown.length === 0 && (
            <div className="empty-state"><CircleHelp /><h3>No rooms match these filters</h3><p>Try switching off “Available only”, other dates, or message us on Messenger.</p><Button variant="secondary" onClick={() => { setOnlyFree(false); setLowFloor(false) }}>Show every room</Button></div>
          )}
          {shown.map(({ info, room, status, maxHere, fitsAlone, kidsFit, here, solo }, idx) => {
            const same = sameRoom(st, s, info.id), isSel = same.picked.length > 0
            const unavailable = status.status !== 'available'
            const minStay = !solo.ok && solo.reason === 'min-stay' ? Number(solo.detail) : 0
            const muted = unavailable || minStay > 0
            const c = { info, room, status, maxHere, fitsAlone, kidsFit, here, solo }
            const forRest = !muted && !isSel && s.selected.length > 0 && remaining > 0 && kidsFit, restN = Math.max(1, Math.min(remaining, maxHere))
            const tag = muted || isSel ? '' : s.selected.length
              ? (remaining > 0 && c.kidsFit ? (coversRest(c) ? `Fits your other ${remaining} guest${remaining > 1 ? 's' : ''}` : `Holds ${c.maxHere} of your other ${remaining}`) : '')
              : (fitRank(c) === 0 && s.adults > 0 ? (idx === 0 && sort === 'recommended' ? 'Best fit for your group' : `Fits all ${s.adults} guest${s.adults > 1 ? 's' : ''}`) : '')
            return (
              <article key={info.id} className={`room-card ${muted ? 'room-card--muted' : ''} ${isSel ? 'room-card--selected' : ''}`}>
                <div className="room-photo room-photo--click" onClick={() => setDetail(info.id)}><Photo src={info.photos[0]} focus={info.focus?.[0]} alt={`${info.name} room`} />{info.photos.length > 1 && <span>1 / {info.photos.length}</span>}{info.badge && <em className="room-badge">{info.badge}</em>}{solo.ok && solo.promoName && !unavailable && <b>{solo.promoName}</b>}</div>
                <div className="room-info">
                  <div>
                    {tag && <span className="fit-tag"><Check size={13} /> {tag}</span>}
                    <button className="room-title room-title--click" onClick={() => setDetail(info.id)} aria-label={`See details of ${info.name}`}><h3>{info.name}</h3>{info.floorNote && <span>{info.floorNote}</span>}</button>
                    <p>{info.tagline}</p>
                    <div className="room-meta"><span><Users size={16} /> Sleeps {room.capacity}</span>{room.maxExtra > 0 && <span><BedDouble size={16} /> Up to {room.maxExtra} extra</span>}</div>
                  </div>
                  {!muted && same.free > 1 && (
                    <div className="same-room">
                      <span><b>{same.free} rooms like this</b> are free for your dates</span>
                      {isSel && <span className="mini-stepper"><span>Rooms</span><button aria-label={`Fewer ${info.name} rooms`} disabled={same.picked.length <= 1} onClick={() => changeSameRoom(info.id, -1)}><Minus size={14} /></button><b>{same.picked.length}</b><button aria-label={`Add one more ${info.name}`} disabled={same.picked.length >= same.free} onClick={() => changeSameRoom(info.id, 1)}><Plus size={14} /></button></span>}
                    </div>
                  )}
                  {status.status === 'booked' && <Notice tone="danger" title="Not available for these dates" icon={<Clock3 />}>Try other dates or another room.</Notice>}
                  {status.status === 'partial' && (
                    <Notice tone="warning" title="Partly booked" icon={<Clock3 />}>
                      <span className="free-runs">{status.free.map(([a, b]) => <button key={a} className="chip-link" onClick={() => useDates(a, b)}>Free {fmtRange(fromDay(a), fromDay(b))}</button>)}</span>
                    </Notice>
                  )}
                  {!unavailable && minStay > 0 && <Notice tone="warning" title={`Needs at least ${minStay} nights for these dates`} icon={<Clock3 />}>Choose a longer stay to book this room.</Notice>}
                  {!unavailable && !minStay && fitsAlone && s.adults > room.capacity && <Notice tone="info" title="Capacity exceeded: extra persons added" icon={<Users />}>{s.adults - room.capacity} extra person{s.adults - room.capacity > 1 ? 's' : ''} at +{peso(room.extraFee)} per person per night is already in the price.</Notice>}
                  {!unavailable && !minStay && fitsAlone && s.adults < Math.min(...Object.keys(room.rates).map(Number)) && <Notice tone="info" title={`Priced for ${Math.min(...Object.keys(room.rates).map(Number))} guests`} icon={<Users />}>This room has a minimum price for {Math.min(...Object.keys(room.rates).map(Number))} guests, so it costs the same for fewer.</Notice>}
                  {!unavailable && !minStay && !fitsAlone && <Notice tone="info" title={!kidsFit && s.adults <= maxHere ? `This room takes up to ${room.maxKids} kid${room.maxKids === 1 ? '' : 's'}` : `This room fits up to ${maxHere} adults`} icon={<Users />}>Combine it with another room for your whole group.</Notice>}
                  <div className="room-price">
                    <div>
                      {solo.ok ? (forRest ? <>
                        <small>For your other {restN} guest{restN > 1 ? 's' : ''} · {nights} night{nights > 1 ? 's' : ''}</small>
                        <strong>{peso(restPrice(c))}</strong>
                        <span>{peso(Math.round(restPrice(c) / nights))} average per night{restN < remaining ? `, ${remaining - restN} more would need another room` : ''}</span>
                      </> : <>
                        <small>{fitsAlone ? `${same.picked.length > 1 ? 'Each room' : 'Total'} · ${nights} night${nights > 1 ? 's' : ''}` : `Total for ${here} guest${here > 1 ? 's' : ''} · ${nights} night${nights > 1 ? 's' : ''}`}</small>
                        <strong>{peso(solo.total)}</strong>
                        <span>{peso(Math.round(solo.total / nights))} average per night{solo.discount > 0 ? `, after ${peso(solo.discount)} off` : ''}</span>
                      </>) : <><small>Price</small><strong>—</strong><span>{minStay ? 'Choose a longer stay' : 'Not available'}</span></>}
                    </div>
                    <div className="room-actions">
                      <Button variant="ghost" onClick={() => setDetail(info.id)}>Details</Button>
                      {status.status === 'partial'
                        ? <Button variant="secondary" onClick={() => useDates(status.free[0][0], status.free[0][1])}>Use these dates</Button>
                        : <Button variant={isSel ? 'secondary' : 'primary'} disabled={unavailable || minStay > 0} onClick={() => toggleRoom(info.id)}>{isSel ? <><Check size={18} /> Selected</> : 'Select room'}</Button>}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </section>

        <aside className={`selection-tray ${selCount ? 'selection-tray--open' : ''} ${tray ? 'selection-tray--expanded' : ''}`} aria-label="Your selection">
          <div className="tray-title">
            <span className="eyebrow">Your selection</span>
            <strong>{selCount ? `${selCount} room${selCount > 1 ? 's' : ''}` : 'No rooms yet'}</strong>
          </div>
          {selCount > 0 && <button className="tray-bar" onClick={() => setTray(!tray)} aria-expanded={tray}><span><b>{selCount} room{selCount > 1 ? 's' : ''}</b> · {nights} night{nights > 1 ? 's' : ''}{placed !== s.adults && <small className="tray-need">{placed} of {s.adults} adults placed</small>}</span><strong>{check.ok ? peso(check.quote.total) : '—'}</strong><ChevronUp className="tray-chev" size={18} /></button>}
          {selCount === 0 && <p>Select one or more rooms to see your running total.</p>}
          {selCount > 0 && (
            <>
              
              <div className="tray-detail">
                {s.selected.map((id) => {
                  const room = leadRoom(st, id)!, sp = s.split[id] ?? { adults: 1, extra: 0 }
                  return (
                    <div className="tray-room-block" key={id}>
                      <div className="tray-room"><span><Check /><button className="link-small" onClick={() => setDetail(id)}>{roomName(id)}</button></span><button className="link-small" onClick={() => removeRoom(id)}>Remove</button></div>
                      <div className="mini-stepper"><span>Adults</span><button aria-label={`Fewer adults in ${roomName(id)}`} disabled={sp.adults <= 1} onClick={() => setSplit(id, { adults: sp.adults - 1 })}><Minus size={14} /></button><b>{sp.adults}</b><button aria-label={`More adults in ${roomName(id)}`} disabled={sp.adults >= room.capacity} onClick={() => setSplit(id, { adults: sp.adults + 1 })}><Plus size={14} /></button></div>
                      {room.maxExtra > 0 && <div className="mini-stepper"><span>Extra persons</span><button aria-label={`Fewer extra persons in ${roomName(id)}`} disabled={sp.extra <= 0} onClick={() => setSplit(id, { extra: sp.extra - 1 })}><Minus size={14} /></button><b>{sp.extra}</b><button aria-label={`More extra persons in ${roomName(id)}`} disabled={sp.extra >= room.maxExtra} onClick={() => setSplit(id, { extra: sp.extra + 1 })}><Plus size={14} /></button></div>}
                    </div>
                  )
                })}
                {s.kids.length > 0 && biggest && <p className="tray-kids">{s.kids.length} kid{s.kids.length > 1 ? 's' : ''} (age {s.kids.join(', ')}) stay{s.kids.length > 1 ? '' : 's'} with {roomName(biggest)}.</p>}
                <button className="suggest" onClick={() => patchSearch({ split: suggestSplit(st, s.adults, s.selected) })}><Sparkles /> Suggest a guest split</button>
              </div>
              {placed !== s.adults && <Notice tone="warning" title={`${placed} of ${s.adults} adults placed`}>{placed < s.adults ? 'Add another room or extra persons.' : 'Remove adults or a room.'}</Notice>}
              {!check.ok && check.reason === 'min-stay' && check.quote && !check.quote.ok && <Notice tone="warning" title={`Needs at least ${check.quote.detail} nights`}>Choose a longer stay.</Notice>}
              {!check.ok && check.reason === 'room-unavailable' && <Notice tone="danger" title="A room is no longer free">Remove it or change dates.</Notice>}
              <div className="tray-total"><span>Total for {nights} night{nights > 1 ? 's' : ''}</span><strong>{check.ok ? peso(check.quote.total) : '—'}</strong></div>
              {check.ok && check.quote.discount > 0 && <small className="tray-save">Includes {check.quote.promoName}: you save {peso(check.quote.discount)}</small>}
              <Button className="cta-twitch" disabled={!check.ok} onClick={() => go('/review')}>Review and send <ArrowRight size={18} /></Button>
            </>
          )}
        </aside>
      </div>
      {detail && <RoomDetail roomId={detail} selected={sameRoom(st, s, detail).picked.length > 0} onSelect={() => toggleRoom(detail)} onClose={() => setDetail(null)} />}
    </main>
  )
}
