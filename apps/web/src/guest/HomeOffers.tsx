import { ArrowRight, Check, PackageOpen } from 'lucide-react'
import { BundleOffering, dn, type Bundle } from '@atelevi/domain/bundles'
import { app, search, services } from '../state'
import { Button, Photo, go, peso } from '../ui'
import { fromPrice, KIND_ICON } from './Extras'
import { badge, choosePackage, PackagePhoto, packageFrom } from './Offers'
import { startRequest } from './Request'
import { t } from '../i18n'

const MAX_PACKAGES = 3, MAX_SERVICES = 4

/** One package on the home page: the saving up front, what is in it, and the lowest price a guest can start from. */
function HomePackageCard({ b }: { b: Bundle }) {
  const st = app.use(), cat = services.use(), s = search.use()
  const from = packageFrom(st, cat, s, b), hasStay = b.items.some((i) => i.type === 'room')
  const open = () => (hasStay ? choosePackage(b) : startRequest(b.id))
  return (
    <article className="home-pkg" role="link" tabIndex={0} aria-label={t('{name}: see this package', { name: b.name })} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open() }}>
      <div className="home-pkg__media">
        {b.photo ? <PackagePhoto b={b} ratio="4 / 3" alt={b.name} /> : <div className="home-pkg__none"><PackageOpen aria-hidden /></div>}
        <span className="home-pkg__badge">{badge(b)}</span>
      </div>
      <div className="home-pkg__body">
        <h3>{t(b.name)}</h3>
        {b.tagline && <p className="home-pkg__tag">{t(b.tagline)}</p>}
        <ul className="home-pkg__list">{new BundleOffering(b).describe(cat).slice(0, 4).map((x) => <li key={x}><Check size={15} aria-hidden /> {t(x)}</li>)}</ul>
        <div className="home-pkg__foot">
          {from ? (
            <div className="home-pkg__price">
              <small>{t('From')} · {dn(from.nights)}</small>
              <b>{peso(from.total)}</b>
              {from.saving > 0 && <em>{t('You save {amount} ({percent}%)', { amount: peso(from.saving), percent: from.percent })}</em>}
            </div>
          ) : <span />}
          <Button>{hasStay ? t('Book this package') : t('Request this package')}</Button>
        </div>
      </div>
    </article>
  )
}

/** "Stay packages" on the home page: a stay, a transfer and an activity together, with the saving already in the price. */
export function HomePackages() {
  const every = services.use().bundles ?? [], list = every.slice(0, MAX_PACKAGES), all = every.length
  if (!list.length) return null
  return (
    <section className="band band--sand home-offers" aria-labelledby="home-pkg-h"><div className="section container">
      <div className="section-heading">
        <div><span className="eyebrow">{t('Stay packages')}</span><h2 id="home-pkg-h">{t('Your room, your ride and your adventure. For less.')}</h2><p>{t('Bundle a stay with transfers and activities and the saving is already in the price. Nothing to add up.')}</p></div>
        {all > list.length && <Button variant="ghost" onClick={() => go('/packages')}>{t('See all packages')} <ArrowRight size={17} /></Button>}
      </div>
      <div className="home-pkg-grid">{list.map((b) => <HomePackageCard key={b.id} b={b} />)}</div>
      <p className="home-offers__note">{t('Fixed prices. Nothing is charged on this site. We confirm everything in chat.')}</p>
    </div></section>
  )
}

/** "Services" on the home page: transfers, tours and the rest, bookable on their own or on top of a stay. */
export function HomeServices() {
  const cat = services.use(), list = cat.services.slice(0, MAX_SERVICES)
  if (!list.length) return null
  return (
    <section className="band band--white home-offers" aria-labelledby="home-svc-h"><div className="section container">
      <div className="section-heading">
        <div><span className="eyebrow">{t('Atelevi Travel & Tours')}</span><h2 id="home-svc-h">{t('Everything past the room, handled.')}</h2><p>{t('Airport pickups, island hopping and more. Add them to your stay or book them on their own, at a fixed price.')}</p></div>
        <Button variant="ghost" onClick={() => go('/services')}>{t('See all services')} <ArrowRight size={17} /></Button>
      </div>
      <div className="home-svc-row">
        {list.map((sv) => { const Icon = KIND_ICON[sv.kind], from = fromPrice(sv); return (
          <article className="home-svc" key={sv.id}>
            <div className="home-svc__media">
              {sv.photo ? <Photo src={sv.photo} alt={sv.name} focus={sv.photoFocus} /> : <div className="home-svc__none"><Icon aria-hidden /></div>}
              {from > 0 && <span className="home-svc__from"><small>{t('From')}</small>{peso(from)}</span>}
            </div>
            <div className="home-svc__body">
              <h3>{t(sv.name)}</h3>
              {sv.tagline && <p>{t(sv.tagline)}</p>}
              <button type="button" className="link-btn" onClick={() => startRequest('', sv.id)}>{t('Request this')} <ArrowRight size={15} aria-hidden /></button>
            </div>
          </article>
        ) })}
      </div>
    </div></section>
  )
}
