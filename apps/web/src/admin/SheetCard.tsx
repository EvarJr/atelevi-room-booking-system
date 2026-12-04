// Super admin: connect the staff spreadsheet. Every room's booked dates in the sheet close that room for guests.
import { useCallback, useEffect, useState } from 'react'
import { timeAgo } from '@atelevi/domain/dates'
import { app } from '../state'
import { ApiError, staffApi, type SheetConfig, type SheetStatus } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'

export function SheetCard() {
  const st = app.use()
  const [cfg, setCfg] = useState<SheetConfig>({ url: '', dateOrder: 'mdy', names: {} })
  const [status, setStatus] = useState<SheetStatus | null>(null), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')

  const load = useCallback(async () => {
    try { const r = await staffApi.sheet(); setCfg(r.config); setStatus(r.status) } catch { setError('Could not load the sheet connection.') }
    setLoaded(true)
  }, [])
  // reload when a room is added, so a room's sheet name saved at creation is never overwritten by an older copy
  useEffect(() => { void load() }, [load, st.rooms.length])

  const run = async () => {
    setBusy(true); setError('')
    try {
      await staffApi.saveSheet({ ...cfg, url: cfg.url.trim(), names: Object.fromEntries(Object.entries(cfg.names).filter(([, v]) => v.trim())) })
      if (cfg.url.trim()) { const r = await staffApi.syncSheet(); setStatus(r.status); toast(r.status?.ok ? 'Sheet connected' : 'Saved, but the sheet could not be read') } else { setStatus(null); toast('Sheet disconnected') }
    } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save.') }
    finally { setBusy(false) }
  }

  if (!loaded) return null
  return (
    <Card title="Availability spreadsheet" sub="Keep your booking sheet as it is. Every date listed for a room closes that room for guests, and the site checks the sheet every minute.">
      <div className="sheet-card">
        <ol className="sheet-steps">
          <li><b>Your calendar sheet</b> (dates down the side, rooms across, coloured cells for bookings): add the availability script to that sheet, deploy it as a web app, and paste the web app link with its key below.</li>
          <li><b>A simple list</b> (columns Room, Check-in, Check-out): publish that tab as CSV with <b>File → Share → Publish to web</b> and paste the link below.</li>
          <li>Press <b>Save and check now</b>. Steps are in docs/SUPER-ADMIN.md.</li>
        </ol>
        <Field label="Link (web app or published CSV)"><input value={cfg.url} onChange={(e) => setCfg({ ...cfg, url: e.target.value })} placeholder="https://script.google.com/macros/s/…/exec?key=…" inputMode="url" /></Field>
        <Field label="Dates like 12/5/2026 mean"><select value={cfg.dateOrder} onChange={(e) => setCfg({ ...cfg, dateOrder: e.target.value as 'mdy' | 'dmy' })}><option value="mdy">December 5 (month first)</option><option value="dmy">May 12 (day first)</option></select></Field>
        <div className="sheet-names">
          <strong>How each room is written in the sheet</strong>
          <p className="row-sub">Leave a box empty to use the room's name. The room id works too.</p>
          {st.rooms.map((r) => (
            <label key={r.id} className="sheet-name"><span>{r.name}</span><input value={cfg.names[r.id] ?? ''} placeholder={r.name} maxLength={80} onChange={(e) => setCfg({ ...cfg, names: { ...cfg.names, [r.id]: e.target.value } })} /></label>
          ))}
        </div>
        {error && <Notice tone="danger" title={error} />}
        <div className="sheet-actions"><Button onClick={() => void run()} disabled={busy}>{busy ? 'Checking…' : 'Save and check now'}</Button></div>
        {status && (
          <div className="sheet-status" aria-live="polite">
            {status.ok
              ? <Notice tone="info" title={`Connected. Last checked ${timeAgo(status.at)}.`}>{status.rows} row{status.rows === 1 ? '' : 's'} read; {status.applied} booked period{status.applied === 1 ? '' : 's'} now closed for guests.</Notice>
              : <Notice tone="danger" title={status.error ?? 'The sheet could not be read.'}>The dates from the last good check are still in use. Last tried {timeAgo(status.at)}.</Notice>}
            {status.unmatched.length > 0 && <Notice tone="danger" title="These names are not a room, so their rows were skipped">{status.unmatched.join(', ')}. Change the name in the sheet or set it in the boxes above.</Notice>}
            {status.bad.length > 0 && <Notice tone="danger" title="Some rows could not be used">{status.bad.map((b) => `Row ${b.line}: ${b.reason}`).join('; ')}</Notice>}
          </div>
        )}
      </div>
    </Card>
  )
}
