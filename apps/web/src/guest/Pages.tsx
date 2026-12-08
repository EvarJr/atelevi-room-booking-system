import { ChevronDown, MapPin, MessageCircle, Sparkles, Star, Waves } from 'lucide-react'
import type { Chip } from '@atelevi/domain/explore'
import { iconOf } from '../lib/highlightIcons'
import { app, LIVE } from '../state'
import { Button, Photo, go } from '../ui'
import { isPlaceholderPage, messengerLink } from './message'
import { LocationMap } from './LocationMap'
import { t } from '../i18n'

export function ExplorePage() {
  const st = app.use(), b = st.hotel.blocks, x = st.hotel.explore
  const gallery = st.rooms.filter((r) => r.visible)
  const chips = (list: Chip[]) => list.length > 0 && <div className="chip-row">{list.map((c, i) => { const Icon = iconOf(c.icon); return <span key={i}><Icon size={15} /> {t(c.text)}</span> })}</div>
  return (
    <main className="explore">
      <section className="explore-hero"><div className="container">{x.heroEyebrow && <span className="eyebrow">{t(x.heroEyebrow)}</span>}<h1>{t(x.heroTitle)}</h1>{x.heroText && <p>{t(x.heroText)}</p>}<Button onClick={() => go('/')}>{t(x.heroButton)}</Button></div></section>
      <div className="container explore-body">
        {b.story && <section><h2>{t(x.story.title)}</h2>{x.story.text && <p className="keep-lines">{t(x.story.text)}</p>}</section>}
        {b.amenities && x.amenities.items.length > 0 && <section><h2>{t(x.amenities.title)}</h2><div className="amenity-grid">{x.amenities.items.map((a, i) => <span key={i}><Sparkles size={16} /> {t(a)}</span>)}</div></section>}
        {b.location && <section><h2>{t(x.location.title)}</h2>{st.hotel.map.show ? <LocationMap lat={st.hotel.map.lat} lng={st.hotel.map.lng} address={st.hotel.address} /> : <div className="map-card"><MapPin /><div><strong>{st.hotel.address}</strong></div></div>}{chips(x.location.chips)}</section>}
        {b.dining && <section><h2>{t(x.dining.title)}</h2>{x.dining.text && <p className="keep-lines">{t(x.dining.text)}</p>}{chips(x.dining.chips)}</section>}
        {b.activities && x.activities.items.length > 0 && <section><h2>{t(x.activities.title)}</h2><div className="amenity-grid">{x.activities.items.map((a, i) => <span key={i}><Star size={16} /> {t(a)}</span>)}</div></section>}
        <section><h2>{t('Our rooms')}</h2><div className="popular-grid">{gallery.map((r) => <article className="popular-card" key={r.id}><Photo src={r.photos[0]} focus={r.focus?.[0]} alt={r.name} /><div><h3>{r.name}</h3><p>{r.tagline}</p></div></article>)}</div></section>
        {b.tips && x.tips.items.length > 0 && <section><h2>{t(x.tips.title)}</h2><ul className="plain-list">{x.tips.items.map((tip, i) => <li key={i}>{t(tip)}</li>)}</ul></section>}
        {b.rules && x.rules.items.length > 0 && <section><h2>{t(x.rules.title)}</h2><ul className="plain-list">{x.rules.items.map((rule, i) => <li key={i}>{t(rule)}</li>)}</ul></section>}
      </div>
    </main>
  )
}

export function PrivacyPage() {
  const st = app.use()
  const link = messengerLink(st.hotel.messengerPage)
  const sections: [string, string][] = [
    [t('What we collect'), t('We count visits to this page and inquiries sent. When you send an inquiry we save your dates, rooms, guests, the price shown and the request you type. If you fill in the optional room booking form, we also save your name, mobile number and email. We do not ask for payment details, and we never show your details to other guests.')],
    [t('Why we collect it'), t('To answer your inquiry, avoid double bookings, and understand how many people use the page.')],
    [t('How long we keep it'), t('Inquiry details are kept for 12 months, then moved to a private archive and deleted after 24 months. Visit counts are anonymous totals.')],
    [t('Who can see it'), t('Only our staff and owners, after signing in. Every change they make is written to a log.')],
    [t('Messenger'), t('Your chat happens on Facebook Messenger, which has its own privacy policy. We only receive what you send us there.')],
    [t('Cookies and storage'), t('We keep your search and your language choice in your browser so you do not lose your place. We do not use advertising cookies.')],
    [t('Your choices'), t('Ask us on Messenger to see, correct or delete your inquiry. Quote your reference code.')],
  ]
  return (
    <main className="doc-page">
      <div className="container doc-grid">
        <nav className="doc-toc" aria-label={t('On this page')}>{sections.map(([h], i) => <a key={i} href={`#p-${i}`}>{h}</a>)}</nav>
        <article>
          <h1>{t('Privacy policy')}</h1><p className="muted-note">{t('Last updated Nov 28, 2026. Sample text for the prototype: please have it reviewed before launch.')}</p>
          {sections.map(([h, body], i) => <section key={i} id={`p-${i}`}><h2>{h}</h2><p>{body}</p></section>)}
          <a className="button button--secondary" href={link} target="_blank" rel="noreferrer" onClick={(e) => { if (isPlaceholderPage(st.hotel.messengerPage)) e.preventDefault() }}><MessageCircle size={17} /> {t('Contact us on Messenger')}</a>
        </article>
      </div>
    </main>
  )
}

export function MaintenancePage() {
  const st = app.use()
  return (
    <main className="maint">
      <div className="maint-card">
        <span className="success-icon maint-icon"><Waves /></span>
        <h1>{st.hotel.name}</h1>
        <h2>{t('We’re making improvements')}</h2>
        <p>{t(st.maintenance.message)}</p>
        {st.maintenance.eta && <p className="muted-note">{t('Expected back:')} {st.maintenance.eta}</p>}
        <a className="button" href={messengerLink(st.hotel.messengerPage)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {t('Message us on Messenger')}</a>
      </div>
    </main>
  )
}

export function NotFound() {
  return <main className="maint"><div className="maint-card"><h1>{t('We can’t find that page')}</h1><p>{t('The link may be old. Let’s get you back to the rooms.')}</p><Button onClick={() => go('/')}>{t('Go to home')}</Button></div></main>
}
export { ChevronDown }
