import { Check, PackageOpen } from 'lucide-react'
import { addDays } from '@atelevi/domain/dates'
import { BundleOffering, type Bundle } from '@atelevi/domain/bundles'
import { fromPrice, KIND_ICON, priceText } from './Extras'
import { patchSearch, search, services } from '../state'
import { startRequest } from './Request'
import { Button, Photo, go, peso } from '../ui'
import { t } from '../i18n'

const badge = (b: Bundle) => b.offer.kind === 'percent' ? t('Save {n}%', { n: b.offer.value }) : b.offer.kind === 'save' ? t('Save {amount}', { amount: peso(b.offer.value) }) : t('Package price {amount}', { amount: peso(b.offer.value) })

/** Pick a package: it is kept with the search, and the guest chooses dates and a room as usual. Dates are stretched to the package's shortest stay. */
export function choosePackage(b: Bundle) {
  const s = search.get(), room = b.items.find((i) => i.type === 'room')
  const need = room?.type === 'room' ? room.minNights : 0
  const nights = s.checkIn && s.checkOut ? (Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000 : 0
  patchSearch({ bundleId: b.id, noRoom: false, ...(s.checkIn && need && (nights < need || (room?.type === 'room' && room.maxNights && nights > room.maxNights)) ? { checkOut: addDays(s.checkIn, need) } : {}) })
  go('/rooms')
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

/** Everything else we offer besides rooms: transfers, activities and the like, with their prices. They are added when booking a room. */
export function ServicesPage() {
  const cat = services.use()
  return (
    <main className="offers-page">
      <section className="explore-hero"><div className="container"><h1>{t('Services')}</h1><p>{t('Transfers, activities and more. Book them on their own, or add them when you book a room.')}</p></div></section>
      <div className="container offers-grid">
        {cat.services.length === 0 && <p className="muted-note">{t('Nothing to show yet.')}</p>}
        {cat.services.map((sv) => { const Icon = KIND_ICON[sv.kind], from = fromPrice(sv); return (
          <article className="offer-card" key={sv.id}>
            {sv.photo ? <Photo src={sv.photo} alt={sv.name} focus={sv.photoFocus} /> : <div className="offer-card__icon"><Icon aria-hidden /></div>}
            <div className="offer-card__body">
              <h2>{t(sv.name)}</h2>
              {sv.tagline && <p className="offer-card__tag">{t(sv.tagline)}</p>}
              {sv.description && <p>{t(sv.description)}</p>}
              <ul className="offer-card__list">{sv.options.slice(0, 6).map((o) => <li key={o.id}><span>{t(o.name)}</span><small>{priceText(o)}</small></li>)}</ul>
              {sv.options.length > 6 && <small className="muted-note">{t('And more choices when you book.')}</small>}
              {from > 0 && <p className="offer-card__from">{t('From {price}', { price: peso(from) })}</p>}
            </div>
          </article>
        ) })}
      </div>
      <div className="container offers-cta"><Button onClick={() => startRequest()}>{t('Request services without a room')}</Button><Button variant="secondary" onClick={() => go('/rooms')}>{t('Choose a room')}</Button></div>
    </main>
  )
}

/** Packages: a stay with services at a saving, ready to book. */
export function PackagesPage() {
  const cat = services.use(), list = cat.bundles ?? []
  return (
    <main className="offers-page">
      <section className="explore-hero"><div className="container"><h1>{t('Packages')}</h1><p>{t('Rooms, transfers and activities together at a saving. Pick one, then choose your dates. Packages without a stay need no room.')}</p></div></section>
      <div className="container offers-grid">
        {list.length === 0 && <p className="muted-note">{t('Nothing to show yet.')}</p>}
        {list.map((b) => (
          <article className="offer-card offer-card--package" key={b.id}>
            {b.photo ? <Photo src={b.photo} alt={b.name} /> : <div className="offer-card__icon"><PackageOpen aria-hidden /></div>}
            <div className="offer-card__body">
              <span className="offer-badge">{badge(b)}</span>
              <h2>{t(b.name)}</h2>
              {b.tagline && <p className="offer-card__tag">{t(b.tagline)}</p>}
              {b.description && <p>{t(b.description)}</p>}
              <ul className="offer-card__checks">{new BundleOffering(b).describe(cat).map((x) => <li key={x}><Check size={15} aria-hidden /> {t(x)}</li>)}</ul>
              {b.items.some((i) => i.type === 'room')
                ? <Button onClick={() => choosePackage(b)}>{t('Book this package')}</Button>
                : <Button onClick={() => startRequest(b.id)}>{t('Request this package')}</Button>}
            </div>
          </article>
        ))}
      </div>
    </main>
  )
}
