import '../staff-ui.css'
import { needRoom, refreshNeedRoom } from './needRoom'
import { canQuote } from '../guest/useStaffMode'
import { Fragment, useEffect, useState } from 'react'
import { Moon, Sun, Building2, GanttChart, LayoutDashboard, CalendarDays, ArrowLeft, BarChart3, BedDouble, ConciergeBell, Package, Receipt, Sparkles, Boxes, Ellipsis, FileText, Search, FilePen, MessageCircle, ShieldAlert, ClipboardCheck, ShieldCheck, KeyRound, UserRound, Users, Wrench, X } from 'lucide-react'
import { can, JOB_NAME } from '@atelevi/domain/roles'
import { Brand, go, usePath } from '../ui'
import { useNight, setNight } from './theme'
import { StaffRoles } from './Roles'
import { refreshStaff, signOutStaff, staffSession } from './session'
import { StaffLogin } from './Login'
import { StaffInquiries } from './Inquiries'
import { StaffPeople } from './People'
import { AccountPage, ForcedPassword } from './Account'
import { app, LIVE } from '../state'
import { PricingAdmin } from '../admin/PricingAdmin'
import { RoomsAdmin, ContentAdmin } from '../admin/RoomsContent'
import { PricingHub } from '../admin/PricingHub'
import { ServicesAdmin } from '../admin/ServicesAdmin'
import { PackagesAdmin } from '../admin/PackagesAdmin'
import { HotelsAdmin } from '../admin/HotelsAdmin'
import { HotelSwitcher } from './HotelSwitcher'
import { useHeaderAway } from '../lib/useHeaderAway'
import { ErrorBoundary } from '../lib/ErrorBoundary'
import { StaffReports } from './Reports'
import { StaffExpenses } from './Expenses'
import { StaffHousekeeping } from './Housekeeping'
import { StaffStock } from './Stock'
import { StaffCalendar } from './Calendar'
import { StaffPlanner } from './Planner'
import { StaffDashboard } from './Dashboard'
import { StaffBalances, StaffPayments } from './Payments'
import { StaffLog, StaffMaintenance } from './Site'
import { StaffSecurity } from './Security'
import { StaffRoomCheck } from './RoomCheck'
import { refreshRoomAlerts, roomAlerts } from './roomCheckAlerts'
import { loadAdminData, startSiteSync } from '../lib/siteSync'

/** group: where the item sits in the side menu. */
const ITEMS = [
  { group: 'Work', id: 'inquiries', label: 'Inquiries', icon: MessageCircle, superOnly: false, area: 'inquiries' as const },
  { group: 'Work', id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, superOnly: false, area: 'dashboard' as const },
  { group: 'Work', id: 'calendar', label: 'Calendar', icon: CalendarDays, superOnly: false, area: 'calendar' as const },
  { group: 'Work', id: 'planner', label: 'Planner', icon: GanttChart, superOnly: false, area: 'planner' as const },
  { group: 'Work', id: 'reports', label: 'Reports', icon: FileText, superOnly: false, area: 'reports' as const },
  { group: 'Work', id: 'roomcheck', label: 'Room check', icon: ClipboardCheck, superOnly: false, area: 'roomcheck' as const },
  { group: 'Work', id: 'housekeeping', label: 'Housekeeping', icon: Sparkles, superOnly: false, area: 'housekeeping' as const },
  { group: 'Work', id: 'stock', label: 'Linens and stock', icon: Boxes, superOnly: false, area: 'stock' as const },
  { group: 'Work', id: 'payments', label: 'Cashier', icon: Receipt, superOnly: false, area: 'cashier' as const },
  { group: 'Work', id: 'balances', label: 'Balances', icon: FileText, superOnly: false, area: 'balances' as const },
  { group: 'Work', id: 'expenses', label: 'Expenses', icon: Receipt, superOnly: false, area: 'expenses' as const },
  { group: 'The hotel', id: 'hotels', label: 'Hotels', icon: Building2, superOnly: true, area: null },
  { group: 'The hotel', id: 'rooms', label: 'Rooms', icon: BedDouble, superOnly: true, area: null },
  { group: 'The hotel', id: 'pricing', label: 'Pricing', icon: BarChart3, superOnly: true, area: null },
  { group: 'The hotel', id: 'services', label: 'Services', icon: ConciergeBell, superOnly: true, area: null },
  { group: 'The hotel', id: 'packages', label: 'Packages', icon: Package, superOnly: true, area: null },
  { group: 'The hotel', id: 'content', label: 'Content', icon: FilePen, superOnly: true, area: null },
  { group: 'Team', id: 'people', label: 'People', icon: Users, superOnly: true, area: null },
  { group: 'Team', id: 'roles', label: 'Roles', icon: KeyRound, superOnly: true, area: null },
  { group: 'Team', id: 'security', label: 'Security', icon: ShieldAlert, superOnly: true, area: null },
  { group: 'Team', id: 'log', label: 'Change log', icon: ShieldCheck, superOnly: false, area: 'log' as const },
  { group: 'Team', id: 'system', label: 'Maintenance', icon: Wrench, superOnly: true, area: null },
  { group: 'Me', id: 'account', label: 'My account', icon: UserRound, superOnly: false, area: null },
] as const

/** The whole signed-in area. Anyone not signed in sees the sign-in screen instead. */
export function StaffArea() {
  const ss = staffSession.use(), st = app.use()
  const path = usePath().split('?')[0].replace(/\/+$/, '')
  useHeaderAway('dash-off')
  useEffect(() => { if (ss.phase === 'loading') void refreshStaff() }, [ss.phase])

  const need = needRoom.use(), alerts = roomAlerts.use(), [more, setMore] = useState(false)
  const path0 = usePath(), night = useNight()
  useEffect(() => setMore(false), [path0])
  useEffect(() => { if (!more) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [more])
  const signedIn = ss.phase === 'in'
  const seesInquiries = ss.phase === 'in' && (ss.user.role === 'super' || can(ss.user.grants, 'inquiries'))
  useEffect(() => { if (!signedIn || !seesInquiries) return; void refreshNeedRoom(); const t = setInterval(() => { if (!document.hidden) void refreshNeedRoom() }, 60_000); return () => clearInterval(t) }, [signedIn, seesInquiries])
  const seesRoomCheck = ss.phase === 'in' && (ss.user.role === 'super' || can(ss.user.grants, 'roomcheck'))
  useEffect(() => { if (!signedIn || !seesRoomCheck) return; void refreshRoomAlerts(); const t = setInterval(() => { if (!document.hidden) void refreshRoomAlerts() }, 300_000); return () => clearInterval(t) }, [signedIn, seesRoomCheck])
  const isSuper = ss.phase === 'in' && ss.user.role === 'super'
  const [ready, setReady] = useState(false)
  useEffect(() => { if (isSuper) void loadAdminData().then(() => { startSiteSync(); setReady(true) }) }, [isSuper])

  if (ss.phase === 'loading') return <main className="maint" aria-busy="true"><div className="maint-card"><p>Checking your sign-in…</p></div></main>
  if (ss.phase !== 'in') return <StaffLogin />

  const user = ss.user, quotes = canQuote(user)
  if (user.mustChangePassword) return <ForcedPassword />
  const items = ITEMS.filter((i) => (i.superOnly ? user.role === 'super' : i.area === null || user.role === 'super' || can(user.grants, i.area)) && (LIVE || !['services', 'packages', 'expenses', 'housekeeping', 'roomcheck', 'stock', 'payments', 'balances', 'calendar', 'planner', 'dashboard'].includes(i.id)))
  // on a phone the bottom bar holds the first four pages and a More sheet holds the rest
  const primary = items.length > 5 ? items.slice(0, 4) : items.filter((i) => i.id !== 'account'), rest = items.filter((i) => !primary.includes(i))
  const section = path.split('/')[2] ?? 'inquiries'
  const cur = items.find((i) => i.id === section) ?? items[0]
  const initials = user.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="dashboard">
      <aside className="sidebar" aria-label="Dashboard menu">
        <Brand compact />
        {quotes && <button className="nav-cta" title="Check rooms and make a quote for a guest" onClick={() => go('/')}><Search /><span>Check rooms and quote</span></button>}
        <div className="sidebar-nav">
          {items.map((i, n) => <Fragment key={i.id}>{(n === 0 || items[n - 1].group !== i.group) && i.group !== 'Me' && <p className="nav-group">{i.group}</p>}<button title={i.label} className={cur.id === i.id ? 'active' : ''} onClick={() => go(`/staff/${i.id}`)} aria-current={cur.id === i.id ? 'page' : undefined}><i.icon /><span>{i.label}</span>{i.id === 'inquiries' && need.count > 0 && <b className="nav-badge" title="Inquiries that need a room chosen" aria-label={`${need.count} inquiries need a room chosen`}>{need.count}</b>}{i.id === 'roomcheck' && (alerts?.total ?? 0) > 0 && <b className="nav-badge" title="Rooms where the manual and system records differ" aria-label={`${alerts?.total} rooms do not match the system`}>{alerts?.total}</b>}</button></Fragment>)}
        </div>
        <button title="Sign out" onClick={() => void signOutStaff()}><ArrowLeft /><span>Sign out</span></button>
      </aside>
      <div className="dashboard-main">
        {st.maintenance.on && <div className="maint-banner">Maintenance mode is ON. Guests only see a notice.</div>}
        <header className="dash-header">
          <div><span className="eyebrow">{user.role === 'super' ? 'Owners workspace' : 'Staff workspace'}</span><h1>{cur.label}</h1></div>
          <div className="dash-actions">{user.role === 'super' && <HotelSwitcher />}<button type="button" className="night-toggle" aria-pressed={night} aria-label={night ? 'Switch to day mode' : 'Switch to night mode'} title={night ? 'Day mode' : 'Night mode'} onClick={() => setNight(!night)}>{night ? <Sun size={18} /> : <Moon size={18} />}</button><span className="role-badge">{user.role === 'super' ? 'Owner' : JOB_NAME[user.job ?? 'front']}</span><div className="avatar" title={user.name}>{initials}</div></div>
        </header>
        <div className="dash-content">
          <ErrorBoundary key={cur.id}>
          {cur.id === 'inquiries' && <StaffInquiries />}
          {cur.id === 'people' && <StaffPeople />}
          {user.role === 'super' && !ready && ['rooms', 'pricing', 'services', 'packages', 'content', 'system'].includes(cur.id) && <p className="muted-note" aria-busy="true">Loading what is saved…</p>}
          {user.role === 'super' && cur.id === 'hotels' && <HotelsAdmin />}
          {user.role === 'super' && ready && cur.id === 'rooms' && <RoomsAdmin />}
          {user.role === 'super' && ready && cur.id === 'pricing' && <PricingHub />}
          {user.role === 'super' && ready && cur.id === 'services' && <div className="cards-col content-col"><ServicesAdmin mode="services" /></div>}
          {user.role === 'super' && ready && cur.id === 'packages' && <div className="cards-col content-col"><PackagesAdmin /></div>}
          {user.role === 'super' && ready && cur.id === 'content' && <ContentAdmin />}
          {cur.id === 'reports' && <StaffReports />}
          {cur.id === 'expenses' && <StaffExpenses />}
          {cur.id === 'housekeeping' && <StaffHousekeeping />}
          {cur.id === 'roomcheck' && <StaffRoomCheck />}
          {cur.id === 'stock' && <StaffStock />}
          {cur.id === 'calendar' && <StaffCalendar />}
          {cur.id === 'planner' && <StaffPlanner />}
          {cur.id === 'dashboard' && <StaffDashboard />}
          {cur.id === 'payments' && <StaffPayments />}
          {cur.id === 'balances' && <StaffBalances />}
          {cur.id === 'log' && <StaffLog />}
          {cur.id === 'security' && <StaffSecurity />}
          {user.role === 'super' && cur.id === 'roles' && <StaffRoles />}
          {user.role === 'super' && ready && cur.id === 'system' && <StaffMaintenance />}
          {cur.id === 'account' && <AccountPage />}
          </ErrorBoundary>
        </div>
      </div>
      <nav className="bottom-tabs" aria-label="Dashboard menu (mobile)">
        {primary.map((i) => <button key={i.id} onClick={() => go(`/staff/${i.id}`)} className={cur.id === i.id ? 'active' : ''} aria-current={cur.id === i.id ? 'page' : undefined}><i.icon /><span>{i.label}</span>{i.id === 'inquiries' && need.count > 0 && <b className="nav-badge nav-badge--dot" aria-label={`${need.count} inquiries need a room chosen`}>{need.count}</b>}{i.id === 'roomcheck' && (alerts?.total ?? 0) > 0 && <b className="nav-badge" title="Rooms where the manual and system records differ" aria-label={`${alerts?.total} rooms do not match the system`}>{alerts?.total}</b>}</button>)}
        <button onClick={() => setMore(!more)} className={more || rest.some((i) => i.id === cur.id) ? 'active' : ''} aria-expanded={more} aria-haspopup="dialog"><Ellipsis /><span>More</span></button>
      </nav>
      {more && (
        <div className="more-backdrop" onClick={() => setMore(false)}>
          <div className="more-sheet" role="dialog" aria-modal="true" aria-label="More pages" onClick={(e) => e.stopPropagation()}>
            <div className="more-sheet__head"><strong>{user.name}</strong><button className="icon-button" aria-label="Close menu" onClick={() => setMore(false)}><X /></button></div>
            <div className="more-sheet__grid">
              {quotes && <button className="nav-cta" onClick={() => go('/')}><Search /><span>Check rooms and quote</span></button>}
              {items.map((i) => <button key={i.id} className={cur.id === i.id ? 'active' : ''} onClick={() => go(`/staff/${i.id}`)}><i.icon /><span>{i.label}</span></button>)}
              <button onClick={() => void signOutStaff()}><ArrowLeft /><span>Sign out</span></button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
