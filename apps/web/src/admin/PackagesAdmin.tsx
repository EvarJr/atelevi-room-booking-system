import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Move, Plus, Trash2 } from 'lucide-react'
import { BUNDLE_LIMITS as L, BundleOffering, dn, type Bundle, type BundleItemSpec, type OfferKind } from '@atelevi/domain/bundles'
import type { Catalog } from '@atelevi/domain/services'
import type { RoomInfo } from '@atelevi/domain/types'
import { ApiError, staffApi } from '../lib/staffApi'
import { dropDraft, useDraft } from '../lib/drafts'
import { app } from '../state'
import { Button, Notice, Photo, Switch, toast } from '../ui'
import { Card, Field } from './kit'
import { PhotoPlacement, PHOTO_SHAPES } from './PhotoPlacement'
import { keep, resizeImage, whyPhotoFailed } from './RoomsContent'

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'package'
const unique = (base: string, taken: string[]) => { let id = base, n = 2; while (taken.includes(id)) id = `${base}-${n++}`; return id }
const OFFER: Record<OfferKind, { label: string; hint: string }> = {
  percent: { label: 'Percent off', hint: 'Takes this % off the room and the services together.' },
  save: { label: 'Pesos off', hint: 'Takes this many pesos off the total.' },
  total: { label: 'One package price', hint: 'The room and services cost this much together. If their normal price is lower, there is no saving.' },
  none: { label: 'No overall saving', hint: 'Only the amounts per person that you set on the room and services below are taken off.' },
}
const perHeadOf = (b: Bundle) => b.items.reduce((n, i) => n + (i.perHead ?? 0) + ('free' in i && i.free ? 1 : 0), 0)

/** Packages: a stay plus services sold together at a saving. Staff build them from the services and rooms that already exist. */
export function PackagesAdmin({ prices = false }: { prices?: boolean }) {
  const [saved, setSaved] = useState<Bundle[] | null>(null), [cat, setCat] = useState<Catalog | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => { Promise.all([staffApi.bundles(), staffApi.services()]).then(([b, c]) => { setSaved(b.bundles); setCat(c) }).catch(() => setFailed(true)) }, [])
  if (failed) return <Notice tone="danger" title="We could not load the packages">Check your connection and open this tab again.</Notice>
  if (!saved || !cat) return <p className="muted-note">Loading…</p>
  return <Editor saved={saved} cat={cat} onSaved={setSaved} prices={prices} />
}

function Editor({ saved, cat, onSaved, prices }: { saved: Bundle[]; cat: Catalog; onSaved: (b: Bundle[]) => void; prices: boolean }) {
  const [x, setX] = useDraft<Bundle[]>('content:packages', saved)
  const [busy, setBusy] = useState(false), [openId, setOpenId] = useState<string | null>(x[0]?.id ?? null)
  const rooms = app.use().rooms
  const dirty = JSON.stringify(x) !== JSON.stringify(saved)
  const bad = x.flatMap((b) => [
    !b.name.trim() && 'A package needs a name.',
    b.name.trim() && b.offer.kind === 'none' && perHeadOf(b) === 0 && `${b.name}: set a saving, either overall or an amount per person.`,
    b.name.trim() && !b.items.some((i) => i.type === 'service' || i.type === 'choice') && `${b.name}: add at least one service.`,
    b.items.some((i) => i.type === 'choice' && (!i.label.trim() || i.options.some((o) => !cat.services.find((s) => s.id === o.serviceId)?.options.some((v) => v.id === o.optionId)))) && `${b.name || 'A package'}: a choice needs a name and options that still exist.`,
    b.items.some((i) => i.type === 'service' && !cat.services.find((s) => s.id === i.serviceId)?.options.some((o) => o.id === i.optionId)) && `${b.name || 'A package'}: one of its services no longer exists.`,
  ]).filter(Boolean) as string[]
  const set = (id: string, patch: Partial<Bundle>) => setX(x.map((b) => (b.id === id ? { ...b, ...patch } : b)))
  const add = () => {
    const id = unique('package', x.map((b) => b.id))
    setX([...x, { id, name: '', tagline: '', description: '', photo: '', visible: false, stackable: false, items: [{ type: 'room', minNights: 3, maxNights: 0, roomIds: [] }], offer: { kind: 'percent', value: 10 } }]); setOpenId(id)
  }
  const save = async () => {
    const out = x.map((b) => ({ ...b, name: b.name.trim(), tagline: b.tagline.trim(), description: b.description.trim(), id: b.id.startsWith('package') && b.name.trim() ? unique(slug(b.name), x.filter((o) => o !== b).map((o) => o.id)) : b.id })); setBusy(true)
    try { await staffApi.saveBundles(out); onSaved(out); setX(out); dropDraft('content:packages'); toast('Saved. Guests see visible packages now.') }
    catch (e) { toast(e instanceof ApiError && e.status !== 0 ? `We could not save: ${e.text}` : 'We could not save. Check your connection and try again.') }
    setBusy(false)
  }
  return (
    <>
      <Card title={prices ? 'Package prices' : 'Hotel packages'} sub="Services, with or without a stay, sold together at a saving, for example a room, a transfer and an activity, or a transfer and an activity with no room. Guests find them under Packages on the site. Build them from your rooms and services." action={<Button variant="secondary" disabled={x.length >= L.bundles} onClick={add}><Plus size={16} /> New package</Button>}>
        {x.length === 0 && <p className="muted-note">No packages yet. Add one, pick what is in it, and set the saving.</p>}
        {x.map((b) => <Block key={b.id} b={b} cat={cat} rooms={rooms} open={openId === b.id} onToggle={() => setOpenId(openId === b.id ? null : b.id)} onChange={(p) => set(b.id, p)} onDelete={() => setX(x.filter((o) => o.id !== b.id))} />)}
      </Card>
      {bad.length > 0 && <Notice tone="warning" title="Fix this before saving">{bad.map((m) => <p key={m}>{m}</p>)}</Notice>}
      <div className="save-bar">
        <Button disabled={!dirty || bad.length > 0 || busy} onClick={save}>{busy ? 'Saving…' : 'Save packages'}</Button>
        {dirty && <Button variant="ghost" onClick={() => setX(saved)}>Undo</Button>}
        {dirty && <small>You have changes that are not saved yet.</small>}
      </div>
    </>
  )
}

function Block({ b, cat, rooms, open, onToggle, onChange, onDelete }: { b: Bundle; cat: Catalog; rooms: RoomInfo[]; open: boolean; onToggle: () => void; onChange: (p: Partial<Bundle>) => void; onDelete: () => void }) {
  const file = useRef<HTMLInputElement>(null), [sure, setSure] = useState(false), [place, setPlace] = useState(false)
  const stay = b.items.find((i) => i.type === 'room') as Extract<BundleItemSpec, { type: 'room' }> | undefined
  const choices = b.items.map((i, k) => ({ i, k })).filter((e): e is { i: Extract<BundleItemSpec, { type: 'choice' }>; k: number } => e.i.type === 'choice')
  const services = b.items.map((i, k) => ({ i, k })).filter((e): e is { i: Extract<BundleItemSpec, { type: 'service' }>; k: number } => e.i.type === 'service')
  const setItem = (k: number, it: BundleItemSpec) => onChange({ items: b.items.map((x, j) => (j === k ? it : x)) })
  const pick = async (f?: File) => { if (!f) return; try { onChange({ photo: await keep(await resizeImage(f, 900, false, 300_000)), photoFocus: undefined, photoRatio: undefined }); toast('Picture added. Press Save packages.') } catch (e) { toast(whyPhotoFailed(e)) } }
  const gone = (it: Extract<BundleItemSpec, { type: 'service' }>) => !cat.services.find((s) => s.id === it.serviceId)?.options.some((o) => o.id === it.optionId)
  const listed = new BundleOffering(b).describe(cat)
  return (
    <section className={`svc-block${open ? ' open' : ''}`}>
      <header className="svc-head" onClick={onToggle}>
        <strong>{b.name || 'New package'}</strong>
        <small>{b.visible ? 'Shown to guests' : 'Hidden'} · {listed.length} item{listed.length === 1 ? '' : 's'}</small>
      </header>
      {open && (
        <div className="svc-body">
          <div className="svc-grid">
            <Field label="Name"><input value={b.name} maxLength={L.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Island escape" /></Field>
            <Field label="Short line under the name"><input value={b.tagline} maxLength={L.tagline} onChange={(e) => onChange({ tagline: e.target.value })} placeholder="3 nights, airport pickup and island hopping" /></Field>
            <Field label="Longer description (optional)"><textarea rows={2} value={b.description} maxLength={L.description} onChange={(e) => onChange({ description: e.target.value })} /></Field>
            <div className="svc-photo">
              {b.photo ? <div className="svc-photo__frame"><Photo src={b.photo} alt="" focus={b.photoFocus} /></div> : <span>No picture</span>}
              <Button variant="secondary" onClick={() => file.current?.click()}><ImagePlus size={16} /> {b.photo ? 'Change' : 'Add picture'}</Button>
              {b.photo && <Button variant="secondary" onClick={() => setPlace(true)}><Move size={16} /> Size and placement</Button>}
              {b.photo && <Button variant="ghost" onClick={() => onChange({ photo: '', photoFocus: undefined, photoRatio: undefined })}>Remove</Button>}
              <input ref={file} type="file" accept="image/*,.heic,.heif,.avif,.bmp,.gif" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
            </div>
              {place && b.photo && <PhotoPlacement src={b.photo} name={b.name || 'package'} value={b.photoFocus} previews={[['16 / 9', 'Package card', 300], ['4 / 3', 'Package page', 240]]} shapes={{ value: b.photoRatio ?? '', names: { ...PHOTO_SHAPES, whole: 'Fit the card to my picture' } }} onSave={(v, shape) => onChange({ photoFocus: v ?? undefined, photoRatio: (shape || undefined) as Bundle['photoRatio'] })} onClose={() => setPlace(false)} />}
          </div>
          <h4>What is in it</h4>
          <Switch checked={!!stay} onChange={(on) => onChange({ items: on ? [{ type: 'room', minNights: 1, maxNights: 0, roomIds: [] }, ...b.items] : b.items.filter((i) => i.type !== 'room') })} label={stay ? 'Includes a stay in a room' : 'No room: guests ask for the services only, without choosing a room'} />
          <div className="svc-grid">
            {stay && <>
              <Field label="Fewest days" hint={`${stay.minNights + 1} days = ${dn(stay.minNights)}`}><input type="number" min={2} max={L.nights + 1} value={stay.minNights + 1} onChange={(e) => setItem(b.items.indexOf(stay), { ...stay, minNights: Math.max(1, Math.min(L.nights, (Number(e.target.value) || 2) - 1)), maxNights: stay.maxNights && stay.maxNights < Math.max(1, (Number(e.target.value) || 2) - 1) ? Math.max(1, (Number(e.target.value) || 2) - 1) : stay.maxNights })} /></Field>
              <Field label="Most days" hint={stay.maxNights ? `${stay.maxNights + 1} days = ${dn(stay.maxNights)}. Guests can pick every length from ${dn(stay.minNights)} to ${dn(stay.maxNights)}.` : '0 = no limit'}><input type="number" min={0} max={L.nights + 1} value={stay.maxNights ? stay.maxNights + 1 : 0} onChange={(e) => { const d = Number(e.target.value) || 0; setItem(b.items.indexOf(stay), { ...stay, maxNights: d <= 0 ? 0 : Math.max(stay.minNights, Math.min(L.nights, d - 1)) }) }} /></Field>
              <Field label="Take off per person (optional)" hint="Pesos off for each guest because the stay is in this package. 0 = none."><input type="number" inputMode="numeric" min={0} step={50} value={stay.perHead ?? 0} onChange={(e) => setItem(b.items.indexOf(stay), { ...stay, perHead: Math.max(0, Math.min(L.value, Math.round(Number(e.target.value) || 0))) })} /></Field>
              <Switch checked={!!stay.singleRoom} onChange={(v) => setItem(b.items.indexOf(stay), { ...stay, singleRoom: v || undefined })} label="One room only (otherwise the system suggests rooms that go together for a group)" />
              <Field label="Which rooms" hint="Tick none to allow any room. A room you add later joins this list by itself.">
                <div className="room-pick">{rooms.map((r) => {
                  const on = stay.roomIds.includes(r.id)
                  const facts = [r.floor && `Floor ${r.floor}`, r.floorNote, r.bed, r.size && `${r.size} sqm`].filter(Boolean).join(' · ')
                  return (
                    <label key={r.id} className={`room-pick__item${on ? ' is-on' : ''}`}>
                      <input type="checkbox" checked={on} onChange={(e) => setItem(b.items.indexOf(stay), { ...stay, roomIds: e.target.checked ? [...stay.roomIds, r.id] : stay.roomIds.filter((x) => x !== r.id) })} />
                      <span className="room-pick__text">
                        <strong>{r.name}{r.visible ? '' : ' (hidden)'}</strong>
                        <small>{facts || 'No floor or bed details yet'}</small>
                        <small className="room-pick__id">{r.id}</small>
                      </span>
                    </label>
                  )
                })}</div>
              </Field>
            </>}
          </div>
          {services.map(({ i, k }) => {
            const svc = cat.services.find((s) => s.id === i.serviceId)
            return (
              <div className="svc-grid pkg-service" key={k}>
                <Field label="Service">
                  <select value={i.serviceId} onChange={(e) => { const s = cat.services.find((x) => x.id === e.target.value); setItem(k, { ...i, serviceId: e.target.value, optionId: s?.options[0]?.id ?? '' }) }}>
                    {gone(i) && !svc && <option value={i.serviceId}>(removed)</option>}
                    {cat.services.map((s) => <option key={s.id} value={s.id}>{s.name || s.id}{s.visible ? '' : ' (hidden)'}</option>)}
                  </select>
                </Field>
                <Field label="Which choice">
                  <select value={i.optionId} onChange={(e) => setItem(k, { ...i, optionId: e.target.value })}>
                    {(svc?.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </Field>
                <Field label="Take off per person (optional)" hint="Pesos off for each guest. 0 = none."><input type="number" inputMode="numeric" min={0} step={50} value={i.perHead ?? 0} onChange={(e) => setItem(k, { ...i, perHead: Math.max(0, Math.min(L.value, Math.round(Number(e.target.value) || 0))) })} /></Field>
                <Switch checked={!!i.free} onChange={(v) => setItem(k, { ...i, free: v || undefined })} label="Free: take its whole price off" />
                <Button variant="ghost" onClick={() => onChange({ items: b.items.filter((_, j) => j !== k) })}><Trash2 size={15} /> Remove</Button>
              </div>
            )
          })}
          {choices.map(({ i, k }) => (
            <div className="pkg-choice" key={k}>
              <Field label="Guests choose one" hint="For example: Choose 1 free activity. The guest picks one of the options below."><input value={i.label} maxLength={L.name} onChange={(e) => setItem(k, { ...i, label: e.target.value })} placeholder="Choose 1 free activity" /></Field>
              {i.options.map((o, n) => {
                const svc = cat.services.find((s) => s.id === o.serviceId)
                return (
                  <div className="svc-grid pkg-service" key={n}>
                    <Field label="Service">
                      <select value={o.serviceId} onChange={(e) => { const s = cat.services.find((x) => x.id === e.target.value); setItem(k, { ...i, options: i.options.map((y, m) => (m === n ? { serviceId: e.target.value, optionId: s?.options[0]?.id ?? '' } : y)) }) }}>
                        {!svc && <option value={o.serviceId}>(removed)</option>}
                        {cat.services.map((s) => <option key={s.id} value={s.id}>{s.name || s.id}{s.visible ? '' : ' (hidden)'}</option>)}
                      </select>
                    </Field>
                    <Field label="Which choice">
                      <select value={o.optionId} onChange={(e) => setItem(k, { ...i, options: i.options.map((y, m) => (m === n ? { ...y, optionId: e.target.value } : y)) })}>
                        {(svc?.options ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                      </select>
                    </Field>
                    <Button variant="ghost" disabled={i.options.length <= 1} onClick={() => setItem(k, { ...i, options: i.options.filter((_, m) => m !== n) })}><Trash2 size={15} /> Remove option</Button>
                  </div>
                )
              })}
              <div className="svc-grid">
                <Field label="Take off per person (optional)" hint="Pesos off for each guest. 0 = none."><input type="number" inputMode="numeric" min={0} step={50} value={i.perHead ?? 0} onChange={(e) => setItem(k, { ...i, perHead: Math.max(0, Math.min(L.value, Math.round(Number(e.target.value) || 0))) })} /></Field>
                <Switch checked={!!i.free} onChange={(v) => setItem(k, { ...i, free: v || undefined })} label="Free: the one they choose costs nothing" />
              </div>
              <div className="pkg-choice__foot">
                <Button variant="secondary" disabled={i.options.length >= L.items || cat.services.length === 0} onClick={() => { const sv = cat.services[0]; setItem(k, { ...i, options: [...i.options, { serviceId: sv.id, optionId: sv.options[0]?.id ?? '' }] }) }}><Plus size={16} /> Add an option</Button>
                <Button variant="ghost" onClick={() => onChange({ items: b.items.filter((_, j) => j !== k) })}><Trash2 size={15} /> Remove this choice</Button>
              </div>
            </div>
          ))}
          <Button variant="secondary" disabled={b.items.length >= L.items || cat.services.length === 0} onClick={() => { const s = cat.services[0]; onChange({ items: [...b.items, { type: 'service', serviceId: s.id, optionId: s.options[0]?.id ?? '' }] }) }}><Plus size={16} /> Add a service</Button>
          <Button variant="secondary" disabled={b.items.length >= L.items || cat.services.length === 0} onClick={() => { const sv = cat.services[0]; onChange({ items: [...b.items, { type: 'choice', id: unique('choice', b.items.flatMap((x) => (x.type === 'choice' ? [x.id] : []))), label: 'Choose 1 free activity', free: true, options: [{ serviceId: sv.id, optionId: sv.options[0]?.id ?? '' }] }] }) }}><Plus size={16} /> Add a choice (guest picks one)</Button>
          {cat.services.length === 0 && <p className="muted-note">Add a service first (Services), then it can go in a package.</p>}
          <h4>The overall saving</h4>
          <p className="muted-note">Optional. The amounts per person above add to this. Guests see what they save in pesos and in percent.</p>
          <div className="svc-grid">
            <Field label="Offer" hint={OFFER[b.offer.kind].hint}>
              <select value={b.offer.kind} onChange={(e) => onChange({ offer: { kind: e.target.value as OfferKind, value: e.target.value === 'percent' ? 10 : e.target.value === 'none' ? 0 : b.offer.value } })}>
                {(Object.keys(OFFER) as OfferKind[]).map((k) => <option key={k} value={k}>{OFFER[k].label}</option>)}
              </select>
            </Field>
            {b.offer.kind !== 'none' && <Field label={b.offer.kind === 'percent' ? 'Percent' : 'Pesos'}><input type="number" min={b.offer.kind === 'total' ? 0 : 1} max={b.offer.kind === 'percent' ? 100 : L.value} value={b.offer.value} onChange={(e) => onChange({ offer: { ...b.offer, value: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} /></Field>}
          </div>
          <Switch checked={b.stackable} onChange={(v) => onChange({ stackable: v })} label="Can be combined with a promo code (otherwise the guest gets whichever saves more)" />
          <Switch checked={b.visible} onChange={(v) => onChange({ visible: v })} label="Show this package to guests" />
          <div className="svc-actions">
            {sure ? <><span>Delete this package?</span><Button variant="secondary" onClick={() => setSure(false)}>Keep it</Button><Button onClick={onDelete}>Delete</Button></> : <Button variant="ghost" onClick={() => setSure(true)}><Trash2 size={15} /> Delete package</Button>}
          </div>
        </div>
      )}
    </section>
  )
}
