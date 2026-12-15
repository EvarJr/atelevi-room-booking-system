// Super admin: double-check what guests are told for a stretch of dates, room by room, and why. For when a room looks free on the site but is booked in Sheet 1.
import { useState } from 'react'
import { CircleCheck, TriangleAlert, OctagonAlert } from 'lucide-react'
import { addDays, todayIso } from '@atelevi/domain/dates'
import { staffApi, type AvailabilityCheck } from '../lib/staffApi'
import { Button, toast } from '../ui'
import { Card, Field } from './kit'

const VERDICT = { free: 'Free for every night', partly: 'Some nights taken', taken: 'Taken' } as const
const range = (a: string, b: string) => `${a} → ${b}`

export function AvailabilityCard() {
  const [from, setFrom] = useState(todayIso()), [to, setTo] = useState(addDays(todayIso(), 3)), [res, setRes] = useState<AvailabilityCheck | null>(null), [busy, setBusy] = useState(false)
  const run = async () => {
    if (to <= from) { toast('Check-out must be after check-in.'); return }
    setBusy(true)
    try { setRes(await staffApi.availabilityCheck(from, to)) } catch { toast('Could not check right now. Try again.') }
    setBusy(false)
  }
  return (
    <Card title="Check availability" sub="Pick the dates a guest searched. This shows, room by room, what guests are told and where each answer comes from, so you can compare it with Sheet 1.">
      <div className="av-check__form">
        <Field label="Check-in"><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value >= to) setTo(addDays(e.target.value, 1)) }} /></Field>
        <Field label="Check-out"><input type="date" min={addDays(from, 1)} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button onClick={run} disabled={busy}>{busy ? 'Checking…' : 'Check'}</Button>
      </div>
      {res && (
        <>
          <ul className="av-check__health">
            {res.health.map((h, i) => <li key={i} className={`av-check__note av-check__note--${h.level}`}>{h.level === 'ok' ? <CircleCheck size={16} /> : h.level === 'warn' ? <TriangleAlert size={16} /> : <OctagonAlert size={16} />}<span>{h.text}</span></li>)}
          </ul>
          <div className="av-check__rooms">
            {res.rooms.map((r) => (
              <div key={r.roomId} className={`av-check__room av-check__room--${r.verdict}`}>
                <div className="av-check__head"><strong>{r.name}</strong><span>{r.turnedOff ? 'Turned off for guests' : VERDICT[r.verdict]}</span></div>
                <dl>
                  <dt>Guests see as taken</dt><dd>{r.takenNights.length ? r.takenNights.join(', ') : 'nothing'}</dd>
                  <dt>Sheet stays</dt><dd>{r.sheetStays.length ? r.sheetStays.map((s) => `${range(s.checkIn, s.checkOut)}${s.note ? ` (${s.note})` : ''}`).join('; ') : 'none in these dates'}</dd>
                  <dt>Database</dt><dd>{r.database.length ? r.database.map((s) => range(s.checkIn, s.checkOut)).join(', ') : 'none'}</dd>
                  {r.boardFreed.length > 0 && <><dt>Board freed</dt><dd>{r.boardFreed.map((s) => range(s.from, s.to)).join(', ')}</dd></>}
                  {r.boardTaken.length > 0 && <><dt>Board took</dt><dd>{r.boardTaken.map((s) => range(s.from, s.to)).join(', ')}</dd></>}
                  {r.closedByDates && <><dt>Closed dates</dt><dd>These dates are closed by a closure you switched on.</dd></>}
                </dl>
                {r.sheetStays.length > 0 && r.verdict === 'free' && <p className="av-check__why">The sheet has a stay here, yet guests see the room free. Look at the notes above: a board edit, a failed sheet read or the master switch is the usual reason.</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  )
}
