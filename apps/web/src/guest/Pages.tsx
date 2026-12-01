import { ChevronDown, Clock3, Compass, MapPin, MessageCircle, Sparkles, Star, Utensils, Waves } from 'lucide-react'
import { app, LIVE } from '../state'
import { Button, Photo, go } from '../ui'
import { isPlaceholderPage, messengerLink } from './message'
import { LocationMap } from './LocationMap'

export function ExplorePage() {
  const st = app.use(), b = st.hotel.blocks
  const gallery = st.rooms.filter((r) => r.visible)
  return (
    <main className="explore">
      <section className="explore-hero"><div className="container"><span className="eyebrow">What to look forward to</span><h1>Slow mornings, short walks to the sand.</h1><p>Everything you need to know about staying with us.</p><Button onClick={() => go('/')}>Check available rooms</Button></div></section>
      <div className="container explore-body">
        {b.story && <section><h2>Our story</h2><p>A family-run stay a few minutes from White Beach. We keep things simple: clean rooms, cool air, hot showers and people who answer your messages. <em>(Sample text. Your team edits this in Content.)</em></p></section>}
        {b.amenities && <section><h2>In every room</h2><div className="amenity-grid">{['Air-conditioning', 'Hot shower', 'Wi-Fi', 'Daily cleaning', 'Luggage storage', 'Free drinking water'].map((a) => <span key={a}><Sparkles size={16} /> {a}</span>)}</div></section>}
        {b.location && <section><h2>Where we are</h2>{st.hotel.map.show ? <LocationMap lat={st.hotel.map.lat} lng={st.hotel.map.lng} address={st.hotel.address} /> : <div className="map-card"><MapPin /><div><strong>{st.hotel.address}</strong></div></div>}<div className="chip-row"><span><Waves size={15} /> 7 min to the beach</span><span><Compass size={15} /> 10 min to D’Mall</span><span><Clock3 size={15} /> 25 min from Caticlan jetty</span></div></section>}
        {b.dining && <section><h2>Eat nearby</h2><p>Breakfast spots, grilled seafood and late-night noodles are all within a short walk. Ask us for our favourites. <em>(Sample text.)</em></p><div className="chip-row"><span><Utensils size={15} /> Breakfast 5 min</span><span><Utensils size={15} /> Seafood 8 min</span></div></section>}
        {b.activities && <section><h2>Things to do</h2><div className="amenity-grid">{['Island hopping', 'Sunset sailing', 'Snorkelling', 'Paddle boarding', 'Puka Shell beach', 'Sunset at White Beach'].map((a) => <span key={a}><Star size={16} /> {a}</span>)}</div></section>}
        <section><h2>Our rooms</h2><div className="popular-grid">{gallery.map((r) => <article className="popular-card" key={r.id}><Photo src={r.photos[0]} alt={r.name} /><div><h3>{r.name}</h3><p>{r.tagline}</p></div></article>)}</div></section>
        {b.tips && <section><h2>Good to know</h2><ul className="plain-list"><li>Check-in from 2:00 PM, check-out before 11:00 AM.</li><li>The ferry from Caticlan runs through the day; message us your arrival time.</li><li>Pack light: some paths are sandy.</li></ul></section>}
        {b.rules && <section><h2>House rules</h2><ul className="plain-list"><li>Quiet hours from 10:00 PM.</li><li>No smoking inside rooms.</li><li>Visitors are welcome in the lobby only.</li></ul></section>}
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
        {!LIVE && <button className="text-button" onClick={() => go('/login')}>Staff sign in</button>}
      </div>
    </main>
  )
}

export function NotFound() {
  return <main className="maint"><div className="maint-card"><h1>We can’t find that page</h1><p>The link may be old. Let’s get you back to the rooms.</p><Button onClick={() => go('/')}>Go to home</Button></div></main>
}
export { ChevronDown }
