import { useEffect, useState } from 'react'
import { timeAgo } from '@atelevi/domain/dates'
import { ApiError, staffApi, type ConflictReport, type ConflictSide, type ConflictSource, type BoardEdit, type MoveLogEntry, type StayMove } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card } from './kit'

const WHERE: Record<ConflictSource, string> = { site: 'The site', sheet: 'The booking sheet', grid: 'The second sheet', board: 'The staff board' }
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

/** Move one of the two stays to a room that is empty for all its nights. The site keeps the move and shows it everywhere; the sheets are not changed. */
function MoveStay({ side, onDone }: { side: ConflictSide; onDone: (r: ConflictReport | null) => void }) {
  const [pick, setPick] = useState(side.options?.[0]?.id ?? ''), [busy, setBusy] = useState(false)
  if (!side.id) return null
  const go = async () => {
    setBusy(true)
    try { const r = await staffApi.moveStay(side.id!, pick); toast('Moved'); onDone(r.report) } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not move it. Try again.') } finally { setBusy(false) }
  }
  if (!side.options?.length) return <span className="muted-note"> No other room is free for all of {side.label || 'this stay'}'s nights.</span>
  return (
    <span className="move-row">
      <label>Move {side.label || 'this stay'} to{' '}
        <select value={pick} onChange={(e) => setPick(e.target.value)}>{side.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
      </label>
      <Button variant="secondary" disabled={busy || !pick} onClick={go}>{busy ? 'Moving…' : 'Move'}</Button>
    </span>
  )
}

/** Shown to every staff member on the dashboard, only when two different guests are in one room on the same night. */
export function ConflictsAlert() {
  const [report, setReport] = useReport(), [all, setAll] = useState(false)
  const list = report?.collisions ?? []
  if (!list.length) return null
  return (
    <Notice tone="danger" title={`${list.length} room collision${list.length === 1 ? '' : 's'}: two guests are in one room on the same night`}>
      <ul className="conflict-list">
        {(all ? list : list.slice(0, 4)).map((c, n) => (
          <li key={n}><strong>{c.room}</strong>, {range(c.from, c.to)}: {WHERE[c.a.src].toLowerCase()} has <em>{c.a.label || 'a stay'}</em> ({range(c.a.from, c.a.to)}) and {WHERE[c.b.src].toLowerCase()} has <em>{c.b.label || 'a stay'}</em> ({range(c.b.from, c.b.to)}).
            <div className="move-list"><MoveStay side={c.a} onDone={setReport} /><MoveStay side={c.b} onDone={setReport} /></div></li>
        ))}
      </ul>
      {list.length > 4 && <Button variant="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</Button>}
      <p className="muted-note">Moving a stay here changes it on the board, the calendar and this check. The sheets are not edited, so change the room there too; the move finishes by itself once the sheet shows the new room.</p>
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

/** What staff changed: stays moved to another room, and what they typed on the staff board, with what happened to each. */
export function MovesCard() {
  const [moves, setMoves] = useState<StayMove[] | null>(null), [edits, setEdits] = useState<BoardEdit[]>([]), [log, setLog] = useState<MoveLogEntry[]>([]), [busy, setBusy] = useState('')
  const load = () => staffApi.moves().then((r) => { setMoves(r.moves); setEdits(r.edits ?? []); setLog(r.log) }).catch(() => setMoves([]))
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load() }, 60_000); return () => clearInterval(t) }, [])
  const back = async (m: StayMove) => {
    setBusy(m.id)
    try { const r = await staffApi.moveStay(m.id, m.roomId); setMoves(r.moves); setLog(r.log); toast('Moved back') } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not move it back.') } finally { setBusy('') }
  }
  const undo = async (e: BoardEdit) => {
    setBusy(e.id)
    try { const r = await staffApi.undoBoardEdit(e.id); setMoves(r.moves); setEdits(r.edits); setLog(r.log); toast('Undone') } catch (x) { toast(x instanceof ApiError ? x.text : 'Could not undo it.') } finally { setBusy('') }
  }
  const what = (e: BoardEdit) => e.kind === 'add' ? <>Added <strong>{e.text.split('\n')[0]}</strong> ({range(e.from, e.to)})</> : e.kind === 'remove' ? <>Removed <strong>{e.label || 'a stay'}</strong> from the board</> : <>Changed <strong>{e.label || 'a stay'}</strong>{e.text ? <>: now "{e.text.replace(/\n/g, ' / ')}"</> : null}{e.to ? <>, check-out {day(e.to)}</> : null}</>
  const none = moves && moves.length === 0 && edits.length === 0
  return (
    <Card title="Room moves and board edits" sub="Stays staff moved to another room, and what they typed on the staff board. The sheets themselves are never edited.">
      {moves === null && <p className="muted-note">Loading…</p>}
      {none && <p className="muted-note">Nothing waiting. Use Move on a collision, or type in the staff board, and it shows here.</p>}
      {moves && moves.length > 0 && (
        <ul className="conflict-list">
          {moves.map((m) => (
            <li key={m.id}><strong>{m.label || 'A stay'}</strong> ({range(m.from, m.to)}) is shown in another room until the {WHERE[m.src].toLowerCase()} is changed to match; moved by {m.by} {timeAgo(m.at)}. <Button variant="ghost" disabled={busy === m.id} onClick={() => back(m)}>Move back</Button></li>
          ))}
        </ul>
      )}
      {edits.length > 0 && <>
        <h4 className="conflict-h">Typed on the staff board</h4>
        <ul className="conflict-list">
          {edits.map((e) => <li key={e.id}>{what(e)}, by {e.by} {timeAgo(e.at)}. <Button variant="ghost" disabled={busy === e.id} onClick={() => undo(e)}>Undo</Button></li>)}
        </ul>
      </>}
      {log.length > 0 && <>
        <h4 className="conflict-h">History</h4>
        <ul className="conflict-list">{log.slice(0, 20).map((e, n) => <li key={n}>{timeAgo(e.at)}, {e.by}: {e.text}</li>)}</ul>
      </>}
    </Card>
  )
}
