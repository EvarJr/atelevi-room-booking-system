import { ChevronDown, MapPin, MessageCircle, Sparkles, Star } from 'lucide-react'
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
    [t('What we collect'), t('We count visits to this page and inquiries sent. We also note, without your name or any contact detail, the dates and number of guests you search, which rooms you open or choose, and which pages you visit, using a random code kept in your browser. We keep this for 90 days to learn which dates guests want and how to make the page easier. If your browser sends “Do Not Track”, we do not record it. When you send an inquiry we save your dates, rooms, guests, the price shown and the request you type. If you fill in the optional room booking form, we also save your name, mobile number and email. We do not ask for payment details, and we never show your details to other guests.')],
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

/** A cheerful emoji-style guest chilling under a red and white striped umbrella while the site is being fixed. Drawn here, so it loads with the page. */
function BeachBuddy() {
  return (
    <svg className="beach-buddy" viewBox="0 0 320 200" role="img" aria-label={t('A smiling guest relaxing on the beach under a striped umbrella')}>
      <defs>
        <clipPath id="bb-canopy"><path d="M40 82 Q160 -18 280 82 Z" /></clipPath>
        <clipPath id="bb-face"><circle cx="0" cy="0" r="30" /></clipPath>
      </defs>
      <rect width="320" height="200" rx="18" fill="#dff1f5" />
      <circle cx="270" cy="38" r="20" fill="#ffd45e" />
      <path d="M0 128 Q40 116 80 128 T160 128 T240 128 T320 128 V150 H0 Z" fill="#8fd0dc" />
      <path d="M0 140 Q40 130 80 140 T160 140 T240 140 T320 140 V160 H0 Z" fill="#6bbfce" />
      <path d="M0 158 Q160 140 320 158 V200 H0 Z" fill="#f3dfae" />
      <rect x="157" y="60" width="6" height="120" rx="3" fill="#b9854e" transform="rotate(8 160 120)" />
      <g transform="rotate(8 160 120)">
        <path d="M40 82 Q160 -18 280 82 Z" fill="#fff" />
        <g clipPath="url(#bb-canopy)" fill="#e0262f">
          <path d="M40 82 L70 82 L130 6 L108 8 Z" /><path d="M96 82 L126 82 L170 -6 L148 -6 Z" transform="translate(-6 0)" />
          <path d="M150 82 L180 82 L194 -6 L172 -6 Z" /><path d="M204 82 L234 82 L222 0 L200 0 Z" /><path d="M258 82 L284 82 L250 14 L232 20 Z" />
        </g>
        <path d="M40 82 Q64 94 90 82 Q116 94 140 82 Q164 94 190 82 Q216 94 240 82 Q262 94 280 82" fill="#fff" stroke="#e0262f" strokeWidth="3" />
      </g>
      <rect x="92" y="150" width="150" height="14" rx="7" fill="#e0262f" /><rect x="92" y="150" width="150" height="14" rx="7" fill="none" />
      <path d="M118 150 h14 v14 h-14 Z M160 150 h14 v14 h-14 Z M202 150 h14 v14 h-14 Z" fill="#fff" />
      <g className="bb-bob">
        <ellipse cx="166" cy="146" rx="46" ry="9" fill="#2a7f94" opacity=".25" />
        <rect x="186" y="116" width="56" height="26" rx="13" fill="#f4b73e" transform="rotate(-8 214 129)" />
        <g transform="translate(130 106)">
          <circle r="30" fill="#ffcf3f" /><path d="M-28 6 Q0 36 28 6" fill="none" stroke="#e5a516" strokeWidth="0" />
          <rect x="-26" y="-12" width="22" height="14" rx="6" fill="#222" /><rect x="4" y="-12" width="22" height="14" rx="6" fill="#222" /><rect x="-4" y="-9" width="8" height="3" fill="#222" />
          <path d="M-14 -9 l6 0 M12 -9 l6 0" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".6" />
          <path d="M-14 10 Q0 24 14 10 Q0 14 -14 10 Z" fill="#7a2230" /><path d="M-14 10 Q0 24 14 10" fill="none" stroke="#7a2230" strokeWidth="3" strokeLinecap="round" />
          <path d="M-4 17 Q0 27 6 17" fill="#ff6f7c" />
          <circle cx="-22" cy="8" r="5" fill="#ff9a7a" opacity=".6" /><circle cx="22" cy="8" r="5" fill="#ff9a7a" opacity=".6" />
        </g>
        <g transform="translate(254 112)"><path d="M0 0 h22 l-4 30 h-14 Z" fill="#ff8a3d" /><path d="M0 0 h22 l-1 6 h-20 Z" fill="#ffd45e" /><path d="M14 0 L22 -16" stroke="#e0262f" strokeWidth="3" strokeLinecap="round" /><circle cx="25" cy="-19" r="5" fill="#fff" stroke="#e0262f" strokeWidth="2" /></g>
      </g>
      <text x="22" y="186" fontSize="14" fill="#9b7a2c">🐚</text><text x="292" y="190" fontSize="14">🦀</text>
    </svg>
  )
}

export function MaintenancePage() {
  const st = app.use()
  return (
    <main className="maint">
      <div className="maint-card">
        <img className="maint-logo" src={st.hotel.logo || '/assets/atelevi-logo-144.webp'} alt="" width={72} height={72} />
        <BeachBuddy />
        <h1>Atelevi Travel &amp; Tours Services</h1>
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
