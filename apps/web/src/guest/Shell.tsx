import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, BedDouble, Compass, Home, LayoutDashboard, Menu, MessageCircle, ShieldCheck, X } from 'lucide-react'
import { app, trackVisit } from '../state'
import { Brand, Button, go, usePath } from '../ui'
import { messengerLink } from './message'

export function GuestShell({ children, showOffer = false }: { children: ReactNode; showOffer?: boolean }) {
  const st = app.use()
  const path = usePath()
  const [open, setOpen] = useState(false)
  useEffect(() => { trackVisit() }, [])
  const nav = (p: string) => { setOpen(false); go(p) }
  const link = messengerLink(st.hotel.messengerPage)
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {st.session && (
        <div className="preview-bar" role="status">
          <ShieldCheck size={16} />
          <span>{st.maintenance.on ? 'Maintenance is ON: guests only see the notice. You are previewing the guest site.' : 'You are previewing the guest site as staff.'}</span>
          <button onClick={() => go(st.session!.role === 'super' ? '/super' : '/admin')}>Back to dashboard</button>
        </div>
      )}
      <header className="site-header">
        <div className="container header-inner">
          <Brand name={st.hotel.name} onClick={() => go('/')} />
          <nav className="desktop-nav" aria-label="Main navigation">
            <button className={path === '/rooms' || path === '/results' ? 'on' : ''} onClick={() => go('/rooms')}>Rooms</button>
            <button className={path === '/explore' ? 'on' : ''} onClick={() => go('/explore')}>Explore the hotel</button>
          </nav>
          <div className="header-actions">
            <a className="button button--ghost desktop-only" href={link} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Contact on Messenger</a>
            <Button variant="ghost" className="menu-button" onClick={() => setOpen(true)}><Menu size={22} /></Button>
          </div>
        </div>
      </header>
      {open && (
        <div className="drawer-backdrop" onClick={() => setOpen(false)}>
          <aside className="mobile-drawer" onClick={(e) => e.stopPropagation()} aria-label="Menu">
            <div className="drawer-head"><Brand name={st.hotel.name} /><button className="icon-button" aria-label="Close menu" onClick={() => setOpen(false)}><X /></button></div>
            <button onClick={() => nav('/')}><Home /> Home</button>
            <button onClick={() => nav('/rooms')}><BedDouble /> Rooms</button>
            <button onClick={() => nav('/explore')}><Compass /> Explore the hotel</button>
            <button onClick={() => nav('/login')}><LayoutDashboard /> Staff sign in</button>
            <div className="drawer-foot"><MessageCircle /> Questions? Chat with our friendly staff.</div>
          </aside>
        </div>
      )}
      {showOffer && st.hotel.bannerOn && <div className="maintenance-strip">{st.hotel.bannerText} <button onClick={() => go('/rooms')}>See rooms <ArrowRight size={14} /></button></div>}
      <div id="main-content">{children}</div>
      <footer>
        <div className="container footer-grid">
          <Brand name={st.hotel.name} />
          <p>{st.hotel.address}</p>
          <button onClick={() => go('/privacy')}>Privacy policy</button>
          <a className="button button--secondary" href={link} target="_blank" rel="noreferrer"><MessageCircle size={17} /> Contact on Messenger</a>
        </div>
      </footer>
    </>
  )
}
