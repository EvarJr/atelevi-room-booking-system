import { useEffect, useState } from 'react'
import { timeAgo } from '@atelevi/domain/dates'
import { app } from '../state'
import { ApiError, staffApi, type GridConfig, type GridStatus } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'
import { fullRoomName, sheetNames } from '../lib/sheetNames'
import { roomMeta } from '../lib/roomMeta'

/** The same way the Worker reads a room text: "RM-2", "Rm 2" and "Room 2" are one. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b(?:rms?|rooms?)\s*(?=\d)/g, 'room ').replace(/\b(?:rms?|rooms)\b/g, 'room').replace(/\s+/g, ' ').trim()

const EMPTY: GridConfig = { url: '', lastDay: 'leave', aliases: {}, close: false }

/** Choose one or more rooms for a text of the second sheet (a booking written once can cover several rooms). */
function RoomsPicker({ value, rooms, label, onApply, disabled, none = true }: { value: string[]; rooms: { id: string; label: string }[]; label: string; onApply: (ids: string[]) => void; disabled?: boolean; none?: boolean }) {
  const [draft, setDraft] = useState(value), [open, setOpen] = useState(false)
  const names = value.map((id) => rooms.find((r) => r.id === id)?.label).filter(Boolean)
  const same = draft.slice().sort().join() === value.slice().sort().join()
  return (
    <details className="rooms-picker" open={open} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setOpen(o); if (o) setDraft(value) }}>
      <summary aria-label={label}>{names.length ? names.join(' + ') : 'Choose rooms…'}</summary>
      <div className="rooms-picker__list">
        {rooms.map((r) => (
          <label key={r.id} className="rooms-picker__row"><input type="checkbox" checked={draft.includes(r.id)} disabled={disabled} onChange={() => setDraft((d) => (d.includes(r.id) ? d.filter((x) => x !== r.id) : [...d, r.id]))} /><span>{r.label}</span></label>
        ))}
      </div>
      <div className="rooms-picker__actions">
        <Button variant="secondary" disabled={disabled || !draft.length || same} onClick={() => { setOpen(false); onApply(draft) }}>Use {draft.length > 1 ? `these ${draft.length} rooms` : 'this room'}</Button>
        {none && <Button variant="ghost" disabled={disabled} onClick={() => { setOpen(false); onApply([]) }}>Not a room</Button>}
      </div>
    </details>
  )
}

/** Super admin: connect the second spreadsheet (a calendar page per month). It is only read, and compared with the site and the first sheet. */
export function GridCard() {
  const st = app.use(), meta = roomMeta.use(), sheet = sheetNames.use()
  const nameOf = (r: { id: string; name: string; floor?: string; floorNote?: string }) => fullRoomName(r, meta[r.id]?.label, sheet[r.id])
  const roomOpts = st.rooms.map((r) => ({ id: r.id, label: nameOf(r) }))
  const [cfg, setCfg] = useState<GridConfig>(EMPTY), [status, setStatus] = useState<GridStatus | null>(null), [saved, setSaved] = useState(EMPTY), [busy, setBusy] = useState(false), [error, setError] = useState(''), [ready, setReady] = useState(false)
  useEffect(() => { staffApi.grid().then((r) => { setCfg(r.config); setSaved(r.config); setStatus(r.status); setReady(true) }).catch(() => setError('Could not load this. Try again in a moment.')) }, [])
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.')
  const save = async (next: GridConfig) => { await staffApi.saveGrid(next); setSaved(next) }
  const run = async (next = cfg) => {
    setBusy(true); setError('')
    try { await save(next); const r = await staffApi.syncGrid(); setStatus(r.status); toast(r.status?.ok ? 'Second sheet read' : 'The second sheet could not be read. See the message below.') } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const setAlias = (token: string, id: string) => { const next = { ...cfg, aliases: { ...cfg.aliases, [token]: id } }; setCfg(next); void run(next) }
  const [newText, setNewText] = useState(''), [newRooms, setNewRooms] = useState<string[]>([])
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved)
  return (
    <Card fold status={cfg.url ? (status?.ok === false ? { text: 'Needs a look', tone: 'warn' } : { text: 'Connected', tone: 'ok' }) : { text: 'Not connected', tone: 'off' }} title="Second spreadsheet" sub="A spreadsheet with a calendar page per month and each guest's name, pax and room in the day boxes. It is read only: the site never changes it. Its stays are merged with the site's bookings and the booking sheet on the Google Calendar, and you are warned about room collisions." action={cfg.url ? <Button variant="secondary" disabled={busy} onClick={() => void run()}>{busy ? 'Reading…' : dirty ? 'Save and read' : 'Read now'}</Button> : undefined}>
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
            Say which room each one is, here or in the room's own page (Spreadsheet section). Pick "Not a room" for things like ALL IN. Until then those stays are left out of the comparison.
            <ul className="conflict-list">
              {status.unmatched.map((u) => (
                <li key={u.token}><code>{u.token}</code> ({u.count}×, for example “{u.sample}”){' '}
                  <RoomsPicker label={`Rooms for ${u.token}`} value={[]} rooms={roomOpts} disabled={busy} onApply={(ids) => setAlias(u.token, ids.join(','))} />
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {status?.ok && (status.seen ?? []).some((x) => x.ignored && /^(room \d+|b ?\d+)$/.test(x.token)) && (
          <Notice tone="warning" title="Some texts that look like rooms are marked “not a room”">
            Their bookings are left out. {(status.seen ?? []).filter((x) => x.ignored && /^(room \d+|b ?\d+)$/.test(x.token)).map((x) => `${x.token} (${x.count}×)`).join(', ')}. Open “Check every room text” below and pick the room for each.
          </Notice>
        )}
        {status?.ok && (status.noRoomList?.length ?? 0) > 0 && (
          <details className="muted-note"><summary>{status.noRoom} entr{status.noRoom === 1 ? 'y has' : 'ies have'} no room the reader could find. See examples</summary>
            <p>If one of these shows a room written in a way the system does not know (for example “ATH FLOOR”), add it below. It is then read as that room everywhere.</p>
            <p>Click the part of an entry that is the room, then choose which room it actually is.</p>
            <ul className="conflict-list">{status.noRoomList!.map((x) => (
              <li key={x.line}>{x.date}:{' '}
                {x.line.split(' / ').map((seg) => seg.replace(/["“”]/g, '').trim()).filter((seg) => seg && !/\b(?:pax|persons?|guests?|ppl|people|adults?)\b/i.test(seg) && !/^\d+(?:\s*\+\s*\d+)?$/.test(seg)).map((seg) => (
                  <button type="button" key={seg} className={`text-chip ${norm(seg) === norm(newText) ? 'text-chip--on' : ''}`} onClick={() => setNewText(seg)}>{seg}</button>
                ))}
              </li>
            ))}</ul>
            <form className="sheet-link__type" onSubmit={(e) => { e.preventDefault(); const t = norm(newText); if (t && newRooms.length) { setNewText(''); setNewRooms([]); setAlias(t, newRooms.join(',')) } }}>
               <input aria-label="A room text to add" value={newText} maxLength={60} placeholder="Click a part above, or type it" onChange={(e) => setNewText(e.target.value)} />
              <RoomsPicker label="Rooms for that text" value={newRooms} rooms={roomOpts} disabled={busy} none={false} onApply={(ids) => setNewRooms(ids)} />
              <Button type="submit" variant="secondary" disabled={busy || !newText.trim() || !newRooms.length}>Add</Button>
            </form>
          </details>
        )}
        {status?.ok && (status.seen?.length ?? 0) > 0 && (
          <details className="muted-note"><summary>Check every room text the second sheet uses ({status.seen!.length})</summary>
            <p>This is how each text was read. Nothing is decided without you: change any row, or choose “Not a room” for things that are not rooms.</p>
            <ul className="conflict-list">
              {status.seen!.map((x) => (
                <li key={x.token}><code>{x.token}</code> ({x.count}×){' '}
                  <RoomsPicker label={`Rooms for ${x.token}`} value={x.ignored ? [] : (x.roomIds ?? (x.roomId ? [x.roomId] : []))} rooms={roomOpts} disabled={busy} onApply={(ids) => setAlias(x.token, ids.join(','))} />{!(x.token in cfg.aliases) && x.roomId ? <small> matched by name</small> : null}{x.ignored ? <small> not a room</small> : null}
                </li>
              ))}
            </ul>
          </details>
        )}
        {Object.keys(cfg.aliases).length > 0 && (
          <details className="muted-note"><summary>Rooms you matched by hand ({Object.keys(cfg.aliases).length})</summary>
            <ul className="conflict-list">{Object.entries(cfg.aliases).map(([t, id]) => (
              <li key={t}><code>{t}</code> → {id ? id.split(',').map((one) => { const r = st.rooms.find((x) => x.id === one); return r ? nameOf(r) : one }).join(' + ') : 'not a room'}{' '}<Button variant="ghost" onClick={() => { const { [t]: _x, ...rest } = cfg.aliases; const next = { ...cfg, aliases: rest }; setCfg(next); void run(next) }}>Remove</Button></li>
            ))}</ul>
          </details>
        )}
      </>}
    </Card>
  )
}

/** In a room's own editor: which texts of the second spreadsheet are this room. Saves at once and re-reads that sheet. */
export function RoomGridLink({ roomId }: { roomId: string }) {
  const meta = roomMeta.use(), sheet = sheetNames.use()
  const [cfg, setCfg] = useState<GridConfig | null>(null), [status, setStatus] = useState<GridStatus | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const st = app.use()
  const [typed, setTyped] = useState(''), [typedMsg, setTypedMsg] = useState('')
  useEffect(() => {
    staffApi.grid().then(async (r) => {
      setCfg(r.config); setStatus(r.status)
      // the list of room texts is filled by a read; if this one predates it, read now
      if (r.config.url && !r.status?.seen) { setBusy(true); try { setStatus((await staffApi.syncGrid()).status) } catch { /* the card below says what to do */ } finally { setBusy(false) } }
    }).catch(() => setError('Could not load the second spreadsheet.'))
  }, [])
  if (error && !cfg) return <p className="muted-note">{error}</p>
  if (!cfg) return null
  if (!cfg.url) return <p className="muted-note">Connect the second spreadsheet first (Rooms, then Availability sheet) and this room can be linked to how it writes the room.</p>
  const seen = status?.seen ?? []
  const idsOf = (v?: string | null) => (v ? v.split(',').filter(Boolean) : [])
  const mine = new Set([...seen.filter((x) => (x.roomIds ?? (x.roomId ? [x.roomId] : [])).includes(roomId)).map((x) => x.token), ...Object.entries(cfg.aliases).filter(([, v]) => idsOf(v).includes(roomId)).map(([t]) => t)])
  const nameOf = (id: string | null) => { const r = st.rooms.find((x) => x.id === id); return r ? fullRoomName(r, meta[r.id]?.label, sheet[r.id]) : '' }
  const apply = async (change: (a: Record<string, string>) => Record<string, string>) => {
    setBusy(true); setError('')
    try {
      // start from the newest saved copy, so a change made on another room or on the card is never written over
      const fresh = (await staffApi.grid()).config
      const next = { ...fresh, aliases: change(fresh.aliases) }
      await staffApi.saveGrid(next); setCfg(next); const r = await staffApi.syncGrid(); setStatus(r.status); toast('Saved. The second sheet was read again.') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save.') } finally { setBusy(false) }
  }
  /** A text the list does not have (a room nobody has booked yet): same reading as the Worker, and never one another room already has. */
  const typeIn = () => {
    const t = norm(typed)
    if (!t) return
    const owners = idsOf(cfg.aliases[t]).length ? idsOf(cfg.aliases[t]) : idsOf(seen.find((x) => x.token === t)?.roomIds?.join(',') ?? seen.find((x) => x.token === t)?.roomId)
    if (owners.length && !owners.includes(roomId)) { setTypedMsg(`“${t}” is already ${owners.map(nameOf).join(' + ')}. Remove it from that room first.`); return }
    if (mine.has(t)) { setTypedMsg(`“${t}” is already linked to this room.`); return }
    setTyped(''); setTypedMsg(''); add(t)
  }
  const add = (t: string) => void apply((a) => ({ ...a, [t]: roomId }))
  const remove = (t: string) => void apply((a) => { const rest = { ...a }; const others = idsOf(rest[t]).filter((x) => x !== roomId); if (rest[t] && others.length) rest[t] = others.join(','); else if (rest[t] === roomId) delete rest[t]; else rest[t] = ''; return rest })
  return (
    <Field label="Room in the second spreadsheet" hint="Choose how that sheet writes this room. A text already used by another room can't be picked here; remove it from that room first. Other rooms are never changed.">
      <div className="sheet-link">
        {error && <p className="muted-note">{error}</p>}
        {seen.length === 0
          ? <p className="muted-note">{busy ? 'Reading the second sheet…' : status?.ok ? 'The second sheet has no room texts yet.' : 'The second sheet has not been read yet. Press Read now on its card.'}</p>
          : <div className="option-list">
              {seen.map((x) => {
                const xs = x.roomIds ?? (x.roomId ? [x.roomId] : []), taken = xs.length > 0 && !xs.includes(roomId), on = mine.has(x.token)
                return (
                  <label key={x.token} className={`option ${on ? 'option--on' : ''}`} style={taken ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}>
                    <input type="checkbox" checked={on} disabled={busy || taken} onChange={() => (on ? remove(x.token) : add(x.token))} />
                    <span className="option__open"><strong>{x.token}</strong> <small>{x.count}× in the sheet{taken ? ` · already ${xs.map(nameOf).join(' + ')}` : ''}{x.ignored ? ' · marked “not a room”, tick to use it here' : ''}</small></span>
                  </label>
                )
              })}
            </div>}
        <form className="sheet-link__type" onSubmit={(e) => { e.preventDefault(); typeIn() }}>
          <input aria-label="Type how the second spreadsheet writes this room" value={typed} maxLength={60} disabled={busy} placeholder="Not in the list? Type it, like room 4" onChange={(e) => { setTyped(e.target.value); setTypedMsg('') }} />
          <Button type="submit" variant="secondary" disabled={busy || !typed.trim()}>Add</Button>
        </form>
        {typedMsg && <p className="muted-note">{typedMsg}</p>}
        <small>{busy ? 'Reading the second sheet…' : mine.size ? `Linked to: ${[...mine].join('; ')}` : 'Not linked yet, so its stays in that sheet are not matched to this room.'}</small>
      </div>
    </Field>
  )
}

/** At the top of Rooms: the second spreadsheet writes a room that no room here is linked to (for example a room added to that sheet later). */
export function GridAlert({ onOpen }: { onOpen: () => void }) {
  const st = app.use(), [status, setStatus] = useState<GridStatus | null>(null), [on, setOn] = useState(false)
  useEffect(() => { staffApi.grid().then((r) => { setOn(!!r.config.url); setStatus(r.status) }).catch(() => undefined) }, [st.rooms.length])
  const n = status?.unmatched.length ?? 0
  if (!on || !status?.ok || !n) return null
  const shown = status.unmatched.slice(0, 4).map((u) => u.token).join(', ')
  return (
    <Notice tone="danger" title={`${n} room${n === 1 ? '' : 's'} in the second spreadsheet ${n === 1 ? 'is' : 'are'} not linked to a room here`}>
      Written as {shown}{n > 4 ? ` and ${n - 4} more` : ''}. Their bookings are left out of the calendar and the collision check until each is linked. Open a room's Setup tab and tick it under Spreadsheet, or create the room first if it is new.{' '}
      <Button variant="secondary" onClick={onOpen}>Open the second spreadsheet</Button>
    </Notice>
  )
}
