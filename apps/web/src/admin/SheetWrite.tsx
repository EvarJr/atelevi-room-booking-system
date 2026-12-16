import { useEffect, useState } from 'react'
import { timeAgo } from '@atelevi/domain/dates'
import { ApiError, staffApi, type SheetWriteStatus } from '../lib/staffApi'
import { Button, Notice, Switch, toast } from '../ui'
import { Card } from './kit'

/** Write the bookings staff mark Booked into the spreadsheet: the guest's name, pax and reference in the room's cells. Off until a super admin turns it on. */
export function SheetWriteCard() {
  const [state, setState] = useState<{ on: boolean; status: SheetWriteStatus | null } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { staffApi.sheetWrite().then(setState).catch(() => setError('Could not load this setting. Try again in a moment.')) }, [])
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.')
  const toggle = async (on: boolean) => {
    setError('')
    try { await staffApi.setSheetWrite(on); setState((s) => (s ? { ...s, on } : s)); toast(on ? 'Bookings will be written into the sheet' : 'Writing into the sheet is off') } catch (e) { fail(e) }
  }
  const run = async () => {
    setBusy(true); setError('')
    try { const r = await staffApi.runSheetWrite(); setState(r); toast(r.status?.ok ? 'Sheet updated' : 'The sheet was not updated. See the message below.') } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const s = state?.status
  return (
    <Card fold status={state?.on ? { text: 'On', tone: 'ok' } : { text: 'Off', tone: 'off' }} title="Write bookings into the sheet" sub="When staff mark an inquiry Booked, the guest's name, pax and reference code are filled into that room's cells for those nights, like you do by hand. A cell that already has something in it is never changed." action={state?.on ? <Button variant="secondary" disabled={busy} onClick={run}>{busy ? 'Writing…' : 'Write now'}</Button> : undefined}>
      {error && <Notice tone="danger" title={error} />}
      {state && <Switch checked={state.on} onChange={(v) => void toggle(v)} label={state.on ? 'On: Booked inquiries are written into the sheet' : 'Off: the site only reads the sheet'} />}
      {state?.on && !s && <p className="muted-note">Nothing has been written yet. Press Write now, or wait about a minute.</p>}
      {s && (s.ok
        ? <p className="muted-note">Last update {timeAgo(s.at)}: {s.written} written, {s.present} already in the sheet{s.removed ? `, ${s.removed} taken out (no longer booked)` : ''}.</p>
        : <Notice tone="danger" title={`The last update (${timeAgo(s.at)}) did not finish`}>{s.error ?? 'Unknown problem.'}</Notice>)}
      {s && s.problems.length > 0 && <Notice tone="warning" title={`${s.problems.length} booking${s.problems.length === 1 ? ' is' : 's are'} not in the sheet`}>{s.problems.map((p) => `${p.ref} (${p.room}): ${p.detail}`).join(' ')}</Notice>}
      <p className="muted-note">Needs the newest availability feed script, published as a new version. Phone, email and notes are never written. Writing is limited to months already set up in your sheet.</p>
    </Card>
  )
}
