import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Download, Eye, KeyRound, MessageCircle, Plus, RefreshCw, ShieldCheck, Wrench } from 'lucide-react'
import { ApiError, staffApi, type BackupStatus, type CalendarStatus } from '../lib/staffApi'
import { addAdmin, app, markRead, resetDemo, setMaintenance, syncNow, toggleAdmin, signOut } from '../state'
import { timeAgo } from '@atelevi/domain/dates'
import { Button, Modal, Notice, Switch, go, statusClass, toast } from '../ui'
import { Card, Confirm, Field, csvCell, download } from './kit'
import { useNotes } from './Shell'

export function AdminsPage() {
  const st = app.use()
  const [add, setAdd] = useState(false)
  const [form, setForm] = useState({ name: '', username: '', role: 'admin' as 'admin' | 'super' })
  const [off, setOff] = useState<string | null>(null)
  const supers = st.admins.filter((a) => a.role === 'super' && a.active).length
  const taken = st.admins.some((a) => a.username === form.username.trim().toLowerCase())
  const pw = useMemo(() => Math.random().toString(36).slice(2, 6) + '-' + Math.random().toString(36).slice(2, 6) + '9', [add])
  return (
    <>
      <Card title="Admins and super admins" sub={`${supers} active super admin${supers === 1 ? '' : 's'}. Only super admins add or remove accounts. There must always be at least one.`} action={<Button onClick={() => setAdd(true)}><Plus size={16} /> Add admin</Button>} className="table-card">
        <div className="grid-table admins-table"><div className="gt-head"><span>Name</span><span>Username</span><span>Role</span><span>Status</span><span>Last sign in</span><span /></div>
          {st.admins.map((a) => (
            <div className="gt-row" key={a.id}>
              <span><strong>{a.name}</strong></span><span>{a.username}</span><span className={`status ${a.role === 'super' ? 'status--replied' : 'status--new'}`}>{a.role === 'super' ? 'Super admin' : 'Admin'}</span>
              <span className={`status ${a.active ? 'status--booked' : 'status--lost'}`}>{a.active ? 'Active' : 'Disabled'}</span>
              <span>{a.lastSignIn ? timeAgo(a.lastSignIn) : 'Never'}</span>
              <span className="row-btns"><Button variant="ghost" onClick={() => toast(`Reset link created for ${a.username}`)}><KeyRound size={15} /> Reset</Button><Button variant="ghost" disabled={a.role === 'super' && a.active && supers <= 1} title={a.role === 'super' && a.active && supers <= 1 ? 'Keep at least one super admin' : undefined} onClick={() => (a.active ? setOff(a.id) : toggleAdmin(a.id))}>{a.active ? 'Disable' : 'Enable'}</Button></span>
            </div>
          ))}
        </div>
      </Card>
      {add && (
        <Modal title="Add an admin" onClose={() => setAdd(false)}>
          <Field label="Full name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Username" hint="Letters and numbers, no spaces"><input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.replace(/[^a-zA-Z0-9._-]/g, '') })} /></Field>
          {taken && <p className="field-error" role="alert">That username is already used.</p>}
          <Field label="Role"><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'admin' | 'super' })}><option value="admin">Admin: inquiries and calendar</option><option value="super">Super admin: everything</option></select></Field>
          <Field label="Temporary password" hint="Share it privately. They change it at first sign in."><input readOnly value={pw} /></Field>
          <div className="modal__foot"><Button variant="ghost" onClick={() => setAdd(false)}>Cancel</Button><Button disabled={!form.name.trim() || form.username.length < 3 || taken} onClick={() => { addAdmin(form.name.trim(), form.username, form.role); setAdd(false); setForm({ name: '', username: '', role: 'admin' }); toast('Admin added and logged') }}>Add admin</Button></div>
        </Modal>
      )}
      {off && <Confirm title="Disable this account?" danger confirmLabel="Disable" onClose={() => setOff(null)} onConfirm={() => toggleAdmin(off)}><p>They are signed out and cannot sign in until you enable the account again. Their history stays in the logs.</p></Confirm>}
    </>
  )
}

export function AuditPage() {
  const st = app.use()
  const [actor, setActor] = useState(''), [action, setAction] = useState('')
  const actions = [...new Set(st.audit.map((a) => a.action))]
  const rows = st.audit.filter((a) => (!actor || a.actor.includes(actor.toLowerCase())) && (!action || a.action === action))
  const [open, setOpen] = useState<number | null>(null)
  const sel = st.audit.find((a) => a.id === open)
  const exportCsv = () => download('audit-log.csv', ['Time,Actor,Role,Action,Target,Before,After', ...rows.map((a) => [new Date(a.at).toISOString(), a.actor, a.role, a.action, a.target, a.before, a.after].map(csvCell).join(','))].join('\n'))
  return (
    <>
      <div className="toolbar"><div className="filters-inline"><label className="search-mini"><input placeholder="Filter by person" aria-label="Filter by person" value={actor} onChange={(e) => setActor(e.target.value)} /></label><select aria-label="Filter by action" value={action} onChange={(e) => setAction(e.target.value)}><option value="">All actions</option>{actions.map((a) => <option key={a}>{a}</option>)}</select></div><div><Button variant="secondary" onClick={exportCsv}><Download size={16} /> Export CSV</Button></div></div>
      <Card className="table-card" title="Audit log" sub="Logs cannot be edited or deleted.">
        <div className="grid-table audit-table"><div className="gt-head"><span>Time</span><span>Who</span><span>Action</span><span>Target</span><span>Change</span></div>
          {rows.map((a) => <button className="gt-row gt-click" key={a.id} onClick={() => setOpen(a.id)}><span title={new Date(a.at).toLocaleString()}>{timeAgo(a.at)}</span><span>{a.actor} <small>{a.role}</small></span><span><b>{a.action}</b></span><span>{a.target}</span><span>{a.before || a.after ? `${a.before ?? ''} → ${a.after ?? ''}` : ''}</span></button>)}
          {rows.length === 0 && <div className="empty-row">Nothing matches these filters.</div>}
        </div>
      </Card>
      {sel && <Modal title={sel.action} onClose={() => setOpen(null)}><dl className="dl"><dt>When</dt><dd>{new Date(sel.at).toLocaleString()}</dd><dt>Who</dt><dd>{sel.actor} ({sel.role})</dd><dt>Target</dt><dd>{sel.target}</dd>{sel.before !== undefined && <><dt>Before</dt><dd>{sel.before}</dd></>}{sel.after !== undefined && <><dt>After</dt><dd>{sel.after}</dd></>}</dl></Modal>}
    </>
  )
}

export function SecurityPage() {
  const st = app.use()
  const failed = st.audit.filter((a) => a.action === 'Failed sign in').length
  const checks: [string, boolean, string][] = [
    ['Super admins', st.admins.filter((a) => a.role === 'super' && a.active).length >= 2, 'Two active super admins, so one can always help the other.'],
    ['Disabled accounts cannot sign in', true, 'Disabled staff are blocked straight away.'],
    ['Every change is logged', true, 'Status, price, room, content and account changes are written to the audit log.'],
    ['Guests never see names', true, 'The guest page only sees availability, never who booked.'],
    ['Prices are re-checked when a guest sends', true, 'The server uses the live price version, not the page’s number.'],
    ['Two-step sign-in', false, 'Planned for the real build.'],
  ]
  return (
    <>
      <div className="stats-grid">{[['Failed sign-ins', String(failed), 'In the log'], ['Active admins', String(st.admins.filter((a) => a.active).length), 'Accounts'], ['Locked accounts', '0', 'Now'], ['Session timeout', '30 min', 'No activity']].map(([l, v, d]) => <article className="stat-card" key={l}><span>{l}</span><strong>{v}</strong><small>{d}</small></article>)}</div>
      <Card title="Security health" sub="What this prototype shows. The real build enforces these on the server.">
        <ul className="checklist">{checks.map(([t, ok, d]) => <li key={t} className={ok ? 'ok' : 'todo'}><ShieldCheck size={18} /><div><strong>{t}</strong><span>{d}</span></div></li>)}</ul>
      </Card>
    </>
  )
}

export function SystemPage() {
  const st = app.use()
  const [msg, setMsg] = useState(st.maintenance.message)
  const [eta, setEta] = useState(st.maintenance.eta)
  const [reset, setReset] = useState(false)
  const [alerts, setAlerts] = useState({ wait: true, overlap: true, sync: true, fails: true, digest: true })
  const exportAll = () => download('booking-data.json', JSON.stringify({ rooms: st.rooms, prices: st.published, inquiries: st.inquiries, audit: st.audit }, null, 2), 'application/json')
  return (
    <div className="cards-col">
      <Card title="Maintenance mode" sub="Guests only see a notice. Staff can still sign in and preview the guest site.">
        <Switch checked={st.maintenance.on} onChange={(v) => { setMaintenance(v, msg); if (eta !== st.maintenance.eta) app.set((s) => ({ ...s, maintenance: { ...s.maintenance, eta } })) }} label={st.maintenance.on ? 'Maintenance is ON' : 'Maintenance is off'} />
        <Field label="Message guests see"><textarea value={msg} onChange={(e) => setMsg(e.target.value)} onBlur={() => app.set((s) => ({ ...s, maintenance: { ...s.maintenance, message: msg } }))} /></Field>
        <Field label="Expected back (optional)"><input value={eta} onChange={(e) => setEta(e.target.value)} onBlur={() => app.set((s) => ({ ...s, maintenance: { ...s.maintenance, eta } }))} placeholder="e.g. Tomorrow 9 AM" /></Field>
        <Button variant="secondary" onClick={() => { app.set((s) => ({ ...s, maintenance: { ...s.maintenance, message: msg, eta } })); go('/') }}><Eye size={16} /> Preview as guest</Button>
      </Card>
      <Card title="Staff sheet sync" sub="How the booking page learns what is booked" action={<Button variant="secondary" onClick={() => { syncNow(); toast('Synced just now') }}><RefreshCw size={15} /> Sync now</Button>}>
        <p className="muted-note">Last synced {timeAgo(st.lastSync)}. A small script reads the colours in your private staff sheet every few minutes.</p>
        <div className="legend cal-legend"><span><i className="cal-booked" /> Orange or yellow: booked</span><span><i className="cal-positive" /> Cyan: positive inquiry, still open</span><span><i /> White: free</span></div>
        <p className="muted-note">The check-out day is not coloured, so it stays free for the next guest. Prototype: the sheet is simulated.</p>
      </Card>
      <Card title="Alerts" sub="Choose what reaches you. Prototype: not saved.">
        <div className="switch-col">
          <Switch checked={alerts.wait} onChange={(v) => setAlerts({ ...alerts, wait: v })} label="New inquiry waiting over 2 hours" />
          <Switch checked={alerts.overlap} onChange={(v) => setAlerts({ ...alerts, overlap: v })} label="Two inquiries overlap on the same room" />
          <Switch checked={alerts.sync} onChange={(v) => setAlerts({ ...alerts, sync: v })} label="Sheet sync failed or late" />
          <Switch checked={alerts.fails} onChange={(v) => setAlerts({ ...alerts, fails: v })} label="Many failed sign-ins" />
          <Switch checked={alerts.digest} onChange={(v) => setAlerts({ ...alerts, digest: v })} label="Weekly summary email" />
        </div>
      </Card>
      <Card title="Facebook connection" sub="Coming later">
        <Notice tone="info" title="Facebook Login is planned for after launch" icon={<MessageCircle />}>It will let an inquiry link to the guest’s Facebook profile, only with their consent.</Notice>
        <Button disabled>Connect Facebook page</Button>
      </Card>
      <Card title="Data" sub="Backups and the demo">
        <div className="row-actions"><Button variant="secondary" onClick={exportAll}><Download size={16} /> Export all data</Button><Button variant="danger" onClick={() => setReset(true)}><Wrench size={16} /> Reset demo data</Button></div>
      </Card>
      {reset && <Confirm title="Reset the demo?" danger confirmLabel="Reset everything" onClose={() => setReset(false)} onConfirm={() => { resetDemo(); signOut(); go('/'); toast('Demo data reset') }}><p>This puts back the sample rooms, prices, inquiries and logs, and signs you out. Use it before each demo.</p></Confirm>}
    </div>
  )
}

export function AccountPage() {
  const st = app.use(), me = st.session!
  const [pw, setPw] = useState('')
  const strength = (pw.length >= 12 ? 1 : 0) + (/[A-Z]/.test(pw) ? 1 : 0) + (/[0-9]/.test(pw) ? 1 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 1 : 0) + (pw.length >= 8 ? 1 : 0)
  const mine = st.audit.filter((a) => a.actor === me.username).slice(0, 6)
  return (
    <div className="cards-col">
      <Card title="Profile"><dl className="dl"><dt>Name</dt><dd>{me.name}</dd><dt>Username</dt><dd>{me.username}</dd><dt>Role</dt><dd>{me.role === 'super' ? 'Super admin' : 'Admin'}</dd></dl></Card>
      <Card title="Change password" sub="Use at least 12 characters.">
        <Field label="New password"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
        <div className="meter" aria-label={`Password strength ${strength} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= strength ? 'on' : ''} />)}</div>
        <Button disabled={strength < 4} onClick={() => { setPw(''); toast('Password changed (demo)') }}>Save password</Button>
      </Card>
      <Card title="My recent activity">{mine.length ? <ul className="plain-list">{mine.map((a) => <li key={a.id}>{a.action}: {a.target} <small>{timeAgo(a.at)}</small></li>)}</ul> : <p className="muted-note">Nothing yet.</p>}</Card>
    </div>
  )
}

export function NotificationsPage() {
  const st = app.use()
  const { notes } = useNotes()
  const base = st.session?.role === 'super' ? '/super' : '/admin'
  return (
    <Card title="Notifications" sub="What needs you right now" action={notes.length ? <button onClick={() => notes.forEach((n) => markRead(n.id))}>Mark all read</button> : undefined}>
      {notes.length === 0 && <div className="empty-row">You’re all caught up.</div>}
      <div className="note-list">{notes.map((n) => <button key={n.id} className={`attention-item ${n.tone} ${st.readNotes.includes(n.id) ? 'read' : ''}`} onClick={() => { markRead(n.id); go(`${base}/${n.to}`) }}><span>•</span><div><strong>{n.title}</strong><small>{n.text} {timeAgo(n.at)}</small></div></button>)}</div>
    </Card>
  )
}
export { statusClass }

/** A readable copy of the data in a private spreadsheet, made every night at 3 AM and on demand. */
export function BackupCard() {
  const [state, setState] = useState<{ configured: boolean; status: BackupStatus | null } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { staffApi.backup().then(setState).catch(() => setError('Could not check the backup. Try again in a moment.')) }, [])
  const run = async () => {
    setBusy(true); setError('')
    try { const r = await staffApi.runBackup(); setState(r); toast(r.status.ok ? 'Backup done' : 'The backup did not finish. See the message under the button.') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not run the backup. Try again.') }
    finally { setBusy(false) }
  }
  const s = state?.status
  return (
    <Card title="Backup sheet" sub="A readable copy of your inquiries, rooms, prices and change log in a private Google Sheet, every night at 3 AM." action={state?.configured ? <Button variant="secondary" onClick={() => void run()} disabled={busy}><Download size={15} /> {busy ? 'Backing up…' : 'Back up now'}</Button> : undefined}>
      {error && <Notice tone="danger" title={error} />}
      {state && !state.configured && <Notice tone="info" title="The backup sheet is not connected yet">Follow the steps in docs/BACKUP.md (about 10 minutes), then come back and press Back up now.</Notice>}
      {state?.configured && !s && <p className="muted-note">Connected. No backup has run yet. Press Back up now, or wait for 3 AM.</p>}
      {s && <p className={s.ok ? 'muted-note' : ''}>{s.ok ? `Last backup ${timeAgo(s.at)}: ${s.tabs.length} tabs, ${s.tabs.find((t) => t.name === 'Inquiries')?.rows ?? 0} inquiries.` : <Notice tone="danger" title={`The last backup (${timeAgo(s.at)}) did not finish`}>{s.error}</Notice>}</p>}
      <p className="muted-note">Only super admins see this. The sheet holds guest requests and Messenger names, so share it with the owners only. It is a copy to read, not something the site restores from.</p>
    </Card>
  )
}

/** Booked rooms in Google Calendar: one calendar per room and one for all rooms, updated by the site only when a booking changes. */
export function CalendarCard() {
  const [state, setState] = useState<{ configured: boolean; status: CalendarStatus | null } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { staffApi.calendar().then(setState).catch(() => setError('Could not check the calendar. Try again in a moment.')) }, [])
  const run = async () => {
    setBusy(true); setError('')
    try { const r = await staffApi.runCalendar(); setState(r); toast(r.status?.ok ? 'Calendar updated' : 'The calendar did not update. See the message under the button.') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not update the calendar. Try again.') }
    finally { setBusy(false) }
  }
  const s: CalendarStatus | null | undefined = state?.status
  return (
    <Card title="Google Calendar" sub="Every booked room, including the stays kept in the booking sheet, appears on its own calendar and on an “All rooms” calendar, and moves or disappears when the booking changes." action={state?.configured ? <Button variant="secondary" onClick={() => void run()} disabled={busy}><CalendarDays size={16} /> {busy ? 'Updating…' : 'Update now'}</Button> : undefined}>
      {error && <Notice tone="danger" title={error} />}
      {state && !state.configured && <Notice tone="info" title="Google Calendar is not connected yet">Follow the steps in docs/CALENDAR.md (about 10 minutes, free), then come back and press Update now.</Notice>}
      {state?.configured && !s && <p className="muted-note">Connected. Nothing has been sent yet. Press Update now, or wait a moment.</p>}
      {s && (s.ok
        ? <p className="muted-note">Last update {timeAgo(s.at)}: {s.events} booked {s.events === 1 ? 'room' : 'rooms'} on the calendars{s.created + s.updated + s.removed > 0 ? ` (${s.created} added, ${s.updated} changed, ${s.removed} removed)` : ''}{s.pending > 0 ? `. The update is still finishing: ${s.pending} left. It continues on its own, with more time each try.` : '.'}</p>
        : <Notice tone="danger" title={`The last update (${timeAgo(s.at)}) did not finish`}>{s.error ?? 'Unknown problem.'} The calendars keep their last good state. The site tries again on its own{(s.tries ?? 0) > 0 ? `, with more time each try (${Math.round((s.budget ?? 0) / 1000)} seconds now)` : ''}; nothing is sent while nothing has changed.</Notice>)}
      <p className="muted-note">Only staff you share the calendars with can see them. Events show the lead guest, the pax and the rooms, like the booking sheet. Phone, email and notes are never sent.</p>
    </Card>
  )
}
