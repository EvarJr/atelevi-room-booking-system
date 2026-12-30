import { useEffect, useState } from 'react'
import { ApiError, staffApi, type RoomCheckSheetStatus } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'

const ago = (t: number) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago` }

/** Super admin: the room check sheet, a spreadsheet the site writes with what the front desk checked (system, manual and final records side by side). */
export function RoomCheckCard() {
  const [url, setUrl] = useState(''), [saved, setSaved] = useState(''), [status, setStatus] = useState<RoomCheckSheetStatus | null>(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { staffApi.roomCheckSheet().then((r) => { setUrl(r.config.url); setSaved(r.config.url); setStatus(r.status); setReady(true) }).catch(() => setReady(true)) }, [])
  const run = async () => {
    setBusy(true); setError('')
    try {
      if (url !== saved) { await staffApi.saveRoomCheckSheet({ url: url.trim() }); setSaved(url.trim()) }
      if (!url.trim()) { setStatus(null); toast('Room check sheet disconnected'); return }
      const r = await staffApi.syncRoomCheckSheet(); setStatus(r.status); toast(r.status?.ok ? 'Room check sheet updated' : 'The room check sheet could not be updated. See the message below.')
    } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.') } finally { setBusy(false) }
  }
  return (
    <Card fold status={saved ? (status?.ok === false && status.at > 0 ? { text: 'Needs a look', tone: 'warn' } : { text: 'Connected', tone: 'ok' }) : { text: 'Not connected', tone: 'off' }} title="Room check sheet" sub="A spreadsheet the site writes with what the front desk checked: the system's record, the manual record (the basis) and the final record, one row per room and day.">
      {error && <Notice tone="danger" title={error} />}
      {ready && <>
        <Field label="Script link" hint="From the Apps Script inside the new room check spreadsheet: Deploy, then the web app URL, with ?key=YOUR-SECRET at the end. Keep it private. Nobody types in the sheet: the site writes it.">
          <input value={url} maxLength={600} placeholder="https://script.google.com/macros/s/…/exec?key=…" onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <div><Button disabled={busy || url === saved} onClick={() => void run()}>{busy ? 'Working…' : url.trim() ? 'Save and update' : 'Save'}</Button>{saved && url === saved && <> <Button variant="secondary" disabled={busy} onClick={() => void run()}>Update now</Button></>}</div>
        {!saved && <p className="muted-note">Not connected. Follow docs/ROOM-CHECK.md, paste the link here, and press Save and update.</p>}
        {status && status.at > 0 && (status.ok
          ? <p className="muted-note">Updated {ago(status.at)}{status.days ? `: ${status.days} day${status.days === 1 ? '' : 's'} sent` : ': nothing new to send'}. The site sends changes every few minutes by itself.</p>
          : <Notice tone="danger" title="The room check sheet could not be updated">{status.error}</Notice>)}
      </>}
    </Card>
  )
}
