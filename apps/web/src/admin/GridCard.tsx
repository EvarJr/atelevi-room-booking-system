import { useEffect, useState } from 'react'
import { timeAgo } from '@atelevi/domain/dates'
import { app } from '../state'
import { ApiError, staffApi, type GridConfig, type GridStatus } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'

/** The same way the Worker reads a room text: "RM-2", "Rm 2" and "Room 2" are one. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b(?:rms?|rooms?)\s*(?=\d)/g, 'room ').replace(/\b(?:rms?|rooms)\b/g, 'room').replace(/\s+/g, ' ').trim()

const EMPTY: GridConfig = { url: '', lastDay: 'leave', aliases: {}, close: false }

/** Super admin: connect the second spreadsheet (a calendar page per month). It is only read, and compared with the site and the first sheet. */
export function GridCard() {
  const st = app.use()
  const [cfg, setCfg] = useState<GridConfig>(EMPTY), [status, setStatus] = useState<GridStatus | null>(null), [saved, setSaved] = useState(EMPTY), [busy, setBusy] = useState(false), [error, setError] = useState(''), [ready, setReady] = useState(false)
  useEffect(() => { staffApi.grid().then((r) => { setCfg(r.config); setSaved(r.config); setStatus(r.status); setReady(true) }).catch(() => setError('Could not load this. Try again in a moment.')) }, [])
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.')
  const save = async (next: GridConfig) => { await staffApi.saveGrid(next); setSaved(next) }
  const run = async (next = cfg) => {
    setBusy(true); setError('')
    try { await save(next); const r = await staffApi.syncGrid(); setStatus(r.status); toast(r.status?.ok ? 'Second sheet read' : 'The second sheet could not be read. See the message below.') } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const setAlias = (token: string, id: string) => { const next = { ...cfg, aliases: { ...cfg.aliases, [token]: id } }; setCfg(next); void run(next) }
  /** Everything written for one room, as typed: "b2, rm 5". Replaces that room's hand-matched texts and keeps the rest. */
  const setRoomTexts = (roomId: string, raw: string) => {
    const texts = [...new Set(raw.split(/[,;\n]/).map(norm).filter(Boolean))]
    const aliases: Record<string, string> = {}
    for (const [t, id] of Object.entries(cfg.aliases)) if (id !== roomId) aliases[t] = id
    for (const t of texts) aliases[t] = roomId
    const next = { ...cfg, aliases }; setCfg(next); void run(next)
  }
  const textsOf = (roomId: string) => Object.entries(cfg.aliases).filter(([, id]) => id === roomId).map(([t]) => t).join(', ')
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved)
  return (
    <Card title="Second spreadsheet" sub="A spreadsheet with a calendar page per month and each guest's name, pax and room in the day boxes. It is read only: the site never changes it. Its stays are merged with the site's bookings and the booking sheet on the Google Calendar, and you are warned about room collisions." action={cfg.url ? <Button variant="secondary" disabled={busy} onClick={() => void run()}>{busy ? 'Reading…' : dirty ? 'Save and read' : 'Read now'}</Button> : undefined}>
      {error && <Notice tone="danger" title={error} />}
      {ready && <>
        <Field label="Script link" hint="From the Apps Script inside that spreadsheet: Deploy, then the web app URL, with ?key=YOUR-SECRET at the end. The script runs as your own Google account, so the sheet can stay private."><input value={cfg.url} maxLength={600} placeholder="https://script.google.com/macros/s/…/exec?key=…" onChange={(e) => setCfg({ ...cfg, url: e.target.value.trim() })} /></Field>
        <Field label="The last day a guest is written in the boxes is"><select value={cfg.lastDay} onChange={(e) => setCfg({ ...cfg, lastDay: e.target.value as 'leave' | 'night' })}><option value="leave">The day the guest leaves (check-out day)</option><option value="night">The guest's last night</option></select></Field>
        <Field label="Close these dates for guests on the site" hint="Off: the second sheet is only compared and shown on the Google Calendar. On: the nights it lists are also not offered to guests, like the booking sheet. Turn it on after you have checked that its stays look right.">
          <select value={cfg.close ? 'on' : 'off'} onChange={(e) => setCfg({ ...cfg, close: e.target.value === 'on' })}><option value="off">No, only compare</option><option value="on">Yes, also close the dates</option></select>
        </Field>
        {!cfg.url && <p className="muted-note">Not connected. Follow docs/SECOND-SHEET.md, paste the link here, and press Save and read.</p>}
        {dirty && cfg.url && <p className="muted-note">Press Save and read to use these changes.</p>}
        {status && (status.ok
          ? <p className="muted-note">Last read {timeAgo(status.at)}: {status.days} day{status.days === 1 ? '' : 's'} with guests, {status.stays} stay{status.stays === 1 ? '' : 's'} found{status.noRoom ? `, ${status.noRoom} entr${status.noRoom === 1 ? 'y' : 'ies'} with no room written` : ''}.</p>
          : <Notice tone="danger" title={`The last read (${timeAgo(status.at)}) did not finish`}>{status.error ?? 'Unknown problem.'}</Notice>)}
        {status?.ok && status.unmatched.length > 0 && (
          <Notice tone="warning" title={`${status.unmatched.length} way${status.unmatched.length === 1 ? '' : 's'} of writing a room not matched yet`}>
            Say which room each one is. Pick "Not a room" for things like ALL IN. Until then those stays are left out of the comparison.
            <ul className="conflict-list">
              {status.unmatched.map((u) => (
                <li key={u.token}><code>{u.token}</code> ({u.count}×, for example “{u.sample}”){' '}
                  <select aria-label={`Room for ${u.token}`} value="" onChange={(e) => e.target.value !== '' && setAlias(u.token, e.target.value === '__none' ? '' : e.target.value)}>
                    <option value="">Choose a room…</option>
                    {st.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    <option value="__none">Not a room</option>
                  </select>
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {cfg.url && st.rooms.length > 0 && (
          <details className="muted-note"><summary>Connect each room to how the second sheet writes it</summary>
            <p>Type what that sheet writes for the room, like <code>b2</code> or <code>rm 5</code>, separated by commas. Rooms already matched by name need nothing here. Press away from the box to save.</p>
            <ul className="conflict-list">
              {st.rooms.map((r) => (
                <li key={`${r.id}:${textsOf(r.id)}`}>{r.name}{' '}
                  <input aria-label={`How the second sheet writes ${r.name}`} defaultValue={textsOf(r.id)} maxLength={200} placeholder="for example: b2, rm 5" disabled={busy}
                    onBlur={(e) => { if (e.target.value !== textsOf(r.id)) setRoomTexts(r.id, e.target.value) }} />
                </li>
              ))}
            </ul>
          </details>
        )}
        {Object.keys(cfg.aliases).length > 0 && (
          <details className="muted-note"><summary>Rooms you matched by hand ({Object.keys(cfg.aliases).length})</summary>
            <ul className="conflict-list">{Object.entries(cfg.aliases).map(([t, id]) => (
              <li key={t}><code>{t}</code> → {id ? (st.rooms.find((r) => r.id === id)?.name ?? id) : 'not a room'}{' '}<Button variant="ghost" onClick={() => { const { [t]: _x, ...rest } = cfg.aliases; const next = { ...cfg, aliases: rest }; setCfg(next); void run(next) }}>Remove</Button></li>
            ))}</ul>
          </details>
        )}
      </>}
    </Card>
  )
}
