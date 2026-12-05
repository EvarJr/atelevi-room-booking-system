import { useEffect, useState } from 'react'
import { ArrowRight, ChevronDown, MapPin, MessageCircle, Palmtree, Sparkles, Star, Waves } from 'lucide-react'
import { app, visibleRooms } from '../state'
import { Button, Photo, go, peso } from '../ui'
import { SearchPanel } from './SearchPanel'
import { LocationMap } from './LocationMap'

export function HomePage() {
  const st = app.use()
  const rooms = visibleRooms(st)
  const [searchSeen, setSearchSeen] = useState(true)
  useEffect(() => {
    const el = document.getElementById('find-your-room')
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setSearchSeen(e.intersectionRatio > 0.5), { threshold: [0, 0.5, 1] })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const from = (id: string) => Math.min(...Object.values(st.published.rooms.find((r) => r.id === id)?.rates ?? { 0: 0 }))
  return (
    <>
      <section className="hero" style={st.hotel.heroImage ? { backgroundImage: `linear-gradient(90deg, rgba(9, 29, 31, .78), rgba(9, 29, 31, .25) 55%, rgba(9,29,31,.04)), url("${st.hotel.heroImage}")` } : undefined}>
        <div className="container hero__content">
          <span className="hero-kicker"><Palmtree size={17} /> A breezy Boracay stay</span>
          <h1>Your island stay,<br /><em>sorted in minutes.</em></h1>
          <p>{st.hotel.tagline}</p>
        </div>
      </section>
      <main>
        <div className="band band--lead">
        <div className="container search-wrap"><SearchPanel /></div>
        <section className="highlights container" aria-label="Hotel highlights">
          <div><span><Waves /></span><p><strong>7-minute walk</strong> to White Beach</p></div>
          <div><span><Sparkles /></span><p><strong>Fresh, cool rooms</strong> with air-conditioning</p></div>
          <div><span><MapPin /></span><p><strong>Easy to find</strong> near Station 2</p></div>
          <div><span><MessageCircle /></span><p><strong>Real local help</strong> on Messenger</p></div>
        </section>
        </div>
        <section className="band band--white"><div className="section container">
          <div className="section-heading">
            <div><span className="eyebrow">Guest favorites</span><h2>Room to unwind</h2><p>Simple comforts after a full island day.</p></div>
            <Button variant="ghost" onClick={() => go('/rooms')}>See all rooms <ArrowRight size={17} /></Button>
          </div>
          <div className="popular-grid">
            {rooms.slice(0, 3).map((room) => (
              <article className="popular-card popular-card--link" key={room.id} role="link" tabIndex={0} aria-label={`${room.name}: see all rooms`} onClick={() => go('/rooms')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('/rooms') } }}>
                <Photo src={room.photos[0]} focus={room.focus?.[0]} alt={room.name} />
                <div>
                  <span className="rating"><Star size={14} fill="currentColor" /> Popular choice</span>
                  <h3>{room.name}</h3><p>{room.tagline}</p>
                  <strong>From {peso(from(room.id))} <small>/ night</small></strong>
                </div>
              </article>
            ))}
          </div>
        </div></section>
        {st.hotel.map.show && <section className="band band--sea"><div className="section container"><div className="section-heading"><div><span className="eyebrow">Find us</span><h2>Where we are</h2><p>{st.hotel.address}</p></div></div><LocationMap lat={st.hotel.map.lat} lng={st.hotel.map.lng} address={st.hotel.address} height={300} /></div></section>}
        <section className="band band--sand sand-section">
          <div className="container how-grid">
            <div><span className="eyebrow">Easy from hello to check-in</span><h2>Three steps. No checkout screen.</h2><p>Pick what works, send a ready-made message, and chat with a real person.</p></div>
            <ol>
              <li><b>1</b><div><strong>Pick your dates and rooms</strong><span>See availability and the full price first.</span></div></li>
              <li><b>2</b><div><strong>Send your inquiry</strong><span>We prepare your Messenger message.</span></div></li>
              <li><b>3</b><div><strong>Staff confirms by chat</strong><span>Nothing is charged on this site.</span></div></li>
            </ol>
          </div>
        </section>
        <section className="band band--white"><div className="section container faq">
          <span className="eyebrow">Good to know</span><h2>Before you pack</h2>
          {[
            ['Do I pay online?', 'No. Send an inquiry and our staff will confirm everything with you on Messenger.'],
            ['How fast will staff reply?', 'Usually within a few hours. Your reference code helps us find your details quickly.'],
            ['Can a large group book several rooms?', 'Yes. Select as many rooms as you need and we will suggest how to split your guests. You can change the split.'],
            ['Are the prices final?', 'The total you see is calculated from our current rates. Staff confirm it when they reply.'],
          ].map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}<ChevronDown /></summary><p>{a}</p></details>)}
        </div></section>
      </main>
      <div className={`mobile-sticky ${searchSeen ? 'mobile-sticky--hidden' : ''}`}><Button className="cta-wiggle" onClick={() => window.dispatchEvent(new Event('atelevi:search'))}>Check availability</Button></div>
    </>
  )
}
