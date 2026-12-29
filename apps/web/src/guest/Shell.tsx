import { useEffect, useState, type ReactNode } from 'react'
import { PAY_ONLINE_SITE } from '@atelevi/domain/brand'
import { ArrowRight, BedDouble, Code2, Compass, Home, Luggage, MessageCircle, Sailboat, ShieldCheck, Van } from 'lucide-react'
import { groupOf } from '@atelevi/domain/services'
import { app, services, trackVisit } from '../state'
import { Brand, go, usePath } from '../ui'
import { messengerLink } from './message'
import { getCredit } from '../lib/api'
import { t } from '../i18n'
import { LangSwitch } from '../i18n/LangSwitch'
import { useStaffMode } from './useStaffMode'
import { PackageBubble } from './PackageBubble'
import { TourHost, GuideHeaderButton } from './Tour'
import { BottomNav } from './BottomNav'
import { useHeaderAway } from '../lib/useHeaderAway'

export function GuestShell({ children, showOffer = false }: { children: ReactNode; showOffer?: boolean }) {
  const st = app.use(), cat = services.use(), staff = useStaffMode()
  // these pages only appear in the menu once there is something to show on them
  const hasTransfers = cat.services.some((s) => groupOf(s.kind) === 'transfer'), hasActivities = cat.services.some((s) => groupOf(s.kind) === 'activity'), hasPackages = (cat.bundles ?? []).length > 0
  const path = usePath()
  useEffect(() => { trackVisit() }, [])
  useHeaderAway('header-off')
  const link = messengerLink(st.hotel.messengerPage)
  // phones: every page a guest goes to, along the bottom edge (a page appears here once it has something to show)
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
          </div>
        </div>
      </header>
      {showOffer && st.hotel.bannerOn && <div className="maintenance-strip">{t(st.hotel.bannerText)} <button onClick={() => go('/rooms')}>{t('See rooms')} <ArrowRight size={14} /></button></div>}
      <div id="main-content">{children}</div>
      {path !== '/review' && <BottomNav tabs={tabs} />}
      <PackageBubble />
      <TourHost />
      <footer>
        <div className="container footer-grid">
          <Brand name={st.hotel.name} />
          <p>{st.hotel.address}</p>
          <button onClick={() => go('/privacy')}>{t('Privacy policy')}</button>
          <button onClick={() => go('/terms')}>{t('Terms of use and booking')}</button>
          <a className="button button--secondary" href={link} target="_blank" rel="noreferrer"><MessageCircle size={17} /> {t('Contact on Messenger')}</a>
          <DevCredit />
          <p className="footer-sister">{t('Want to pay online right away for tours and transfers?')} <a href={PAY_ONLINE_SITE.url} target="_blank" rel="noreferrer">{PAY_ONLINE_SITE.host}</a></p>
        </div>
      </footer>
    </>
  )
}

/** "Developed by" credit: the name and link are set by a super admin; with no link set nothing shows. */
function DevCredit() {
  const [c, setC] = useState<{ label: string; url: string } | null>(null)
  useEffect(() => { let on = true; getCredit().then((x) => on && setC(x)).catch(() => {}); return () => { on = false } }, [])
  if (!c?.url) return null
  return <a className="dev-credit" href={c.url} target="_blank" rel="noopener noreferrer nofollow"><Code2 size={14} aria-hidden="true" /> {c.label}</a>
}
