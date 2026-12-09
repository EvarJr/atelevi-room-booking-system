import { needRoom, refreshNeedRoom } from './needRoom'
import { useEffect, useState } from 'react'
import { ArrowLeft, BarChart3, BedDouble, FileText, Eye, FilePen, MessageCircle, ShieldCheck, UserRound, Users, Wrench } from 'lucide-react'
import { Brand, go, usePath } from '../ui'
import { refreshStaff, signOutStaff, staffSession } from './session'
import { StaffLogin } from './Login'
import { StaffInquiries } from './Inquiries'
import { StaffPeople } from './People'
import { AccountPage, ForcedPassword } from './Account'
import { app } from '../state'
import { PricingAdmin } from '../admin/PricingAdmin'
import { RoomsAdmin, ContentAdmin } from '../admin/RoomsContent'
import { StaffReports } from './Reports'
import { StaffLog, StaffMaintenance } from './Site'
import { loadAdminData, startSiteSync } from '../lib/siteSync'

const ITEMS = [
  { id: 'inquiries', label: 'Inquiries', icon: MessageCircle, superOnly: false },
  { id: 'reports', label: 'Reports', icon: FileText, superOnly: true },
  { id: 'rooms', label: 'Rooms', icon: BedDouble, superOnly: true },
  { id: 'pricing', label: 'Pricing', icon: BarChart3, superOnly: true },
  { id: 'content', label: 'Content', icon: FilePen, superOnly: true },
  { id: 'people', label: 'People', icon: Users, superOnly: true },
  { id: 'log', label: 'Change log', icon: ShieldCheck, superOnly: true },
  { id: 'system', label: 'Maintenance', icon: Wrench, superOnly: true },
  { id: 'account', label: 'My account', icon: UserRound, superOnly: false },
] as const

/** The whole signed-in area. Anyone not signed in sees the sign-in screen instead. */
export function StaffArea() {
  const ss = staffSession.use(), st = app.use()
  const path = usePath().split('?')[0].replace(/\/+$/, '')
  useEffect(() => { if (ss.phase === 'loading') void refreshStaff() }, [ss.phase])

  const need = needRoom.use()
  const signedIn = ss.phase === 'in'
  useEffect(() => { if (!signedIn) return; void refreshNeedRoom(); const t = setInterval(() => { if (!document.hidden) void refreshNeedRoom() }, 60_000); return () => clearInterval(t) }, [signedIn])
  const isSuper = ss.phase === 'in' && ss.user.role === 'super'
  const [ready, setReady] = useState(false)
  useEffect(() => { if (isSuper) void loadAdminData().then(() => { startSiteSync(); setReady(true) }) }, [isSuper])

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
          {items.map((i) => <button key={i.id} className={cur.id === i.id ? 'active' : ''} onClick={() => go(`/staff/${i.id}`)} aria-current={cur.id === i.id ? 'page' : undefined}><i.icon /><span>{i.label}</span>{i.id === 'inquiries' && need.count > 0 && <b className="nav-badge" title="Inquiries that need a room chosen" aria-label={`${need.count} inquiries need a room chosen`}>{need.count}</b>}</button>)}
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
          {user.role === 'super' && !ready && ['rooms', 'pricing', 'content', 'system'].includes(cur.id) && <p className="muted-note" aria-busy="true">Loading what is saved…</p>}
          {user.role === 'super' && ready && cur.id === 'rooms' && <RoomsAdmin />}
          {user.role === 'super' && ready && cur.id === 'pricing' && <PricingAdmin />}
          {user.role === 'super' && ready && cur.id === 'content' && <ContentAdmin />}
          {user.role === 'super' && cur.id === 'reports' && <StaffReports />}
          {user.role === 'super' && cur.id === 'log' && <StaffLog />}
          {user.role === 'super' && ready && cur.id === 'system' && <StaffMaintenance />}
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
