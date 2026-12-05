import { useEffect, useState } from 'react'
import { CalendarOff, Plus, Trash2 } from 'lucide-react'
import { fmtRange, todayIso } from '@atelevi/domain/dates'
import { ApiError, staffApi, type Closure } from '../lib/staffApi'
import { useDraft } from '../lib/drafts'
import { Button, Notice, Switch, toast } from '../ui'
import { Card } from './kit'

const newId = () => `closed-${Math.random().toString(36).slice(2, 10)}`
const firstOfNextMonth = () => { const t = todayIso(); const d = new Date(Date.parse(t + 'T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() + 1, 1); return d.toISOString().slice(0, 10) }
const lastOfMonth = (iso: string) => { const d = new Date(Date.parse(iso + 'T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10) }
const sentence = (c: Closure) => fmtRange(c.from, c.to)

/** Switch whole stretches of the calendar off for guests (a holiday, a renovation, the quiet months). Super admins only. */
export function ClosedDatesCard() {
  const [server, setServer] = useState<Closure[] | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => { staffApi.closures().then((r) => setServer(r.closures)).catch(() => setFailed(true)) }, [])
  if (failed) return <Card title="Closed dates"><Notice tone="warning" title="Could not load the closed dates">Refresh the page and try again.</Notice></Card>
  if (!server) return null
  return <Editor server={server} onSaved={setServer} />
}

function Editor({ server, onSaved }: { server: Closure[]; onSaved: (c: Closure[]) => void }) {
  const [list, setList] = useDraft<Closure[]>('closed-dates', server, { quiet: true })
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(list) !== JSON.stringify(server)
  const bad = list.some((c) => !c.from || !c.to || c.to < c.from)
  const save = (next: Closure[], done: string) => {
    setBusy(true)
    staffApi.saveClosures(next)
      .then(() => { onSaved(next); setList(next); toast(done) })
      .catch((e) => toast(e instanceof ApiError && e.status === 400 ? 'Check the dates: the last night cannot be before the first.' : 'Could not save. Try again.'))
      .finally(() => setBusy(false))
  }
  const edit = (id: string, patch: Partial<Closure>) => setList((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  const add = () => { const from = firstOfNextMonth(); setList((l) => [...l, { id: newId(), from, to: lastOfMonth(from), note: '', on: false }]) }
  const active = list.filter((c) => c.on && !dirty)
  return (
    <Card title="Closed dates" sub="Close stretches of the calendar to new bookings, for example February to March. Switch one off to open it again.">
      {list.length === 0 && <p className="muted-note">Nothing is closed. Press Close dates to block a stretch of the calendar for all rooms.</p>}
      <div className="closed-list">
        {list.map((c) => (
          <div className={`closed-row ${c.on ? 'closed-row--on' : ''}`} key={c.id}>
            <Switch checked={c.on} label={c.on ? 'Closed to guests' : 'Open'} onChange={(v) => save(list.map((x) => (x.id === c.id ? { ...x, on: v } : x)), v ? 'Dates closed to guests' : 'Dates open again')} />
            <label>First night<input type="date" value={c.from} onChange={(e) => edit(c.id, { from: e.target.value })} /></label>
            <label>Last night<input type="date" value={c.to} min={c.from} onChange={(e) => edit(c.id, { to: e.target.value })} /></label>
            <label className="closed-note">Note for staff<input value={c.note} maxLength={80} placeholder="Off season" onChange={(e) => edit(c.id, { note: e.target.value })} /></label>
            <Button variant="ghost" title="Remove" onClick={() => save(list.filter((x) => x.id !== c.id), 'Removed')}><Trash2 size={16} aria-hidden="true" /></Button>
          </div>
        ))}
      </div>
      <div className="row-actions">
        <Button variant="secondary" onClick={add}><Plus size={16} aria-hidden="true" /> Close dates</Button>
        {dirty && <Button disabled={busy || bad} onClick={() => save(list, 'Saved')}>{busy ? 'Saving…' : 'Save changes'}</Button>}
      </div>
      {bad && <p className="muted-note">The last night cannot be before the first night.</p>}
      {active.length > 0 && (
        <Notice tone="info" title="Closed to new bookings" icon={<CalendarOff />}>
          {active.map((c) => <div key={c.id}>{sentence(c)}{c.note ? ` · ${c.note}` : ''}</div>)}
          Guests see every room as unavailable on these nights, and can still check out the morning after the last night. Bookings you have already confirmed stay as they are, and staff can still add a stay by hand.
        </Notice>
      )}
    </Card>
  )
}
