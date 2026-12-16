import { useEffect, useState } from 'react'
import { ApiError, staffApi, type BoardStatus } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'

const ago = (t: number) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago` }

/** Super admin: the staff board, a spreadsheet the site writes with every booking (site, booking sheet, second sheet), merged, coloured, with collisions noted. */
export function BoardCard() {
  const [seen, setSeen] = useState<{ at: number; date: string; cleared: boolean; ok: boolean; text: string } | null>(null)
  const [url, setUrl] = useState(''), [saved, setSaved] = useState(''), [status, setStatus] = useState<BoardStatus | null>(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [edit, setEdit] = useState<{ on: boolean; key: string | null }>({ on: false, key: null })
  useEffect(() => { staffApi.board().then((r) => { setUrl(r.config.url); setSaved(r.config.url); setStatus(r.status); setEdit(r.edit ?? { on: false, key: null }); setSeen(r.seen ?? null); setReady(true) }).catch(() => setError('Could not load this. Try again in a moment.')) }, [])
  const run = async () => {
    setBusy(true); setError('')
    try {
      if (url !== saved) { await staffApi.saveBoard({ url: url.trim() }); setSaved(url.trim()) }
      if (!url.trim()) { setStatus(null); toast('Staff board disconnected'); return }
      const r = await staffApi.syncBoard(); setStatus(r.status); toast(r.status?.ok ? 'Staff board updated' : 'The staff board could not be updated. See the message below.')
    } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.') } finally { setBusy(false) }
  }
  const editKey = async (on: boolean) => {
    setBusy(true); setError('')
    try { setEdit(await staffApi.boardEditKey(on)); toast(on ? 'Editing in the sheet is on. Copy the key into the script.' : 'Editing in the sheet is off') } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.') } finally { setBusy(false) }
  }
  const copy = () => { if (edit.key) void navigator.clipboard?.writeText(edit.key).then(() => toast('Key copied')).catch(() => undefined) }
  const dirty = url !== saved
  return (
    <Card fold status={saved ? (status?.ok === false ? { text: 'Needs a look', tone: 'warn' } : { text: 'Connected', tone: 'ok' }) : { text: 'Not connected', tone: 'off' }} title="Staff board" sub="A spreadsheet the site fills in for the staff: every booking from the site, the booking sheet and the second sheet, shown like the booking sheet (dates down the side, rooms across the top, one tab per month), plus three tables: today's cleaning and arrivals, all bookings with filters, and collisions. Coloured cells hold the guest details, one merged cell per stay, and a room with two guests on the same night turns red with a note." action={<Button variant="secondary" disabled={busy || !saved} onClick={() => void run()}>Update now</Button>}>
      {error && <Notice tone="danger" title={error} />}
      {ready && <>
        <Field label="Script link" hint="From the Apps Script inside the new board spreadsheet: Deploy, then the web app URL, with ?key=YOUR-SECRET at the end. Nobody types in the board: the site rewrites it.">
          <input value={url} maxLength={600} placeholder="https://script.google.com/macros/s/…/exec?key=…" onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <div><Button disabled={busy || !dirty} onClick={() => void run()}>{busy ? 'Working…' : url.trim() ? 'Save and update' : 'Save'}</Button></div>
        {!saved && <p className="muted-note">Not connected. Follow docs/BOARD.md, paste the link here, and press Save and update.</p>}
        {edit.on && <p className="muted-note">{seen ? `Last change received from the sheet ${ago(seen.at)}: ${seen.cleared ? 'a stay was cleared' : 'a stay was typed'} on ${seen.date}. ${seen.text}` : 'No change has reached the site from the sheet yet. If you edited the sheet and this stays empty, run checkEditing in the sheet script.'}</p>}
        {status && status.at > 0 && (status.ok
          ? <p className="muted-note">Updated {ago(status.at)}: {status.stays} booking{status.stays === 1 ? '' : 's'} across {status.months} months{status.rebuilt ? `, ${status.rebuilt} month tab${status.rebuilt === 1 ? '' : 's'} redrawn` : ', nothing needed redrawing'}.{status.pending ? ` ${status.pending} more month tab${status.pending === 1 ? '' : 's'} will be drawn over the next minutes.` : ''} It then follows every change within about a minute.</p>
          : <Notice tone="danger" title="The staff board could not be updated">{status.error}</Notice>)}
        <div className="board-edit">
          <h4 className="conflict-h">Editing in the sheet</h4>
          <p className="muted-note">Lets staff move a stay to another room from the MOVE A STAY tab of the board: they pick a room in a yellow cell and the site checks it, moves the stay everywhere and writes the answer next to it. It uses a key that only the sheet's script knows. Give staff Editor access to the board sheet; only that yellow column can be typed in. Whatever staff change on the board (a stay moved, added, shortened or removed) also decides which rooms guests can book: a room the board shows free is open to guests, and one it shows taken is closed.</p>
          {edit.on && edit.key
            ? <>
                <Field label="Edit key" hint="Paste it into the script as EDIT_KEY, then run setupEditing once (steps in docs/BOARD.md). Keep it private."><input readOnly value={edit.key} onFocus={(e) => e.currentTarget.select()} /></Field>
                <div className="move-row"><Button variant="secondary" onClick={copy}>Copy key</Button><Button variant="ghost" disabled={busy} onClick={() => void editKey(true)}>Make a new key</Button><Button variant="ghost" disabled={busy} onClick={() => void editKey(false)}>Switch off</Button></div>
              </>
            : <div><Button variant="secondary" disabled={busy || !saved} onClick={() => void editKey(true)}>Switch on editing in the sheet</Button></div>}
        </div>
      </>}
    </Card>
  )
}
