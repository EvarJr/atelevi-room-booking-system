import { useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { app } from '../state'
import { go, Button, Switch } from '../ui'
import { Card, Field } from '../admin/kit'
import { BackupCard } from '../admin/People'
import { staffApi, type LogRow } from '../lib/staffApi'
import { timeAgo } from '@atelevi/domain/dates'

/** Maintenance mode: guests see only a notice while it is on. Saved a moment after each change. */
export function StaffMaintenance() {
  const st = app.use()
  const [msg, setMsg] = useState(st.maintenance.message), [eta, setEta] = useState(st.maintenance.eta)
  const put = (patch: Partial<typeof st.maintenance>) => app.set((s) => ({ ...s, maintenance: { ...s.maintenance, ...patch } }))
  return (
    <div className="cards-col">
      <Card title="Maintenance mode" sub="Guests only see a notice. Signed-in staff can still preview the guest site.">
        <Switch checked={st.maintenance.on} onChange={(v) => put({ on: v, message: msg, eta })} label={st.maintenance.on ? 'On: guests see the notice' : 'Off: the site is open'} />
        <Field label="Message guests see"><textarea value={msg} maxLength={300} onChange={(e) => setMsg(e.target.value)} onBlur={() => put({ message: msg })} /></Field>
        <Field label="Expected back (optional)" hint="A date, like 2026-12-20"><input value={eta} onChange={(e) => setEta(e.target.value)} onBlur={() => put({ eta: /^\d{4}-\d{2}-\d{2}$/.test(eta) ? eta : '' })} placeholder="2026-12-20" /></Field>
        <Button variant="secondary" onClick={() => go('/')}><Eye size={16} /> Preview as guest</Button>
      </Card>
      <BackupCard />
    </div>
  )
}

const LABELS: Record<string, string> = {
  'site.edit': 'Changed hotel details, contact or map', 'rooms.edit': 'Changed room details or photos', 'prices.publish': 'Published prices', 'prices.restore': 'Restored an older price version',
  'maintenance.on': 'Turned maintenance mode on', 'maintenance.off': 'Turned maintenance mode off', 'people.add-admin': 'Added an admin', 'people.add-super': 'Added a super admin', 'people.edit': 'Edited a person',
  'inquiry.status': 'Changed an inquiry status', 'staff.sign-in': 'Signed in', 'staff.sign-in-failed': 'Wrong password', 'staff.google-refused': 'Google sign-in refused', 'staff.code-locked': 'Too many wrong codes',
}

/** Who changed what and when. The log is kept by the database and cannot be edited. */
export function StaffLog() {
  const [rows, setRows] = useState<LogRow[] | null>(null), [bad, setBad] = useState(false)
  useEffect(() => { staffApi.log().then((r) => setRows(r.log)).catch(() => setBad(true)) }, [])
  return (
    <Card title="Change log" sub="The latest 100 actions. It cannot be edited or deleted." className="table-card">
      {bad && <p className="muted-note">We could not load the log. Refresh to try again.</p>}
      {!rows && !bad && <p className="muted-note">Loading…</p>}
      {rows && rows.length === 0 && <div className="empty-row">Nothing has been logged yet.</div>}
      {rows && rows.length > 0 && (
        <div className="grid-table audit-table"><div className="gt-head"><span>When</span><span>Who</span><span>What</span><span>Target</span></div>
          {rows.map((a) => <div className="gt-row" key={a.id}><span title={new Date(a.at).toLocaleString()}>{timeAgo(a.at)}</span><span>{a.by ?? 'System'}</span><span>{LABELS[a.action] ?? a.action}</span><span>{a.target ?? ''}</span></div>)}
        </div>
      )}
    </Card>
  )
}
