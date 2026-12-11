import { useEffect, useState } from 'react'
import { timeAgo } from '@atelevi/domain/dates'
import { ApiError, staffApi, type ConflictReport, type ConflictSource } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card } from './kit'

const WHERE: Record<ConflictSource, string> = { site: 'The site', sheet: 'The booking sheet', grid: 'The second sheet' }
const day = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const range = (a: string, b: string) => `${day(a)} to ${day(b)}`

function useReport() {
  const [report, setReport] = useState<ConflictReport | null | undefined>(undefined)
  useEffect(() => {
    let dead = false
    const load = () => { if (!document.hidden) staffApi.conflicts().then((r) => { if (!dead) setReport(r.report) }).catch(() => undefined) }
    load(); const t = setInterval(load, 120_000)
    return () => { dead = true; clearInterval(t) }
  }, [])
  return [report, setReport] as const
}

/** Shown to every staff member on the dashboard, only when two different guests are in one room on the same night. */
export function ConflictsAlert() {
  const [report] = useReport(), [all, setAll] = useState(false)
  const list = report?.collisions ?? []
  if (!list.length) return null
  return (
    <Notice tone="danger" title={`${list.length} room collision${list.length === 1 ? '' : 's'}: two guests are in one room on the same night`}>
      <ul className="conflict-list">
        {(all ? list : list.slice(0, 4)).map((c, n) => (
          <li key={n}><strong>{c.room}</strong>, {range(c.from, c.to)}: {WHERE[c.a.src].toLowerCase()} has <em>{c.a.label || 'a stay'}</em> ({range(c.a.from, c.a.to)}) and {WHERE[c.b.src].toLowerCase()} has <em>{c.b.label || 'a stay'}</em> ({range(c.b.from, c.b.to)}).</li>
        ))}
      </ul>
      {list.length > 4 && <Button variant="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</Button>}
      <p className="muted-note">Fix it in the sheet or the booking, then it clears by itself within a few minutes.</p>
    </Notice>
  )
}

/** Collisions and differences in full, with a button to check again. */
export function ConflictsCard() {
  const [report, setReport] = useReport(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const check = async () => {
    setBusy(true); setError('')
    try { const r = await staffApi.checkConflicts(); setReport(r.report); toast('Checked') } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not check. Try again.') } finally { setBusy(false) }
  }
  const diffs = report?.differences ?? []
  return (
    <Card title="Collisions and differences" sub="The site's Booked inquiries, the booking sheet and the second spreadsheet, side by side." action={<Button variant="secondary" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check now'}</Button>}>
      {error && <Notice tone="danger" title={error} />}
      {report === undefined && <p className="muted-note">Loading…</p>}
      {report === null && <p className="muted-note">Not checked yet. Press Check now.</p>}
      {report && <>
        <p className="muted-note">Checked {timeAgo(report.at)}: {report.sources.site} booking{report.sources.site === 1 ? '' : 's'} on the site, {report.sources.sheet} in the booking sheet{report.sources.grid === null ? ', second sheet not connected' : `, ${report.sources.grid} in the second sheet`}.</p>
        {report.collisions.length === 0
          ? <Notice tone="success" title="No room collisions">No two different guests share a room on the same night.</Notice>
          : <ConflictsAlert />}
        {diffs.length > 0 && (
          <>
            <h4 className="conflict-h">Differences ({diffs.length})</h4>
            <p className="muted-note">Not always a problem: a booking can simply not be written in every place yet.</p>
            <ul className="conflict-list">
              {diffs.slice(0, 30).map((d, n) => (
                <li key={n}><strong>{d.room}</strong>, {range(d.from, d.to)}, <em>{d.label || 'a stay'}</em> in {WHERE[d.found].toLowerCase()}: {d.kind === 'missing' ? `not found in ${WHERE[d.other].toLowerCase()}.` : `${WHERE[d.other].toLowerCase()} has ${range(d.otherFrom ?? d.from, d.otherTo ?? d.to)}.`}</li>
              ))}
            </ul>
            {diffs.length > 30 && <p className="muted-note">and {diffs.length - 30} more.</p>}
          </>
        )}
      </>}
    </Card>
  )
}
