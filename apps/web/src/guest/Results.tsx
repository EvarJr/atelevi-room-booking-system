import { PackageBanner } from './Offers'
import { CapacityAlert } from './CapacityAlert'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BedDouble, Check, ChevronUp, CircleHelp, Clock3, Minus, Plus, Sparkles, Users, PawPrint, Eye } from 'lucide-react'
import { app, availability, booking, checkSelection, chooseRooms, guestRoomName, leadRoom, nightsOf, patchSearch, pricing, removeRoom, sameRoom, search, suggestSplit, toggleRoom, visibleRooms } from '../state'
import { fmtRange, fromDay, toDay } from '@atelevi/domain/dates'
import { Button, Notice, Photo, RoomBadge, go, goBack, peso, useReloadOn } from '../ui'
import { HotelBar, HotelPicker, needsHotelChoice, useHotels } from './HotelPicker'
import { pickedHotel, setGuestHotel } from '../lib/hotel'
import { SearchPanel } from './SearchPanel'
import { RoomDetail } from './RoomDetail'
import { SplitStay } from './SplitStay'
import { RoomPriceLines } from './RoomPriceLines'
import { fewestRooms } from '@atelevi/domain/pairings'
import { suggestRoomSets } from './roomSets'
import { useInterest } from './useInterest'
import { trackNoRooms, trackPrice } from '../lib/activity'
import { NearbyDates } from './NearbyDates'
import { extraText, guestsCount, guestsText, kidsText, nightsText, roomsText, t } from '../i18n'

/** The red capacity note counted rooms by the biggest room alone; once what is really free needs more, the search box shows the same number. */
function SyncRooms({ raised, wanted, rooms }: { raised: number; wanted: number; rooms: number }) {
  useEffect(() => { if (raised && wanted > rooms) patchSearch({ rooms: wanted, raisedFrom: raised }) }, [raised, wanted, rooms])
  return null
}

/** Reports, once, the dates of a search that showed no free room. Shows nothing. */
function NoRoomsMark({ s }: { s: Parameters<typeof trackNoRooms>[0] }) {
  useEffect(() => { trackNoRooms(s) }, [s.checkIn, s.checkOut, s.adults, s.kids.length, s.rooms])   // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Reports the cheapest room's total for these dates. Shows nothing. */
function PriceMark({ total }: { total: number }) {
  useEffect(() => { trackPrice('results', total) }, [total])
  return null
}

/** When the guest picks a room it moves to the top of the list, and the page follows it there (the guest's own scrolling stops it). Shows nothing. */
function FollowPick({ picked }: { picked: string }) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!picked) return
    const id = window.setTimeout(() => {
      const card = document.querySelector<HTMLElement>('.results-page .room-card--selected')
      if (!card) return
      const head = (document.querySelector('.site-header') as HTMLElement | null)?.offsetHeight ?? 0
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: Math.max(0, card.getBoundingClientRect().top + window.scrollY - head - 12), behavior: calm ? 'auto' : 'smooth' })
    }, 120)   // after the list has put the picked room first
    return () => window.clearTimeout(id)
  }, [picked])
  return null
}

function RoomResults() {
  const st = app.use(), s = search.use(), cfg = booking.use()
  const [detail, setDetail] = useState<string | null>(null)
  const [onlyFree, setOnlyFree] = useState(true)
  const [lowFloor, setLowFloor] = useState(false)
  const [sort, setSort] = useState<'recommended' | 'price'>('price')   // cheapest first, among the rooms that fit
  const [tray, setTray] = useState(false)
  useReloadOn(`${s.checkIn}|${s.checkOut}|${s.adults}|${s.kids.join(',')}|${s.rooms}`, t('Updating the rooms for your dates and guests'))
  const asked = useInterest(s.checkIn, s.checkOut)

  const av = useMemo(() => availability(st), [st])
  const pr = useMemo(() => pricing(st), [st])
  const ci = toDay(s.checkIn), co = toDay(s.checkOut), nights = nightsOf(s)

  if (!s.checkIn || !s.checkOut) {
    return (
      <main className="results-page"><div className="container narrow">
        <div className="empty-state"><CircleHelp /><h2>{t('Pick your dates first')}</h2><p>{t('Choose when you arrive and leave, and we will show what is free and the real price.')}</p></div>
        <div className="edit-search"><SearchPanel deferred /></div>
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
  // one room asked for: only rooms that hold the whole party (adults and kids) are shown; when none does, the group is helped to combine rooms
  const fitOnly = anyFitsAlone && s.rooms < 2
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
    .filter((c) => (fitOnly ? c.fitsAlone : true))
    .filter((c) => (lowFloor ? /ground|lower/i.test(c.info.floorNote) : true))
    .sort((a, b) => {
      if (nobody(a) !== nobody(b)) return nobody(a) ? 1 : -1 // rooms you cannot book go last
      if (picked(a) !== picked(b)) return picked(a) ? -1 : 1 // the rooms you picked stay at the top
      if (picked(a)) return 0
      if (sort === 'price') return (remaining > 0 ? restPrice(a) - restPrice(b) : total(a) - total(b))
      return s.selected.length ? byRest(a, b) : byFit(a, b)
    })

  // the rooms free for the whole stay, as a pool for pairings
  const pool = cards.filter((c) => c.status.status === 'available' && c.solo.ok).map((c) => ({ id: c.info.id, cap: c.room.capacity, max: c.maxHere, kidsFit: c.kidsFit, kidsCap: c.room.maxKids ?? undefined, price: c.solo.ok ? c.solo.total : 1e9, free: av.freeUnits(c.info.id, ci, co) }))
  // the fewest rooms that can hold the party, counted from what is free on these dates (1 when a single room holds everyone; 2 when nothing free can hold them, so the guest is told so)
  const need = anyFitsAlone ? 1 : Math.min(s.adults, fewestRooms(pool, s.adults, s.kids.length)) || (s.adults > 1 ? 2 : 1)
  // the guest asks for more rooms in the search box; never fewer than the party needs
  const roomsWanted = Math.max(s.rooms, need)
  // with two or more rooms the guest picks one listed pairing: the sets of exactly that many rooms that are free all stay and hold everyone
  const roomSets = roomsWanted >= 2 ? suggestRoomSets(st, s, pool, roomsWanted) : []
  const freeRooms = pool.length   // rooms free for the whole stay
  // every guest all the free rooms can sleep together, extra persons included
  const freeSleeps = pool.reduce((n, r) => n + r.max * Math.max(1, r.free?.length ?? 1), 0)
  const isOn = (c: { ids: string[] }) => s.selected.length === c.ids.length && c.ids.every((id) => s.selected.includes(id))
  const pairingsOnly = roomsWanted >= 2 && roomSets.length > 0
  const check = checkSelection(st, s)
  const selCount = s.selected.length
  const placed = s.selected.reduce((n, id) => n + (s.split[id]?.adults ?? 0) + (s.split[id]?.extra ?? 0), 0)
  // Extra persons only start once the room's regular places are full (its price list has no price for more guests below that)
  const setSplit = (id: string, patch: Partial<{ adults: number; extra: number }>) => {
    const next = { ...(s.split[id] ?? { adults: 1, extra: 0 }), ...patch }
    if (next.adults < (leadRoom(st, id)?.capacity ?? 1)) next.extra = 0
    patchSearch({ split: { ...s.split, [id]: next } })
  }
  const biggest = s.selected.slice().sort((a, b) => (s.split[b]?.adults ?? 0) - (s.split[a]?.adults ?? 0))[0]
  const roomName = (id: string) => guestRoomName(st, id)

  const useDates = (a: number, b: number) => patchSearch({ checkIn: fromDay(a), checkOut: fromDay(b), selected: [], split: {} })
  const hasDates = !!s.checkIn && !!s.checkOut

  return (
    <main className="results-page">
      <div className="summary-bar summary-bar--search"><div className="container">
        <button aria-label={t('Back')} onClick={() => goBack('/rooms')}><ArrowLeft /></button>
        <SearchPanel compact deferred />
      </div></div>

      <PackageBanner />
      <FollowPick picked={s.selected.join(',')} />
      {freeRooms === 0 && cards.length > 0 && <NoRoomsMark s={s} />}
      {freeRooms === 0 && cards.length > 0 && <NearbyDates />}
      {freeRooms > 0 && !s.selected.length && <PriceMark total={Math.min(...pool.map((r) => r.price))} />}
      <div className="container results-head" id="choose-rooms">
        <span className="eyebrow">{t('{n} of {m} rooms shown', { n: shown.length, m: cards.length })}</span>
        <h1>{t('Choose your island base')}</h1>
        <p>{t('All prices are for your full stay of {nights}, with extras and offers already included.', { nights: nightsText(nights) })}</p>
        <div className="filter-row">
          <button className={onlyFree ? 'active' : ''} aria-pressed={onlyFree} onClick={() => setOnlyFree(!onlyFree)}>{t('Available only')}</button>
          <button className={sort === 'price' ? 'active' : ''} aria-pressed={sort === 'price'} onClick={() => setSort(sort === 'price' ? 'recommended' : 'price')}>{t('Price low to high')}</button>
          <button className={lowFloor ? 'active' : ''} aria-pressed={lowFloor} onClick={() => setLowFloor(!lowFloor)}>{t('Ground or lower floor')}</button>
        </div>
      </div>

      <div className="container results-layout">
        <aside className="filter-panel">
          <strong>{t('Filter rooms')}</strong>
          <label><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> {t('Available only')}</label>
          <label><input type="checkbox" checked={lowFloor} onChange={(e) => setLowFloor(e.target.checked)} /> {t('Ground or lower floor')}</label>
          <label><input type="checkbox" checked={sort === 'price'} onChange={(e) => setSort(e.target.checked ? 'price' : 'recommended')} /> {t('Cheapest first')}</label>
        </aside>

        <section className="room-list" data-tour="rooms" aria-label={t('Rooms')}>
          {cfg.on && !cards.some((c) => c.status.status === 'available') && <SplitStay />}
          <SyncRooms raised={s.raisedFrom ?? 0} wanted={roomsWanted} rooms={s.rooms} />
          <CapacityAlert asked={s.raisedFrom ?? 0} rooms={roomsWanted} adults={s.adults} kids={s.kids} />
          {roomsWanted >= 2 && (
            <section className="package-combos best-fit" data-tour="bestfit" aria-label={t('Best fit for {rooms}', { rooms: roomsText(roomsWanted) })}>
              <h2 className="package-rooms__title">{t('Best fit for {rooms}', { rooms: roomsText(roomsWanted) })}</h2>
              {need > s.rooms && !s.raisedFrom && roomSets.length > 0 && <p className="muted-note">{t('Your group needs {rooms} on these dates. Choose one of the options below. To stay in more rooms, add rooms in the search above.', { rooms: roomsText(need) })}</p>}
              {roomSets.length ? <>
                <p className="muted-note">{roomSets.length > 1 ? t('{n} ways to pair rooms that are free for your whole stay and hold your whole group, cheapest first. Tap Select these rooms on the pairing you like.', { n: roomSets.length }) : t('These rooms are free for your whole stay and hold your whole group. Tap Select these rooms on the pairing you like.')}</p>
                <div className="package-rooms">
                  {[...roomSets].sort((a, b) => Number(isOn(b)) - Number(isOn(a))).map((c) => {   // the pairing the guest picked comes first
                    const on = isOn(c)
                    const tags = [c.comfiest && t('Most comfortable'), c.cheapest && t('Lowest price')].filter(Boolean) as string[]
                    return (
                      <article className={`room-card package-room package-combo${on ? ' room-card--selected' : ''}`} key={c.ids.join('+')}>
                        <div className="package-combo__rooms" style={{ ["--n" as string]: c.ids.length }}>{c.ids.map((id, i) => { const info = st.rooms.find((r) => r.id === av.leadOf(id))!, here = c.split[id]; return (
                          <div className="package-combo__item" key={id}>
                            {i > 0 && <span className="package-combo__plus" aria-hidden>+</span>}
                            <button type="button" className="package-combo__room" onClick={() => setDetail(info.id)} aria-label={t('See details of {name}', { name: info.name })}>
                              <span className="package-combo__photo"><Photo src={info.photos[0]} focus={info.focus?.[0]} alt={t('{name} room', { name: info.name })} /></span>
                              <strong>{info.name}</strong>
                              <small>{here ? guestsCount(here.adults + here.extra) : ''}</small>
                              <em>{t('Details')}</em>
                            </button>
                          </div>) })}</div>
                        <div className="room-price">
                          <div>{tags.length > 0 && <span className="fit-tag"><Check size={13} /> {tags.join(' · ')}</span>}<small>{roomsText(c.ids.length)} · {guestsText(s.adults, s.kids)} · {nightsText(nights)}</small><b>{peso(c.total)}</b></div>
                          <Button variant={on ? 'secondary' : 'primary'} onClick={() => chooseRooms(c.ids)}>{on ? <><Check size={18} /> {t('Selected')}</> : t('Select these rooms')}</Button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </> : freeSleeps < s.adults ? <p className="muted-note">{t('All the rooms free on your dates sleep {n} guests in total, so we cannot hold {guests} in one booking. Try other dates, or message us and we will help arrange your group.', { n: freeSleeps, guests: guestsText(s.adults, s.kids) })}</p> : <p className="muted-note">{freeRooms > 0 ? t('Only {rooms} available on your dates. Lower the number of rooms in the search above, or try other dates.', { rooms: roomsText(freeRooms) }) : t('No rooms are available on your dates. Try other dates.')}</p>}
            </section>
          )}
          {!pairingsOnly && shown.length === 0 && (
            <div className="empty-state"><CircleHelp /><h3>{t('No rooms match these filters')}</h3><p>{t('Try switching off “Available only”, other dates, or message us on Messenger.')}</p><Button variant="secondary" onClick={() => { setOnlyFree(false); setLowFloor(false) }}>{t('Show every room')}</Button></div>
          )}
          {(pairingsOnly ? [] : shown).map(({ info, room, status, maxHere, fitsAlone, kidsFit, here, solo }, idx) => {
            const same = sameRoom(st, s, info.id), isSel = same.picked.length > 0
            const unavailable = status.status !== 'available'
            const minStay = !solo.ok && solo.reason === 'min-stay' ? Number(solo.detail) : 0
            const muted = unavailable || minStay > 0
            const c = { info, room, status, maxHere, fitsAlone, kidsFit, here, solo }
            const forRest = !muted && !isSel && s.selected.length > 0 && remaining > 0 && kidsFit, restN = Math.max(1, Math.min(remaining, maxHere))
            const tag = muted || isSel ? '' : s.selected.length
              ? (remaining > 0 && c.kidsFit ? (coversRest(c) ? t('Fits your other {guests}', { guests: guestsCount(remaining) }) : t('Holds {n} of your other {m}', { n: c.maxHere, m: remaining })) : '')
              : (fitRank(c) === 0 && s.adults > 0 ? (idx === 0 && sort === 'recommended' && roomsWanted < 2 ? t('Best fit for your group') : t('Fits all {guests}', { guests: guestsCount(s.adults) })) : '')
            return (
              <article key={info.id} className={`room-card ${muted ? 'room-card--muted' : ''} ${isSel ? 'room-card--selected' : ''}`}>
                <div className="room-photo room-photo--click" onClick={() => setDetail(info.id)}><Photo src={info.photos[0]} focus={info.focus?.[0]} alt={t('{name} room', { name: info.name })} />{info.photos.length > 1 && <span>1 / {info.photos.length}</span>}{info.badge && <RoomBadge text={info.badge} color={info.badgeColor} />}{solo.ok && solo.promoName && !unavailable && <b>{solo.promoName}</b>}</div>
                <div className="room-info">
                  <div>
                    {tag && <span className="fit-tag"><Check size={13} /> {tag}</span>}
                    <button className="room-title room-title--click" onClick={() => setDetail(info.id)} aria-label={t('See details of {name}', { name: info.name })}><h3>{info.name}</h3>{info.floorNote && <span>{info.floorNote}</span>}</button>
                    <p>{info.tagline}</p>
                    <div className="room-meta"><span><Users size={16} /> {t('Sleeps {n}', { n: room.capacity })}</span>{room.maxExtra > 0 && <span><BedDouble size={16} /> {t('Up to {n} extra', { n: room.maxExtra })}</span>}{info.pets && <span className="pet-chip"><PawPrint size={16} /> {t('Pets welcome')}</span>}</div>
                    {asked(info.id) > 0 && <p className="interest-note"><Eye size={14} /> {asked(info.id) === 1 ? t('1 guest asked about this room for your dates this week.') : t('{n} guests asked about this room for your dates this week.', { n: asked(info.id) })}</p>}
                  </div>
                  {!muted && same.free > 1 && (
                    <div className="same-room">
                      <span>{t('{n} rooms like this are free for your dates', { n: same.free })}</span>
                      
                    </div>
                  )}
                  {status.status === 'booked' && <Notice tone="danger" title={t('Not available for these dates')} icon={<Clock3 />}>{t('Try other dates or another room.')}</Notice>}
                  {status.status === 'partial' && (
                    <Notice tone="warning" title={t('Partly booked')} icon={<Clock3 />}>
                      <span className="free-runs">{status.free.map(([a, b]) => <button key={a} className="chip-link" onClick={() => useDates(a, b)}>{t('Free')} {fmtRange(fromDay(a), fromDay(b))}</button>)}</span>
                    </Notice>
                  )}
                  {!unavailable && minStay > 0 && <Notice tone="warning" title={t('Needs at least {n} nights for these dates', { n: minStay })} icon={<Clock3 />}>{t('Choose a longer stay to book this room.')}</Notice>}
                  {!unavailable && !minStay && fitsAlone && s.adults > room.capacity && <Notice tone="info" title={t('Capacity exceeded: extra persons added')} icon={<Users />}>{t('{extra} at +{fee} per person per night is already in the price.', { extra: extraText(s.adults - room.capacity), fee: peso(room.extraFee) })}</Notice>}
                  {!unavailable && !minStay && fitsAlone && s.adults < Math.min(...Object.keys(room.rates).map(Number)) && <Notice tone="info" title={t('Priced for {n} guests', { n: Math.min(...Object.keys(room.rates).map(Number)) })} icon={<Users />}>{t('This room has a minimum price for {n} guests, so it costs the same for fewer.', { n: Math.min(...Object.keys(room.rates).map(Number)) })}</Notice>}
                  {!unavailable && !minStay && !fitsAlone && <Notice tone="info" title={!kidsFit && s.adults <= maxHere ? t('This room takes up to {kids}', { kids: kidsText(room.maxKids ?? 0) }) : t('This room fits up to {n} adults', { n: maxHere })} icon={<Users />}>{t('Combine it with another room for your whole group.')}</Notice>}
                  <div className="room-price">
                    <div>
                      {solo.ok ? (forRest ? <>
                        <small>{t('For your other {guests}', { guests: guestsCount(restN) })} · {t('Per night')}</small>
                        <strong>{peso(Math.round(restPrice(c) / nights))}</strong>
                        <span>{t('Total for {nights}', { nights: nightsText(nights) })}: {peso(restPrice(c))}{restN < remaining ? `, ${t('{n} more would need another room', { n: remaining - restN })}` : ''}</span>
                      </> : <>
                        <small>{fitsAlone ? (same.picked.length > 1 ? `${t('Each room')} · ${t('Per night')}` : t('Per night')) : `${t('Per night for {guests}', { guests: guestsCount(here) })}`}</small>
                        <strong>{peso(Math.round(solo.total / nights))}</strong>
                        <span>{t('Total for {nights}', { nights: nightsText(nights) })}: {peso(solo.total)}{solo.discount > 0 ? `, ${t('after {amount} off', { amount: peso(solo.discount) })}` : ''}</span>
                      </>) : <><small>{t('Price')}</small><strong>—</strong><span>{minStay ? t('Choose a longer stay') : t('Not available')}</span></>}
                    </div>
                    <div className="room-actions">
                      <Button variant="ghost" onClick={() => setDetail(info.id)}>{t('Details')}</Button>
                      {status.status === 'partial'
                        ? <Button variant="secondary" onClick={() => useDates(status.free[0][0], status.free[0][1])}>{t('Use these dates')}</Button>
                        
                        : roomsWanted >= 2 ? null : <Button className="tour-select" variant={isSel ? 'secondary' : 'primary'} disabled={unavailable || minStay > 0} onClick={() => toggleRoom(info.id)}>{isSel ? <><Check size={18} /> {t('Selected')}</> : t('Select room')}</Button>}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </section>

        <aside data-tour="selection" className={`selection-tray ${selCount ? 'selection-tray--open' : ''} ${tray ? 'selection-tray--expanded' : ''}`} aria-label={t('Your selection')}>
          <div className="tray-title">
            <span className="eyebrow">{t('Your selection')}</span>
            <strong>{selCount ? roomsText(selCount) : t('No rooms yet')}</strong>
          </div>
          {selCount > 0 && <button className="tray-bar" data-tour="tray" onClick={() => setTray(!tray)} aria-expanded={tray}><span><b>{roomsText(selCount)}</b> · {nightsText(nights)}{placed !== s.adults && <small className="tray-need">{t('{n} of {m} adults placed', { n: placed, m: s.adults })}</small>}</span><strong>{check.ok ? peso(check.quote.total) : '—'}</strong><ChevronUp className="tray-chev" size={18} /></button>}
          {selCount === 0 && <p>{t('Select one or more rooms to see your running total.')}</p>}
          {selCount > 0 && (
            <>
              
              <div className="tray-detail">
                {s.selected.map((id) => {
                  const room = leadRoom(st, id)!, sp = s.split[id] ?? { adults: 1, extra: 0 }
                  return (
                    <div className="tray-room-block" key={id}>
                      <div className="tray-room"><span><Check /><button className="link-small" onClick={() => setDetail(id)}>{roomName(id)}</button></span><button className="link-small" onClick={() => removeRoom(id)}>{t('Remove')}</button></div>
                      <div className="mini-stepper"><span>{t('Adults')}</span><button aria-label={t('Fewer adults in {name}', { name: roomName(id) })} disabled={sp.adults <= 1} onClick={() => setSplit(id, { adults: sp.adults - 1 })}><Minus size={14} /></button><b>{sp.adults}</b><button aria-label={t('More adults in {name}', { name: roomName(id) })} disabled={sp.adults >= room.capacity} onClick={() => setSplit(id, { adults: sp.adults + 1 })}><Plus size={14} /></button></div>
                      {room.maxExtra > 0 && <div className="mini-stepper"><span>{t('Extra persons')}</span><button aria-label={t('Fewer extra persons in {name}', { name: roomName(id) })} disabled={sp.extra <= 0} onClick={() => setSplit(id, { extra: sp.extra - 1 })}><Minus size={14} /></button><b>{sp.extra}</b><button aria-label={t('More extra persons in {name}', { name: roomName(id) })} disabled={sp.extra >= room.maxExtra || sp.adults < room.capacity} onClick={() => setSplit(id, { extra: sp.extra + 1 })}><Plus size={14} /></button></div>}
                      {room.maxExtra > 0 && sp.adults < room.capacity && <small className="extra-hint">{t('Extra persons can be added once the room has {n} adults.', { n: room.capacity })}</small>}
                    </div>
                  )
                })}
                {s.kids.length > 0 && biggest && <p className="tray-kids">{t('{kids} (age {ages}) stay with {name}.', { kids: kidsText(s.kids.length), ages: s.kids.join(', '), name: roomName(biggest) })}</p>}
                <button className="suggest" onClick={() => patchSearch({ split: suggestSplit(st, s.adults, s.selected) })}><Sparkles /> {t('Suggest a guest split')}</button>
              </div>
              {placed !== s.adults && <Notice tone="warning" title={t('{n} of {m} adults placed', { n: placed, m: s.adults })}>{placed < s.adults ? t('Add another room or extra persons.') : t('Remove adults or a room.')}</Notice>}
              {!check.ok && check.reason === 'min-stay' && check.quote && !check.quote.ok && <Notice tone="warning" title={t('Needs at least {n} nights', { n: check.quote.detail ?? '' })}>{t('Choose a longer stay.')}</Notice>}
              {!check.ok && check.reason === 'room-unavailable' && <Notice tone="danger" title={t('A room is no longer free')}>{t('Remove it or change dates.')}</Notice>}
              {check.ok && <div className="tray-lines" data-tour="breakdown"><span className="eyebrow">{t('Price breakdown')}</span><RoomPriceLines quote={check.quote} selection={check.selection} roomName={roomName} /></div>}
              <div className="tray-total"><span>{t('Total for {nights}', { nights: nightsText(nights) })}</span><strong>{check.ok ? peso(check.quote.total) : '—'}</strong></div>
              {check.ok && check.quote.discount > 0 && <small className="tray-save">{t('Includes {name}: you save {amount}', { name: check.quote.promoName ?? '', amount: peso(check.quote.discount) })}</small>}
              <Button className="cta-twitch tour-review" disabled={!check.ok} onClick={() => go('/review')}>{t('Review and send')} <ArrowRight size={18} /></Button>
            </>
          )}
        </aside>
      </div>
      {detail && <RoomDetail roomId={detail} selected={sameRoom(st, s, detail).picked.length > 0} onSelect={() => toggleRoom(detail)} onClose={() => setDetail(null)} />}
    </main>
  )
}

/** One hotel (today's site), or, when an owner has turned on several hotels, a choice of hotel first and then that hotel's rooms. */
export function ResultsPage() {
  const hs = useHotels(), picked = pickedHotel.use(), s = search.use()
  useEffect(() => { if (hs && (!hs.enabled || hs.hotels.length < 2) && picked) setGuestHotel(null) }, [hs, picked])
  if (s.checkIn && s.checkOut && needsHotelChoice(hs, picked)) return <main className="results-page"><div className="container narrow"><HotelPicker hotels={hs!.hotels} /></div></main>
  return <>{picked && hs?.enabled && <div className="container narrow"><HotelBar /></div>}<RoomResults /></>
}
