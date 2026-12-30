import { TourEditor } from './TourEditor'
import { ReviewsAdmin } from './ReviewsAdmin'
import { videoOf, VIDEO_KIND_NAME } from '@atelevi/domain/video'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crop, Eye, GripVertical, ImagePlus, Star, Trash2, X } from 'lucide-react'
import { app, LIVE, moveRoom, setHotel, updateRoom } from '../state'
import { addIdenticalRooms, addRoom, deleteRoom, duplicateRoom, setUnits, uploadPicture } from '../lib/siteSync'
import { ApiError, staffApi } from '../lib/staffApi'
import { ClosedDatesCard } from './ClosedDates'
import { SplitStayCard } from './SplitStay'
import { SearchListingCard } from './SearchListing'
import { PetsCard } from './PetsAdmin'
import { loadSheetNames, sheetNames, withSheet } from '../lib/sheetNames'
import { loadRoomMeta, roomMeta, saveRoomMeta } from '../lib/roomMeta'
import { dropDraft, hasDraft, readDraft, useDraft, writeDraft } from '../lib/drafts'
import { RoomSheetLink, SheetAlert, SheetCard } from './SheetCard'
import { SheetWriteCard } from './SheetWrite'
import { GridAlert, GridCard, RoomGridLink } from './GridCard'
import { ConflictsCard, MovesCard } from './Conflicts'
import { BoardCard } from './BoardCard'
import { RoomCheckCard } from './RoomCheckCard'
import { MasterCard } from './MasterCard'
import type { PhotoFocus, RoomInfo } from '@atelevi/domain/types'
import { Brand, Button, Modal, Notice, Photo, RoomBadge, Switch, go, peso, toast } from '../ui'
import { FormatsCard } from './FormatsCard'
import { PhotoPlacement } from './PhotoPlacement'
import { buildMessage, isPlaceholderPage, messengerLink } from '../guest/message'
import { Card, Confirm, Field } from './kit'
import { LocationPicker } from '../guest/LocationPicker'
import { parsePlace } from '../guest/map'
import { DEFAULT_HIGHLIGHTS, HIGHLIGHT_MAX, type Highlight } from '@atelevi/domain/highlights'
import { HIGHLIGHT_ICON, iconOf } from '../lib/highlightIcons'
import { ExploreEditor } from './ExploreEditor'
import { SectionTabs, TabPanel, useTab } from './SectionTabs'
import { pageFromLink } from '@atelevi/domain/page'

/** Open any picture the browser itself understands (JPEG, PNG, WebP, GIF, BMP, SVG, AVIF; HEIC only where the browser reads it). */
function loadImage(blob: Blob): Promise<HTMLImageElement> {
  // A data: address, not a blob: one: the site's security headers allow pictures from data: but not from blob:.
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onerror = () => reject(new Error('not-readable'))
    fr.onload = () => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('not-readable'))
      img.src = String(fr.result)
    }
    fr.readAsDataURL(blob)
  })
}
const decodeAny = loadImage
/** Shrink a chosen photo in the browser so pages stay fast and uploads stay small, whatever the camera produced.
 *  Tries smaller sizes and lower quality until it is under `limit` (base64 characters, about 4/3 of the bytes). */
export async function resizeImage(file: File, max = 1280, png = false, limit = 300_000): Promise<string> {
  const img = await decodeAny(file)
  const w = img.naturalWidth || img.width || 1, h = img.naturalHeight || img.height || 1
  const draw = (longSide: number) => {
    const k = Math.min(1, longSide / Math.max(w, h))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
    const g = c.getContext('2d')!
    if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) } // transparent PNG/SVG would turn black as JPEG
    g.drawImage(img, 0, 0, c.width, c.height)
    return c
  }
  if (png) return draw(max).toDataURL('image/png')
  let out = ''
  for (const side of [max, Math.round(max * 0.8), Math.round(max * 0.62), Math.round(max * 0.5)]) {
    const c = draw(side)
    for (const q of [0.82, 0.7, 0.58, 0.45]) { out = c.toDataURL('image/jpeg', q); if (out.length < limit) return out }
  }
  return out // the smallest we could make; the server has the final say
}
/** Why a picture could not be added, in words staff can act on. */
export function whyPhotoFailed(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return 'too many uploads in a minute. Wait a moment and try again'
    if (e.status === 413) return 'the picture is too large'
    if (e.status === 401 || e.status === 403) return 'you are signed out. Sign in again'
    if (e.status === 400) return 'the server did not accept it as a JPEG, PNG or WebP picture'
    if (e.status === 0) return 'no connection to the server'
    return `the server could not save it (error ${e.status}). If this keeps happening, the database update for pictures has not been run`
  }
  if (e instanceof Error && e.message === 'not-readable') return 'this browser cannot open that file as a picture. It may be damaged, or an iPhone HEIC photo (on Windows, save it as JPEG first)'
  return 'something went wrong'
}
/** On the real site a picture is sent to the server and replaced by its short address; in the demo it stays in the browser. */
export const keep = (dataUrl: string) => LIVE ? uploadPicture(dataUrl) : Promise.resolve(dataUrl)

/** Pick the rooms that are set up exactly like this one (B1, B2, B3...). Guests then see one room, and a booking goes to whichever is free. */
function IdenticalRooms({ id }: { id: string }) {
  const st = app.use(), meta = roomMeta.use()
  const lead = st.published.rooms.find((r) => r.id === id)
  const mine = lead?.units ?? []
  const claimed = new Set(st.published.rooms.filter((r) => r.id !== id).flatMap((r) => r.units ?? []))
  const others = st.rooms.filter((r) => r.id !== id && !claimed.has(r.id) && !st.published.rooms.find((p) => p.id === r.id)?.units?.length)
  const sheet = sheetNames.use()
  const [pick, setPick] = useState<string[]>(mine), [busy, setBusy] = useState(false)
  const changed = pick.slice().sort().join() !== mine.slice().sort().join()
  const name = (rid: string) => withSheet(st.rooms.find((r) => r.id === rid)?.name ?? rid, sheet[rid])
  const save = () => { setBusy(true); setUnits(id, pick).then(() => toast(pick.length ? 'Saved. Guests now see one room that stays free while any of these is free.' : 'Saved. Each room is its own room again.')).catch((e) => toast(e instanceof ApiError && e.message ? e.message : 'Could not save the group. Try again.')).finally(() => setBusy(false)) }
  const [adding, setAdding] = useState(false)
  return (
    <section>
      <h3>Identical rooms</h3>
      <p className="muted-note">Real rooms set up exactly like {name(id)} (B2, B3...): add them by typing their spreadsheet names, or tick rooms you already made. Guests see one room. It stays open while any of them is free, and a booking goes to a free one. They share this room's photos and prices, and stay hidden on their own.</p>
      <div className="option-list">
        {others.map((r) => (
          <label key={r.id} className={`option ${pick.includes(r.id) ? 'option--on' : ''}`}>
            <input type="checkbox" checked={pick.includes(r.id)} onChange={() => setPick((x) => (x.includes(r.id) ? x.filter((y) => y !== r.id) : [...x, r.id]))} />
            <span className="option__open"><strong>{meta[r.id]?.label && <span className="room-label">{meta[r.id]!.label}</span>}{r.name}</strong>{sheet[r.id] && <small>Sheet: {sheet[r.id]}</small>}</span>
          </label>
        ))}
      </div>
      {changed && <p className="muted-note"><strong>Not applied yet.</strong> Press Save identical rooms. Ticked rooms lose any prices of their own and are hidden from guests.</p>}
      <div className="sel-actions"><Button onClick={() => setAdding(true)}>Add identical rooms</Button>{(others.length > 0 || mine.length > 0) && <Button variant="secondary" disabled={!changed || busy} onClick={save}>{busy ? 'Saving…' : 'Save identical rooms'}</Button>}</div>
      {adding && <AddIdentical id={id} onClose={() => setAdding(false)} />}
      {LIVE && mine.length > 0 && (
        <div>
          <h3>Which real room each identical room is</h3>
          <p className="muted-note">Each room below has its own link to the spreadsheets. Changing one never changes the others, or {name(id)} itself.</p>
          {mine.map((u) => (
            <fieldset key={u} className="unit-link">
              <legend>{name(u)}</legend>
              <RoomSheetLink roomId={u} />
              <RoomGridLink roomId={u} />
            </fieldset>
          ))}
        </div>
      )}
    </section>
  )
}

export function RoomsAdmin() {
  const st = app.use()
  const [editing, setEditing] = useState<string | null>(() => { const id = readDraft<string>('rooms:editing'); return id && hasDraft(`room:${id}`) ? id : null })
  const [adding, setAdding] = useState(() => hasDraft('add-room'))
  const sheet = sheetNames.use()
  const meta = roomMeta.use()
  useEffect(() => { if (LIVE) void loadSheetNames(); void loadRoomMeta() }, [])
  const [cat, setCat] = useState('all'), [q, setQ] = useState('')
  const catOf = (rid: string) => (meta[rid]?.category ?? (() => { const l = st.published.rooms.find((x) => x.units?.includes(rid)); return l ? meta[l.id]?.category : '' })() ?? '') || ''
  const cats = [...new Set(st.rooms.map((r) => catOf(r.id)).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const match = (r: RoomInfo) => {
    if (cat !== 'all' && catOf(r.id) !== (cat === 'none' ? '' : cat)) return false
    const t = q.trim().toLowerCase()
    return !t || [r.name, meta[r.id]?.label, sheet[r.id], catOf(r.id)].some((x) => x?.toLowerCase().includes(t))
  }
  const groups = [...cats, ''].map((c) => ({ c, rooms: st.rooms.filter((r) => catOf(r.id) === c && match(r)) })).filter((g) => g.rooms.length)
  // drag a row to change the order guests see (works with a mouse, a finger or the arrow keys on the handle)
  const isUnit = (id: string) => st.published.rooms.some((x) => x.units?.includes(id))
  const featured = new Set(st.rooms.filter((r) => r.visible && !isUnit(r.id) && st.published.rooms.some((p) => p.id === r.id)).slice(0, 3).map((r) => r.id))
  const [drag, setDrag] = useState<{ id: string; over: string | null; below: boolean } | null>(null)
  const canDrag = !q.trim()
  const startDrag = (e: React.PointerEvent, id: string) => {
    if (!canDrag) return
    e.preventDefault()
    const grp = catOf(id); let over: string | null = null, below = false
    const move = (ev: PointerEvent) => {
      const row = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-room-id]')
      if (row && row.dataset.roomId !== id && catOf(row.dataset.roomId!) === grp) { const b = row.getBoundingClientRect(); over = row.dataset.roomId!; below = ev.clientY > b.top + b.height / 2 } else over = null
      setDrag({ id, over, below })
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up)
      if (over) { const list = app.get().rooms, at = list.findIndex((r) => r.id === over); moveRoom(id, below ? list.slice(at + 1).find((r) => r.id !== id)?.id ?? null : over) }
      setDrag(null)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
    setDrag({ id, over: null, below: false })
  }
  const keyMove = (e: React.KeyboardEvent, id: string) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const list = st.rooms.filter((r) => catOf(r.id) === catOf(id)), i = list.findIndex((r) => r.id === id) // copies and identical rooms move like any other room
    if (e.key === 'ArrowUp' && i > 0) moveRoom(id, list[i - 1].id)
    if (e.key === 'ArrowDown' && i < list.length - 1) moveRoom(id, list[i + 2]?.id ?? (st.rooms[st.rooms.findIndex((r) => r.id === list[i + 1].id) + 1]?.id ?? null))
    window.setTimeout(() => document.querySelector<HTMLElement>(`[data-room-id="${id}"] .drag-handle`)?.focus(), 0)
  }
  const [tab, setTab] = useTab<'rooms' | 'sheet' | 'closed' | 'split' | 'pets' | 'google'>('rooms', 'rooms', ['rooms', 'sheet', 'closed', 'split', 'pets', 'google'])
  const [copying, setCopying] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [labelling, setLabelling] = useState(() => hasDraft('label-rooms'))
  const gone = st.rooms.find((x) => x.id === deleting)
  useEffect(() => { if (editing) writeDraft('rooms:editing', editing); else dropDraft('rooms:editing') }, [editing])
  return (
    <>
      {gone && <DeleteRoom id={gone.id} onClose={() => setDeleting(null)} onDone={(perm) => toast(perm ? `${gone.name} deleted for good` : `${gone.name} deleted. Its old inquiries keep the name, so it stays archived in the database`)}>
        <p>{gone.name} is removed from its group of identical rooms and from the spreadsheet link. Old inquiries keep their record. This cannot be undone.</p>
      </DeleteRoom>}
      {LIVE && <SheetAlert />}
      {LIVE && <GridAlert onOpen={() => setTab('sheet')} />}
      {LIVE && <SectionTabs label="Rooms sections" value={tab} onChange={setTab} tabs={[
        { id: 'rooms', label: 'Rooms', hint: `${st.rooms.length} in total` },
        { id: 'sheet', label: 'Availability sheet', hint: 'Your booking spreadsheet' },
        { id: 'closed', label: 'Closed dates', hint: 'Block stretches of the calendar' },
        { id: 'split', label: 'Room by room', hint: 'Let guests move between rooms' },
        { id: 'pets', label: 'Pets', hint: 'Policy and which rooms take pets' },
        { id: 'google', label: 'Google search', hint: 'Title and text in search results' },
      ]} />}
      {(!LIVE || tab === 'rooms') && <TabPanel id="rooms"><Card title="Rooms" sub="What guests see about each room. Prices and capacity are set in Pricing." className="table-card" action={<span className="row-actions"><Button variant="secondary" onClick={() => setLabelling(true)}>Label rooms</Button><Button onClick={() => setAdding(true)}>Add room</Button></span>}>
        {(cats.length > 0 || st.rooms.length > 8) && (
          <div className="room-filter">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a room, label or spreadsheet name" aria-label="Find a room" />
            {cats.length > 0 && <div className="chip-filters" role="group" aria-label="Category">
              {[['all', 'All'], ...cats.map((c) => [c, c]), ['none', 'No category']].map(([k, label]) => <button type="button" key={k} className={cat === k ? 'active' : ''} aria-pressed={cat === k} onClick={() => setCat(k)}>{label}</button>)}
            </div>}
          </div>
        )}
        <p className="muted-note order-hint"><GripVertical size={14} aria-hidden="true" /><span>Drag the handle to arrange the rooms, copies and identical rooms included, within their category. This is the order guests see, and the order of the rooms in the staff board, the calendars and the room lists. The first 3 shown rooms are the favourites on the home page.</span></p>
        <div className="grid-table rooms-table"><div className="gt-head"><span>Room</span><span>Sleeps</span><span>Extra</span><span>Photos</span><span>Visible</span><span /></div>
          {groups.length === 0 && <p className="muted-note">No rooms match.</p>}
          {groups.map((g) => <Fragment key={g.c || 'none'}>
            {(cats.length > 0) && <div className="gt-group"><strong>{g.c || 'No category'}</strong><span>{g.rooms.length} room{g.rooms.length === 1 ? '' : 's'} · {g.rooms.filter((x) => x.visible).length} shown</span></div>}
            {g.rooms.map((r) => {
            const lead = st.published.rooms.find((x) => x.units?.includes(r.id))
            if (lead) { // an identical room: guests see its listing instead
              const leadName = st.rooms.find((x) => x.id === lead.id)?.name ?? lead.id
              return (
                <div className={`gt-row gt-row--unit ${drag?.id === r.id ? 'gt-row--drag' : ''} ${drag?.over === r.id ? (drag.below ? 'gt-row--over-below' : 'gt-row--over') : ''}`} key={r.id} data-room-id={r.id}>
                  <span className="room-cell">{canDrag && <button type="button" className="drag-handle" aria-label={`Move ${r.name}. Drag, or use the up and down arrow keys`} onPointerDown={(e) => startDrag(e, r.id)} onKeyDown={(e) => keyMove(e, r.id)}><GripVertical size={18} /></button>}<Photo src={r.photos[0]} alt="" /><span><strong>{meta[r.id]?.label && <span className="room-label">{meta[r.id]!.label}</span>}{r.name}</strong><small>{[sheet[r.id] && `Sheet: ${sheet[r.id]}`, `Same as ${leadName}`].filter(Boolean).join(' · ')}</small></span></span>
                  <span>{lead.capacity}</span><span>Priced as {leadName}</span><span>-</span>
                  <span className="unit-off"><Switch checked={!meta[r.id]?.off} label={meta[r.id]?.off ? 'Off' : 'On'} onChange={(on) => { saveRoomMeta(r.id, { label: meta[r.id]?.label ?? '', category: meta[r.id]?.category ?? '', off: !on }).then(() => toast(on ? `${r.name} is on. Guests can be given it again.` : `${r.name} is off. Guests are not given it.`)).catch(() => toast('Could not change it. Try again.')) }} /><small className="muted-note">{meta[r.id]?.off ? 'Not given to guests' : `Shown as ${leadName}`}</small></span>
                  <span className="row-actions"><Button variant="secondary" onClick={() => setEditing(r.id)}>Edit this room</Button><Button variant="ghost" onClick={() => setEditing(lead.id)}>Open {leadName}</Button><Button variant="danger" onClick={() => setDeleting(r.id)}>Delete</Button></span>
                </div>
              )
            }
            const p = st.published.rooms.find((x) => x.id === r.id) ?? { capacity: 0, maxExtra: 0, extraFee: 0 }
            return (
              <div className={`gt-row ${drag?.id === r.id ? 'gt-row--drag' : ''} ${drag?.over === r.id ? (drag.below ? 'gt-row--over-below' : 'gt-row--over') : ''}`} key={r.id} data-room-id={r.id}>
                <span className="room-cell">{canDrag && <button type="button" className="drag-handle" aria-label={`Move ${r.name}. Drag, or use the up and down arrow keys`} onPointerDown={(e) => startDrag(e, r.id)} onKeyDown={(e) => keyMove(e, r.id)}><GripVertical size={18} /></button>}<Photo src={r.photos[0]} alt="" /><span><strong>{meta[r.id]?.label && <span className="room-label">{meta[r.id]!.label}</span>}{r.name}{featured.has(r.id) && <span className="home-chip">On home page</span>}{r.badge && <span className="badge-chip">{r.badge}</span>}</strong><small>{[sheet[r.id] && `Sheet: ${sheet[r.id]}`, r.floorNote].filter(Boolean).join(' · ')}</small></span></span>
                <span>{p.capacity}</span><span>{p.maxExtra ? `up to ${p.maxExtra} at ${peso(p.extraFee)}` : 'None'}</span><span>{r.photos.length}</span>
                <Switch checked={r.visible} label={r.visible ? 'Shown' : 'Hidden'} onChange={(v) => { updateRoom(r.id, { visible: v }, v ? 'Shown to guests' : 'Hidden from guests') }} />
                <span className="row-actions"><Button variant="secondary" onClick={() => setEditing(r.id)}>Edit</Button><Button variant="ghost" title={`Copy ${r.name}`} onClick={() => setCopying(r.id)}>Copy</Button></span>
              </div>
            )
          })}
          </Fragment>)}
        </div>
      </Card></TabPanel>}
      {LIVE && tab === 'sheet' && <TabPanel id="sheet"><MasterCard /><SheetCard /><SheetWriteCard /><GridCard /><BoardCard /><RoomCheckCard /><ConflictsCard /><MovesCard /></TabPanel>}
      {LIVE && tab === 'closed' && <TabPanel id="closed"><ClosedDatesCard /></TabPanel>}
      {LIVE && tab === 'split' && <TabPanel id="split"><SplitStayCard /></TabPanel>}
      {LIVE && tab === 'pets' && <TabPanel id="pets"><PetsCard /></TabPanel>}
      {LIVE && tab === 'google' && <TabPanel id="google"><SearchListingCard /></TabPanel>}
      {copying && <CopyChoice id={copying} onClose={() => setCopying(null)} onDone={(nid) => { setCopying(null); if (nid) setEditing(nid) }} />}
      {labelling && <LabelRooms onClose={() => setLabelling(false)} />}
      {adding && <AddRoom onClose={() => setAdding(false)} onAdded={(id) => { setAdding(false); setEditing(id) }} />}
      {editing && st.rooms.some((r) => r.id === editing) && st.published.rooms.some((r) => r.units?.includes(editing)) && <UnitEditor key={editing} id={editing} onClose={() => setEditing(null)} onOpenLead={setEditing} />}
      {editing && st.rooms.some((r) => r.id === editing) && st.published.rooms.some((r) => r.id === editing) && <RoomEditor key={editing} id={editing} onClose={() => setEditing(null)} onCopied={setEditing} />}
    </>
  )
}

function AddRoom({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const [f, setF] = useDraft('add-room', { name: '', capacity: 2, maxExtra: 0, extraFee: 400, rate: 1800, sheetName: '' }), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const num = (k: 'capacity' | 'maxExtra' | 'extraFee' | 'rate', min: number, max: number) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Math.min(max, Math.max(min, Math.round(Number(e.target.value) || 0))) })
  const ok = f.name.trim().length >= 2 && f.rate >= 1
  const submit = async () => {
    if (!ok || busy) return
    setBusy(true); setError('')
    try { const id = await addRoom({ ...f, name: f.name.trim(), sheetName: f.sheetName.trim() }); dropDraft('add-room'); toast('Room added. It stays hidden until you switch it to Shown.'); onAdded(id) }
    catch (e) { setError(e instanceof Error && 'text' in e ? String((e as { text: string }).text) : 'Could not add the room. Check your connection and try again.') }
    finally { setBusy(false) }
  }
  return (
    <Modal title="Add a room" onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <Field label="Room name"><input value={f.name} maxLength={80} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="For example: Garden Suite" /></Field>
        <Field label="Sleeps"><input type="number" min={1} max={20} value={f.capacity} onChange={num('capacity', 1, 20)} /></Field>
        <Field label="Extra persons allowed" hint="Beyond the number it sleeps. Use 0 for none."><input type="number" min={0} max={30} value={f.maxExtra} onChange={num('maxExtra', 0, 30)} /></Field>
        {f.maxExtra > 0 && <Field label="Fee per extra person (₱)"><input type="number" min={0} value={f.extraFee} onChange={num('extraFee', 0, 10_000_000)} /></Field>}
        <Field label="Price per night (₱)" hint="One price for any number of guests. You can set a price per guest count in Pricing."><input type="number" min={1} value={f.rate} onChange={num('rate', 1, 10_000_000)} /></Field>
        <Field label="Name in your spreadsheet" hint="How this room is written in the Room column. Leave empty to use the room name."><input value={f.sheetName} maxLength={80} onChange={(e) => setF({ ...f, sheetName: e.target.value })} placeholder={f.name || 'Same as the room name'} /></Field>
        {error && <Notice tone="danger" title={error} />}
        <div className="sel-actions"><Button type="submit" disabled={!ok || busy}>{busy ? 'Adding…' : 'Add room'}</Button><Button variant="ghost" onClick={() => { dropDraft('add-room'); onClose() }} disabled={busy}>Cancel</Button></div>
      </form>
    </Modal>
  )
}

/** Ready-made tag colours: a name for screen readers and the colour itself. */
const BADGE_COLORS: [string, string][] = [['Deep teal', '#0f5f73'], ['Navy', '#1f3a6e'], ['Forest green', '#2f6b4f'], ['Bronze', '#a8742a'], ['Plum', '#6b3f69'], ['Charcoal', '#2b2f36']]

/**
 * Deleting a room. When open inquiries still include it, the server says so and this asks which room should take them over,
 * so a room whose sheet rows were already moved elsewhere can still be removed without editing each inquiry.
 */
function DeleteRoom({ id, children, onClose, onDone }: { id: string; children: ReactNode; onClose: () => void; onDone: (permanent: boolean) => void }) {
  const st = app.use(), room = st.rooms.find((r) => r.id === id)
  const others = st.rooms.filter((r) => r.id !== id), [open, setOpen] = useState(0), [target, setTarget] = useState(others[0]?.id ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const run = async (moveTo?: string) => {
    setBusy(true); setError('')
    try { onDone(await deleteRoom(id, moveTo)); onClose() }
    catch (e) {
      if (e instanceof ApiError && e.code === 'in-use' && typeof e.data.open === 'number') setOpen(e.data.open)
      else setError(e instanceof ApiError ? e.text : 'Could not delete the room. Nothing was lost; try again.')
    } finally { setBusy(false) }
  }
  if (!room) return null
  if (open > 0) return (
    <Modal title={`Move the open inquiries from ${room.name}`} onClose={onClose}>
      <p>{open} open inquir{open === 1 ? 'y' : 'ies'} (new, replied, positive or booked, with dates still ahead) still include {room.name}. Choose the room that takes {open === 1 ? 'it' : 'them'} over, then {room.name} is deleted. The guests and dates stay the same.</p>
      <Field label="Move them to"><select value={target} onChange={(e) => setTarget(e.target.value)}>{others.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      {error && <Notice tone="danger" title={error} />}
      <div className="modal__foot"><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" onClick={() => void run(target)} disabled={busy || !target}>{busy ? 'Moving…' : 'Move and delete room'}</Button></div>
    </Modal>
  )
  return (
    <Modal title={`Delete ${room.name}?`} onClose={onClose}>
      {children}
      {error && <Notice tone="danger" title={error} />}
      <div className="modal__foot"><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" onClick={() => void run()} disabled={busy}>{busy ? 'Deleting…' : 'Delete room'}</Button></div>
    </Modal>
  )
}

/** Copy a room as a separate room to edit, or as another identical room (B1, B2...) that guests see as the same room. */
/** Adds identical rooms in one step: type their names as they are in the spreadsheet. */
function AddIdentical({ id, onClose }: { id: string; onClose: () => void }) {
  const st = app.use()
  const room = st.rooms.find((r) => r.id === id)
  const [text, setText] = useDraft(`identical:${id}`, ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const sheet = sheetNames.use()
  const [open, setOpen] = useState<string[] | null>(null), [picked, setPicked] = useState<string[]>([])
  // rooms the spreadsheet lists that no room card is linked to yet
  useEffect(() => { if (LIVE) staffApi.sheet().then((r) => { const used = new Set(Object.values(sheet).map((x) => x.toLowerCase())); setOpen((r.status?.sheetRooms ?? []).filter((x) => !x.roomId && !used.has(x.name.toLowerCase())).map((x) => x.name)) }).catch(() => setOpen([])) }, [])
  const typed = text.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)
  const labels = [...new Set([...picked, ...typed])]
  const go = async () => {
    if (!labels.length || busy) return
    setBusy(true); setError('')
    try { const n = await addIdenticalRooms(id, labels); dropDraft(`identical:${id}`); toast(`${n} identical room${n === 1 ? '' : 's'} added. Each is linked to its spreadsheet name and shares this room's photos and prices.`); onClose() }
    catch (e) { setBusy(false); setError(e instanceof ApiError ? e.text : 'Could not add the rooms. Nothing was lost; try again.') }
  }
  return (
    <Modal title={`Add identical rooms to ${room?.name ?? 'this room'}`} onClose={busy ? () => undefined : onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void go() }}>
        {open && open.length > 0 && (
          <div>
            <strong className="field-label">Rooms in your spreadsheet with no room card yet</strong>
            <div className="option-list">
              {open.map((n) => (
                <label key={n} className={`option ${picked.includes(n) ? 'option--on' : ''}`}>
                  <input type="checkbox" checked={picked.includes(n)} onChange={() => setPicked((x) => (x.includes(n) ? x.filter((y) => y !== n) : [...x, n]))} />
                  <span className="option__open"><strong>{n}</strong></span>
                </label>
              ))}
            </div>
          </div>
        )}
        <Field label={open && open.length > 0 ? 'Other names in your spreadsheet' : 'Names in your spreadsheet'} hint="One per line, or separated by commas. For example: B2, B3, B4. Each one is a real room set up exactly like this one."><textarea rows={4} value={text} autoFocus onChange={(e) => setText(e.target.value)} placeholder={'B2\nB3\nB4'} /></Field>
        <p className="muted-note">Guests see one room, which stays open while any of them is free. The new rooms share this room's photos and prices and stay hidden on their own. Bookings from the spreadsheet are matched by these names.</p>
        {error && <Notice tone="danger" title={error} />}
        <div className="sel-actions"><Button type="submit" disabled={!labels.length || busy}>{busy ? 'Adding…' : labels.length > 1 ? `Add ${labels.length} rooms` : 'Add room'}</Button><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button></div>
      </form>
    </Modal>
  )
}

/** Label and categorise every room in one place. */
function LabelRooms({ onClose }: { onClose: () => void }) {
  const st = app.use(), meta = roomMeta.use(), sheet = sheetNames.use()
  const [v, setV] = useDraft<Record<string, { label: string; category: string }>>('label-rooms', Object.fromEntries(st.rooms.map((r) => [r.id, { label: meta[r.id]?.label ?? '', category: meta[r.id]?.category ?? '' }])))
  const [busy, setBusy] = useState(false)
  const cur = (id: string) => v[id] ?? { label: '', category: '' }
  const changed = st.rooms.filter((r) => cur(r.id).label.trim() !== (meta[r.id]?.label ?? '') || cur(r.id).category.trim() !== (meta[r.id]?.category ?? ''))
  const cats = [...new Set([...Object.values(meta).map((x) => x.category), ...Object.values(v).map((x) => x.category.trim())].filter(Boolean))]
  const save = async () => {
    setBusy(true)
    try { for (const r of changed) await saveRoomMeta(r.id, cur(r.id)); dropDraft('label-rooms'); toast(`${changed.length} room${changed.length === 1 ? '' : 's'} updated`); onClose() }
    catch { setBusy(false); toast('Some labels could not be saved. Try again.') }
  }
  return (
    <Modal title="Label and group rooms" onClose={busy ? () => undefined : onClose}>
      <p className="muted-note">Staff only. The label is how a room is named in Pricing and highlighted in this list. The category groups rooms together. Guests never see either.</p>
      <datalist id="label-categories">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="label-rooms">
        <div className="label-rooms__head"><span>Room</span><span>Admin label</span><span>Category</span></div>
        {st.rooms.map((r) => (
          <div className="label-rooms__row" key={r.id}>
            <span><strong>{r.name}</strong>{sheet[r.id] && <small>Sheet: {sheet[r.id]}</small>}</span>
            <input aria-label={`Admin label for ${r.name}${sheet[r.id] ? ` (${sheet[r.id]})` : ''}`} value={cur(r.id).label} maxLength={40} onChange={(e) => setV({ ...v, [r.id]: { ...cur(r.id), label: e.target.value } })} />
            <input aria-label={`Category for ${r.name}${sheet[r.id] ? ` (${sheet[r.id]})` : ''}`} list="label-categories" value={cur(r.id).category} maxLength={30} onChange={(e) => setV({ ...v, [r.id]: { ...cur(r.id), category: e.target.value } })} />
          </div>
        ))}
      </div>
      <div className="sel-actions"><Button disabled={!changed.length || busy} onClick={() => void save()}>{busy ? 'Saving…' : changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'Save'}</Button><Button variant="ghost" onClick={() => { dropDraft('label-rooms'); onClose() }} disabled={busy}>Cancel</Button></div>
    </Modal>
  )
}

function CopyChoice({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (openId: string | null) => void }) {
  const st = app.use()
  const room = st.rooms.find((r) => r.id === id)
  const inGroup = !!st.published.rooms.find((p) => p.id === id)?.units?.length || !!st.published.rooms.find((p) => p.units?.includes(id))
  const [busy, setBusy] = useState(false), [many, setMany] = useState(false)
  const run = (asUnit: boolean) => {
    setBusy(true)
    duplicateRoom(id, asUnit)
      .then((nid) => { toast(asUnit ? 'Added as another identical room. Link it to its spreadsheet room in Room check.' : 'Room copied. It is hidden from guests until you switch it to Shown. Change its name and details.'); onDone(asUnit ? null : nid) })
      .catch((e) => { setBusy(false); toast(e instanceof ApiError && e.status === 429 ? 'Too many changes in a minute. Wait a moment and try again.' : 'The room could not be copied. Try again.') })
  }
  if (many) return <AddIdentical id={id} onClose={() => onDone(null)} />
  return (
    <Modal title={`Copy ${room?.name ?? 'room'}`} onClose={busy ? () => undefined : onClose}>
      <div className="modal-stack">
        <button type="button" className={`option option--choice ${inGroup ? 'option--on' : ''}`} disabled={busy} onClick={() => setMany(true)}>
          <strong>Identical rooms{inGroup ? ' (recommended)' : ''}</strong>
          <small>Real rooms set up exactly like this one (B2, B3...). Type their spreadsheet names and they are all added at once. Guests keep seeing one room.</small>
        </button>
        <button type="button" className="option option--choice" disabled={busy} onClick={() => run(false)}>
          <strong>A separate room</strong>
          <small>A new room that starts with the same details, photos and prices, so you can change what is different. Guests see it as its own room once you show it.</small>
        </button>
        <div className="modal__foot"><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button></div>
      </div>
    </Modal>
  )
}

/** An identical room on its own: its name, label and links to the spreadsheets. Photos, prices and details are the main room's. */
function UnitEditor({ id, onClose, onOpenLead }: { id: string; onClose: () => void; onOpenLead: (id: string) => void }) {
  const st = app.use(), meta = roomMeta.use(), sheet = sheetNames.use()
  const room = st.rooms.find((r) => r.id === id)!
  const lead = st.published.rooms.find((r) => r.units?.includes(id))!
  const leadName = st.rooms.find((r) => r.id === lead.id)?.name ?? 'the main room'
  const [name, setName] = useState(room.name), [label, setLabel] = useState(meta[id]?.label ?? ''), [cat, setCat] = useState(meta[id]?.category ?? ''), [busy, setBusy] = useState(false)
  const dirty = name.trim() !== room.name || label !== (meta[id]?.label ?? '') || cat !== (meta[id]?.category ?? '')
  const save = async () => {
    setBusy(true)
    try {
      if (name.trim() && name.trim() !== room.name) updateRoom(id, { name: name.trim() }, 'Room renamed')
      if (label !== (meta[id]?.label ?? '') || cat !== (meta[id]?.category ?? '')) await saveRoomMeta(id, { label: label.trim(), category: cat.trim() })
      toast('Saved'); onClose()
    } catch { toast('Could not save. Try again.'); setBusy(false) }
  }
  return (
    <Modal title={withSheet(room.name, sheet[id])} onClose={busy ? () => undefined : onClose}>
      <p className="muted-note">This is one of {leadName}'s identical rooms. Only this room is changed here. Its photos, prices and details are {leadName}'s.</p>
      <div className="edit-grid two">
        <Field label="Room name"><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Admin label" hint="Staff only"><input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} /></Field>
      </div>
      <Field label="Category" hint="Staff only"><input value={cat} maxLength={30} onChange={(e) => setCat(e.target.value)} /></Field>
      {LIVE && <section><h3>Spreadsheet · this room only</h3><RoomSheetLink roomId={id} /><RoomGridLink roomId={id} /></section>}
      <div className="sel-actions"><Button disabled={!dirty || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</Button><Button variant="secondary" onClick={() => onOpenLead(lead.id)}>Open {leadName}</Button><Button variant="ghost" onClick={onClose} disabled={busy}>Close</Button></div>
    </Modal>
  )
}

function RoomEditor({ id, onClose, onCopied }: { id: string; onClose: () => void; onCopied?: (id: string) => void }) {
  const st = app.use()
  const room = st.rooms.find((r) => r.id === id)!
  const price = st.published.rooms.find((r) => r.id === id)!
  const [f, setF] = useDraft<RoomInfo>(`room:${id}`, { ...room, amenities: [...room.amenities], photos: [...room.photos] })
  const allMeta = roomMeta.use()
  const [m, setM] = useDraft(`room:${id}:meta`, { label: allMeta[id]?.label ?? '', category: allMeta[id]?.category ?? '' })
  const knownCats = [...new Set(Object.values(allMeta).map((x) => x.category).filter(Boolean))]
  const [amen, setAmen] = useDraft(`room:${id}:amen`, room.amenities.join(', '), { quiet: true })
  const [etab, setEtab] = useState<'details' | 'photos' | 'tour' | 'setup' | 'more'>('details')
  const [rm, setRm] = useState<number | null>(null), [place, setPlace] = useState<number | null>(null)
  const [busy, setBusy] = useState(false), [askDelete, setAskDelete] = useState(false), [askCopy, setAskCopy] = useState(false), [photoMsg, setPhotoMsg] = useState(''), [progress, setProgress] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const dirty = JSON.stringify({ ...f, amenities: amen }) !== JSON.stringify({ ...room, amenities: room.amenities.join(', ') }) || m.label !== (allMeta[id]?.label ?? '') || m.category !== (allMeta[id]?.category ?? '')
  const move = (i: number, d: number) => { const p = [...f.photos]; const j = i + d; if (j < 0 || j >= p.length) return; [p[i], p[j]] = [p[j], p[i]]; const fo = p.map((_, k) => f.focus?.[k] ?? null); [fo[i], fo[j]] = [fo[j], fo[i]]; setF({ ...f, photos: p, focus: fo }) }
  const add = async (list: FileList | null) => {
    const files = [...(list ?? [])]   // copied first: the input is emptied right after the click handler
    if (!files.length) return
    setBusy(true); setPhotoMsg('')
    const urls: string[] = [], failed: string[] = []
    for (const [i, x] of files.entries()) {   // one at a time: gentle on the connection, and one bad file never loses the others
      setProgress(`${i + 1} of ${files.length}`)
      try { urls.push(await keep(await resizeImage(x))) } catch (e) { failed.push(`${x.name}: ${whyPhotoFailed(e)}`) }
    }
    if (urls.length) setF((p) => ({ ...p, photos: [...p.photos, ...urls] }))
    setProgress(''); setBusy(false)
    if (failed.length) setPhotoMsg(`${urls.length ? `Added ${urls.length} of ${files.length}. ` : ''}Could not add: ${failed.join(' · ')}`)
    else toast(urls.length === 1 ? 'Photo added' : `${urls.length} photos added`)
  }
  const save = () => {
    if (f.video?.trim() && !videoOf(f.video)) { toast('The video link cannot be played. Fix it or clear it first.'); return }
    updateRoom(id, { name: f.name.trim() || room.name, tagline: f.tagline, floorNote: f.floorNote, badge: f.badge?.trim() || undefined, badgeColor: f.badge?.trim() && f.badgeColor ? f.badgeColor : undefined, video: f.video?.trim() || undefined, description: f.description, bed: f.bed, size: f.size, amenities: amen.split(',').map((s) => s.trim()).filter(Boolean), photos: f.photos, focus: f.focus, tour: f.tour ?? [] }, 'Details and photos')
    if (m.label !== (allMeta[id]?.label ?? '') || m.category !== (allMeta[id]?.category ?? '')) saveRoomMeta(id, m).catch(() => toast('The label and category could not be saved. Try again.'))
    dropDraft(`room:${id}`, `room:${id}:amen`, `room:${id}:meta`); toast('Room saved. Guests see it now.'); onClose()
  }
  return (
    <div className="detail-backdrop" onClick={onClose}>
      <aside className="detail-drawer wide-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Edit ${room.name}`}>
        <div className="drawer-head"><div><span className="eyebrow">Room editor</span><h2>{room.name}</h2></div><button className="icon-button" aria-label="Close" onClick={onClose}><X /></button></div>
        <SectionTabs label="Room sections" value={etab} onChange={setEtab} tabs={[
          { id: 'details', label: 'Details' },
          { id: 'photos', label: `Photos (${f.photos.length})` },
          { id: 'tour', label: (f.tour?.length ?? 0) ? `360° tour (${f.tour!.length})` : '360° tour' },
          { id: 'setup', label: 'Rooms & sheet' },
          { id: 'more', label: 'Copy & delete' },
        ]} />
        <div className="drawer-body">
          {etab === 'details' && <TabPanel id="details">
        <section>
          <h3>For staff only</h3>
          <p className="muted-note">Guests never see these. They help you tell rooms apart and keep them organised in the Rooms list.</p>
          <div className="edit-grid two">
            <Field label="Admin label" hint="For example: Ground floor, left side"><input value={m.label} maxLength={40} onChange={(e) => setM({ ...m, label: e.target.value })} /></Field>
            <Field label="Category" hint="For example: Dorm, Private, Family"><input list="room-categories" value={m.category} maxLength={30} onChange={(e) => setM({ ...m, category: e.target.value })} /><datalist id="room-categories">{knownCats.map((c) => <option key={c} value={c} />)}</datalist></Field>
          </div>
        </section>
        <section>
          <h3>Basic info</h3>
          <Field label="Room name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Short line under the name"><input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} /></Field>
          <Field label="Badge" hint="A small tag on the room photo. Use it sparingly, for 2 or 3 rooms, so it still stands out. Keep it short (up to 24 characters) and use American spelling like the rest of the site (favorite). The common ones are translated to Tagalog automatically.">
            <div className="badge-pick"><input value={f.badge ?? ''} maxLength={24} placeholder="No badge" onChange={(e) => setF({ ...f, badge: e.target.value })} />
              {st.rooms.filter((x) => x.badge && x.id !== id).length >= 3 && <small className="badge-warn">{st.rooms.filter((x) => x.badge && x.id !== id).length} other rooms already have a badge. A badge on most rooms stops standing out.</small>}
              {f.badge?.trim() && <div className="badge-color">
                <span className="badge-color__label">Colour</span>
                <span className="badge-color__swatches">
                  <button type="button" className={`badge-swatch badge-swatch--std${!f.badgeColor ? ' on' : ''}`} style={{ background: '#fff' }} aria-label="Standard white" aria-pressed={!f.badgeColor} onClick={() => setF({ ...f, badgeColor: undefined })} />
                  {BADGE_COLORS.map(([name, hex]) => <button type="button" key={hex} className={`badge-swatch${f.badgeColor === hex ? ' on' : ''}`} style={{ background: hex }} aria-label={name} title={name} aria-pressed={f.badgeColor === hex} onClick={() => setF({ ...f, badgeColor: hex })} />)}
                  <label className="badge-swatch badge-swatch--custom" title="Choose any colour" aria-label="Choose any colour"><input type="color" value={f.badgeColor ?? '#0f5f73'} onChange={(e) => setF({ ...f, badgeColor: e.target.value })} /></label>
                </span>
                <span className="badge-preview" aria-hidden><RoomBadge text={f.badge} color={f.badgeColor} /></span>
              </div>}
              <span>{['Popular choice', 'Best value', 'Family favorite', 'Best for groups', 'New'].map((b) => <button type="button" key={b} className={f.badge === b ? 'active' : ''} onClick={() => setF({ ...f, badge: f.badge === b ? '' : b })}>{b}</button>)}</span></div>
          </Field>
          <Field label="Room video link" hint={f.video?.trim() ? (videoOf(f.video) ? `Guests will see a play button. Plays from ${VIDEO_KIND_NAME[videoOf(f.video)!.kind]}.` : 'This link cannot be played. Use a YouTube, Vimeo or Facebook video link, or a direct .mp4 link.') : 'Optional. Paste a YouTube, Vimeo or Facebook video link, or a direct .mp4 link. Guests see a play button under the photos.'}><input value={f.video ?? ''} maxLength={400} inputMode="url" placeholder="https://youtu.be/..." aria-invalid={!!f.video?.trim() && !videoOf(f.video)} onChange={(e) => setF({ ...f, video: e.target.value })} /></Field>
          <Field label="Floor note" hint="Shown to guests, e.g. “Lower floor, easy access”"><input value={f.floorNote} onChange={(e) => setF({ ...f, floorNote: e.target.value })} /></Field>
          <div className="edit-grid two"><Field label="Beds"><input value={f.bed} onChange={(e) => setF({ ...f, bed: e.target.value })} /></Field><Field label="Size"><input value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })} /></Field></div>
          <Field label="Description"><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="What is included" hint="Separate with commas"><input value={amen} onChange={(e) => setAmen(e.target.value)} /></Field>
        </section>
          </TabPanel>}
          {etab === 'photos' && <TabPanel id="photos">
        <section>
          <h3>Photos</h3>
          <p className="muted-note">The first photo is the cover. We shrink every photo so the page stays fast. Photos added in this prototype are kept in this browser only.</p>
          <div className="photo-grid">
            {f.photos.map((p, i) => (
              <div className="photo-tile" key={i}>
                <Photo src={p} focus={f.focus?.[i]} alt={`${f.name}, photo ${i + 1}`} />
                {i === 0 && <span className="cover-tag"><Star size={12} /> Cover</span>}
                <div className="photo-actions">
                  <button aria-label="Adjust placement" title="Adjust how this photo is cropped in the cards" onClick={() => setPlace(i)}><Crop size={15} /></button>
                  <button aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)}><ArrowLeft size={15} /></button>
                  <button aria-label="Move later" disabled={i === f.photos.length - 1} onClick={() => move(i, 1)}><ArrowRight size={15} /></button>
                  <button aria-label="Delete photo" onClick={() => setRm(i)}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
            <button className="photo-add" disabled={busy} onClick={() => file.current?.click()}><ImagePlus />{busy ? `Adding ${progress}…` : 'Add photos'}</button>
          </div>
          <input ref={file} type="file" accept="image/*,.heic,.heif,.avif,.svg,.bmp,.gif,.tif,.tiff" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = '' }} />
          {photoMsg && <Notice tone="danger" title={photoMsg} />}
          <p className="muted-note">You can choose several pictures at once. They are shrunk automatically.</p>
        </section>
          </TabPanel>}
          {etab === 'tour' && <TabPanel id="tour"><section><h3>360° walk-through</h3><TourEditor spots={f.tour ?? []} onChange={(tour) => setF({ ...f, tour })} /></section></TabPanel>}
          {etab === 'setup' && <TabPanel id="setup">
        <section>
          <h3>Capacity and extra persons</h3>
          <p className="muted-note">Sleeps {price.capacity}. {price.maxExtra ? `Up to ${price.maxExtra} extra at ${peso(price.extraFee)} per night.` : 'No extra persons.'} These change guest prices, so they are edited in Pricing and published with a version.</p>
          <Button variant="secondary" onClick={() => go(LIVE ? '/staff/pricing' : '/super/pricing')}>Open Pricing</Button>
        </section>
        {LIVE && <section><h3>Spreadsheet{st.published.rooms.find((p) => p.id === id)?.units?.length ? ` · ${st.rooms.find((r) => r.id === id)?.name ?? ''} itself` : ''}</h3><RoomSheetLink roomId={id} /><RoomGridLink roomId={id} /></section>}
        <IdenticalRooms id={id} />
          </TabPanel>}
          {etab === 'more' && <TabPanel id="more">
        <section>
          <h3>Copy this room</h3>
          <p className="muted-note">Makes a new hidden room with the same details, photos and prices, so you only change what is different. Give it its own name in the spreadsheet link afterwards.</p>
          <Button variant="secondary" disabled={dirty} title={dirty ? 'Save your changes first, so the copy includes them' : undefined} onClick={() => setAskCopy(true)}>Copy room</Button>
          {askCopy && <CopyChoice id={id} onClose={() => setAskCopy(false)} onDone={(nid) => { setAskCopy(false); dropDraft(`room:${id}`, `room:${id}:amen`, `room:${id}:meta`); onClose(); if (nid) onCopied?.(nid) }} />}
        </section>
        <section className="danger-zone">
          <h3>Delete this room</h3>
          {(st.published.rooms.find((x) => x.id === id)?.units?.length ?? 0) > 0 && <Notice tone="warning" title={`${room.name} still has identical rooms. Delete those from the Rooms list first, or untick them under Identical rooms, then delete this room.`} />}
          <p className="muted-note">Removes {room.name} from the guest site, Pricing and the spreadsheet link. Old inquiries keep their record. To only take it off the site for now, switch it to Hidden instead.</p>
          <Button variant="danger" onClick={() => setAskDelete(true)} disabled={st.rooms.length <= 1} title={st.rooms.length <= 1 ? 'Add another room first' : undefined}>Delete room</Button>
        </section>
          </TabPanel>}
        </div>
        {askDelete && <DeleteRoom id={id} onClose={() => setAskDelete(false)} onDone={(perm) => { dropDraft(`room:${id}`, `room:${id}:amen`, `room:${id}:meta`); toast(perm ? 'Room deleted for good' : 'Room deleted. Its old inquiries keep the name, so it stays archived in the database'); onClose() }}>
          <p>{room.name} will disappear from the guest site, Pricing and the spreadsheet link. This cannot be undone.</p>
        </DeleteRoom>}
        <div className="drawer-foot-bar"><Button variant="ghost" onClick={() => { dropDraft(`room:${id}`, `room:${id}:amen`, `room:${id}:meta`); onClose() }}>Cancel</Button><Button disabled={!dirty} onClick={save}>Save changes</Button></div>
        {place !== null && f.photos[place] && <PhotoPlacement src={f.photos[place]} name={`${f.name} photo ${place + 1}`} value={f.focus?.[place]} onClose={() => setPlace(null)} onSave={(v) => setF({ ...f, focus: f.photos.map((_, k) => (k === place ? v : f.focus?.[k] ?? null)) })} />}
        {rm !== null && <Confirm title="Delete this photo?" danger confirmLabel="Delete photo" onClose={() => setRm(null)} onConfirm={() => setF({ ...f, photos: f.photos.filter((_, j) => j !== rm), focus: f.photos.map((_, k) => f.focus?.[k] ?? null).filter((_, j) => j !== rm) })}><p>It is removed from the room when you press Save changes.</p></Confirm>}
      </aside>
    </div>
  )
}

function BrandCard() {
  const st = app.use(), h = st.hotel
  const logoIn = useRef<HTMLInputElement>(null), heroIn = useRef<HTMLInputElement>(null)
  const pick = async (f: File | undefined, kind: 'logo' | 'heroImage') => {
    if (!f) return
    try { const url = await keep(await resizeImage(f, kind === 'logo' ? 256 : 1600, kind === 'logo', 450_000)); setHotel({ [kind]: url }, kind === 'logo' ? 'Logo changed' : 'Header picture changed'); toast('Saved. Guests see it now.') } catch (e) { toast(`Could not add the picture: ${whyPhotoFailed(e)}`) }
  }
  return (
    <Card title="Logo and header picture" sub="The logo shows next to the name on every page. The header picture is the big photo at the top of the home page.">
      <div className="brand-edit">
        <div><small>Logo</small><div className="brand-edit__logo"><Brand name={h.name} /></div></div>
        <span className="promo-row"><Button variant="secondary" onClick={() => logoIn.current?.click()}><ImagePlus size={16} /> {h.logo ? 'Change logo' : 'Upload logo'}</Button>{h.logo && <Button variant="ghost" onClick={() => { setHotel({ logo: '' }, 'Logo removed'); toast('Logo removed') }}>Use the default</Button>}</span>
        <p className="muted-note">A square picture works best. Transparent PNG is fine.</p>
        <div><small>Header picture</small><div className="brand-edit__hero" style={{ backgroundImage: `url(${h.heroImage || '/assets/boracay-hero.jpg'})` }} /></div>
        <span className="promo-row"><Button variant="secondary" onClick={() => heroIn.current?.click()}><ImagePlus size={16} /> {h.heroImage ? 'Change picture' : 'Upload picture'}</Button>{h.heroImage && <Button variant="ghost" onClick={() => { setHotel({ heroImage: '' }, 'Header picture removed'); toast('Header picture removed') }}>Use the default</Button>}</span>
        <p className="muted-note">A wide photo, at least 1600 pixels across. Keep the left side calm, because the title sits there.</p>
      </div>
      <input ref={logoIn} type="file" accept="image/*,.heic,.heif,.avif,.svg,.bmp,.gif,.tif,.tiff" hidden onChange={(e) => { void pick(e.target.files?.[0], 'logo'); e.target.value = '' }} />
      <input ref={heroIn} type="file" accept="image/*,.heic,.heif,.avif,.svg,.bmp,.gif,.tif,.tiff" hidden onChange={(e) => { void pick(e.target.files?.[0], 'heroImage'); e.target.value = '' }} />
    </Card>
  )
}

function HighlightsCard() {
  const st = app.use(), saved = st.hotel.highlights
  const [rows, setRows] = useDraft<Highlight[]>('content:highlights', saved)
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved)
  const bad = rows.some((r) => !r.title.trim())
  const set = (i: number, patch: Partial<Highlight>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= rows.length) return; const n = [...rows]; [n[i], n[j]] = [n[j], n[i]]; setRows(n) }
  return (
    <Card title="Home page highlights" sub="The short points under the search box. Pick an icon, then write a bold line and a small line.">
      <div className="hl-edit">
        {rows.map((r, i) => { const Icon = iconOf(r.icon); return (
          <div className="hl-row" key={i}>
            <span className="hl-row__icon" aria-hidden="true"><Icon size={20} /></span>
            <select aria-label={`Icon for highlight ${i + 1}`} value={r.icon} onChange={(e) => set(i, { icon: e.target.value as Highlight['icon'] })}>{Object.entries(HIGHLIGHT_ICON).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            <input aria-label={`Bold line ${i + 1}`} placeholder="Bold line, like 7-minute walk" maxLength={40} value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
            <input aria-label={`Small line ${i + 1}`} placeholder="Small line, like to White Beach" maxLength={60} value={r.text} onChange={(e) => set(i, { text: e.target.value })} />
            <span className="hl-row__tools">
              <button type="button" className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></button>
              <button type="button" className="icon-btn" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></button>
              <button type="button" className="icon-btn" aria-label={`Remove highlight ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            </span>
          </div>
        ) })}
      </div>
      {!rows.length && <p className="muted-note">No highlights. Guests see no strip under the search box.</p>}
      {bad && <Notice tone="warning" title="Every highlight needs a bold line">Write one, or remove the empty row.</Notice>}
      <div className="promo-row">
        <Button variant="secondary" disabled={rows.length >= HIGHLIGHT_MAX} onClick={() => setRows([...rows, { icon: 'star', title: '', text: '' }])}>Add a highlight</Button>
        <Button disabled={!dirty || bad} onClick={() => { setHotel({ highlights: rows.map((r) => ({ ...r, title: r.title.trim(), text: r.text.trim() })) }, 'Home page highlights'); toast('Saved. Guests see it now.') }}>Save highlights</Button>
        {dirty && <Button variant="ghost" onClick={() => setRows(saved)}>Undo</Button>}
        <Button variant="ghost" onClick={() => setRows(DEFAULT_HIGHLIGHTS.map((x) => ({ ...x })))}>Use the standard four</Button>
      </div>
      <p className="muted-note">Up to {HIGHLIGHT_MAX}. Keep each one short so it fits on a phone.</p>
    </Card>
  )
}

function MapCard() {
  const st = app.use(), m = st.hotel.map
  const [pos, setPos] = useDraft('map:pos', { lat: m.lat, lng: m.lng })
  const [q, setQ] = useState(''), [hits, setHits] = useState<{ name: string; lat: number; lng: number }[] | null>(null), [busy, setBusy] = useState(false)
  const [link, setLink] = useState('')
  const found = parsePlace(link)
  const dirty = pos.lat !== m.lat || pos.lng !== m.lng
  const search = async () => {
    if (!q.trim() || busy) return
    setBusy(true); setHits(null)
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ph&q=${encodeURIComponent(q.trim())}`, { headers: { accept: 'application/json' } })
      const rows = (await r.json()) as { display_name: string; lat: string; lon: string }[]
      setHits(rows.map((x) => ({ name: x.display_name, lat: +x.lat, lng: +x.lon })))
    } catch { toast('The place search is not reachable. Tap the map instead.'); setHits([]) } finally { setBusy(false) }
  }
  return (
    <Card title="Map" sub="Show guests exactly where the guest house is">
      <Switch checked={m.show} onChange={(v) => setHotel({ map: { ...m, show: v } }, v ? 'Map shown' : 'Map hidden')} label={m.show ? 'Map is shown to guests' : 'Map is hidden'} />
      <form className="promo-row" onSubmit={(e) => { e.preventDefault(); void search() }}>
        <input aria-label="Search for a place" placeholder="Search a place, like Station 2 Boracay" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={busy || !q.trim()}>{busy ? 'Searching…' : 'Search'}</Button>
      </form>
      {hits && (hits.length ? <ul className="place-hits">{hits.map((h) => <li key={h.name + h.lat}><button type="button" onClick={() => { setPos({ lat: +h.lat.toFixed(6), lng: +h.lng.toFixed(6) }); setHits(null) }}>{h.name}</button></li>)}</ul> : <p className="muted-note">No place found. Try a shorter name, or tap the map.</p>)}
      <LocationPicker lat={pos.lat} lng={pos.lng} onPick={(lat, lng) => setPos({ lat, lng })} />
      <p className="muted-note">Tap the map or drag the pin to the guest house. Zoom in with the + button for the exact door.</p>
      <p className="picker-readout"><strong>Pin at</strong> {pos.lat}, {pos.lng}</p>
      <details className="alt-entry"><summary>Or paste a Google Maps link or coordinates</summary>
        <Field label="Link or coordinates" hint="Copy the link from the address bar in Google Maps, or type latitude and longitude like 11.9615, 121.9243."><input value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        {link.trim() && !found && <Notice tone="warning" title="We could not find a place in that">Paste the full Google Maps link, or type two numbers like 11.9615, 121.9243. Short links such as maps.app.goo.gl do not work.</Notice>}
        {found && <Button variant="secondary" onClick={() => { setPos(found); setLink('') }}>Move the pin there</Button>}
      </details>
      <div className="promo-row"><Button disabled={!dirty} onClick={() => { setHotel({ map: { ...m, ...pos } }, 'Map location'); toast('Map location saved') }}>Save location</Button>{dirty && <Button variant="ghost" onClick={() => setPos({ lat: m.lat, lng: m.lng })}>Undo</Button>}</div>
    </Card>
  )
}

export function ContentAdmin() {
  const st = app.use()
  const h = st.hotel
  const [f, setF] = useDraft('content:hotel', { name: h.name, tagline: h.tagline, address: h.address, messengerPage: h.messengerPage, whatsapp: h.whatsapp, bannerText: h.bannerText })
  const dirty = JSON.stringify(f) !== JSON.stringify({ name: h.name, tagline: h.tagline, address: h.address, messengerPage: h.messengerPage, whatsapp: h.whatsapp, bannerText: h.bannerText })
  const page = pageFromLink(f.messengerPage)
  const sample = st.inquiries[0]
  const BLOCKS: [string, string][] = [['story', 'Our story'], ['amenities', 'In every room'], ['location', 'Where we are'], ['dining', 'Eat nearby'], ['activities', 'Things to do'], ['tips', 'Good to know'], ['rules', 'House rules']]
  const [tab, setTab] = useTab<'hotel' | 'home' | 'explore' | 'reviews' | 'formats'>('content', 'hotel', ['hotel', 'home', 'explore', 'reviews', 'formats'])
  return (
    <>
      <SectionTabs label="Content sections" value={tab} onChange={setTab} tabs={[
        { id: 'hotel', label: 'Hotel & contact', hint: 'Name, links, map' },
        { id: 'home', label: 'Home page', hint: 'Picture, offer, highlights, questions' },
        { id: 'explore', label: 'Explore page', hint: 'Sections and words' },
        ...(LIVE ? [{ id: 'reviews' as const, label: 'Reviews', hint: 'From your Facebook page' }] : []),
        ...(LIVE ? [{ id: 'formats' as const, label: 'Quotation & forms', hint: 'Wording of what staff send' }] : []),
      ]} />
      {LIVE && tab === 'reviews' && <TabPanel id="reviews"><div className="cards-col content-col"><ReviewsAdmin /></div></TabPanel>}
      {LIVE && tab === 'formats' && <TabPanel id="formats"><div className="cards-col content-col"><FormatsCard /></div></TabPanel>}
      {tab === 'hotel' && <TabPanel id="hotel"><div className="dash-grid pricing-grid">
        <div className="cards-col">
        <Card title="Hotel details" sub="Shown on every guest page">
          <Field label="Hotel name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Home page line"><textarea value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} /></Field>
          <Field label="Address"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Facebook page link" hint="Open your Facebook page, copy the address from the browser, and paste it here. The Messenger buttons on the guest site open this page's chat."><input inputMode="url" placeholder="https://www.facebook.com/your.page" value={f.messengerPage} onChange={(e) => setF({ ...f, messengerPage: e.target.value.trim() })} /></Field>
          {page === null && /\s/.test(f.messengerPage) && <Notice tone="warning" title="That looks like the page's name, not its link">Facebook links have no spaces. Open your page in a browser and copy the address from the address bar at the top (it looks like facebook.com/atelevi or facebook.com/profile.php?id=61555…). On the phone app, tap the three dots on your page, then Copy link.</Notice>}
          {page === null && /facebook\.com\/share\//i.test(f.messengerPage) && <Notice tone="warning" title="That is a share link, not your page's own link">Facebook's Share button makes a temporary shortcut that does not contain your page name. Open it in a browser and copy the address you land on (facebook.com/yourpage or profile.php?id=…). Or paste your Page ID number on its own: in Facebook, open your page, then About, then Page transparency, and copy the Page ID.</Notice>}
          {page === null && !/\s/.test(f.messengerPage) && !/facebook\.com\/share\//i.test(f.messengerPage) && <Notice tone="warning" title="That is not a Facebook page link">Paste the address of your page, like https://www.facebook.com/atelevi, or just the page name. Links to posts, groups or other sites do not work.</Notice>}
          {page && <p className="muted-note">Guests who tap Open Messenger go to <a href={messengerLink(page)} target="_blank" rel="noreferrer">{messengerLink(page)}</a>. Tap it to check it opens your page's chat.</p>}
          {isPlaceholderPage(f.messengerPage) && <Notice tone="warning" title="Messenger is not connected yet">Guests can copy their message, but “Open Messenger” has no page to open.</Notice>}
          <Field label="WhatsApp number (optional)" hint="With country code, for example 63917 123 4567. Guests get an “Open WhatsApp” button."><input inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value.replace(/[^\d+\s-]/g, '') })} placeholder="63917 123 4567" /></Field>
          <Button disabled={!dirty || page === null} onClick={() => { setF({ ...f, messengerPage: page ?? '' }); setHotel({ name: f.name, tagline: f.tagline, address: f.address, messengerPage: page ?? '', whatsapp: f.whatsapp.replace(/\D/g, '') }, 'Hotel details'); setHotel({ bannerText: f.bannerText }, 'Offer banner'); toast('Saved. Guests see it now.') }}>Save changes</Button>
        </Card>
          <MapCard />
        </div>
      <aside className="dash-card quote-preview">
        <span className="eyebrow">Live preview</span><h3>The Messenger message</h3>
        <p className="muted-note">Built from a real inquiry in your inbox. Prices, dates and the guest’s typed request all come from the saved inquiry.</p>
        <pre className="msg-preview">{sample ? buildMessage(sample, st.rooms, f.name) : 'No inquiries yet.'}</pre>
        <Button variant="secondary" onClick={() => go('/explore')}><Eye size={16} /> Preview as guest</Button>
      </aside>
      </div></TabPanel>}
      {tab === 'home' && <TabPanel id="home"><div className="cards-col content-col">
        <BrandCard />
        <Card title="Offer banner" sub="The strip at the top of the home page">
          <Switch checked={h.bannerOn} onChange={(v) => setHotel({ bannerOn: v }, v ? 'Offer banner on' : 'Offer banner off')} label={h.bannerOn ? 'Shown on the home page' : 'Hidden'} />
          <Field label="Banner text"><input value={f.bannerText} onChange={(e) => setF({ ...f, bannerText: e.target.value })} /></Field>
        </Card>
        <HighlightsCard />
        <ExploreEditor section="home" />
      </div></TabPanel>}
      {tab === 'explore' && <TabPanel id="explore"><div className="cards-col content-col">
        <Card title="Explore the hotel: sections" sub="Choose which sections guests see. Edit the words in the card below.">
          <div className="switch-col">{BLOCKS.map(([k, label]) => <Switch key={k} checked={h.blocks[k] !== false} onChange={(v) => setHotel({ blocks: { ...h.blocks, [k]: v } }, `${label} ${v ? 'shown' : 'hidden'}`)} label={label} />)}</div>
        </Card>
        <ExploreEditor />
      </div></TabPanel>}
    </>
  )
}
