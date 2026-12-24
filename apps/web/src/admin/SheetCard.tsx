// Super admin: connect the staff spreadsheet. Every room's booked dates in the sheet close that room for guests,
// and every room the sheet lists is checked against the rooms in the system.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, TriangleAlert } from 'lucide-react'
import { timeAgo } from '@atelevi/domain/dates'
import { app } from '../state'
import { dropDraft, hasDraft, readDraft, useDraft, writeDraft } from '../lib/drafts'
import { addRoom, setUnits } from '../lib/siteSync'
import { loadSheetNames, setSheetNames } from '../lib/sheetNames'
import { ApiError, staffApi, type SheetConfig, type SheetStatus } from '../lib/staffApi'
import { Button, Modal, Notice, Switch, toast } from '../ui'
import { Card, Field } from './kit'

const EMPTY: SheetConfig = { url: '', dateOrder: 'mdy', names: {}, checkout: 'night', textCounts: false, tabs: '', colors: '', parking: 'Spare' }
const isScript = (u: string) => u.trim().startsWith('https://script.google.com/')

const BUILDING = /\(\s*building\s*\d+\s*\)|\bbuilding\s*\d+\b/gi
const FLOOR = /\([^()]*\b(?:floor|flr)\b[^()]*\)/gi
const baseOf = (l: string) => l.replace(BUILDING, ' ').replace(FLOOR, ' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** A friendly name for the site: no building note, and no floor note unless two rooms would then look the same. */
const cleanName = (l: string, all: string[]) => {
  const noBuilding = l.replace(BUILDING, ' ').replace(/\s+/g, ' ').trim()
  const shared = all.filter((x) => baseOf(x) === baseOf(l)).length > 1
  return (shared ? noBuilding : noBuilding.replace(FLOOR, ' ').replace(/\s+/g, ' ').trim()) || l
}

const day = (iso: string, plus = 0) => new Date(Date.parse(iso + 'T00:00:00Z') + plus * 86_400_000).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
/** The months the calendar has been prepared for, and the gaps between them (a month nobody has filled in yet shows as open to guests). */
const gapsOf = (c: { from: string; to: string }[]) => c.slice(1).map((x, i) => ({ from: c[i].to, to: x.from })).filter((g) => g.to > g.from)

/** A line at the top of Rooms when the sheet has gained a room the system does not have (for example a new month with a new room). */
export function SheetAlert() {
  const st = app.use(); const [status, setStatus] = useState<SheetStatus | null>(null), [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => { staffApi.sheet().then((r) => { setStatus(r.status); setNames(r.config.names ?? {}) }).catch(() => undefined) }, [st.rooms.length])
  const missing = (status?.sheetRooms ?? []).filter((x) => !x.roomId).length
  // one spreadsheet name linked to more than one room (for example a copy that kept its original's link)
  const canon = (l: string) => l.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b(?:rms?|rooms?)\s*(?=\d)/g, 'room ').replace(/\s+/g, ' ')
  const owners = new Map<string, { label: string; ids: string[] }>()
  for (const [id, v] of Object.entries(names)) for (const l of v.split(';')) { const k = canon(l); if (!k) continue; const o = owners.get(k) ?? { label: l.trim(), ids: [] }; if (!o.ids.includes(id)) o.ids.push(id); owners.set(k, o) }
  const shared = [...owners.values()].filter((o) => o.ids.length > 1 && o.ids.every((id) => st.rooms.some((r) => r.id === id)))
  return (
    <>
      {shared.length > 0 && (
        <Notice tone="warning" title={`${shared.length} spreadsheet name${shared.length === 1 ? ' is' : 's are'} linked to more than one room`}>
          {shared.map((o) => `${o.label}: ${o.ids.map((id) => st.rooms.find((r) => r.id === id)?.name ?? id).join(' and ')}`).join('. ')}. The booking sheet can only mean one of them. Open each room's Setup tab and keep the name on the right room only.
        </Notice>
      )}
      {status?.ok && missing > 0 && <Notice tone="danger" title={`${missing} room${missing === 1 ? '' : 's'} in your spreadsheet ${missing === 1 ? 'has' : 'have'} no room here yet`}>Guests cannot book {missing === 1 ? 'it' : 'them'} until you create {missing === 1 ? 'it' : 'them'}. Open "Availability spreadsheet" below and press "Create the missing rooms".</Notice>}
    </>
  )
}

/** Pick which room in the spreadsheet this room is (or type a name that is not in the list). */
export function SheetRoomSelect({ value, options, onChange, label }: { value: string; options: { label: string; note?: string; disabled?: boolean }[]; onChange: (label: string) => void; label: string }) {
  const [typing, setTyping] = useState(false), [draft, setDraft] = useState(value), done = useRef(false)
  const known = options.some((o) => o.label === value)
  if (typing) {
    const commit = () => { if (done.current) return; done.current = true; setTyping(false); if (draft.trim() !== value) onChange(draft.trim()) }
    return <input aria-label={label} autoFocus value={draft} maxLength={300} placeholder="Name as written in the sheet" onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { done.current = true; setTyping(false) } }} />
  }
  return (
    <select aria-label={label} value={value ? (known ? value : '__custom') : ''} onChange={(e) => {
      const v = e.target.value
      if (v === '__type') { done.current = false; setDraft(value); setTyping(true) } else if (v !== '__custom') onChange(v)
    }}>
      <option value="">Same as the room's name</option>
      {options.map((o) => <option key={o.label} value={o.label} disabled={o.disabled}>{o.label}{o.note ? ` (${o.note})` : ''}</option>)}
      {value && !known && <option value="__custom">{value} (typed)</option>}
      <option value="__type">Type a different name…</option>
    </select>
  )
}

/** In a room's own editor: choose which room in the spreadsheet it is. Saves at once and re-checks the sheet. */
export function RoomSheetLink({ roomId }: { roomId: string }) {
  const st = app.use()
  const [cfg, setCfg] = useState<SheetConfig | null>(null), [status, setStatus] = useState<SheetStatus | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { staffApi.sheet().then((r) => { setCfg({ ...EMPTY, ...r.config }); setStatus(r.status) }).catch(() => setError('Could not load the sheet connection.')) }, [])
  if (error) return <p className="muted-note">{error}</p>
  if (!cfg) return null
  if (!cfg.url) return <p className="muted-note">Connect your spreadsheet first (Rooms, then Availability spreadsheet) and this room can be linked to one of its rooms.</p>
  const rooms = status?.sheetRooms ?? []
  if (!rooms.length) return <p className="muted-note">Press "Save and check now" in the Availability spreadsheet card, so the sheet's rooms can be listed here.</p>
  const nameOf = (id: string | null) => st.rooms.find((r) => r.id === id)?.name ?? ''
  const mine = rooms.filter((x) => x.roomId === roomId)
  const change = async (label: string) => {
    setBusy(true); setError('')
    try {
      // start from the newest saved copy, so a link just changed on another room (an identical room next to this one) is never written over
      const fresh = { ...EMPTY, ...(await staffApi.sheet()).config }
      const names = { ...fresh.names }; if (label) names[roomId] = label; else delete names[roomId]
      await staffApi.saveSheet({ ...fresh, names }); setCfg({ ...fresh, names }); const r = await staffApi.syncSheet(); setStatus(r.status); void loadSheetNames(); toast(label ? 'Linked to the spreadsheet room' : 'Link removed') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save.') }
    finally { setBusy(false) }
  }
  return (
    <Field label="Room in your spreadsheet" hint="Choose which room of the sheet this is. Its booked dates then close this room for guests.">
      <div className="sheet-link">
        <SheetRoomSelect label="Room in your spreadsheet" value={cfg.names[roomId] ?? ''} onChange={(v) => void change(v)}
          options={rooms.map((x) => ({ label: x.name, disabled: !!x.roomId && x.roomId !== roomId, note: x.roomId && x.roomId !== roomId ? `already used by ${nameOf(x.roomId)}` : undefined }))} />
        <small>{busy ? 'Checking the sheet…' : mine.length ? `Linked to: ${mine.map((x) => x.name).join('; ')}` : 'Not linked to a room in the sheet yet, so its dates are never closed.'}</small>
      </div>
    </Field>
  )
}

/** A guess from names like "B1(2-3pax)" or "B6 (8 pax)"; staff can change it. */
const guessSleeps = (label: string) => {
  const range = /(\d+)\s*[-–]\s*(\d+)/.exec(label); if (range) return Math.min(20, Math.max(+range[1], +range[2]))
  const pax = /(\d+)\s*pax/i.exec(label); return pax ? Math.min(20, Math.max(1, +pax[1])) : 2
}

/** The colours the calendar really uses, read from the sheet: tick every one that means booked. Nothing ticked = any colour counts. */
function BookedColors({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [seen, setSeen] = useState<{ hex: string; count: number; room: string; date: string; text: string }[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const chosen = value.split(',').map((c) => c.trim().replace('#', '').toLowerCase()).filter((c) => /^[0-9a-f]{6}$/.test(c))
  const toggle = (hex: string) => { const h = hex.replace('#', ''); onChange((chosen.includes(h) ? chosen.filter((c) => c !== h) : [...chosen, h]).join(',')) }
  const read = async () => { setBusy(true); setError(''); try { setSeen((await staffApi.sheetColors()).colors) } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not read the sheet.') } finally { setBusy(false) } }
  const rows = [...(seen ?? []).map((c) => ({ ...c, here: true })), ...chosen.filter((h) => !(seen ?? []).some((c) => c.hex === `#${h}`)).map((h) => ({ hex: `#${h}`, count: 0, room: '', date: '', text: '', here: false }))]
  return (
    <div className="sheet-colors">
      <div className="sheet-colors__head"><strong>Colours that mean booked</strong><Button variant="secondary" onClick={() => void read()} disabled={busy}>{busy ? 'Reading the sheet…' : seen ? 'Read the sheet again' : 'Show the colours in my sheet'}</Button></div>
      <p className="row-sub">Tick every colour your team uses for a booking (a paid stay and a reserved stay can have different colours). With none ticked, any coloured cell counts as booked.</p>
      {error && <Notice tone="warning" title="Could not read the colours">{error}</Notice>}
      {rows.length > 0 && <ul className="sheet-colors__list">{rows.map((c) => (
        <li key={c.hex}><label>
          <input type="checkbox" checked={chosen.includes(c.hex.replace('#', ''))} onChange={() => toggle(c.hex)} />
          <span className="sheet-colors__chip" style={{ background: c.hex }} aria-hidden="true" />
          <span><b>{c.hex}</b>{c.here ? <small>{c.count} cell{c.count === 1 ? '' : 's'}{c.room ? ` · for example ${c.room}, ${c.date}${c.text ? `, "${c.text}"` : ''}` : ''}</small> : <small>Saved, but not seen in the sheet right now</small>}</span>
        </label></li>
      ))}</ul>}
      {seen && !seen.length && <small>No coloured room cells were found. Check the tab names below.</small>}
      <details><summary>Type colour codes instead</summary><Field label="Colour codes" hint="Like ff9900, separated by commas."><input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Any colour" /></Field></details>
    </div>
  )
}

export function SheetCard() {
  const st = app.use()
  const [cfg, setCfg] = useState<SheetConfig>(EMPTY)
  const [status, setStatus] = useState<SheetStatus | null>(null), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [adding, setAdding] = useState(() => hasDraft('sheet:adding'))
  const saved = useRef<SheetConfig>(EMPTY), first = useRef(true)
  useEffect(() => { if (adding) writeDraft('sheet:adding', true); else dropDraft('sheet:adding') }, [adding])

  const load = useCallback(async () => {
    try {
      const r = await staffApi.sheet(); const server = { ...EMPTY, ...r.config }; saved.current = server; setSheetNames(r.config.names ?? {}, r.status?.sheetRooms)
      // unsaved edits come back; room names saved meanwhile (a room created from here) are never overwritten by an older copy
      const d = readDraft<SheetConfig>('sheet:cfg')
      setCfg(d ? { ...d, names: { ...server.names, ...d.names } } : server); if (d && first.current) toast('Restored your unsaved changes')
      setStatus(r.status)
    } catch { setError('Could not load the sheet connection.') }
    first.current = false; setLoaded(true)
  }, [])
  useEffect(() => { if (!loaded) return; if (JSON.stringify(cfg) === JSON.stringify(saved.current)) dropDraft('sheet:cfg'); else writeDraft('sheet:cfg', cfg) }, [cfg, loaded])
  // reload when a room is added, so a room's sheet name saved at creation is never overwritten by an older copy
  useEffect(() => { void load() }, [load, st.rooms.length])

  const run = async (next: SheetConfig = cfg) => {
    setBusy(true); setError(''); setCfg(next)
    try {
      const clean = { ...next, url: next.url.trim(), names: Object.fromEntries(Object.entries(next.names).filter(([, v]) => v.trim())) }
      await staffApi.saveSheet(clean); saved.current = clean; setCfg(clean)
      if (next.url.trim()) { const r = await staffApi.syncSheet(); setStatus(r.status); void loadSheetNames(); toast(r.status?.ok ? 'Sheet checked' : 'Saved, but the sheet could not be read') } else { setStatus(null); toast('Sheet disconnected') }
    } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save.') }
    finally { setBusy(false) }
  }

  if (!loaded) return null
  const sheetRooms = status?.sheetRooms ?? [], missing = sheetRooms.filter((x) => !x.roomId), notInSheet = status?.missingInSheet ?? []
  const nameOf = (id: string | null) => st.rooms.find((r) => r.id === id)?.name ?? id ?? ''
  const labelsOf = (id: string) => sheetRooms.filter((x) => x.roomId === id).map((x) => x.name)
  const pick = (roomId: string, label: string) => { const n = { ...cfg.names }; if (label) n[roomId] = label; else delete n[roomId]; void run({ ...cfg, names: n }) }
  const linkTo = (roomId: string, label: string) => void run({ ...cfg, names: { ...cfg.names, [roomId]: cfg.names[roomId] ? `${cfg.names[roomId]}; ${label}` : label } })
  const options = (roomId: string) => sheetRooms.map((x) => ({ label: x.name, disabled: !!x.roomId && x.roomId !== roomId, note: x.roomId && x.roomId !== roomId ? `already used by ${nameOf(x.roomId)}` : undefined }))
  return (
    <Card fold status={cfg.url ? (status?.ok === false ? { text: 'Needs a look', tone: 'warn' } : { text: 'Connected', tone: 'ok' }) : { text: 'Not connected', tone: 'off' }} title="Availability spreadsheet" sub="Keep your booking sheet as it is. Every date booked for a room closes that room for guests, and the site checks the sheet every minute.">
      <div className="sheet-card">
        <ol className="sheet-steps">
          <li><b>Your calendar sheet</b> (dates down the side, rooms across, coloured cells for bookings): add the availability script to that sheet, deploy it as a web app, and paste the web app link with its key below.</li>
          <li><b>A simple list</b> (columns Room, Check-in, Check-out): publish that tab as CSV with <b>File → Share → Publish to web</b> and paste the link below.</li>
          <li>Press <b>Save and check now</b>. Steps are in docs/SUPER-ADMIN.md.</li>
        </ol>
        <Field label="Link (web app or published CSV)"><input value={cfg.url} onChange={(e) => setCfg({ ...cfg, url: e.target.value })} placeholder="https://script.google.com/macros/s/…/exec?key=…" inputMode="url" /></Field>
        <Field label="Dates like 12/5/2026 mean"><select value={cfg.dateOrder} onChange={(e) => setCfg({ ...cfg, dateOrder: e.target.value as 'mdy' | 'dmy' })}><option value="mdy">December 5 (month first)</option><option value="dmy">May 12 (day first)</option></select></Field>

        {isScript(cfg.url) && (
          <div className="sheet-names">
            <strong>How the calendar is read</strong>
            <Field label="The last coloured row of a stay is"><select value={cfg.checkout} onChange={(e) => setCfg({ ...cfg, checkout: e.target.value as 'night' | 'leave' })}><option value="night">The last night (the guest leaves the next morning)</option><option value="leave">The day the guest leaves</option></select></Field>
            <BookedColors value={cfg.colors} onChange={(v) => setCfg({ ...cfg, colors: v })} />
            <Field label="Tabs to read" hint="Tab names separated by commas. Leave empty to read every tab that has a year in its name."><input value={cfg.tabs} onChange={(e) => setCfg({ ...cfg, tabs: e.target.value })} placeholder="2026, Jan-Apr 2027" /></Field>
            <Switch checked={cfg.textCounts} label="Writing in a cell with no colour also means booked" onChange={(v) => setCfg({ ...cfg, textCounts: v })} />
          </div>
        )}

        <div className="sheet-names">
          <strong>Spare rooms (parking spots)</strong>
          <Field label="Names in the sheet that are only a parking spot" hint="Separated by commas, for example Spare, Extra. Put a booking under one of these names in the sheet while you decide its real room. It is never shown to guests, never blocks any room, and is never flagged as unknown. Move it to a real room's row when you are ready."><input value={cfg.parking} maxLength={300} onChange={(e) => setCfg({ ...cfg, parking: e.target.value })} placeholder="Spare" /></Field>
        </div>

        <div className="sheet-names">
          <strong>Which room in the sheet each room is</strong>
          <p className="row-sub">Choose the room from your spreadsheet for each of these. "Same as the room's name" works when they are written the same.</p>
          {st.rooms.map((r) => (
            <label key={r.id} className="sheet-name"><span>{r.name}</span>
              {sheetRooms.length > 0
                ? <SheetRoomSelect label={`Room in the sheet for ${r.name}`} value={cfg.names[r.id] ?? ''} options={options(r.id)} onChange={(v) => pick(r.id, v)} />
                : <input value={cfg.names[r.id] ?? ''} placeholder={r.name} maxLength={300} onChange={(e) => setCfg({ ...cfg, names: { ...cfg.names, [r.id]: e.target.value } })} />}
            </label>
          ))}
        </div>
        {error && <Notice tone="danger" title={error} />}
        <div className="sheet-actions"><Button onClick={() => void run()} disabled={busy}>{busy ? 'Checking…' : 'Save and check now'}</Button></div>

        {status && (
          <div className="sheet-status" aria-live="polite">
            {status.ok
              ? <Notice tone="info" title={`Connected. Last checked ${timeAgo(status.at)}.`}>{status.rows} row{status.rows === 1 ? '' : 's'} read;{(status.parked ?? 0) > 0 && ` ${status.parked} parked under a spare name (not blocking any room).`} {status.applied} booked period{status.applied === 1 ? '' : 's'} now closed for guests.{status.detailed && (status.detailed.withDetails > 0 ? ` Guest details found for ${status.detailed.withDetails} of ${status.detailed.stays} upcoming stays (shown on the Google Calendar).` : ' No guest details found in the sheet yet: update the availability feed script (Details column) so the Google Calendar can show them.')}</Notice>
              : <Notice tone="danger" title={status.error ?? 'The sheet could not be read.'}>The dates from the last good check are still in use. Last tried {timeAgo(status.at)}.</Notice>}
            {status.bad.length > 0 && <Notice tone="danger" title="Some rows could not be used">{status.bad.map((b) => `Row ${b.line}: ${b.reason}`).join('; ')}</Notice>}
          </div>
        )}

        {status?.ok && (status.coverage?.length ?? 0) > 0 && (
          <div className="sheet-status">
            <Notice tone="info" title="The calendar covers">{status.coverage!.map((c) => `${day(c.from)} to ${day(c.to, -1)}`).join(' · ')}. A month filled in later is picked up on its own within a minute.</Notice>
            {gapsOf(status.coverage!).length > 0 && <Notice tone="danger" title="No calendar for these dates yet, so guests see them as open">{gapsOf(status.coverage!).map((g) => `${day(g.from)} to ${day(g.to, -1)}`).join(' · ')}</Notice>}
          </div>
        )}

        {status?.ok && sheetRooms.length > 0 && (
          <div className="room-check">
            <strong>Room check</strong>
            <p className={missing.length ? 'room-check-sum bad' : 'room-check-sum good'}>
              {missing.length
                ? <><TriangleAlert size={16} /> {missing.length} of {sheetRooms.length} rooms in the sheet {missing.length === 1 ? 'has' : 'have'} no room in the system. Guests cannot book {missing.length === 1 ? 'it' : 'them'} yet, and {missing.length === 1 ? 'its' : 'their'} dates in the sheet are not used.</>
                : <><Check size={16} /> All {sheetRooms.length} rooms in the sheet have a room in the system.</>}
            </p>
            <ul className="room-check-list">
              {sheetRooms.map((x) => (
                <li key={x.name} className={x.roomId ? 'ok' : 'miss'}>
                  <span>{x.roomId ? <Check size={14} /> : <TriangleAlert size={14} />} {x.name}</span>
                  <small>{x.roomId ? `Room: ${nameOf(x.roomId)}` : 'No room in the system'}{x.also && x.also.length > 0 ? ` · also written: ${x.also.join('; ')}` : ''}</small>
                  {!x.roomId && (
                    <select aria-label={`Link ${x.name} to a room`} value="" onChange={(e) => { if (e.target.value) linkTo(e.target.value, x.name) }} disabled={busy}>
                      <option value="">It is one of my rooms…</option>
                      {st.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}{labelsOf(r.id).length ? ` (now linked to ${labelsOf(r.id)[0]})` : ''}</option>)}
                    </select>
                  )}
                </li>
              ))}
            </ul>
            {missing.length > 0 && <Button onClick={() => setAdding(true)}>Create the {missing.length} missing room{missing.length === 1 ? '' : 's'}</Button>}
            {notInSheet.length > 0 && (
              <Notice tone="danger" title="These rooms are in the system but not in the sheet, so their dates are never closed">
                {notInSheet.map((r) => r.name).join(', ')}. Set the name used in the sheet in the boxes above, or hide the room if it is not real.
              </Notice>
            )}
          </div>
        )}
      </div>
      {adding && <CreateMissing labels={missing.map((x) => x.name)} onClose={() => setAdding(false)} onDone={async () => { setAdding(false); try { const r = await staffApi.syncSheet(); setStatus(r.status) } catch { /* the next check updates it */ } }} />}
    </Card>
  )
}

/** Make a room for every sheet room that has none. One price for all to start; each can be changed here or later in Pricing. */
function CreateMissing({ labels, onClose, onDone }: { labels: string[]; onClose: () => void; onDone: () => void }) {
  const initialRows = labels.map((l) => ({ label: l, name: cleanName(l, labels), sleeps: guessSleeps(l), rate: 0 }))
  const dkey = `create-missing:${labels.join('|').length}:${labels[0] ?? ''}`
  const [rows, setRows] = useDraft(dkey, initialRows)
  const [all, setAll] = useState(0), [busy, setBusy] = useState(false), [done, setDone] = useState(0), [error, setError] = useState('')
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const st = app.use()
  // rooms that are set up the same way can join one listing: guests see it once, and it stays open while any of them is free
  const listings = st.published.rooms.filter((r) => st.rooms.some((x) => x.id === r.id))
  const [group, setGroup] = useState('')
  const lead = listings.find((r) => r.id === group)
  const ok = rows.every((r) => r.name.trim().length >= 2 && (lead || r.rate >= 1))
  const go = async () => {
    setBusy(true); setError(''); let n = 0
    const made: string[] = []
    try {
      for (const r of rows) { made.push(await addRoom({ name: r.name.trim(), capacity: lead ? lead.capacity : r.sleeps, maxExtra: lead ? lead.maxExtra : 0, extraFee: lead ? lead.extraFee : 0, rate: lead ? Math.min(...Object.values(lead.rates)) : r.rate, sheetName: r.label })); n++; setDone(n) }
      if (lead) await setUnits(lead.id, [...(lead.units ?? []), ...made])
      dropDraft(dkey); toast(`${n} room${n === 1 ? '' : 's'} added. They stay hidden until you switch them to Shown.`); onDone()
    } catch (e) { setError(`${n} room${n === 1 ? '' : 's'} added, then it stopped: ${e instanceof ApiError ? e.text : 'check your connection'}. Press Create again to add the rest.`); setRows((rs) => rs.slice(n)); setDone(0) }
    finally { setBusy(false) }
  }
  return (
    <Modal title="Create the missing rooms" onClose={busy ? () => undefined : onClose} wide>
      <div className="form-grid">
        <p className="row-sub">Each room starts hidden from guests. Check the name and what it sleeps (guessed from the sheet's name, so fix any that are wrong), and set a price per night: one price for any number of guests, refined later in Pricing. Press Skip on any row that is not a real room. The sheet name is kept, so its dates connect straight away.</p>
        <Field label="Price per night for every room below (₱)"><input type="number" min={0} value={all || ''} onChange={(e) => { const v = Math.max(0, Math.round(Number(e.target.value) || 0)); setAll(v); setRows((rs) => rs.map((r) => ({ ...r, rate: v }))) }} placeholder="Fill all at once" /></Field>
        {listings.length > 0 && (
          <Field label="Are these the same as one of your rooms?" hint="If they are set up exactly like another room (B1, B2, B3...), choose it. Guests see that room once, and it stays open while any of them is free.">
            <select aria-label="Identical to" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">No, each is its own room</option>{listings.map((r) => <option key={r.id} value={r.id}>Same as {st.rooms.find((x) => x.id === r.id)?.name ?? r.id}</option>)}</select>
          </Field>
        )}
        {lead && <Notice tone="info" title={`These rooms use ${st.rooms.find((x) => x.id === lead.id)?.name}'s prices, photos and details`}>Only the names below are kept, so staff can tell them apart. The sleeps and price boxes are ignored.</Notice>}
        <div className="create-rooms">
          <div className="create-rooms-head"><span>Name on the site</span><span>Sleeps</span><span>Price (₱)</span></div>
          {rows.map((r, i) => (
            <div className="create-rooms-row" key={r.label}>
              <label><input aria-label={`Name for ${r.label}`} value={r.name} maxLength={80} onChange={(e) => set(i, { name: e.target.value })} /><small>Sheet: {r.label}</small></label>
              <input type="number" aria-label={`Sleeps in ${r.label}`} min={1} max={20} value={r.sleeps} onChange={(e) => set(i, { sleeps: Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />
              <span className="create-price"><input type="number" aria-label={`Price for ${r.label}`} min={1} value={r.rate || ''} onChange={(e) => set(i, { rate: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /><button type="button" className="sel-remove" aria-label={`Skip ${r.label}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>Skip</button></span>
            </div>
          ))}
        </div>
        {error && <Notice tone="danger" title={error} />}
        <div className="sel-actions"><Button onClick={() => void go()} disabled={!ok || busy || rows.length === 0}>{busy ? `Creating… ${done} of ${rows.length}` : `Create ${rows.length} room${rows.length === 1 ? '' : 's'}`}</Button><Button variant="ghost" onClick={() => { dropDraft(dkey); onClose() }} disabled={busy}>Cancel</Button></div>
      </div>
    </Modal>
  )
}
