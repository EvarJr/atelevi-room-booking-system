import { useEffect } from 'react'
import { app, signIn } from './state'
import { Toaster, go, usePath } from './ui'
import { GuestShell } from './guest/Shell'
import { HomePage } from './guest/Home'
import { ResultsPage } from './guest/Results'
import { ReviewPage } from './guest/Review'
import { SentPage } from './guest/Sent'
import { ExplorePage, MaintenancePage, NotFound, PrivacyPage } from './guest/Pages'
import { Dashboard, LoginPage } from './admin/Shell'

// Prototype only: quick way to open the staff sides during a demo. Remove before launch.
const DEMO_SWITCHER = true

export default function App() {
  const st = app.use()
  const raw = usePath()
  const path = raw.split('?')[0].replace(/\/+$/, '') || '/'
  const staff = path.startsWith('/admin') || path.startsWith('/super')
  const session = st.session

  useEffect(() => {
    if (staff && !session) go('/login')
    else if (staff && session && path.startsWith('/super') && session.role !== 'super') go('/admin')
  }, [staff, session, path])

  let view
  if (staff) {
    if (!session) view = null
    else view = <Dashboard section={path.split('/')[2] ?? 'overview'} />
  } else if (path === '/login') {
    view = <LoginPage />
  } else if (st.maintenance.on && !session) {
    view = <MaintenancePage />
  } else {
    const page =
      path === '/' ? <HomePage /> :
      path === '/results' ? <ResultsPage /> :
      path === '/review' ? <ReviewPage /> :
      path === '/sent' ? <SentPage /> :
      path === '/explore' ? <ExplorePage /> :
      path === '/privacy' ? <PrivacyPage /> : <NotFound />
    view = <GuestShell showOffer={path === '/'}>{page}</GuestShell>
  }
  return (
    <div className="app-shell">
      {view}
      {DEMO_SWITCHER && path === '/' && !st.maintenance.on && (
        <div className="surface-switcher" role="group" aria-label="Demo shortcuts">
          <button onClick={() => { signIn('admin', 'joy'); go('/admin') }}>Admin</button>
          <button onClick={() => { signIn('super', 'mara'); go('/super') }}>Super admin</button>
        </div>
      )}
      <Toaster />
    </div>
  )
}
