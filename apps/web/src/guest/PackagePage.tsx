import { useEffect, useMemo } from 'react'
import { ArrowLeft, Check, CalendarDays, Clock3, PackageOpen, Users } from 'lucide-react'
import { addDays, fmtRange, fromDay, todayIso, toDay } from '@atelevi/domain/dates'
import { BundleOffering } from '@atelevi/domain/bundles'
import type { RoomSelection } from '@atelevi/domain/types'
import { app, availability, bundleOf, leadRoom, packageView, patchSearch, pricing, search, services, suggestSplit, visibleRooms } from '../state'
import { Button, Notice, Photo, go, peso } from '../ui'
import { SearchPanel } from './SearchPanel'
import { badge } from './Offers'
import { t } from '../i18n'

/** How far ahead the open dates are listed. */
const LOOKAHEAD_DAYS = 150
/** At most this many open windows are listed for one room. */
const MAX_WINDOWS = 6

/** One package on its own page: what is in it, the guest's dates and guests, and every room that can have it with the open dates and the package price. */
export function PackagePage() {
  const st = app.use(), s = search.use(), cat = services.use(), b = bundleOf(s, cat)
  const av = useMemo(() => availability(st), [st]), pr = useMemo(() => pricing(st), [st])
  const stay = b?.items.find((i) => i.type === 'room')
  // a package that does not exist (any more), or one with no stay, has no page of its own
  useEffect(() => { if (!b || !stay) go('/packages') }, [b, stay])
  if (!b || !stay || stay.type !== 'room') return null

  const off = new BundleOffering(b), today = todayIso(), nights = s.checkIn && s.checkOut ? toDay(s.checkOut) - toDay(s.checkIn) : 0
  const hasDates = nights >= 1
  const needs = stay.maxNights === stay.minNights ? t('{n} nights', { n: stay.minNights }) : stay.maxNights > 0 ? t('{a} to {b} nights', { a: stay.minNights, b: stay.maxNights }) : t('{n} nights or more', { n: stay.minNights })
  const nightsFit = hasDates && nights >= stay.minNights && (!stay.maxNights || nights <= stay.maxNights)
  const rooms = visibleRooms(st).filter((r) => !stay.roomIds.length || stay.roomIds.includes(r.id))

  /** Pick an open window: the package's shortest stay from its first night. */
  const useWindow = (from: number) => patchSearch({ checkIn: fromDay(from), checkOut: fromDay(from + Math.max(stay.minNights, 1)) })
  const book = (roomId: string) => {
    patchSearch({ selected: [roomId], split: suggestSplit(st, s.adults, [roomId]), bundleId: b.id, noRoom: false }); go('/review')
  }

  return (
    <main className="package-page">
      <div className="container">
        <button type="button" className="link-btn package-back" onClick={() => go('/packages')}><ArrowLeft size={16} aria-hidden /> {t('All packages')}</button>
        <section className="package-hero">
          {b.photo ? <div className="package-hero__photo"><Photo src={b.photo} alt={b.name} /></div> : <div className="package-hero__photo package-hero__photo--none"><PackageOpen aria-hidden /></div>}
          <div className="package-hero__body">
            <span className="offer-badge">{badge(b)}</span>
            <h1>{t(b.name)}</h1>
            {b.tagline && <p className="offer-card__tag">{t(b.tagline)}</p>}
            {b.description && <p className="offer-card__desc">{t(b.description)}</p>}
            <ul className="offer-card__checks">{off.describe(cat).map((x) => <li key={x}><Check size={15} aria-hidden /> {t(x)}</li>)}</ul>
          </div>
        </section>

        <section className="package-dates panel" aria-labelledby="pkg-dates">
          <h2 id="pkg-dates"><CalendarDays size={18} aria-hidden /> {t('Your dates and guests')}</h2>
          <p className="muted-note">{t('This package needs {nights}. Pick your dates, or choose one of the open dates under a room.', { nights: needs })}</p>
          <SearchPanel compact hideSubmit />
          {hasDates && !nightsFit && <Notice tone="warning" title={t('Your dates are {n} nights', { n: nights })}>{t('This package needs {nights}.', { nights: needs })}</Notice>}
        </section>

        <h2 className="package-rooms__title">{t('Rooms with this package')}</h2>
        {rooms.length === 0 && <p className="muted-note">{t('No rooms are open for this package right now. Message us and we will help.')}</p>}
        <div className="package-rooms">
          {rooms.map((info) => {
            const room = leadRoom(st, info.id); if (!room) return null
            const maxHere = room.capacity + room.maxExtra, kidsFit = s.kids.length <= (room.maxKids ?? Infinity), holds = s.adults <= maxHere && kidsFit
            // the dates that are open for this room and long enough for the package
            const free = av.roomStatus(info.id, toDay(today), toDay(addDays(today, LOOKAHEAD_DAYS))).free.filter(([a, z]) => z - a >= stay.minNights).slice(0, MAX_WINDOWS)
            const status = hasDates ? av.roomStatus(info.id, toDay(s.checkIn), toDay(s.checkOut)).status : null
            const here = Math.min(s.adults, maxHere), sel: RoomSelection = { roomId: info.id, adults: Math.min(here, room.capacity), extra: Math.max(0, here - room.capacity), kids: kidsFit ? s.kids : [] }
            const q = hasDates && nightsFit && status === 'available' && holds ? pr.quote({ checkIn: s.checkIn, checkOut: s.checkOut, rooms: [sel], promoCode: s.promo || undefined }) : null
            const view = q?.ok ? packageView({ ...s, bundleId: b.id, noRoom: false }, [sel], cat, { total: q.total, discount: q.discount }) : null
            const priced = q?.ok && view && !view.missing.length ? { total: q.total + (view.extras?.total ?? 0), view } : null
            const why = !hasDates || !nightsFit ? '' : status !== 'available' ? t('Not free on your dates') : !holds ? t('Sleeps up to {n}', { n: maxHere }) : q && !q.ok && q.reason === 'min-stay' ? t('Needs at least {n} nights for these dates', { n: Number(q.detail) }) : ''
            return (
              <article className="room-card package-room" key={info.id}>
                <div className="room-photo"><Photo src={info.photos[0]} focus={info.focus?.[0]} alt={t('{name} room', { name: info.name })} /></div>
                <div className="room-info">
                  <div>
                    <h3>{info.name}</h3>
                    {info.tagline && <p>{info.tagline}</p>}
                    <div className="room-meta"><span><Users size={16} aria-hidden /> {t('Sleeps {n}', { n: room.capacity })}</span></div>
                  </div>
                  <div className="package-open">
                    <strong>{t('Open dates')}</strong>
                    {free.length === 0 ? <small className="muted-note">{t('Nothing open in the next few months for this package.')}</small>
                      : <span className="free-runs">{free.map(([a, z]) => <button key={a} type="button" className="chip-link" onClick={() => useWindow(a)} title={t('{n} nights open', { n: z - a })}>{fmtRange(fromDay(a), fromDay(z))}</button>)}</span>}
                  </div>
                  {why && <Notice tone="warning" title={why} icon={<Clock3 />} />}
                  <div className="room-price">
                    {priced ? <>
                      <div><small>{t('Package total')}</small><b>{peso(priced.total)}</b>{priced.view.saving > 0 && <em className="package-save">{t('You save {amount} ({percent}%)', { amount: peso(priced.view.saving), percent: priced.view.percent })}</em>}</div>
                      <Button onClick={() => book(info.id)}>{t('Book this room')}</Button>
                    </> : <><div><small>{hasDates ? t('Pick dates that suit this package') : t('Pick your dates to see the price')}</small></div><Button variant="secondary" disabled>{t('Book this room')}</Button></>}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </main>
  )
}
