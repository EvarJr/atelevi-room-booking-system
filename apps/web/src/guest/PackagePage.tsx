import { useEffect, useMemo, useRef, useState } from 'react'
import { fewestRooms, holdingSets, type PoolRoom } from '@atelevi/domain/pairings'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CalendarDays, Clock3, PackageOpen, Users } from 'lucide-react'
import { addDays, fmtRange, fromDay, todayIso, toDay } from '@atelevi/domain/dates'
import { BundleOffering, cheapestChoices, choicesOf, dn, packageNights } from '@atelevi/domain/bundles'
import type { RoomSelection } from '@atelevi/domain/types'
import { app, availability, bundleOf, checkSelection, chooseRooms, leadRoom, packageShare, packageView, patchSearch, pricing, search, services, suggestSplit, visibleRooms } from '../state'
import { Button, Notice, Photo, glideToDates, go, goBack, peso, slowScrollTo, useReloadOn } from '../ui'
import { SearchPanel } from './SearchPanel'
import { RoomDetail } from './RoomDetail'
import { PackageChoices, choicesDone } from './PackageChoices'
import { badge, PackagePhoto } from './Offers'
import { PerHead } from './PackageShareLines'
import { guestsText, roomsText, t } from '../i18n'

/** Selects the room a guest asked for before they had picked dates, once the dates they then chose suit it (or lets it go when they do not). */
function SelectWhenReady({ ready, onReady, onDone }: { ready: boolean; onReady: () => void; onDone: () => void }) {
  useEffect(() => { if (ready) onReady(); onDone() }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** How far ahead the open dates are listed. */
const LOOKAHEAD_DAYS = 150
/** At most this many open windows are listed for one room. */
const MAX_WINDOWS = 6

/** One package on its own page: what is in it, the guest's dates and guests, and the rooms that can have it, with open dates and the package price.
 *  Choosing a room only selects it; the guest can read every detail, then presses Proceed to go to the review page. */
export function PackagePage() {
  const st = app.use(), s = search.use(), cat = services.use(), b = bundleOf(s, cat)
  useReloadOn(`${b?.id}|${s.checkIn}|${s.checkOut}|${s.adults}|${s.kids.join(',')}|${s.rooms}`, t('Loading the package and its rooms'), true)
  const av = useMemo(() => availability(st), [st]), pr = useMemo(() => pricing(st), [st])
  const [sort, setSort] = useState<'recommended' | 'price'>('price'), [onlyFree, setOnlyFree] = useState(true), [detail, setDetail] = useState<string | null>(null), [wanted, setWanted] = useState<string | null>(null)
  const stay = b?.items.find((i) => i.type === 'room')
  // a package that does not exist (any more), or one with no stay, has no page of its own
  const leaving = useRef(false)   // the guest chose to leave the package: do not send them back to the package list when it is cleared
  useEffect(() => { if (!leaving.current && (!b || !stay)) go('/packages') }, [b, stay])
  // coming from "Customize your date and pax": rest a moment on the top of the page, then glide down to the date picker
  useEffect(() => {
    if (!b || !glideToDates.pending) return
    const id = window.setTimeout(() => { glideToDates.pending = false; const el = document.querySelector('[data-tour="pkgdates"]'); if (el) slowScrollTo(el) }, 500)
    return () => window.clearTimeout(id)
  }, [b])
  if (!b || !stay || stay.type !== 'room') return null

  const off = new BundleOffering(b), today = todayIso(), nights = s.checkIn && s.checkOut ? toDay(s.checkOut) - toDay(s.checkIn) : 0
  const hasDates = nights >= 1, lengths = packageNights(b)
  const needs = stay.maxNights === stay.minNights ? dn(stay.minNights) : stay.maxNights > 0 ? `${dn(stay.minNights)} – ${dn(stay.maxNights)}` : t('{n} or longer', { n: dn(stay.minNights) })
  const nightsFit = hasDates && nights >= stay.minNights && (!stay.maxNights || nights <= stay.maxNights)
  const selectedIds = new Set(s.selected.map((x) => av.leadOf(x)))
  // until the guest chooses, rooms are priced with the cheapest choice and say "from"
  const done = choicesDone(b, s.bundleChoices), hasChoice = choicesOf(b).length > 0
  const party = { catalog: cat, checkIn: s.checkIn, checkOut: s.checkOut, pax: s.adults + s.kids.length, adults: s.adults, kidAges: s.kids }
  const effective = { ...(hasChoice && hasDates ? cheapestChoices(b, party) : {}), ...s.bundleChoices }

  const useWindow = (from: number) => patchSearch({ checkIn: fromDay(from), checkOut: fromDay(from + Math.max(stay.minNights, 1)), selected: [], split: {} })
  // choosing replaces what was chosen: one room, or a combination the system suggested, with the guests shared out between its rooms
  const pick = (ids: string[]) => { patchSearch({ bundleId: b.id, noRoom: false }); chooseRooms(ids) }
  // a room chosen before any dates: the date box opens, and the room is selected for the guest once the dates suit it
  const datesOk = hasDates && nightsFit
  const choose = (id: string) => { if (datesOk) { pick([id]); return } setWanted(id); window.dispatchEvent(new Event('atelevi:dates')) }

  const cards = visibleRooms(st).filter((r) => !stay.roomIds.length || stay.roomIds.includes(r.id)).flatMap((info) => {
    const room = leadRoom(st, info.id); if (!room) return []
    const maxHere = room.capacity + room.maxExtra, kidsFit = s.kids.length <= (room.maxKids ?? Infinity), holds = s.adults <= maxHere && kidsFit
    const free = av.roomStatus(info.id, toDay(today), toDay(addDays(today, LOOKAHEAD_DAYS))).free.filter(([a, z]) => z - a >= stay.minNights).slice(0, MAX_WINDOWS)
    const status = hasDates ? av.roomStatus(info.id, toDay(s.checkIn), toDay(s.checkOut)).status : null
    const here = Math.min(s.adults, maxHere), sel: RoomSelection = { roomId: info.id, adults: Math.min(here, room.capacity), extra: Math.max(0, here - room.capacity), kids: kidsFit ? s.kids : [] }
    const q = hasDates && nightsFit && status === 'available' && holds ? pr.quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: [sel], promoCode: s.promo || undefined }) : null
    const view = q?.ok ? packageView({ ...s, bundleId: b.id, noRoom: false, bundleChoices: effective }, [sel], cat, { total: q.total, discount: q.discount }) : null
    const priced = q?.ok && view && !view.missing.length ? { total: q.total + (view.extras?.total ?? 0), view, share: packageShare({ ...s, bundleId: b.id, noRoom: false, bundleChoices: effective }, [sel], st) } : null
    const minStay = q && !q.ok && q.reason === 'min-stay' ? Number(q.detail) : 0
    const open = hasDates && nightsFit && status === 'available' && !minStay, canSelect = open && holds
    const why = !hasDates || !nightsFit ? '' : status !== 'available' ? t('Not free on your dates') : minStay ? t('Needs at least {n} nights for these dates', { n: minStay }) : ''
    return [{ info, room, free, priced, why, holds, canSelect, open, blocked: hasDates && nightsFit && !open, from: free.length ? free[0][0] : Infinity }]
  })
  // sorted like the rooms page: what the guest can book comes first; then by price, or (recommended) by the room that fits the party best
  const fit = (c: (typeof cards)[number]) => (c.room.capacity >= s.adults ? 0 : 1)
  const shown = cards.filter((c) => !(onlyFree && hasDates && nightsFit && c.blocked)).sort((a, z) => Number(z.canSelect) - Number(a.canSelect)
    || (sort === 'price' ? (a.priced?.total ?? 1e9) - (z.priced?.total ?? 1e9) || a.from - z.from : fit(a) - fit(z) || a.room.capacity - z.room.capacity || a.from - z.from))
  // the whole selection, priced as one package: every room together, with the guests shared out between them
  // rooms that are open for the dates but too small alone: the system pairs them (then threes) so the whole party fits, each room needed
  const roomsAsked = s.rooms
  const combos = (() => {
    if (!hasDates || !nightsFit || s.adults < 2) return []
    const ci = toDay(s.checkIn), co = toDay(s.checkOut)
    const pool: PoolRoom[] = cards.filter((c) => c.open).map((c) => ({ id: c.info.id, cap: c.room.capacity, max: c.room.capacity + c.room.maxExtra, kidsFit: true, price: 0, free: av.freeUnits(c.info.id, ci, co) }))
    // every room in a set must be needed: without the smallest one the group would no longer fit. A setup with several free identical rooms may be used more than once.
    const needed = (g: PoolRoom[]) => g.reduce((n, r) => n + r.max, 0) - Math.min(...g.map((r) => r.max)) < s.adults
    // the guest chose how many rooms (two or more): every way of holding the group in exactly that many rooms, even when fewer would do.
    // Otherwise the number is left open, so every way of combining two, three or four rooms that is really needed is offered (the cheapest are listed)
    const sets = roomsAsked >= 2
      ? (roomsAsked <= s.adults ? holdingSets(pool, roomsAsked, s.adults) : [])
      : Array.from({ length: Math.max(4, fewestRooms(pool, s.adults) + 1) - 1 }, (_, i) => i + 2).filter((n) => n <= s.adults).flatMap((n) => holdingSets(pool, n, s.adults).filter(needed))
    return sets.flatMap((g) => {
      const ids = g.map((r) => r.id), tryS = { ...s, bundleId: b.id, noRoom: false, bundleChoices: effective, selected: ids, split: suggestSplit(st, s.adults, ids) }
      const r = checkSelection(st, tryS); if (!r.ok) return []
      const v = packageView(tryS, r.selection, cat, { total: r.quote.total, discount: r.quote.discount }); if (v.missing.length) return []
      return [{ ids, split: tryS.split, share: packageShare(tryS, r.selection, st), cards: ids.map((id) => cards.find((c) => c.info.id === av.leadOf(id))!), total: r.quote.total + (v.extras?.total ?? 0), view: v }]
    }).sort((a, z) => a.total - z.total || a.ids.length - z.ids.length).slice(0, 8)
  })()
  // rooms too small for the group alone are not listed once the suggested pairings above cover them
  // the group does not fit in the package's free rooms, alone or in pairings: say so plainly instead of leaving an empty list
  const freeSleeps = cards.filter((c) => c.open).reduce((n, c) => n + (c.room.capacity + c.room.maxExtra) * Math.max(1, hasDates ? av.freeUnits(c.info.id, toDay(s.checkIn), toDay(s.checkOut)).length : 1), 0)
  const noSets = hasDates && nightsFit && roomsAsked >= 2 && combos.length === 0   // the number of rooms the guest chose cannot be met
  const noFit = hasDates && nightsFit && s.adults >= 2 && combos.length === 0 && !cards.some((c) => c.canSelect)
  const shownRooms = combos.length > 0 ? shown.filter((c) => !(c.open && !c.holds)) : shown
  const picks = s.selected.length ? checkSelection(st, { ...s, bundleId: b.id }) : null
  const total = picks?.ok ? packageView({ ...s, bundleId: b.id, noRoom: false, bundleChoices: effective }, picks.selection, cat, { total: picks.quote.total, discount: picks.quote.discount }) : null
  const share = picks?.ok ? packageShare({ ...s, bundleId: b.id, noRoom: false, bundleChoices: effective }, picks.selection, st) : null
  const placed = s.selected.reduce((n, id) => n + (s.split[id]?.adults ?? 0) + (s.split[id]?.extra ?? 0), 0)

  return (
    <main className="package-page">
      <div className="container">
        <button type="button" className="link-btn package-back" onClick={() => goBack('/packages')}><ArrowLeft size={16} aria-hidden /> {t('Back')}</button>
        <section className="package-hero">
          {b.photo ? <div className="package-hero__photo"><PackagePhoto b={b} ratio="4 / 3" alt={b.name} /></div> : <div className="package-hero__photo package-hero__photo--none"><PackageOpen aria-hidden /></div>}
          <div className="package-hero__body">
            {badge(b).length > 0 && <span className="offer-badge">{badge(b)}</span>}
            <h1>{t(b.name)}</h1>
            {b.tagline && <p className="offer-card__tag">{t(b.tagline)}</p>}
            {b.description && <p className="offer-card__desc">{t(b.description)}</p>}
            <ul className="offer-card__checks">{off.describe(cat).map((x) => <li key={x}><Check size={15} aria-hidden /> {t(x)}</li>)}</ul>
          </div>
        </section>

        <section className="package-dates panel" data-tour="pkgdates" aria-labelledby="pkg-dates">
          <h2 id="pkg-dates"><CalendarDays size={18} aria-hidden /> {t('Your dates and guests')}</h2>
          <p className="muted-note">{t('This package is {nights}. Pick your dates, or choose one of the open dates under a room.', { nights: needs })}</p>
          <SearchPanel compact applyOnly />
          {hasDates && <Notice tone="info" title={t('Please check your dates and number of guests')}>{t('The dates and guests below may be from an earlier search. Make sure they are right before you choose a room.')}</Notice>}
          {s.checkIn && lengths.length > 1 && (
            <div className="package-lengths" role="group" aria-label={t('How long you stay')}>
              <strong>{t('How long you stay')}</strong>
              <span>{lengths.map((n) => <button key={n} type="button" className={`chip-link${nights === n ? ' is-on' : ''}`} aria-pressed={nights === n} onClick={() => patchSearch({ checkOut: addDays(s.checkIn, n), selected: [], split: {} })}>{dn(n)}</button>)}</span>
            </div>
          )}
          {wanted && !datesOk && <Notice tone="info" title={t('Pick your dates first')}>{t('Choose your check-in and check-out and we will select {name} for you.', { name: cards.find((c) => c.info.id === wanted)?.info.name ?? '' })}</Notice>}
          {hasDates && !nightsFit && <Notice tone="warning" title={t('Your dates are {n}', { n: dn(nights) })}>{t('This package is {nights}.', { nights: needs })}</Notice>}
        </section>

        {noSets && !noFit && <p className="muted-note" role="status">{t('No set of {rooms} in this package is free for your dates and guests. Try a different number of rooms, or other dates.', { rooms: roomsText(roomsAsked) })}</p>}
        {noFit && (
          <div className="capacity-alert" role="alert" data-tour="pkgnofit">
            <AlertTriangle aria-hidden />
            <span>
              <strong>{t('This package cannot hold {guests} on these dates.', { guests: guestsText(s.adults, s.kids) })}</strong>
              {t('The package rooms that are free for your dates sleep {n} guests in total, including extra persons. Try other dates, or see every room for these dates and add more rooms.', { n: freeSleeps })}
              <span className="capacity-alert__actions"><Button variant="secondary" onClick={() => { leaving.current = true; go('/results'); patchSearch({ bundleId: '', bundleChoices: {}, selected: [], split: {} }) }}>{t('See all rooms for these dates')}</Button></span>
            </span>
          </div>
        )}
        {hasChoice && <section className="package-dates panel" data-tour="pkgchoice"><h2>{t('Choose what is included')}</h2><PackageChoices bundle={b} /></section>}

        {combos.length > 0 && (
          <section className="package-combos" data-tour="pkgcombos" aria-label={t('Suggested for your group')}>
            <h2 className="package-rooms__title">{roomsAsked >= 2 ? t('Best fit for {rooms}', { rooms: roomsText(roomsAsked) }) : t('Suggested for your group')}</h2>
            <p className="muted-note">{t('These rooms go together, so your whole group fits. Tap a room to see its details.')}</p>
            <div className="package-rooms">
              {combos.map((c) => {
                const on = s.selected.length === c.ids.length && [...s.selected].sort().join() === [...c.ids].sort().join()
                return (
                  <article className={`room-card package-room package-combo${on ? ' room-card--selected' : ''}`} key={c.ids.join('+')}>
                    <div className="package-combo__rooms" style={{ ["--n" as string]: c.cards.length }}>{c.cards.map((x, i) => { const here = c.split[c.ids[i]]; return (
                      <div className="package-combo__item" key={c.ids[i]}>
                        {i > 0 && <span className="package-combo__plus" aria-hidden>+</span>}
                        <button type="button" className="package-combo__room" onClick={() => setDetail(x.info.id)} aria-label={t('See details of {name}', { name: x.info.name })}>
                          <span className="package-combo__photo"><Photo src={x.info.photos[0]} focus={x.info.focus?.[0]} alt={t('{name} room', { name: x.info.name })} /></span>
                          <strong>{x.info.name}</strong>
                          <small>{here ? guestsText(here.adults + here.extra, []) : ''}</small>
                          <em>{t('Details')}</em>
                        </button>
                      </div>) })}</div>
                    <div className="room-price">
                      <div><small>{roomsText(c.ids.length)} · {guestsText(s.adults, s.kids)} · {dn(nights)}</small><b>{peso(c.total)}</b>{c.view.saving > 0 && <em className="package-save">{t('You save {amount} ({percent}%)', { amount: peso(c.view.saving), percent: c.view.percent })}</em>}{c.share && <PerHead share={c.share} />}</div>
                      <Button variant={on ? 'secondary' : 'primary'} onClick={() => pick(c.ids)}>{on ? <><Check size={18} /> {t('Selected')}</> : t('Select these rooms')}</Button>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )}

        <div className="package-rooms__head">
          <h2 className="package-rooms__title">{t('Rooms with this package')}</h2>
          <div className="package-tools">
            <label className="package-sort">{t('Sort')}<select value={sort} onChange={(e) => setSort(e.target.value as 'recommended' | 'price')}><option value="recommended">{t('Recommended')}</option><option value="price">{t('Lowest price')}</option></select></label>
            <label className="package-only"><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> {t('Available only')}</label>
          </div>
        </div>
        {shownRooms.length === 0 && <p className="muted-note">{cards.length ? t('No rooms match. Try other dates, or switch off “Available only”.') : t('No rooms are open for this package right now. Message us and we will help.')}</p>}
        <div className="package-rooms" data-tour="pkgrooms">
          {shownRooms.map(({ info, room, free, priced, why, holds, open, canSelect }) => {
            const isSel = selectedIds.has(av.leadOf(info.id))
            return (
              <article className={`room-card package-room${isSel ? ' room-card--selected' : ''}${open && !holds ? ' package-room--small' : ''}`} key={info.id}>
                <div className="room-photo room-photo--click" onClick={() => setDetail(info.id)}><Photo src={info.photos[0]} focus={info.focus?.[0]} alt={t('{name} room', { name: info.name })} /></div>
                <div className="room-info">
                  <div>
                    <button className="room-title room-title--click" onClick={() => setDetail(info.id)} aria-label={t('See details of {name}', { name: info.name })}><h3>{info.name}</h3></button>
                    {info.tagline && <p>{info.tagline}</p>}
                    <div className="room-meta"><span><Users size={16} aria-hidden /> {t('Sleeps {n}', { n: room.capacity })}</span>{room.maxExtra > 0 && <span>{t('Up to {n} extra', { n: room.maxExtra })}</span>}</div>
                  </div>
                  <div className="package-open">
                    <strong>{t('Open dates')}</strong>
                    {free.length === 0 ? <small className="muted-note">{t('Nothing open in the next few months for this package.')}</small>
                      : <span className="free-runs">{free.map(([a, z]) => <button key={a} type="button" className="chip-link" onClick={() => useWindow(a)} title={t('{n} nights open', { n: z - a })}>{fmtRange(fromDay(a), fromDay(z))}</button>)}</span>}
                  </div>
                  {why && <Notice tone="warning" title={why} icon={<Clock3 />} />}
                  <div className="room-price">
                    {priced
                      ? <div><small>{done || !hasChoice ? t('Package total') : t('From')} · {dn(nights)}</small><b>{peso(priced.total)}</b>{priced.view.saving > 0 && <em className="package-save">{t('You save {amount} ({percent}%)', { amount: peso(priced.view.saving), percent: priced.view.percent })}</em>}{priced.share && <PerHead share={priced.share} />}</div>
                      : <div><small>{!hasDates ? t('Pick your dates to see the price') : !nightsFit ? t('Pick dates that suit this package') : open && !holds ? (combos.length ? t('Too small for your group alone: see the suggested rooms above') : t('Too small for your group')) : ''}</small></div>}
                    <span className="package-room__actions">
                      <button type="button" className="link-btn" onClick={() => setDetail(info.id)}>{t('Details')}</button>
                      <Button variant={isSel ? 'secondary' : 'primary'} disabled={datesOk && !canSelect} onClick={() => choose(info.id)}>{isSel ? <><Check size={18} /> {t('Selected')}</> : t('Select room')}</Button>
                    </span>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>

      {s.selected.length > 0 && (
        <div className="package-proceed" data-tour="pkgproceed" role="region" aria-label={t('Your selection')}>
          {total && !total.missing.length ? (
            <div><small>{roomsText(s.selected.length)} · {dn(nights)} · {guestsText(s.adults, s.kids)}</small><b>{peso(picks!.ok ? picks!.quote.total + (total.extras?.total ?? 0) : 0)}</b>{total.saving > 0 && <em>{t('You save {amount} ({percent}%)', { amount: peso(total.saving), percent: total.percent })}</em>}{share && <PerHead share={share} />}</div>
          ) : (
            <div><small>{roomsText(s.selected.length)} · {dn(nights)}</small>{placed !== s.adults ? <b className="package-proceed__warn">{t('{n} of {m} adults placed', { n: placed, m: s.adults })}</b> : <b className="package-proceed__warn">{t(picks?.ok === false && picks.reason === 'room-unavailable' ? 'A room is no longer free' : 'Check your rooms')}</b>}<small>{placed < s.adults ? t('Add another room or extra persons.') : placed > s.adults ? t('Remove adults or a room.') : ''}</small></div>
          )}
          <span className="package-proceed__actions">
            {s.selected.length > 0 && <button type="button" className="link-btn" onClick={() => go('/results')}>{t('Adjust guests per room')}</button>}
            <Button className="cta-twitch" disabled={!done || !total || total.missing.length > 0} onClick={() => go('/review')}>{!done ? t('Choose your activity first') : <>{t('Proceed')} <ArrowRight size={18} /></>}</Button>
          </span>
        </div>
      )}
      {wanted && datesOk && <SelectWhenReady ready={!!cards.find((c) => c.info.id === wanted)?.canSelect} onReady={() => pick([wanted])} onDone={() => setWanted(null)} />}
      {detail && <RoomDetail hidePrice roomId={detail} selected={selectedIds.has(av.leadOf(detail))} onSelect={() => { choose(detail); setDetail(null) }} onClose={() => setDetail(null)} />}
    </main>
  )
}
