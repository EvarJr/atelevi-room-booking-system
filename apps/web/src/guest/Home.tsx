import { useEffect, useState } from 'react'
import { ArrowRight, ChevronDown, Palmtree, Users } from 'lucide-react'
import { iconOf } from '../lib/highlightIcons'
import { app, leadRoom, visibleRooms } from '../state'
import { Button, Photo, RoomBadge, go, peso } from '../ui'
import { SearchPanel } from './SearchPanel'
import { t } from '../i18n'
import { ReviewsSection } from './Reviews'
import { LocationMap } from './LocationMap'
import { HomePackages, HomeServices } from './HomeOffers'

export function HomePage() {
  const st = app.use()
  const all = visibleRooms(st)
  // three different kinds of room: one of each name first, then any others
  const seen = new Set<string>(), distinct = all.filter((r) => !seen.has(r.name) && seen.add(r.name)), rooms = [...distinct, ...all.filter((r) => !distinct.includes(r))].slice(0, 3)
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
      <section className="hero" style={st.hotel.heroImage ? { backgroundImage: `linear-gradient(90deg, rgba(9, 29, 31, .82), rgba(9, 29, 31, .42) 60%, rgba(9,29,31,.04)), url("${st.hotel.heroImage}")` } : undefined}>
        <div className="container hero__content">
          <span className="hero-kicker"><Palmtree size={17} /> {t('A breezy Boracay stay')}</span>
          <h1>{t('Your island stay,')}<br /><em>{t('sorted in minutes.')}</em></h1>
          <p>{t(st.hotel.tagline)}</p>
        </div>
      </section>
      <main>
        <div className="band band--lead">
        <div className="container search-wrap"><SearchPanel /></div>
        {st.hotel.highlights.length > 0 && <section className="highlights container" aria-label={t('Hotel highlights')} style={{ ["--n" as string]: Math.min(4, st.hotel.highlights.length) }}>
          {st.hotel.highlights.map((x, i) => { const Icon = iconOf(x.icon); return <div key={i}><span><Icon /></span><p><strong>{t(x.title)}</strong> {t(x.text)}</p></div> })}
        </section>}
        </div>
        <section className="band band--white"><div className="section container">
          <div className="section-heading">
            <div><span className="eyebrow">{t('Guest favorites')}</span><h2>{t('Room to unwind')}</h2><p>{t('Simple comforts after a full island day.')}</p></div>
            <Button variant="ghost" onClick={() => go('/rooms')}>{t('See all rooms')} <ArrowRight size={17} /></Button>
          </div>
          <div className="popular-grid">
            {rooms.slice(0, 3).map((room) => (
              <article className="popular-card popular-card--link" key={room.id} role="link" tabIndex={0} aria-label={t('{name}: see all rooms', { name: room.name })} onClick={() => go('/rooms')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('/rooms') } }}>
                <Photo src={room.photos[0]} focus={room.focus?.[0]} alt={room.name} />
                {room.badge && <RoomBadge text={room.badge} color={room.badgeColor} />}
                <div>
                  <h3>{room.name}</h3><p>{room.tagline}</p>
                  <small className="popular-meta"><Users size={14} aria-hidden /> {t('Sleeps {n}', { n: leadRoom(st, room.id)?.capacity ?? 2 })}</small>
                  <strong>{t('From')} {peso(from(room.id))} <small>{t('/ night')}</small></strong>
                </div>
              </article>
            ))}
            {rooms.length > 0 && <button type="button" className="popular-more" onClick={() => go('/rooms')}><span><ArrowRight size={22} aria-hidden /></span><strong>{t('See all rooms')}</strong><small>{t('{n} rooms to choose from', { n: all.length })}</small></button>}
          </div>
        </div></section>
        <HomeServices />
        <HomePackages />
        <ReviewsSection />
        {st.hotel.map.show && <section className="band band--sea"><div className="section container"><div className="section-heading"><div><span className="eyebrow">{t('Find us')}</span><h2>{t('Where we are')}</h2><p>{st.hotel.address}</p></div></div><LocationMap lat={st.hotel.map.lat} lng={st.hotel.map.lng} address={st.hotel.address} height={300} /></div></section>}
        <section className="band band--sand sand-section">
          <div className="container how-grid">
            <div><span className="eyebrow">{t('Easy from hello to check-in')}</span><h2>{t('Three steps. No checkout screen.')}</h2><p>{t('Pick what works, send a ready-made message, and chat with a real person.')}</p></div>
            <ol>
              <li><b>1</b><div><strong>{t('Pick your dates and rooms')}</strong><span>{t('See availability and the full price first.')}</span></div></li>
              <li><b>2</b><div><strong>{t('Send your inquiry')}</strong><span>{t('We prepare your Messenger message.')}</span></div></li>
              <li><b>3</b><div><strong>{t('Staff confirms by chat')}</strong><span>{t('Nothing is charged on this site.')}</span></div></li>
            </ol>
          </div>
        </section>
        <section className="band band--white" hidden={st.hotel.blocks.faq === false || !st.hotel.explore.faq.items.length}><div className="section container"><div className="faq">
          {st.hotel.explore.faq.eyebrow && <span className="eyebrow">{t(st.hotel.explore.faq.eyebrow)}</span>}<h2>{t(st.hotel.explore.faq.title)}</h2>
          {st.hotel.explore.faq.items.map(({ q, a }, i) => <details key={`${i}-${q}`} open={i === 0}><summary>{t(q)}<ChevronDown /></summary><p>{t(a)}</p></details>)}
        </div></div></section>
      </main>
      <div className={`mobile-sticky ${searchSeen ? 'mobile-sticky--hidden' : ''}`}><Button className="cta-wiggle" onClick={() => window.dispatchEvent(new Event('atelevi:search'))}>{t('Check availability')}</Button></div>
    </>
  )
}
