import { trackPath, trackPicks, trackSearch } from './lib/activity'
import { PackagePage } from './guest/PackagePage'
import { applyNight } from './staff/theme'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { app, LIVE, patchSearch, search, signIn } from './state'
import { liveStatus, loadLive } from './live'
import { messengerLink } from './guest/message'
import { Button } from './ui'
import { centerInView, scrollToResults } from './guest/SearchPanel'
import { ErrorBoundary } from './lib/ErrorBoundary'
import { PageProblem } from './guest/PageProblem'
import { LoadingOverlay, Toaster, go, usePath } from './ui'
import { GuestShell } from './guest/Shell'
import { HomePage } from './guest/Home'
import { ResultsPage } from './guest/Results'
import { RoomsPage } from './guest/Rooms'
import { ReviewPage } from './guest/Review'
import { SentPage } from './guest/Sent'
import { PackagesPage, ServicesPage, ServicesRedirect } from './guest/Offers'
import { RequestPage } from './guest/Request'
import { ExplorePage, MaintenancePage, NotFound } from './guest/Pages'
import { PrivacyPage, TermsPage } from './guest/Legal'
// staff screens are loaded only when someone opens them, so guests download far less
const Dashboard = lazy(() => import('./admin/Shell').then((m) => ({ default: m.Dashboard })))
const LoginPage = lazy(() => import('./admin/Shell').then((m) => ({ default: m.LoginPage })))
const StaffArea = lazy(() => import('./staff/Shell').then((m) => ({ default: m.StaffArea })))
import { setActive, t, useLang } from './i18n'

// Prototype only: quick way to open the staff sides during a demo. Remove before launch.
const DEMO_SWITCHER = !LIVE

export default function App() {
  const st = app.use()
  const raw = usePath()
  const path = raw.split('?')[0].replace(/\/+$/, '') || '/'
  const staff = path.startsWith('/admin') || path.startsWith('/super')
  const session = st.session
  const live = liveStatus.use()
  const lang = useLang()
  // staff screens are always English; the guest site follows the guest's choice (Tagalog first)
  const guestSide = !(staff || path === '/login' || path.startsWith('/staff'))
  setActive(guestSide ? lang : 'en')
  // the staff screens use a larger, steadier type size than the guest site
  useEffect(() => { document.documentElement.classList.toggle('staff-ui', !guestSide); applyNight(!guestSide) }, [guestSide])

  useEffect(() => { void loadLive() }, [])
  // the room pages are for a stay: leaving a services-only request for them starts a normal booking
  useEffect(() => { if (['/rooms', '/results', '/review'].includes(path) && search.get().noRoom) patchSearch({ noRoom: false, bundleId: '', extras: [] }) }, [path])

  // a package belongs to its own page: leaving it (the back link, the menu, the staff screens) drops the package and the rooms picked for it.
  // Going on to the review, the rooms list (to change guests per room) or a services request keeps it. Staff use the same pages, so this holds there too.
  const before = useRef(path)
  useEffect(() => {
    const was = before.current; before.current = path
    if (was === '/package' && !['/package', '/review', '/results', '/request'].includes(path) && search.get().bundleId) patchSearch({ bundleId: '', bundleChoices: {}, selected: [], split: {} })
  }, [path])

  // the browser tab says where you are, never a template name
  useEffect(() => {
    const page = path === '/rooms' ? t('Rooms') : path === '/results' ? t('Available rooms') : path === '/explore' ? t('Explore the hotel') : path === '/request' ? t('Request services') : path === '/transfers' ? t('Transfers') : path === '/activities' ? t('Activities') : path === '/packages' ? t('Tour Packages') : path === '/review' ? t('Review your inquiry') : path === '/login' || path.startsWith('/staff') || staff ? 'Staff' : ''
    document.title = page ? `${page} · ${st.hotel.name}` : `${st.hotel.name} · Boracay`
  }, [path, staff, st.hotel.name, lang])

  // what guests do is counted anonymously (pages reached, dates searched, rooms chosen); never on staff screens
  const sr = search.use()
  useEffect(() => { if (guestSide) trackPath(path) }, [path, guestSide])
  useEffect(() => { if (guestSide && path === '/results') trackSearch(sr) }, [guestSide, path, sr.checkIn, sr.checkOut, sr.adults, sr.kids.length, sr.rooms])
  useEffect(() => { if (guestSide) trackPicks(sr.selected) }, [guestSide, sr.selected])

  // every move to another page starts at the top, except the results: those open right at the rooms to choose from
  useEffect(() => {
    if (path === '/results') { const id = window.setTimeout(scrollToResults, 40); return () => window.clearTimeout(id) }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
  }, [path])

  // whenever a guest taps into a text box, bring it to the middle of the screen (the phone keyboard needs a moment to open)
  useEffect(() => {
    let t = 0
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null
      if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.classList.contains('hp')) return
      window.clearTimeout(t)
      t = window.setTimeout(() => centerInView(el.closest('label') ?? el), 280)
    }
    document.addEventListener('focusin', onFocus)
    return () => { document.removeEventListener('focusin', onFocus); window.clearTimeout(t) }
  }, [])

  useEffect(() => {
    if (staff && !session) go('/login')
    else if (staff && session && path.startsWith('/super') && session.role !== 'super') go('/admin')
  }, [staff, session, path])

  let view
  if (LIVE && live.phase === 'loading') {
    view = <main className="maint" aria-busy="true"><div className="maint-card"><img className="boot-logo" src={st.hotel.logo || '/assets/atelevi-logo-144.webp'} alt="" width={72} height={72} /><h1>{st.hotel.name}</h1><p>{t('Loading rooms and prices…')}</p></div></main>
  } else if (LIVE && live.phase === 'error') {
    view = <main className="maint"><div className="maint-card"><h1>{st.hotel.name}</h1><h2>{t('We could not load our rooms')}</h2><p>{t('Please check your connection and try again, or message us on Messenger.')}</p><Button onClick={() => void loadLive()}>{t('Try again')}</Button><a className="button button--secondary" href={messengerLink(st.hotel.messengerPage)} target="_blank" rel="noreferrer">{t('Message us on Messenger')}</a></div></main>
  } else if (LIVE && (path === '/login' || path === '/staff' || path.startsWith('/staff/'))) {
    view = <StaffArea />
  } else if (LIVE && staff) {
    view = <GuestShell showOffer={false}><NotFound /></GuestShell>
  } else if (staff) {
    if (!session) view = null
    else view = <Dashboard section={path.split('/')[2] ?? 'overview'} />
  } else if (path === '/login') {
    view = <LoginPage />
  } else if (st.maintenance.on && !session) {
    view = <MaintenancePage />
  } else {
    const page =
      path === '/' ? <HomePage /> :
      path === '/rooms' ? <RoomsPage /> :
      path === '/results' ? <ResultsPage /> :
      path === '/review' ? <ReviewPage /> :
      path === '/sent' ? <SentPage /> :
      path === '/explore' ? <ExplorePage /> :
      path === '/request' ? <RequestPage /> :
      path === '/transfers' ? <ServicesPage group="transfer" /> :
      path === '/activities' ? <ServicesPage group="activity" /> :
      path === '/services' ? <ServicesRedirect /> :
      path === '/packages' ? <PackagesPage /> :
      path === '/package' ? <PackagePage /> :
      path === '/privacy' ? <PrivacyPage /> : path === '/terms' ? <TermsPage /> : <NotFound />
    view = <GuestShell showOffer={path === '/'}><div key={path} className="page-enter"><ErrorBoundary key={path} fallback={(_, retry) => <PageProblem retry={retry} />}>{page}</ErrorBoundary></div></GuestShell>
  }
  return (
    <div className="app-shell" key={guestSide ? lang : 'staff'}>
      <Suspense fallback={<main className="maint" aria-busy="true"><div className="maint-card"><p>Loading…</p></div></main>}>{view}</Suspense>
      {DEMO_SWITCHER && path === '/' && !st.maintenance.on && (
        <div className="surface-switcher" role="group" aria-label="Demo shortcuts">
          <button onClick={() => { signIn('admin', 'joy'); go('/admin') }}>Admin</button>
          <button onClick={() => { signIn('super', 'mara'); go('/super') }}>Super admin</button>
        </div>
      )}
      <Toaster />
      <LoadingOverlay />
    </div>
  )
}
