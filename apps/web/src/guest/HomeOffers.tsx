import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CalendarCheck, Check, PackageOpen, Quote } from 'lucide-react'
import { BundleOffering, dn, type Bundle } from '@atelevi/domain/bundles'
import { app, search, services } from '../state'
import { getReviews } from '../lib/api'
import { Button, Photo, go, peso } from '../ui'
import { fromPrice, KIND_ICON } from './Extras'
import { badge, choosePackage, nextOpen, PackagePhoto, packageFrom } from './Offers'
import { startRequest } from './Request'
import { GROUP_PATH, groupOf } from '@atelevi/domain/services'
import { t } from '../i18n'

const MAX_PACKAGES = 3, MAX_SERVICES = 4, MAX_QUOTE = 150

/** One package on the home page: its picture, the saving, what is in it, when it is open and the lowest price a guest can start from. */
function HomePackageCard({ b }: { b: Bundle }) {
  const st = app.use(), cat = services.use(), s = search.use()
  const from = useMemo(() => packageFrom(st, cat, s, b), [st, cat, s, b]), open = useMemo(() => nextOpen(st, b), [st, b])
  const hasStay = b.items.some((i) => i.type === 'room'), act = () => (hasStay ? choosePackage(b) : startRequest(b.id))
  return (
    <article className="home-pkg" role="link" tabIndex={0} aria-label={t('{name}: see this package', { name: b.name })} onClick={act} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) act() }}>
      <div className="home-pkg__media">{b.photo ? <PackagePhoto b={b} ratio="4 / 3" alt={b.name} /> : <div className="home-pkg__none"><PackageOpen aria-hidden /></div>}</div>
      <div className="home-pkg__body">
        {badge(b).length > 0 && <span className="offer-badge">{badge(b)}</span>}
        <h3>{t(b.name)}</h3>
        {b.tagline && <p className="home-pkg__tag">{t(b.tagline)}</p>}
        <ul className="home-pkg__list">{new BundleOffering(b).describe(cat).slice(0, 4).map((x) => <li key={x}><Check size={15} aria-hidden /> {t(x)}</li>)}</ul>
        {open && <p className="home-pkg__open"><CalendarCheck size={15} aria-hidden /> {t('Next open dates: {dates}', { dates: open })}</p>}
        <div className="home-pkg__foot">
          {from ? (
            <div className="home-pkg__price">
              <small>{t('From')} · {dn(from.nights)}</small>
              <b>{peso(from.total)}</b>
              {from.saving > 0 && <em>{t('You save {amount} ({percent}%)', { amount: peso(from.saving), percent: from.percent })}</em>}
            </div>
          ) : <span />}
          <Button>{hasStay ? t('Customize your date and pax for this package') : t('Request this package')}</Button>
        </div>
      </div>
    </article>
  )
}

/** One short guest review, so the offer comes with a real voice. Nothing shows when there are none. */
function Proof() {
  const [r, setR] = useState<{ text: string; month: string } | null>(null)
  useEffect(() => { getReviews().then((l) => setR(l.find((x) => x.text.length <= MAX_QUOTE) ?? null)).catch(() => setR(null)) }, [])
  if (!r) return null
  return <figure className="home-proof"><Quote size={18} aria-hidden /><blockquote>{r.text}</blockquote><figcaption>{t('Guest review')}{r.month ? ` · ${r.month}` : ''}</figcaption></figure>
}

/** "Stay packages" on the home page: a stay, a transfer and an activity together, with the saving already in the price. */
export function HomePackages() {
  const every = services.use().bundles ?? [], list = every.slice(0, MAX_PACKAGES), all = every.length
  if (!list.length) return null
  return (
    <section className="band band--white home-offers" aria-labelledby="home-pkg-h"><div className="section container">
      <div className="section-heading">
        <div><span className="eyebrow">{t('Stay packages')}</span><h2 id="home-pkg-h">{t('Your room, your ride and your adventure. For less.')}</h2><p>{t('Bundle a stay with transfers and activities and the saving is already in the price. Nothing to add up.')}</p></div>
        {all > list.length && <Button variant="ghost" onClick={() => go('/packages')}>{t('See all packages')} <ArrowRight size={17} /></Button>}
      </div>
      <div className={`home-pkg-grid${list.length === 1 ? ' home-pkg-grid--one' : ''}`}>{list.map((b) => <HomePackageCard key={b.id} b={b} />)}</div>
      <Proof />
      <p className="home-offers__note">{t('Fixed prices. No online payment on this site. We confirm everything in chat.')}</p>
    </div></section>
  )
}

/** "Services" on the home page: transfers, tours and the rest as a tidy list, bookable on their own or on top of a stay. */
export function HomeServices() {
  const cat = services.use(), list = cat.services.slice(0, MAX_SERVICES)
  if (!list.length) return null
  return (
    <section className="band band--sand home-offers" aria-labelledby="home-svc-h"><div className="section container">
      <div className="section-heading">
        <div><span className="eyebrow">{t('Atelevi Travel & Tours')}</span><h2 id="home-svc-h">{t('Transfer and Water & Land Activities (Packages with discounts)')}</h2><p>{t('Airport pickups, island hopping and more. Add them to your stay or book them on their own, at a fixed price.')}</p></div>
        <div className="home-svc-links">{(['transfer', 'activity'] as const).filter((g) => cat.services.some((x) => groupOf(x.kind) === g)).map((g) => <Button key={g} variant="ghost" onClick={() => go(GROUP_PATH[g])}>{g === 'transfer' ? t('See transfers') : t('See activities')} <ArrowRight size={17} /></Button>)}</div>
      </div>
      <ul className="home-svc-list">
        {list.map((sv) => { const Icon = KIND_ICON[sv.kind], from = fromPrice(sv); return (
          <li className="home-svc" key={sv.id}>
            <span className="home-svc__thumb">{sv.photo ? <Photo src={sv.photo} alt="" focus={sv.photoFocus} /> : <Icon aria-hidden />}</span>
            <div className="home-svc__body">
              <h3>{t(sv.name)}</h3>
              {sv.tagline && <p>{t(sv.tagline)}</p>}
              {from > 0 && <b>{t('From')} {peso(from)}</b>}
            </div>
            <Button variant="secondary" onClick={() => startRequest('', sv.id)}>{t('Request this')}</Button>
          </li>
        ) })}
      </ul>
    </div></section>
  )
}
