import { useEffect, useMemo, useState } from 'react'
import { Eye, Trash2 } from 'lucide-react'
import { app } from '../state'
import { go, Button, Switch, toast } from '../ui'
import { Card, Field } from '../admin/kit'
import { AvailabilityCard } from '../admin/AvailabilityCard'
import { DbUsageCard } from '../admin/DbUsageCard'
import { BackupCard, CalendarCard } from '../admin/People'
import { ApiError, staffApi, type LogRow } from '../lib/staffApi'
import { timeAgo, todayIso } from '@atelevi/domain/dates'
import { applyFilters, SYSTEM, type Condition, type Field as LogField, type Join } from '@atelevi/domain/logfilter'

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
      <DbUsageCard />
      <AvailabilityCard />
      <CalendarCard />
      <BackupCard />
      <DeveloperCredit />
    </div>
  )
}

/** The "Developed by" button in the guest footer. Its name and link can be changed only with the credit password. */
function DeveloperCredit() {
  const [saved, setSaved] = useState<{ label: string; url: string } | null>(null)
  const [label, setLabel] = useState(''), [url, setUrl] = useState(''), [pw, setPw] = useState(''), [np, setNp] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { staffApi.credit().then((c) => { setSaved(c); setLabel(c.label); setUrl(c.url) }).catch(() => setErr('Could not load the credit.')) }, [])
  const save = async () => {
    setBusy(true); setErr('')
    try { const r = await staffApi.setCredit({ password: pw, label, url, ...(np ? { newPassword: np } : {}) }); setSaved({ label: r.label, url: r.url }); setUrl(r.url); setPw(''); setNp(''); toast('Credit saved') }
    catch (e) { setErr(e instanceof ApiError ? e.text : 'Could not save. Try again.') }
    setBusy(false)
  }
  const changed = !!saved && (label !== saved.label || url !== saved.url || !!np)
  return (
    <Card title="Developer credit" sub="The small “Developed by” link at the bottom of every guest page" fold status={saved ? (saved.url ? { text: 'Shown', tone: 'ok' } : { text: 'Hidden: no link', tone: 'off' }) : null}>
      <Field label="Name to show"><input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} /></Field>
      <Field label="Link to the portfolio" hint="Leave empty to hide the credit"><input value={url} maxLength={300} inputMode="url" onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
      <Field label="Credit password" hint="Needed for every change here. Ask the developer for it."><input type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label="New credit password (optional)" hint="Only to change the password. At least 8 characters."><input type="password" autoComplete="new-password" value={np} onChange={(e) => setNp(e.target.value)} /></Field>
      {err && <p className="field-error" role="alert">{err}</p>}
      <Button onClick={() => void save()} disabled={busy || !changed || !pw}>{busy ? 'Saving…' : 'Save credit'}</Button>
    </Card>
  )
}

const LABELS: Record<string, string> = {
  'site.edit': 'Changed hotel details, contact or map', 'credit.edit': 'Changed the developer credit', 'credit.wrong-password': 'Wrong developer credit password', 'rooms.edit': 'Changed room details or photos', 'prices.publish': 'Published prices', 'prices.restore': 'Restored an older price version',
  'maintenance.on': 'Turned maintenance mode on', 'maintenance.off': 'Turned maintenance mode off', 'people.add-admin': 'Added an admin', 'people.add-super': 'Added a super admin', 'people.edit': 'Edited a person',
  'inquiry.status': 'Changed an inquiry status', 'staff.sign-in': 'Signed in', 'staff.sign-in-failed': 'Wrong password', 'staff.google-refused': 'Google sign-in refused', 'staff.code-locked': 'Too many wrong codes',
  'master.on': 'Made the site the final truth for bookings', 'master.off': 'Went back to reading the sheets', 'roles.edit': 'Changed what each job may do', 'access.denied': 'Tried something their job does not allow', activity: 'Made a change', 'payment.verify': 'Verified a booking’s money', 'payment.unverify': 'Removed a verification', 'payment.add': 'Recorded a payment', 'payment.remove': 'Removed a payment',
}

/** Who changed what and when. The log is kept by the database and cannot be edited. Filters can be mixed with AND, OR and XOR, read left to right. */
export function StaffLog() {
  const [rows, setRows] = useState<LogRow[] | null>(null), [bad, setBad] = useState(false)
  const [conds, setConds] = useState<Condition[]>([]), [joins, setJoins] = useState<Join[]>([])
  useEffect(() => { staffApi.log().then((r) => setRows(r.log)).catch(() => setBad(true)) }, [])
  const label = (a: string) => LABELS[a] ?? a
  const start = Date.parse(todayIso(Date.now()) + 'T00:00:00+08:00')
  const shown = useMemo(() => (rows ? applyFilters(rows, conds, joins, label, start) : null), [rows, conds, joins, start]) // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => [...new Set((rows ?? []).map((r) => r.by ?? SYSTEM))].sort(), [rows])
  const actions = useMemo(() => [...new Set((rows ?? []).map((r) => r.action))].sort((a, b) => label(a).localeCompare(label(b))), [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, patch: Partial<Condition>) => setConds(conds.map((c, k) => (k === i ? { ...c, ...patch } : c)))
  const add = () => { if (conds.length) setJoins([...joins, 'and']); setConds([...conds, { field: 'who', value: '' }]) }
  const remove = (i: number) => { setConds(conds.filter((_, k) => k !== i)); setJoins(joins.filter((_, k) => k !== (i === 0 ? 0 : i - 1))) }
  const first = (field: LogField) => (field === 'who' ? people[0] ?? '' : field === 'what' ? actions[0] ?? '' : field === 'when' ? '7' : '')
  const sentence = conds.map((c, i) => `${i ? ` ${joins[i - 1].toUpperCase()} ` : ''}${FIELD_NAME[c.field]} ${c.not ? 'is not' : c.field === 'target' || c.field === 'text' ? 'contains' : 'is'} ${c.field === 'what' ? label(c.value) : c.field === 'when' ? WHEN[c.value] ?? c.value : c.value || '…'}`).join('')
  return (
    <>
      <Card title="Filters" sub="Mix them with AND (both), OR (either) or XOR (one, but not both). They are read from left to right.">
        {conds.map((c, i) => (
          <div key={i}>
            {i > 0 && <div className="log-join" role="group" aria-label={`How filter ${i} and ${i + 1} combine`}>{(['and', 'or', 'xor'] as Join[]).map((j) => <button key={j} type="button" className={joins[i - 1] === j ? 'active' : ''} aria-pressed={joins[i - 1] === j} onClick={() => setJoins(joins.map((x, k) => (k === i - 1 ? j : x)))}>{j.toUpperCase()}</button>)}</div>}
            <div className="log-cond">
              <select aria-label={`Filter ${i + 1} field`} value={c.field} onChange={(e) => { const field = e.target.value as LogField; set(i, { field, value: first(field) }) }}>{(Object.keys(FIELD_NAME) as LogField[]).map((f) => <option key={f} value={f}>{FIELD_NAME[f]}</option>)}</select>
              <select aria-label={`Filter ${i + 1} is or is not`} value={c.not ? 'not' : 'is'} onChange={(e) => set(i, { not: e.target.value === 'not' })}><option value="is">{c.field === 'target' || c.field === 'text' ? 'contains' : 'is'}</option><option value="not">{c.field === 'target' || c.field === 'text' ? 'does not contain' : 'is not'}</option></select>
              {c.field === 'who' && <select aria-label={`Filter ${i + 1} value`} value={c.value} onChange={(e) => set(i, { value: e.target.value })}><option value="">Choose a person…</option>{people.map((p) => <option key={p}>{p}</option>)}</select>}
              {c.field === 'what' && <select aria-label={`Filter ${i + 1} value`} value={c.value} onChange={(e) => set(i, { value: e.target.value })}><option value="">Choose an action…</option>{actions.map((a) => <option key={a} value={a}>{label(a)}</option>)}</select>}
              {c.field === 'when' && <select aria-label={`Filter ${i + 1} value`} value={c.value} onChange={(e) => set(i, { value: e.target.value })}>{Object.entries(WHEN).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}
              {(c.field === 'target' || c.field === 'text') && <input aria-label={`Filter ${i + 1} value`} value={c.value} maxLength={60} placeholder={c.field === 'text' ? 'Any word in the row' : 'Like BQ-AB12'} onChange={(e) => set(i, { value: e.target.value })} />}
              <button type="button" className="icon-btn" aria-label={`Remove filter ${i + 1}`} onClick={() => remove(i)}><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
        <div className="promo-row">
          <Button variant="secondary" onClick={add} disabled={conds.length >= 6}>{conds.length ? 'Add another filter' : 'Add a filter'}</Button>
          {conds.length > 0 && <Button variant="ghost" onClick={() => { setConds([]); setJoins([]) }}>Clear filters</Button>}
        </div>
        {conds.length > 0 && <p className="muted-note log-sentence">Showing rows where: {sentence}</p>}
      </Card>
      <Card title="Change log" sub={shown && rows ? `${shown.length === rows.length ? `The latest ${rows.length} actions` : `${shown.length} of the latest ${rows.length} actions`}. It cannot be edited or deleted.` : 'It cannot be edited or deleted.'} className="table-card">
        {bad && <p className="muted-note">We could not load the log. Refresh to try again.</p>}
        {!rows && !bad && <p className="muted-note">Loading…</p>}
        {rows && rows.length === 0 && <div className="empty-row">Nothing has been logged yet.</div>}
        {rows && rows.length > 0 && shown?.length === 0 && <div className="empty-row">No action matches these filters.</div>}
        {shown && shown.length > 0 && (
          <div className="grid-table audit-table"><div className="gt-head"><span>When</span><span>Who</span><span>What</span><span>Target</span></div>
            {shown.map((a) => <div className="gt-row" key={a.id}><span title={new Date(a.at).toLocaleString()}>{timeAgo(a.at)}</span><span>{a.by ?? SYSTEM}</span><span>{label(a.action)}</span><span>{a.target ?? ''}</span></div>)}
          </div>
        )}
      </Card>
    </>
  )
}
const FIELD_NAME: Record<LogField, string> = { who: 'Who', what: 'What', target: 'Target', text: 'Any text', when: 'When' }
const WHEN: Record<string, string> = { '1': 'Today', '7': 'In the last 7 days', '30': 'In the last 30 days', '90': 'In the last 90 days' }
