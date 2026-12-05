import { ChevronDown, MapPin, MessageCircle, Sparkles, Star, Waves } from 'lucide-react'
import type { Chip } from '@atelevi/domain/explore'
import { iconOf } from '../lib/highlightIcons'
import { app, LIVE } from '../state'
import { Button, Photo, go } from '../ui'
import { isPlaceholderPage, messengerLink } from './message'
import { LocationMap } from './LocationMap'

export function ExplorePage() {
  const st = app.use(), b = st.hotel.blocks, x = st.hotel.explore
  const gallery = st.rooms.filter((r) => r.visible)
  const chips = (list: Chip[]) => list.length > 0 && <div className="chip-row">{list.map((c, i) => { const Icon = iconOf(c.icon); return <span key={i}><Icon size={15} /> {c.text}</span> })}</div>
  return (
    <main className="explore">
      <section className="explore-hero"><div className="container">{x.heroEyebrow && <span className="eyebrow">{x.heroEyebrow}</span>}<h1>{x.heroTitle}</h1>{x.heroText && <p>{x.heroText}</p>}<Button onClick={() => go('/')}>{x.heroButton}</Button></div></section>
      <div className="container explore-body">
        {b.story && <section><h2>{x.story.title}</h2>{x.story.text && <p className="keep-lines">{x.story.text}</p>}</section>}
        {b.amenities && x.amenities.items.length > 0 && <section><h2>{x.amenities.title}</h2><div className="amenity-grid">{x.amenities.items.map((a, i) => <span key={i}><Sparkles size={16} /> {a}</span>)}</div></section>}
        {b.location && <section><h2>{x.location.title}</h2>{st.hotel.map.show ? <LocationMap lat={st.hotel.map.lat} lng={st.hotel.map.lng} address={st.hotel.address} /> : <div className="map-card"><MapPin /><div><strong>{st.hotel.address}</strong></div></div>}{chips(x.location.chips)}</section>}
        {b.dining && <section><h2>{x.dining.title}</h2>{x.dining.text && <p className="keep-lines">{x.dining.text}</p>}{chips(x.dining.chips)}</section>}
        {b.activities && x.activities.items.length > 0 && <section><h2>{x.activities.title}</h2><div className="amenity-grid">{x.activities.items.map((a, i) => <span key={i}><Star size={16} /> {a}</span>)}</div></section>}
        <section><h2>Our rooms</h2><div className="popular-grid">{gallery.map((r) => <article className="popular-card" key={r.id}><Photo src={r.photos[0]} focus={r.focus?.[0]} alt={r.name} /><div><h3>{r.name}</h3><p>{r.tagline}</p></div></article>)}</div></section>
        {b.tips && x.tips.items.length > 0 && <section><h2>{x.tips.title}</h2><ul className="plain-list">{x.tips.items.map((t, i) => <li key={i}>{t}</li>)}</ul></section>}
        {b.rules && x.rules.items.length > 0 && <section><h2>{x.rules.title}</h2><ul className="plain-list">{x.rules.items.map((t, i) => <li key={i}>{t}</li>)}</ul></section>}
      </div>
    </main>
  )
}

export function PrivacyPage() {
  const st = app.use()
  const link = messengerLink(st.hotel.messengerPage)
  const sections: [string, string][] = [
    ['What we collect', 'We count visits to this page and inquiries sent. When you send an inquiry we save your dates, rooms, guests, the price shown, your first name (optional) and the request you type. We do not ask for payment details, and we never show your details to other guests.'],
    ['Why we collect it', 'To answer your inquiry, avoid double bookings, and understand how many people use the page.'],
    ['How long we keep it', 'Inquiry details are kept for 12 months, then moved to a private archive and deleted after 24 months. Visit counts are anonymous totals.'],
    ['Who can see it', 'Only our staff and owners, after signing in. Every change they make is written to a log.'],
    ['Messenger', 'Your chat happens on Facebook Messenger, which has its own privacy policy. We only receive what you send us there.'],
    ['Cookies and storage', 'We keep your search in your browser while the page is open so you do not lose your place. We do not use advertising cookies.'],
    ['Your choices', 'Ask us on Messenger to see, correct or delete your inquiry. Quote your reference code.'],
  ]
  return (
    <main className="doc-page">
      <div className="container doc-grid">
        <nav className="doc-toc" aria-label="On this page">{sections.map(([t]) => <a key={t} href={`#p-${t.replace(/\W+/g, '-')}`}>{t}</a>)}</nav>
        <article>
          <h1>Privacy policy</h1><p className="muted-note">Last updated Nov 28, 2026. Sample text for the prototype: please have it reviewed before launch.</p>
          {sections.map(([t, body]) => <section key={t} id={`p-${t.replace(/\W+/g, '-')}`}><h2>{t}</h2><p>{body}</p></section>)}
          <a className="button button--secondary" href={link} target="_blank" rel="noreferrer" onClick={(e) => { if (isPlaceholderPage(st.hotel.messengerPage)) e.preventDefault() }}><MessageCircle size={17} /> Contact us on Messenger</a>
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
        <h2>We’re making improvements</h2>
        <p>{st.maintenance.message}</p>
        {st.maintenance.eta && <p className="muted-note">Expected back: {st.maintenance.eta}</p>}
        <a className="button" href={messengerLink(st.hotel.messengerPage)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Message us on Messenger</a>
      </div>
    </main>
  )
}

export function NotFound() {
  return <main className="maint"><div className="maint-card"><h1>We can’t find that page</h1><p>The link may be old. Let’s get you back to the rooms.</p><Button onClick={() => go('/')}>Go to home</Button></div></main>
}
export { ChevronDown }
