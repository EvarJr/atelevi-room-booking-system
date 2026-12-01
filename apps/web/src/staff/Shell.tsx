import { useEffect } from 'react'
import { ArrowLeft, Eye, MessageCircle, UserRound, Users } from 'lucide-react'
import { Brand, go, usePath } from '../ui'
import { refreshStaff, signOutStaff, staffSession } from './session'
import { StaffLogin } from './Login'
import { StaffInquiries } from './Inquiries'
import { StaffPeople } from './People'
import { AccountPage, ForcedPassword } from './Account'
import { app } from '../state'

const ITEMS = [
  { id: 'inquiries', label: 'Inquiries', icon: MessageCircle, superOnly: false },
  { id: 'people', label: 'People', icon: Users, superOnly: true },
  { id: 'account', label: 'My account', icon: UserRound, superOnly: false },
] as const

/** The whole signed-in area. Anyone not signed in sees the sign-in screen instead. */
export function StaffArea() {
  const ss = staffSession.use(), st = app.use()
  const path = usePath().split('?')[0].replace(/\/+$/, '')
  useEffect(() => { if (ss.phase === 'loading') void refreshStaff() }, [ss.phase])

  if (ss.phase === 'loading') return <main className="maint" aria-busy="true"><div className="maint-card"><p>Checking your sign-in…</p></div></main>
  if (ss.phase !== 'in') return <StaffLogin />

  const user = ss.user
  if (user.mustChangePassword) return <ForcedPassword />
  const items = ITEMS.filter((i) => !i.superOnly || user.role === 'super')
  const section = path.split('/')[2] ?? 'inquiries'
  const cur = items.find((i) => i.id === section) ?? items[0]
  const initials = user.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="dashboard">
      <aside className="sidebar" aria-label="Dashboard menu">
        <Brand compact />
        <div className="sidebar-nav">
          {items.map((i) => <button key={i.id} className={cur.id === i.id ? 'active' : ''} onClick={() => go(`/staff/${i.id}`)} aria-current={cur.id === i.id ? 'page' : undefined}><i.icon /><span>{i.label}</span></button>)}
        </div>
        <button onClick={() => go('/')}><Eye /><span>Preview as guest</span></button>
        <button onClick={() => void signOutStaff()}><ArrowLeft /><span>Sign out</span></button>
      </aside>
      <div className="dashboard-main">
        {st.maintenance.on && <div className="maint-banner">Maintenance mode is ON. Guests only see a notice.</div>}
        <header className="dash-header">
          <div><span className="eyebrow">{user.role === 'super' ? 'Owners workspace' : 'Staff workspace'}</span><h1>{cur.label}</h1></div>
          <div className="dash-actions"><span className="role-badge">{user.role === 'super' ? 'Super admin' : 'Admin'}</span><div className="avatar" title={user.name}>{initials}</div></div>
        </header>
        <div className="dash-content">
          {cur.id === 'inquiries' && <StaffInquiries />}
          {cur.id === 'people' && <StaffPeople />}
          {cur.id === 'account' && <AccountPage />}
        </div>
      </div>
      <nav className="bottom-tabs" aria-label="Dashboard menu (mobile)">
        {items.map((i) => <button key={i.id} onClick={() => go(`/staff/${i.id}`)} className={cur.id === i.id ? 'active' : ''}><i.icon /><span>{i.label}</span></button>)}
        <button onClick={() => void signOutStaff()}><ArrowLeft /><span>Sign out</span></button>
      </nav>
    </div>
  )
}
