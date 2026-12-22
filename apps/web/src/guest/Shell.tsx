import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, BedDouble, Compass, ConciergeBell, Home, Menu, MessageCircle, PackageOpen, ShieldCheck, X } from 'lucide-react'
import { app, services, trackVisit } from '../state'
import { Brand, Button, go, usePath } from '../ui'
import { messengerLink } from './message'
import { t } from '../i18n'
import { LangSwitch } from '../i18n/LangSwitch'
import { useStaffMode } from './useStaffMode'
import { PackageBubble } from './PackageBubble'
import { TourHost } from './Tour'

export function GuestShell({ children, showOffer = false }: { children: ReactNode; showOffer?: boolean }) {
  const st = app.use(), cat = services.use(), staff = useStaffMode()
  // these pages only appear in the menu once there is something to show on them
  const hasServices = cat.services.length > 0, hasPackages = (cat.bundles ?? []).length > 0
  const path = usePath()
  const [open, setOpen] = useState(false)
  useEffect(() => { trackVisit() }, [])
  const nav = (p: string) => { setOpen(false); go(p) }
  const link = messengerLink(st.hotel.messengerPage)
  return (
    <>
      <a className="skip-link" href="#main-content">{t('Skip to main content')}</a>
      {staff && !st.session && (
        <div className="preview-bar preview-bar--staff" role="status">
          <ShieldCheck size={16} />
          <span>Staff: you are checking rooms for a guest. Nothing is sent until you save the inquiry.</span>
          <button onClick={() => go('/staff/inquiries')}>Exit guest page</button>
        </div>
      )}
      {st.session && (
        <div className="preview-bar" role="status">
          <ShieldCheck size={16} />
          <span>{st.maintenance.on ? t('Maintenance is ON: guests only see the notice. You are previewing the guest site.') : t('You are previewing the guest site as staff.')}</span>
          <button onClick={() => go(st.session!.role === 'super' ? '/super' : '/admin')}>{t('Back to dashboard')}</button>
        </div>
      )}
      <header className="site-header">
        <div className="container header-inner">
          <Brand name={st.hotel.name} onClick={() => go('/')} />
          <nav className="desktop-nav" aria-label={t('Main navigation')}>
            <button className={path === '/' ? 'on' : ''} onClick={() => go('/')}>{t('Home')}</button>
            <button className={path === '/rooms' || path === '/results' ? 'on' : ''} onClick={() => go('/rooms')}>{t('Rooms')}</button>
            {hasPackages && <button className={path === '/packages' ? 'on' : ''} onClick={() => go('/packages')}>{t('Tour Packages')}</button>}
            {hasServices && <button className={path === '/services' ? 'on' : ''} onClick={() => go('/services')}>{t('Transfer & Activities')}</button>}
            <button className={path === '/explore' ? 'on' : ''} onClick={() => go('/explore')}>{t('Explore')}</button>
          </nav>
          <div className="header-actions">
            <LangSwitch />
            <a className="button button--ghost desktop-only" aria-label={t('Contact on Messenger')} href={link} target="_blank" rel="noreferrer"><MessageCircle size={18} /> <span className="msg-label">{t('Contact on Messenger')}</span></a>
            <Button variant="ghost" className="menu-button" onClick={() => setOpen(true)}><Menu size={22} /></Button>
          </div>
        </div>
      </header>
      {open && (
        <div className="drawer-backdrop" onClick={() => setOpen(false)}>
          <aside className="mobile-drawer" onClick={(e) => e.stopPropagation()} aria-label={t('Menu')}>
            <div className="drawer-head"><Brand name={st.hotel.name} /><button className="icon-button" aria-label={t('Close menu')} onClick={() => setOpen(false)}><X /></button></div>
            <button onClick={() => nav('/')}><Home /> {t('Home')}</button>
            <button onClick={() => nav('/rooms')}><BedDouble /> {t('Rooms')}</button>
            {hasPackages && <button onClick={() => nav('/packages')}><PackageOpen /> {t('Tour Packages')}</button>}
            {hasServices && <button onClick={() => nav('/services')}><ConciergeBell /> {t('Transfer & Activities')}</button>}
            <button onClick={() => nav('/explore')}><Compass /> {t('Explore the hotel')}</button>
            <div className="drawer-lang"><LangSwitch /></div>
            <div className="drawer-foot"><MessageCircle /> {t('Questions? Chat with our friendly staff.')}</div>
          </aside>
        </div>
      )}
      {showOffer && st.hotel.bannerOn && <div className="maintenance-strip">{t(st.hotel.bannerText)} <button onClick={() => go('/rooms')}>{t('See rooms')} <ArrowRight size={14} /></button></div>}
      <div id="main-content">{children}</div>
      <PackageBubble />
      <TourHost />
      <footer>
        <div className="container footer-grid">
          <Brand name={st.hotel.name} />
          <p>{st.hotel.address}</p>
          <button onClick={() => go('/privacy')}>{t('Privacy policy')}</button>
          <a className="button button--secondary" href={link} target="_blank" rel="noreferrer"><MessageCircle size={17} /> {t('Contact on Messenger')}</a>
        </div>
      </footer>
    </>
  )
}
