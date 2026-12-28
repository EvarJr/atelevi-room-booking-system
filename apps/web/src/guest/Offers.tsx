import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { PhotoViewer } from './PhotoViewer'
import { createPortal } from 'react-dom'
import { Check, Maximize2, MessageCircle, Minimize2, PackageOpen, Tag, Wallet } from 'lucide-react'
import { addDays, fmtRange, fromDay, todayIso, toDay } from '@atelevi/domain/dates'
import { lowestKey } from '@atelevi/domain/pricing'
import { BundleOffering, choicesOf, dn, offerParts, packageGrid, type Bundle } from '@atelevi/domain/bundles'
import { fromPrice, KIND_ICON, priceText } from './Extras'
import { app, availability, chooseRooms, leadRoom, patchSearch, pricing, search, services, visibleRooms } from '../state'
import { startRequest } from './Request'
import { GROUP_PATH, groupOf, type ServiceGroup } from '@atelevi/domain/services'
import { firstServicesPath, servicesBack } from './servicePages'
import { RoomDetail } from './RoomDetail'
import { PackageChoices, choicesDone } from './PackageChoices'
import { Button, Modal, Photo, glideToDates, go, peso, useReloadOn } from '../ui'
import { t } from '../i18n'

export const badge = (b: Bundle) => offerParts(b).map((p) => (p.kind === 'percent' ? t('Save {n}%', { n: p.value }) : p.kind === 'save' ? t('Save {amount}', { amount: peso(p.value) }) : p.kind === 'total' ? t('Package price {amount}', { amount: peso(p.value) }) : t('Save {amount} per person', { amount: peso(p.value) }))).join(' + ')

/** Pick a package: it is kept with the search and opens its own page, which lists its rooms, their open dates and the package price. */
const s0 = () => search.get()
export function choosePackage(b: Bundle) {
  patchSearch({ bundleId: b.id, bundleChoices: s0().bundleId === b.id ? s0().bundleChoices : {}, noRoom: false })
  glideToDates.pending = true
  go('/package')
}

/** Take one room of a package for the dates the guest chose, with the activity they picked: straight to the review page, where the inquiry is sent. */
export function bookStay(b: Bundle, roomId: string, from: string, nights: number, guests: number) {
  patchSearch({ bundleId: b.id, noRoom: false, checkIn: from, checkOut: addDays(from, nights), adults: guests, kids: [], selected: [], split: {} })
  chooseRooms([roomId])
  go('/review')
}

/** The package the guest chose, shown above the rooms so they know it is still on. */
export function PackageBanner() {
  const s = search.use(), cat = services.use(), b = (cat.bundles ?? []).find((x) => x.id === s.bundleId)
  if (!b) return null
  return (
    <div className="container"><div className="package-banner" role="status">
      <PackageOpen aria-hidden />
      <div><strong>{t('Package')}: {b.name}</strong><small>{new BundleOffering(b).describe(cat).map((x) => t(x)).join(' · ')}</small></div>
      <button type="button" className="link-btn" onClick={() => patchSearch({ bundleId: '' })}>{t('Remove package')}</button>
    </div></div>
  )
}

/** What a guest can count on, said plainly. Every line is true of how the site works. */
const PROMISES = [
  { icon: Tag, title: 'Fixed prices', text: 'The price you see is the price you pay. No surprises at the door.' },
  { icon: Wallet, title: 'Nothing charged now', text: 'You send a request. You pay only after we confirm it with you.' },
  { icon: MessageCircle, title: 'We confirm in chat', text: 'A real person checks availability and replies in Messenger.' },
] as const
const STEPS = [
  { title: 'Pick what you need', text: 'Choose your services and the days. No room needed.' },
  { title: 'Send it in Messenger', text: 'Your details are filled in for you. One tap to send.' },
  { title: 'We confirm, you relax', text: 'We reply with the final details. Then you simply show up.' },
] as const

/** Everything else we offer besides rooms: transfers, activities and the like. Guests can ask for them on their own, or add them when they book a room. */
/** The old single services address: it sends the guest to the page that has something on it. */
export function ServicesRedirect() {
  const cat = services.use()
  useEffect(() => { go(firstServicesPath(cat)) }, [cat.services.length])   // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** What each of the two services pages says at the top. */
const GROUP_COPY: Record<ServiceGroup, { kicker: string; title: string; text: string }> = {
  transfer: { kicker: 'Airport, jetty and hotel pickups', title: 'From the airport to your room, no stress.', text: 'We meet you at the airport or jetty and take you to the island. Book a transfer on its own, or add it when you book a room.' },
  activity: { kicker: 'Water & Land Activities (Packages with discounts)', title: 'Make the most of your Boracay days.', text: 'Island hopping, water and land activities and more. Book them on their own, or add them when you book a room.' },
}

export function ServicesPage({ group }: { group: ServiceGroup }) {
  const all = services.use(), list = all.bundles ?? [], copy = GROUP_COPY[group]
  const cat = { ...all, services: all.services.filter((sv) => groupOf(sv.kind) === group) }
  const best = list[0]
  const lowest = Math.min(...cat.services.map(fromPrice).filter((n) => n > 0), Infinity)
  useEffect(() => { servicesBack.path = GROUP_PATH[group] }, [group])
  useEffect(() => { if (all.services.length > 0 && cat.services.length === 0) go(firstServicesPath(all)) }, [all.services.length, cat.services.length])   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className="offers-page svc-page">
      <section className="svc-hero">
        <div className="container svc-hero__in">
          <div>
            <span className="svc-hero__kicker">{t(copy.kicker)}</span>
            <h1>{t(copy.title)}</h1>
            <p>{t(copy.text)}</p>
            <div className="svc-hero__cta">
              <Button onClick={() => startRequest()}>{t('Request services')}</Button>
              <Button variant="secondary" onClick={() => go('/rooms')}>{t('Add to a room')}</Button>
            </div>
            {Number.isFinite(lowest) && <small className="svc-hero__from">{t('Starting from {price}', { price: peso(lowest) })}</small>}
          </div>
          <ul className="svc-promises">
            {PROMISES.map(({ icon: Icon, title, text }) => <li key={title}><span><Icon size={20} aria-hidden /></span><div><strong>{t(title)}</strong><small>{t(text)}</small></div></li>)}
          </ul>
        </div>
      </section>

      <div className="container">
        {cat.services.length === 0 && <p className="muted-note">{t('Nothing to show yet.')}</p>}
        <div className="offers-grid svc-grid-modern" data-tour="services">
          {cat.services.map((sv) => { const Icon = KIND_ICON[sv.kind], from = fromPrice(sv); return (
            <article className="offer-card offer-card--service" key={sv.id}>
              <div className="offer-card__media">
                {sv.photo ? <Photo src={sv.photo} alt={sv.name} focus={sv.photoFocus} /> : <div className="offer-card__icon"><Icon aria-hidden /></div>}
                {from > 0 && <span className="offer-card__price"><small>{t('From')}</small>{peso(from)}</span>}
              </div>
              <div className="offer-card__body">
                <h2>{t(sv.name)}</h2>
                {sv.tagline && <p className="offer-card__tag">{t(sv.tagline)}</p>}
                {sv.description && <p className="offer-card__desc">{t(sv.description)}</p>}
                <ul className="offer-card__list">{sv.options.slice(0, 4).map((o) => <li key={o.id}><span>{t(o.name)}</span><small>{priceText(o)}</small></li>)}</ul>
                {sv.options.length > 4 && <small className="muted-note">{t('And more choices when you book.')}</small>}
                <div className="offer-card__actions">
                  <Button onClick={() => startRequest('', sv.id)}>{t('Request this')}</Button>
                  <button type="button" className="link-btn" onClick={() => go('/rooms')}>{t('Add to a room')}</button>
                </div>
              </div>
            </article>
          ) })}
        </div>

        {cat.services.length > 0 && (
          <section className="svc-steps" aria-label={t('How it works')}>
            <h2>{t('How it works')}</h2>
            <ol>{STEPS.map((x, i) => <li key={x.title}><b>{i + 1}</b><div><strong>{t(x.title)}</strong><small>{t(x.text)}</small></div></li>)}</ol>
          </section>
        )}

        {best && (
          <section className="svc-upsell">
            <PackageOpen aria-hidden />
            <div><strong>{t('Want it all together?')}</strong><small>{t('Packages bundle a stay and services at a saving. {badge}.', { badge: badge(best) })}</small></div>
            <Button variant="secondary" onClick={() => go('/packages')}>{t('See packages')}</Button>
          </section>
        )}
        <p className="svc-ask">{t('Not sure what you need?')} <a href="#/" onClick={(e) => { e.preventDefault(); startRequest() }}>{t('Tell us your plans')}</a> {t('and we will suggest it in chat.')}</p>
      </div>

      {cat.services.length > 0 && (
        <div className="svc-sticky" role="region" aria-label={t('Request services')}>
          <span>{Number.isFinite(lowest) ? t('From {price}', { price: peso(lowest) }) : t('Services')}<small>{t('Nothing charged now')}</small></span>
          <Button onClick={() => startRequest()}>{t('Request services')}</Button>
        </div>
      )}
    </main>
  )
}

type AppSt = ReturnType<typeof app.get>
type Srch = ReturnType<typeof search.get>
type Cat = ReturnType<typeof services.get>
/** The package's value table for the guest's dates (or a month ahead when none are picked): the room at its fewest guests plus the package's services. */
export function packageTable(st: AppSt, cat: Cat, s: Srch, b: Bundle) {
  const start = s.checkIn && s.checkIn >= todayIso() ? s.checkIn : addDays(todayIso(), 30), pr = pricing(st)
  const info = st.published.rooms.filter((r) => st.rooms.some((x) => x.id === r.id && x.visible)).map((r) => ({ id: r.id, guests: lowestKey(r.rates) }))
  const grid = packageGrid(b, cat, info, start, (roomId, checkIn, checkOut, guests) => { const q = pr.quote({ checkIn, checkOut, rooms: [{ roomId, adults: guests }] }); return q.ok ? q.total : null })
  return { start, grid }
}
/** Prices one room for a stay and a number of guests; guests beyond the room's beds are extra guests, up to what the room holds. Null when it cannot be booked. */
function roomQuoter(st: AppSt) {
  const pr = pricing(st)
  return (roomId: string, checkIn: string, checkOut: string, guests: number): number | null => {
    const room = leadRoom(st, roomId); if (!room || guests > room.capacity + room.maxExtra) return null
    const adults = Math.min(guests, room.capacity), q = pr.quote({ checkIn, checkOut, rooms: [{ roomId, adults, extra: guests - adults, kids: [] }] })
    return q.ok ? q.total : null
  }
}
/** The most guests a package table lists, one column each: 1, 2, 3 ... */
const MAX_PAX = 10
/** The package for 1 to 10 guests in a row: for each number of guests and length of stay, the cheapest room that holds them, with the package price. */
export function packageByGuests(st: AppSt, cat: Cat, s: Srch, b: Bundle) {
  const start = packageTable(st, cat, s, b).start, quote = roomQuoter(st), visible = st.published.rooms.filter((r) => st.rooms.some((x) => x.id === r.id && x.visible))
  const pax = Array.from({ length: MAX_PAX }, (_, i) => i + 1)
  const best = new Map<string, ReturnType<typeof packageGrid>['cells'][number]>()
  let nights: number[] = []
  for (const n of pax) {
    const grid = packageGrid(b, cat, visible.map((r) => ({ id: r.id, guests: n })), start, quote); nights = grid.nights
    for (const c of grid.cells) { const k = `${c.nights}:${n}`, cur = best.get(k); if (!cur || c.total < cur.total) best.set(k, c) }
  }
  return { start, nights, pax, cell: (n: number, g: number) => best.get(`${n}:${g}`) }
}

/** The cheapest way into a package: its lowest price in the table, with what it is worth and saves. Null for a package with no stay or no bookable room. */
export function packageFrom(st: AppSt, cat: Cat, s: Srch, b: Bundle) {
  const { grid } = packageTable(st, cat, s, b)
  return grid.cells.reduce<(typeof grid.cells)[number] | null>((m, c) => (!m || c.total < m.total ? c : m), null)
}

/** The first dates a package can be booked: the earliest window, in the next 150 days, where a room in it is free for its shortest stay. */
export function nextOpen(st: AppSt, b: Bundle): string | null {
  const stay = b.items.find((i) => i.type === 'room'); if (!stay || stay.type !== 'room') return null
  const av = availability(st), today = toDay(todayIso()), need = Math.max(stay.minNights, 1)
  let best = Infinity
  for (const r of visibleRooms(st)) {
    if (stay.roomIds.length && !stay.roomIds.includes(r.id)) continue
    for (const [a, z] of av.roomStatus(r.id, today, today + 150).free) if (z - a >= need && a < best) best = a
  }
  return Number.isFinite(best) ? fmtRange(fromDay(best), fromDay(best + need)) : null
}

/** What a package is worth, room by room and night by night, at each room's fewest guests. Prices follow the guest's dates when they have picked some. */
function PackageValue({ b, onPick }: { b: Bundle; /** the guest tapped one price: this room for this many nights */ onPick: (roomId: string, nights: number, guests: number) => void }) {
  const st = app.use(), cat = services.use(), s = search.use()
  const { start, grid } = packageTable(st, cat, s, b), names = new Map(st.rooms.map((r) => [r.id, r.name]))
  const cell = (nights: number, roomId: string) => grid.cells.find((c) => c.nights === nights && c.roomId === roomId)
  if (!grid.cells.length) return null
  // one column per kind of room: identical rooms (same name, guests and prices) show once, fewest guests first
  const seen = new Set<string>()
  const cols = grid.rooms.filter((r) => grid.cells.some((c) => c.roomId === r.id)).filter((r) => {
    const sig = [names.get(r.id) ?? r.id, r.guests, ...grid.nights.map((n) => cell(n, r.id)?.total ?? '-')].join('|')
    return seen.has(sig) ? false : (seen.add(sig), true)
  }).sort((a, b2) => a.guests - b2.guests)
  return (
    <div className="pkg-value">
      <FullFrame cls="pkg-value"><table>
        <caption>{t('Package value: the room, plus the services in it')}</caption>
        <thead><tr><th scope="col">{t('Stay')}</th>{cols.map((r) => <th scope="col" key={r.id}>{names.get(r.id) ?? r.id}<small>{r.guests === 1 ? t('1 guest') : t('{n} guests', { n: r.guests })}</small></th>)}</tr></thead>
        <tbody>{grid.nights.map((n) => (
          <tr key={n}><th scope="row">{dn(n)}</th>
            {cols.map((r) => { const c = cell(n, r.id); return (
              <td key={r.id} className={c ? 'is-pick' : undefined}>{c ? <button type="button" className="pkg-cell" aria-label={t('{room}, {stay}: see open dates', { room: names.get(r.id) ?? r.id, stay: dn(n) })} onClick={() => onPick(r.id, n, r.guests)}><b>{peso(c.total)}</b>{c.saving > 0 && <><s>{peso(c.worth)}</s><em>{t('Save {amount} ({percent}%)', { amount: peso(c.saving), percent: c.percent })}</em></>}{c.guests > 1 && <small>{t('{amount} per person', { amount: peso(c.perPerson) })}</small>}</button> : <span aria-label={t('Not available')}>–</span>}</td>
            ) })}
          </tr>
        ))}</tbody>
      </table></FullFrame>
      <small className="muted-note">{t('Tap a price to see the room and the dates it is open for.')}</small>
      <small className="muted-note">{t('Prices for a stay from {date}. They change with your dates, season and number of guests.', { date: new Date(start + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) })}</small>
    </div>
  )
}

/** The price table in a scrolling box; on a phone it can fill the whole screen so more of it can be read at once. */
function FullFrame({ children, cls }: { children: ReactNode; cls: string }) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setFull(false) } }
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', key, true)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key, true) }
  }, [full])
  const btn = (
    <button type="button" className="pkg-frame__btn" onClick={() => setFull(!full)} aria-pressed={full}>{full ? <><Minimize2 size={16} /> {t('Close full screen')}</> : <><Maximize2 size={16} /> {t('Full screen')}</>}</button>
  )
  // full screen: the table is drawn on top of the whole page (outside the window it normally sits in), so nothing covers it
  return full
    ? createPortal(<div className={`${cls} pkg-frame is-full`} role="dialog" aria-label={t('Package prices')}>{btn}<div className="pkg-value__scroll">{children}</div></div>, document.body)
    : <div className="pkg-frame">{btn}<div className="pkg-value__scroll">{children}</div></div>
}

/** The package for 1 to 10 guests in a row, each price with the room that fits and the saving. */
function PackageByGuests({ b, onPick }: { b: Bundle; onPick: (roomId: string, nights: number, guests: number) => void }) {
  const st = app.use(), cat = services.use(), s = search.use(), names = new Map(st.rooms.map((r) => [r.id, r.name]))
  const { start, nights, pax, cell } = packageByGuests(st, cat, s, b)
  // for each number of guests, the stay length with the lowest price per person
  const bestNights = new Map(pax.map((g) => [g, nights.reduce<number | null>((m, n) => { const c = cell(n, g); const cur = m == null ? null : cell(m, g); return c && (!cur || c.perPerson < cur.perPerson) ? n : m }, null)]))
  return (
    <div className="pkg-value pkg-value--guests">
      <header className="pkg-intro"><h3>{t('Choose your group size')}</h3><p>{t('Each price is the whole package for your group: the room, the transfer and the activities. Tap one to see the room and its open dates.')}</p></header>
      <FullFrame cls="pkg-value pkg-value--guests"><table>
        <caption className="sr-only">{t('The package for 1 to 10 guests: the cheapest room that holds them')}</caption>
        <thead><tr><th scope="col">{t('Stay')}</th>{pax.map((g) => <th scope="col" key={g}>{g}<small>{g === 1 ? t('1 guest') : t('{n} guests', { n: g })}</small></th>)}</tr></thead>
        <tbody>{nights.map((n) => (
          <tr key={n}><th scope="row">{dn(n)}</th>
            {pax.map((g) => { const c = cell(n, g); return (
              <td key={g} className={c ? 'is-pick' : undefined}>{c ? <button type="button" className="pkg-cell" aria-label={t('{room}, {stay}: see open dates', { room: names.get(c.roomId) ?? c.roomId, stay: dn(n) })} onClick={() => onPick(c.roomId, n, g)}>{bestNights.get(g) === n && nights.length > 1 && <i className="pkg-best">{t('Best value')}</i>}<b>{peso(c.total)}</b>{c.saving > 0 && <em title={t('Save {amount} ({percent}%)', { amount: peso(c.saving), percent: c.percent })}>{t('Save {n}%', { n: c.percent })}</em>}{g > 1 && <small>{t('{amount} per person', { amount: peso(c.perPerson) })}</small>}<small className="pkg-cell__room">{names.get(c.roomId) ?? c.roomId}</small></button> : <span aria-label={t('Not available')}>–</span>}</td>
            ) })}
          </tr>
        ))}</tbody>
      </table></FullFrame>
      <small className="muted-note">{t('Tap a price to see the room and the dates it is open for.')}</small>
      <small className="muted-note">{t('Prices for a stay from {date}. They change with your dates, season and number of guests.', { date: new Date(start + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) })}</small>
    </div>
  )
}

/** How far ahead the open dates of one package stay are looked up. */
const OPEN_DAYS = 240
const monthName = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const dayLong = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A month at a time: the days the stay can start are open, the chosen stay is shaded from its first night to the day before check-out. */
function StartCalendar({ starts, nights, value, onPick }: { starts: string[]; nights: number; value: string; onPick: (d: string) => void }) {
  const open = new Set(starts), first = starts[0] ?? todayIso()
  const [month, setMonth] = useState(first.slice(0, 7))
  const [y, m] = month.split('-').map(Number), days = new Date(y, m, 0).getDate(), lead = new Date(y, m - 1, 1).getDay()
  const iso = (d: number) => `${month}-${String(d).padStart(2, '0')}`
  const last = starts[starts.length - 1] ?? first
  const step = (by: number) => { const d = new Date(y, m - 1 + by, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  const inStay = (d: string) => !!value && d >= value && d < addDays(value, nights)
  return (
    <div className="pkg-cal">
      <div className="pkg-cal__nav">
        <button type="button" aria-label={t('Previous month')} disabled={month <= first.slice(0, 7)} onClick={() => step(-1)}>‹</button>
        <strong>{monthName(`${month}-01`)}</strong>
        <button type="button" aria-label={t('Next month')} disabled={month >= last.slice(0, 7)} onClick={() => step(1)}>›</button>
      </div>
      <div className="pkg-cal__grid" role="grid">
        {WEEK.map((w) => <span key={w} className="pkg-cal__dow">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => { const d = iso(i + 1), ok = open.has(d); return (
          <button key={d} type="button" disabled={!ok} aria-pressed={value === d} aria-label={ok ? t('{date}: check-in', { date: dayLong(d) }) : undefined}
            className={`pkg-day${ok ? ' is-open' : ''}${inStay(d) ? ' is-stay' : ''}${value === d ? ' is-start' : ''}`} onClick={() => onPick(d)}>{i + 1}</button>
        ) })}
      </div>
      <div className="pkg-cal__legend"><span><i className="is-open" />{t('Open to check in')}</span><span><i className="is-stay" />{t('Your nights')}</span></div>
    </div>
  )
}

/** One length of stay in a package for a number of guests: the room and its price, every room that costs the same, a calendar of the dates the chosen room is open, and a bar that confirms the choice. */
function PackageStay({ b, pick, onBack, onBook }: { b: Bundle; pick: { roomId: string; nights: number; guests: number }; onBack: () => void; onBook: (roomId: string, from: string, nights: number, guests: number) => void }) {
  const st = app.use(), cat = services.use(), s = search.use(), av = availability(st)
  const [roomId, setRoomId] = useState(pick.roomId), [date, setDate] = useState(''), [detail, setDetail] = useState(false)
  const needsChoice = choicesOf(b).length > 0, chosenAll = choicesDone(b, s.bundleChoices)
  // choices made for another package do not carry over: start clean when this package is not the one in the search
  useEffect(() => { if (needsChoice && search.get().bundleId !== b.id) patchSearch({ bundleChoices: {} }) }, [b.id, needsChoice])
  const start = packageTable(st, cat, s, b).start, quote = roomQuoter(st)
  const visible = st.published.rooms.filter((r) => st.rooms.some((x) => x.id === r.id && x.visible))
  const cells = packageGrid(b, cat, visible.map((r) => ({ id: r.id, guests: pick.guests })), start, quote).cells.filter((c) => c.nights === pick.nights)
  const cell = cells.find((c) => c.roomId === roomId) ?? cells.find((c) => c.roomId === pick.roomId)
  // every room that holds these guests at exactly this package price
  const same = cell ? cells.filter((c) => c.total === cell.total) : []
  const room = st.rooms.find((r) => r.id === roomId)
  const today = toDay(todayIso())
  const windows = av.roomStatus(roomId, today, today + OPEN_DAYS).free.filter(([a, z]) => z - a >= pick.nights)
  // inside one open window the stay can start on any day that still leaves enough nights
  const starts = windows.flatMap(([a, z]) => Array.from({ length: z - a - pick.nights + 1 }, (_, i) => fromDay(a + i)))
  const chosen = starts.includes(date) ? date : ''
  const pickRoom = (id: string) => { setRoomId(id); setDate('') }
  if (!room || !cell) return null
  const guests = pick.guests === 1 ? t('1 guest') : t('{n} guests', { n: pick.guests })
  return (
    <div className="pkg-stay">
      <button type="button" className="link-btn" onClick={onBack}>{t('Back to all prices')}</button>
      <div className="pkg-stay__grid">
        <aside className="pkg-stay__card" aria-label={t('Your stay')}>
          <div className="pkg-stay__open" role="button" tabIndex={0} aria-label={t('See details of {name}', { name: room.name })} onClick={() => setDetail(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetail(true) } }}>
            {room.photos[0] && <div className="pkg-stay__photo"><Photo src={room.photos[0]} focus={room.focus?.[0]} alt={room.name} /><span className="pkg-stay__more">{t('See photos and details')}</span></div>}
          </div>
          <div className="pkg-stay__body">
            <h2><button type="button" className="pkg-stay__name" onClick={() => setDetail(true)}>{room.name}</button></h2>
            {room.tagline && <p className="pkg-stay__tag">{room.tagline}</p>}
            <dl className="pkg-stay__facts">
              <div><dt>{t('Stay')}</dt><dd>{dn(pick.nights)}</dd></div>
              <div><dt>{t('Guests')}</dt><dd>{guests}</dd></div>
            </dl>
            <div className="pkg-stay__price">
              <strong>{peso(cell.total)}</strong>
              {cell.saving > 0 && <><s>{peso(cell.worth)}</s><em>{t('Save {amount} ({percent}%)', { amount: peso(cell.saving), percent: cell.percent })}</em></>}
              {pick.guests > 1 && <small>{t('{amount} per person', { amount: peso(cell.perPerson) })}</small>}
            </div>
          </div>
        </aside>
        <div className="pkg-stay__main">
          {same.length > 1 && (
            <section aria-labelledby="pkg-same">
              <h3 id="pkg-same">{t('Rooms at this price')}</h3>
              <div className="pkg-same" role="group" aria-label={t('Rooms at this price')}>
                {same.map((c) => { const r = st.rooms.find((x) => x.id === c.roomId); return r && (
                  <button key={c.roomId} type="button" className={`pkg-same__room${c.roomId === roomId ? ' is-on' : ''}`} aria-pressed={c.roomId === roomId} onClick={() => pickRoom(c.roomId)}>
                    {r.photos[0] && <span className="pkg-same__photo"><Photo src={r.photos[0]} focus={r.focus?.[0]} alt="" /></span>}
                    <span>{r.name}</span>
                  </button>
                ) })}
              </div>
            </section>
          )}
          {needsChoice && (
            <section aria-labelledby="pkg-choice">
              <h3 id="pkg-choice">{t('Choose what is included')}</h3>
              <PackageChoices bundle={b} />
            </section>
          )}
          <section aria-labelledby="pkg-open">
            <h3 id="pkg-open">{t('Choose your check-in date')}</h3>
            {starts.length === 0
              ? <p className="muted-note">{t('No open dates for this stay in the next {n} days. Try another room or a shorter stay.', { n: OPEN_DAYS })}</p>
              : <><p className="pkg-stay__hint">{t('{room} is open on the highlighted days. Pick the day you arrive: your {stay} stay is added for you.', { room: room.name, stay: dn(pick.nights) })}</p>
                <StartCalendar key={roomId} starts={starts} nights={pick.nights} value={chosen} onPick={setDate} />
                <button type="button" className="link-btn" onClick={() => setDate(starts[0])}>{t('Use the earliest date: {date}', { date: dayLong(starts[0]) })}</button></>}
          </section>
        </div>
      </div>
      <div className="pkg-bar" role="region" aria-label={t('Your choice')}>
        {chosen
          ? <><div><strong>{room.name}</strong><span>{dayLong(chosen)} to {dayLong(addDays(chosen, pick.nights))} · {dn(pick.nights)} · {guests}</span>{needsChoice && !chosenAll && <span className="pkg-bar__warn">{t('Choose your included activity to continue.')}</span>}</div><div className="pkg-bar__price">{peso(cell.total)}</div></>
          : <div><strong>{needsChoice && !chosenAll ? t('Choose your included activity and your check-in date') : t('Pick your check-in date')}</strong><span>{t('Then you can review the package and send your inquiry. Nothing is charged.')}</span></div>}
        <Button disabled={!chosen || !chosenAll} onClick={() => chosen && onBook(roomId, chosen, pick.nights, pick.guests)}>{t('Continue with these dates')}</Button>
      </div>
      {detail && <RoomDetail hidePrice roomId={roomId} onClose={() => setDetail(false)} />}
    </div>
  )
}

/** A package's picture in the shape the super admin chose (the card default is wide). */
export function PackagePhoto({ b, ratio = '16 / 9', alt }: { b: Bundle; ratio?: string; alt: string }) {
  const whole = b.photoRatio === 'whole', [big, setBig] = useState(false)
  return (
    <div className={`pkg-photo${whole ? ' is-whole' : ''}`} style={whole ? undefined : { aspectRatio: b.photoRatio || ratio }}>
      <Photo src={b.photo} alt={alt} focus={b.photoFocus} />
      {b.photo && <button type="button" className="pkg-photo__zoom" aria-label={t('View {name} full screen', { name: alt })} onClick={(e) => { e.stopPropagation(); setBig(true) }}><Maximize2 size={16} /></button>}
      {big && b.photo && <PhotoViewer src={b.photo} alt={alt} onClose={() => setBig(false)} />}
    </div>
  )
}

/** Packages: a stay with services at a saving, ready to book. The price table opens full screen when the guest taps the package. */
export function PackagesPage() {
  useReloadOn('open', t('Loading packages'), true)
  const cat = services.use(), st0 = app.use(), s0 = search.use()
  // cheapest package first; packages with no priced stay (no room in them) follow, in the order the staff set
  const list = useMemo(() => (cat.bundles ?? []).map((b, i) => ({ b, i, from: packageFrom(st0, cat, s0, b)?.total ?? Infinity })).sort((x, y) => (x.from === y.from ? x.i - y.i : x.from - y.from)).map((x) => x.b), [cat, st0, s0.checkIn])
  const [openId, setOpenId] = useState<string | null>(null), [stay, setStay] = useState<{ roomId: string; nights: number; guests: number } | null>(null), [byGuests, setByGuests] = useState(true), opened = list.find((x) => x.id === openId)
  return (
    <main className="offers-page">
      <section className="explore-hero"><div className="container"><h1>{t('Tour Packages')}</h1><p>{t('Rooms, transfers and activities together at a saving. Pick one, then choose your dates. Packages without a stay need no room.')}</p></div></section>
      <div className="container offers-grid" data-tour="packages">
        {list.length === 0 && <p className="muted-note">{t('Nothing to show yet.')}</p>}
        {list.map((b) => (
          <article className="offer-card offer-card--package offer-card--tap" key={b.id} onClick={(e) => { if (!(e.target as HTMLElement).closest('button') && b.items.some((i) => i.type === 'room')) setOpenId(b.id) }}>
            <div className="offer-card__tap">{b.photo ? <PackagePhoto b={b} alt={b.name} /> : <div className="offer-card__icon"><PackageOpen aria-hidden /></div>}</div>
            <div className="offer-card__body">
              {badge(b).length > 0 && <span className="offer-badge">{badge(b)}</span>}
              <h2>{t(b.name)}</h2>
              {b.tagline && <p className="offer-card__tag">{t(b.tagline)}</p>}
              {b.description && <p className="offer-card__desc">{t(b.description)}</p>}
              <ul className="offer-card__checks">{new BundleOffering(b).describe(cat).map((x) => <li key={x}><Check size={15} aria-hidden /> {t(x)}</li>)}</ul>
              {b.items.some((i) => i.type === 'room') && <button type="button" className="link-btn pkg-toggle" aria-haspopup="dialog" onClick={() => setOpenId(b.id)}>{t('See package prices')}</button>}
              {b.items.some((i) => i.type === 'room')
                ? <Button onClick={() => choosePackage(b)}>{t('Customize your date and pax for this package')}</Button>
                : <Button onClick={() => startRequest(b.id)}>{t('Request this package')}</Button>}
            </div>
          </article>
        ))}
      </div>
      {opened && (
        <Modal title={t(opened.name)} onClose={() => { setOpenId(null); setStay(null) }} wide glass full narrow={!!stay}>
          {stay
            ? <PackageStay b={opened} pick={stay} onBack={() => setStay(null)} onBook={(roomId, from, nights, guests) => { setOpenId(null); setStay(null); bookStay(opened, roomId, from, nights, guests) }} />
            : <>
              <div className="pkg-view" role="group" aria-label={t('Show prices')}>
                <button type="button" className={`chip-link${byGuests ? ' is-on' : ''}`} aria-pressed={byGuests} onClick={() => setByGuests(true)}>{t('By number of guests')}</button>
                <button type="button" className={`chip-link${byGuests ? '' : ' is-on'}`} aria-pressed={!byGuests} onClick={() => setByGuests(false)}>{t('By room')}</button>
              </div>
              {byGuests ? <PackageByGuests b={opened} onPick={(roomId, nights, guests) => setStay({ roomId, nights, guests })} /> : <PackageValue b={opened} onPick={(roomId, nights, guests) => setStay({ roomId, nights, guests })} />}
            </>}
          {!stay && <div className="pkg-full__actions"><Button onClick={() => { setOpenId(null); setStay(null); choosePackage(opened) }}>{t('Customize your date and pax for this package')}</Button></div>}
        </Modal>
      )}
    </main>
  )
}
