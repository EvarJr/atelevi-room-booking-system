import { useEffect, useState, type ReactNode } from 'react'
import { PAY_ONLINE_SITE } from '@atelevi/domain/brand'
import { ArrowRight, BedDouble, Compass, Home, Luggage, MessageCircle, Sailboat, ShieldCheck, Van } from 'lucide-react'
import { groupOf } from '@atelevi/domain/services'
import { app, services, trackVisit } from '../state'
import { Brand, go, usePath } from '../ui'
import { messengerLink } from './message'
import { t } from '../i18n'
import { LangSwitch } from '../i18n/LangSwitch'
import { useStaffMode } from './useStaffMode'
import { PackageBubble } from './PackageBubble'
import { TourHost, GuideHeaderButton } from './Tour'
import { MobileMenu } from './MobileMenu'

/** Phones: the top header slides away while scrolling down and comes back on the first scroll up, near the top or at the end. The state is written on <html> for the CSS. */
function useHeaderAway() {
  useEffect(() => {
    let last = window.scrollY, away = false
    const on = () => {
      const y = window.scrollY, dy = y - last, end = y + window.innerHeight >= document.documentElement.scrollHeight - 40
      if (y < 80 || end || dy < -6) away = false; else if (dy > 6) away = true
      document.documentElement.classList.toggle('header-off', away); last = y
    }
    window.addEventListener('scroll', on, { passive: true }); return () => { window.removeEventListener('scroll', on); document.documentElement.classList.remove('header-off') }
  }, [])
}

export function GuestShell({ children, showOffer = false }: { children: ReactNode; showOffer?: boolean }) {
  const st = app.use(), cat = services.use(), staff = useStaffMode()
  // these pages only appear in the menu once there is something to show on them
  const hasTransfers = cat.services.some((s) => groupOf(s.kind) === 'transfer'), hasActivities = cat.services.some((s) => groupOf(s.kind) === 'activity'), hasPackages = (cat.bundles ?? []).length > 0
  const path = usePath()
  useEffect(() => { trackVisit() }, [])
  useHeaderAway()
  const link = messengerLink(st.hotel.messengerPage)
  // phones: every page a guest goes to, in the burger menu (a page appears here once it has something to show)
  const tabs = [
    { to: '/', on: path === '/', icon: <Home />, label: t('Home') },
    { to: '/rooms', on: path === '/rooms' || path === '/results', icon: <BedDouble />, label: t('Rooms') },
    ...(hasPackages ? [{ to: '/packages', on: path === '/packages' || path === '/package', icon: <Luggage />, label: t('Packages') }] : []),
    ...(hasTransfers ? [{ to: '/transfers', on: path === '/transfers', icon: <span className="tab-icon tab-icon--combo"><Van /><Sailboat /></span>, label: t('Transfers') }] : []),
    ...(hasActivities ? [{ to: '/activities', on: path === '/activities', icon: <Sailboat />, label: t('Activities') }] : []),
    { to: '/explore', on: path === '/explore', icon: <Compass />, label: t('Explore') },
  ]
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
            {hasTransfers && <button className={path === '/transfers' ? 'on' : ''} onClick={() => go('/transfers')}>{t('Transfers')}</button>}
            {hasActivities && <button className={path === '/activities' ? 'on' : ''} onClick={() => go('/activities')}>{t('Activities')}</button>}
            <button className={path === '/explore' ? 'on' : ''} onClick={() => go('/explore')}>{t('Explore')}</button>
          </nav>
          <div className="header-actions">
            <LangSwitch />
            <a className="button button--ghost desktop-only" aria-label={t('Contact on Messenger')} href={link} target="_blank" rel="noreferrer"><MessageCircle size={18} /> <span className="msg-label">{t('Contact on Messenger')}</span></a>
            <GuideHeaderButton />
            <a className="icon-button mobile-msg" aria-label={t('Contact on Messenger')} href={link} target="_blank" rel="noreferrer"><MessageCircle size={22} /></a>
            <MobileMenu tabs={tabs} messengerLink={link} />
          </div>
        </div>
      </header>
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
          <p className="footer-sister">{t('Want to pay online right away for tours and transfers?')} <a href={PAY_ONLINE_SITE.url} target="_blank" rel="noreferrer">{PAY_ONLINE_SITE.host}</a></p>
        </div>
      </footer>
    </>
  )
}
