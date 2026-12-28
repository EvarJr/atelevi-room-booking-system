import '../staff-ui.css'
import { useState } from 'react'
import { ArrowLeft, BarChart3, Bed, BedDouble, Bell, CalendarDays, Eye, FileText, LayoutDashboard, LockKeyhole, MessageCircle, Search, Settings, ShieldCheck, ShieldAlert, Users, UserCog, Wrench, FilePen, UserRound } from 'lucide-react'
import { app, markRead, overlapsOf, signIn, signOut } from '../state'
import { Brand, Button, go, usePath } from '../ui'
import { timeAgo } from '@atelevi/domain/dates'
import { Overview, Reports } from './Overview'
import { Inquiries, CalendarView } from './Inquiries'
import { PricingAdmin } from './PricingAdmin'
import { RoomsAdmin, ContentAdmin } from './RoomsContent'
import { AdminsPage, AuditPage, SecurityPage, SystemPage, AccountPage, NotificationsPage } from './People'
import { NoAccess } from './kit'

type Item = { id: string; label: string; icon: typeof Bed; superOnly?: boolean }
const ITEMS: Item[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inquiries', label: 'Inquiries', icon: MessageCircle },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'rooms', label: 'Rooms', icon: BedDouble, superOnly: true },
  { id: 'pricing', label: 'Pricing', icon: BarChart3, superOnly: true },
  { id: 'content', label: 'Content', icon: FilePen, superOnly: true },
  { id: 'reports', label: 'Reports', icon: FileText, superOnly: true },
  { id: 'admins', label: 'Admins', icon: Users, superOnly: true },
  { id: 'audit', label: 'Audit logs', icon: ShieldCheck, superOnly: true },
  { id: 'security', label: 'Security', icon: ShieldAlert, superOnly: true },
  { id: 'system', label: 'System', icon: Settings, superOnly: true },
  { id: 'account', label: 'My account', icon: UserRound },
]

export function useNotes() {
  const st = app.use()
  const now = Date.now()
  const notes: { id: string; tone: 'danger' | 'warning' | 'info'; title: string; text: string; at: number; to: string }[] = []
  for (const q of st.inquiries) {
    if (q.status === 'New') notes.push({ id: 'new-' + q.code, tone: 'info', title: `New inquiry ${q.code}`, text: 'A guest is waiting for a reply.', at: q.createdAt, to: 'inquiries' })
    if (q.status === 'New' && now - q.createdAt > 2 * 3600e3) notes.push({ id: 'wait-' + q.code, tone: 'warning', title: `${q.code} waiting over 2 hours`, text: 'Guests may need a reply soon.', at: q.createdAt + 2 * 3600e3, to: 'inquiries' })
    if (q.status !== 'Booked' && q.status !== 'Lost' && overlapsOf(st, q).length) notes.push({ id: 'ov-' + q.code, tone: 'danger', title: `Overlap: ${q.code}`, text: `Shares rooms and dates with ${overlapsOf(st, q).map((o) => o.code).join(', ')}.`, at: q.createdAt, to: 'inquiries' })
  }
  if (now - st.lastSync > 30 * 60000) notes.push({ id: 'sync', tone: 'warning', title: 'Sheet sync is late', text: 'The last sync was more than 30 minutes ago.', at: st.lastSync, to: 'system' })
  if (st.maintenance.on) notes.push({ id: 'maint', tone: 'warning', title: 'Maintenance mode is on', text: 'Guests only see the notice.', at: now, to: 'system' })
  notes.sort((a, b) => b.at - a.at)
  return { notes, unread: notes.filter((n) => !st.readNotes.includes(n.id)).length }
}

export function LoginPage() {
  const st = app.use()
  const [user, setUser] = useState(''), [pass, setPass] = useState(''), [err, setErr] = useState(''), [tries, setTries] = useState(0), [show, setShow] = useState(false)
  const submit = () => {
    if (tries >= 4) { setErr('Too many tries. Please wait 30 seconds, then try again.'); return }
    const a = st.admins.find((x) => x.username === user.trim().toLowerCase() && x.active)
    if (!a || pass !== 'demo') { setTries(tries + 1); setErr('That username or password is not right. Check both and try again.'); return }
    signIn(a.role, a.username); go(a.role === 'super' ? '/super' : '/admin')
  }
  const quick = (role: 'admin' | 'super') => { signIn(role, role === 'super' ? 'mara' : 'joy'); go(role === 'super' ? '/super' : '/admin') }
  return (
    <main className="login">
      <div className="login-card">
        <Brand name={st.hotel.name} onClick={() => go('/')} />
        <h1>Staff sign in</h1>
        <p>Use your username and password. Super admins add and remove staff accounts.</p>
        <label className="input-label">Username<input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" /></label>
        <label className="input-label">Password<span className="promo-row"><input type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" onKeyDown={(e) => e.key === 'Enter' && submit()} /><Button variant="ghost" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Button></span></label>
        {err && <p className="field-error" role="alert">{err}</p>}
        <Button onClick={submit}><LockKeyhole size={17} /> Sign in</Button>
        <small className="login-note">Forgot your password? Ask a super admin to reset it.</small>
        <div className="demo-box"><strong>Demo shortcuts</strong><span>Any real account works with password “demo” (mara, paolo, joy, ben).</span><div><Button variant="secondary" onClick={() => quick('super')}>Open as Super admin</Button><Button variant="secondary" onClick={() => quick('admin')}>Open as Admin</Button></div></div>
        <button className="text-button" onClick={() => go('/')}>Back to guest site</button>
      </div>
    </main>
  )
}

export function Dashboard({ section }: { section: string }) {
  const st = app.use()
  const path = usePath()
  const { unread } = useNotes()
  const s = st.session!
  const items = ITEMS.filter((i) => !i.superOnly || s.role === 'super')
  const cur = ITEMS.find((i) => i.id === section) ?? ITEMS[0]
  const base = s.role === 'super' ? '/super' : '/admin'
  const nav = (id: string) => go(`${base}/${id}`)
  const blocked = cur.superOnly && s.role !== 'super'
  const initials = s.name.split(' ').map((p) => p[0]).join('').slice(0, 2)
  void path
  return (
    <div className="dashboard">
      <aside className="sidebar" aria-label="Dashboard menu">
        <Brand compact />
        <div className="sidebar-nav">
          {items.map((i) => <button key={i.id} className={cur.id === i.id ? 'active' : ''} onClick={() => nav(i.id)} aria-current={cur.id === i.id ? 'page' : undefined}><i.icon /><span>{i.label}</span></button>)}
        </div>
        <button onClick={() => go('/')}><Eye /><span>Preview as guest</span></button>
        <button onClick={() => { signOut(); go('/login') }}><ArrowLeft /><span>Sign out</span></button>
      </aside>
      <div className="dashboard-main">
        {st.maintenance.on && <div className="maint-banner"><Wrench size={16} /> Maintenance mode is ON. Guests only see a notice. <button onClick={() => go('/')}>Preview as guest</button></div>}
        <header className="dash-header">
          <div><span className="eyebrow">{s.role === 'super' ? 'Owners workspace' : 'Staff workspace'}</span><h1>{cur.label}</h1></div>
          <div className="dash-actions">
            <label><Search /><input placeholder="Find a reference, e.g. BQ-4F7K" aria-label="Search by reference code" onKeyDown={(e) => { if (e.key === 'Enter') { go(`${base}/inquiries?q=${encodeURIComponent((e.target as HTMLInputElement).value)}`) } }} /></label>
            <button className="icon-button notification" aria-label={`Notifications, ${unread} unread`} onClick={() => nav('notifications')}><Bell />{unread > 0 && <b>{unread}</b>}</button>
            <span className="role-badge">{s.role === 'super' ? 'Super admin' : 'Admin'}</span>
            <div className="avatar" title={s.name}>{initials}</div>
          </div>
        </header>
        <div className="dash-content">
          {blocked ? <NoAccess /> : <>
            {cur.id === 'overview' && <Overview />}
            {cur.id === 'inquiries' && <Inquiries />}
            {cur.id === 'calendar' && <CalendarView />}
            {cur.id === 'notifications' && <NotificationsPage />}
            {cur.id === 'rooms' && <RoomsAdmin />}
            {cur.id === 'pricing' && <PricingAdmin />}
            {cur.id === 'content' && <ContentAdmin />}
            {cur.id === 'reports' && <Reports />}
            {cur.id === 'admins' && <AdminsPage />}
            {cur.id === 'audit' && <AuditPage />}
            {cur.id === 'security' && <SecurityPage />}
            {cur.id === 'system' && <SystemPage />}
            {cur.id === 'account' && <AccountPage />}
          </>}
        </div>
      </div>
      <nav className="bottom-tabs" aria-label="Dashboard menu (mobile)">
        {items.slice(0, 4).map((i) => <button key={i.id} onClick={() => nav(i.id)} className={cur.id === i.id ? 'active' : ''}><i.icon /><span>{i.label}</span></button>)}
        <button onClick={() => nav('account')} className={cur.id === 'account' ? 'active' : ''}><UserCog /><span>More</span></button>
      </nav>
    </div>
  )
}
export { timeAgo, markRead }
