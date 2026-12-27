import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Bus, ChevronDown, Compass, Sparkles, ImagePlus, Move, Plus, Trash2 } from 'lucide-react'
import { DEFAULT_CATALOG, OPTION_FIELDS, SERVICE_FIELDS, onlyFields, DEFAULT_TRANSFER_FEES, SERVICE_LIMITS as L, transferVariants, sizeText, capText, defaultAgeBands, isPackage, type AgeBand, type HeadRate, type GroupCap, type SizeTier, type Catalog, type Service, type ServiceKind, type ServiceOption } from '@atelevi/domain/services'
import { ApiError } from '../lib/staffApi'
import { staffApi } from '../lib/staffApi'
import { useDraft, dropDraft } from '../lib/drafts'
import { Button, Notice, Photo, Switch, toast } from '../ui'
import { PhotoPlacement, PHOTO_SHAPES } from './PhotoPlacement'
import { Card, Field } from './kit'
import { keep, resizeImage, whyPhotoFailed } from './RoomsContent'
import { peso } from '../ui'

const KIND: Record<ServiceKind, string> = { transfer: 'Transfer', activity: 'Activity', other: 'Other' }
type Mode = 'services' | 'pricing'
const BASIS = { person: 'Per person (one price for every age)', age: 'Per person, a price for each age group', unit: 'Per trip, van or boat', flat: 'One price for the whole group' } as const
/** A price type that is a way of using the age price: rows by group size, each with a price for every age group. */
const GROUPED = 'agegroup', GROUPED_LABEL = 'Per group size, a price for each age group'
const HEAD = 'headrate', HEAD_LABEL = 'Per head, one rate by group size (some ages free)'
const isHeadRate = (o: ServiceOption) => o.basis === 'age' && (o.headRates ?? []).length > 0
const isGrouped = (o: ServiceOption) => o.basis === 'age' && !isHeadRate(o) && (o.sizes ?? []).length > 0
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'item'
const unique = (base: string, taken: string[]) => { let id = base, n = 2; while (taken.includes(id)) id = `${base}-${n++}`; return id }
const blankOption = (taken: string[], kind?: ServiceKind): ServiceOption => ({ id: unique('option', taken), name: '', note: '', price: 0, basis: kind === 'transfer' ? 'age' : 'person', leg: 'arrival', ages: kind === 'transfer' ? defaultAgeBands() : [], unitLabel: '', maxQty: 1, includes: [] })
const move = <T,>(a: T[], i: number, d: number) => { const j = i + d; if (j < 0 || j >= a.length) return a; const n = [...a]; [n[i], n[j]] = [n[j], n[i]]; return n }
/** Trim and drop empty rows, and give a new option an id from its name. What is sent to the server. */
const clean = (c: Catalog): Catalog => ({ services: c.services.map((s) => {
  const taken: string[] = []
  return onlyFields({ ...s, askDate: s.kind === 'other' ? s.askDate : true, askTime: s.kind === 'transfer' ? true : s.askTime, name: s.name.trim(), tagline: s.tagline.trim(), description: s.description.trim(), detailLabel: s.detailLabel.trim(), airports: s.kind === 'transfer' ? s.airports.map((a) => a.trim()).filter(Boolean) : [],
    options: s.options.map((o) => { const id = o.id.startsWith('option') && o.name.trim() ? unique(slug(o.name), taken) : o.id; taken.push(id); return onlyFields({ ...o, id, ...ageFields(o), name: o.name.trim(), note: o.note.trim(), unitLabel: o.basis === 'unit' ? (o.unitLabel.trim() || 'trip') : '', maxQty: o.basis === 'unit' ? o.maxQty : 1, includes: o.includes.map((x) => x.trim()).filter(Boolean) }, OPTION_FIELDS) }) }, SERVICE_FIELDS)
}) })
/** Trim labels and give a new group an id from its label. */
const uniqueAges = (ages: AgeBand[]): AgeBand[] => { const taken: string[] = []; return ages.map((a) => { const id = a.id.startsWith('group') && a.label.trim() ? unique(slug(a.label), taken) : a.id; taken.push(id); return { ...a, id, label: a.label.trim() } }) }
/** Age groups with their final ids, and the group-size prices following any id that changed. */
const ageFields = (o: ServiceOption): Pick<ServiceOption, 'ages' | 'sizes' | 'headRates'> => {  // (group-size rows are saved smallest group first)
  if (o.basis !== 'age') return { ages: [], sizes: [], headRates: undefined }
  const ages = uniqueAges(o.ages), id = new Map(o.ages.map((a, i) => [a.id, ages[i].id]))
  const sizes = [...(o.sizes ?? [])].sort((a, b) => a.from - b.from).map((z) => ({ ...z, prices: Object.fromEntries(Object.entries(z.prices).filter(([k]) => id.has(k)).map(([k, v]) => [id.get(k)!, v])) }))
  return { ages, sizes, headRates: o.headRates?.length ? [...o.headRates].sort((a, b) => a.from - b.from) : undefined }
}
const sizeProblems = (name: string, sizes: SizeTier[]): string[] => {
  const sorted = [...sizes].sort((x, y) => x.from - y.from), out: string[] = []
  for (const z of sizes) if (z.to != null && z.to < z.from) out.push(`${name}: a group size ends before it starts.`)
  sorted.forEach((z, k) => { if (k && (sorted[k - 1].to == null || sorted[k - 1].to! >= z.from)) out.push(`${name}: the group sizes "${sizeText(sorted[k - 1])}" and "${sizeText(z)}" overlap.`) })
  return out
}
const ageProblems = (name: string, ages: AgeBand[]): string[] => {
  if (!ages.length) return [`${name} needs at least one age group.`]
  const bad = ages.find((a) => !a.label.trim()); if (bad) return [`${name} has an age group with no name.`]
  const sorted = [...ages].sort((x, y) => x.from - y.from), out: string[] = []
  for (const a of ages) if (a.to != null && a.to < a.from) out.push(`${name}: "${a.label}" ends before it starts.`)
  sorted.forEach((a, k) => { if (k && (sorted[k - 1].to == null || sorted[k - 1].to! >= a.from)) out.push(`${name}: "${sorted[k - 1].label}" and "${a.label}" overlap.`) })
  return out
}
const problems = (c: Catalog): string[] => c.services.flatMap((s) => [
  // a rate per head that charges nobody would show guests a free activity
  ...s.options.filter(isHeadRate).flatMap((o) => { const who = `${s.name || 'A service'} / ${o.name || 'an option'}`; return [
    ...(o.ages.length && !o.ages.some((a) => !a.rule) ? [`${who}: every age is set to free. Set at least one age (for example “Everyone”) to “Pays the group rate”.`] : []),
    ...((o.headRates ?? []).every((r) => r.price === 0) ? [`${who}: every group size has a rate of 0, so guests would pay nothing. Enter what each person pays.`] : []),
  ] }),
  ...s.options.filter((o) => o.minPax && o.maxPax && o.minPax > o.maxPax).map((o) => `${s.name || 'A service'} / ${o.name || 'an option'}: the fewest people is more than the most.`),
  ...s.options.filter((o) => o.basis === 'age').flatMap((o) => [...ageProblems(`${s.name || 'A service'} / ${o.name || 'an option'}`, o.ages), ...sizeProblems(`${s.name || 'A service'} / ${o.name || 'an option'}`, o.sizes ?? []), ...sizeProblems(`${s.name || 'A service'} / ${o.name || 'an option'}`, (o.headRates ?? []).map((r) => ({ ...r, prices: {} })))]),
  ...(!s.name.trim() ? ['A service has no name.'] : []),
  ...s.options.flatMap((o) => [...(!o.name.trim() ? [`${s.name || 'A service'} has an option with no name.`] : []), ...(o.price < 0 || !Number.isInteger(o.price) ? [`${o.name || 'An option'} needs a whole-number price.`] : [])]),
])


/** One plain line for the closed option card in Services: where it is listed, and what is special about it. */
function optionLine(s: Service, o: ServiceOption): string {
  const bits = [o.category?.trim(), s.kind === 'transfer' ? ({ arrival: 'Arrival', departure: 'Departure', both: 'Round trip' } as Record<string, string>)[o.leg] : '', isPackage(o) ? `Package of ${o.includes.length}` : '', o.upgrade ? 'Upgrade' : '', o.note.trim()].filter(Boolean) as string[]
  return o.name.trim() ? bits.join(' · ') || 'Tap to edit' : 'Give the option a name.'
}

/** One plain line saying what the guest pays for an option, for the closed card in Pricing. */
function priceSummary(o: ServiceOption): string {
  if (o.basis === 'age') return isHeadRate(o) ? [...(o.headRates ?? [])].sort((a, b) => a.from - b.from).map((r) => `${sizeText(r)} ${peso(r.price)} each`).join(', ') : o.ages.map((a) => `${a.label} ${a.price ? peso(a.price) : 'free'}`).join(', ')
  if (o.basis === 'flat' && o.caps?.length) return [...o.caps].sort((a, b) => a.upTo - b.upTo).map((c) => `${peso(c.price)} for ${capText(c)}`).join(', ')
  return `${peso(o.price)} ${o.basis === 'person' ? 'per person' : o.basis === 'unit' ? `per ${o.unitLabel || 'trip'}` : 'for the group'}${o.perWay ? ' each way' : ''}`
}

/** mode 'services': what each service is (words, picture, options, what guests fill in). mode 'pricing': every price and charge. Both edit the same saved catalog. */
export function ServicesAdmin({ mode = 'services' }: { mode?: Mode }) {
  const [saved, setSaved] = useState<Catalog | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => { staffApi.services().then(setSaved).catch(() => setFailed(true)) }, [])
  if (failed) return <Notice tone="danger" title="We could not load the services">Check your connection and open this tab again.</Notice>
  if (!saved) return <p className="muted-note">Loading…</p>
  return <Editor saved={saved} onSaved={setSaved} mode={mode} />
}

function Editor({ saved, onSaved, mode }: { saved: Catalog; onSaved: (c: Catalog) => void; mode: Mode }) {
  const [x, setX] = useDraft<Catalog>('content:services', saved)
  const [busy, setBusy] = useState(false), [openId, setOpenId] = useState<string | null>(x.services[0]?.id ?? null)
  const dirty = JSON.stringify(x) !== JSON.stringify(saved), bad = problems(x)
  const setService = (id: string, patch: Partial<Service>) => setX({ services: x.services.map((s) => (s.id === id ? { ...s, ...patch } : s)) })
  const add = (kind: ServiceKind) => {
    const id = unique(slug(KIND[kind]), x.services.map((s) => s.id))
    const s: Service = { id, kind, name: kind === 'transfer' ? 'Transfer' : '', tagline: '', description: '', photo: '', visible: false, askDate: true, askTime: kind === 'transfer', detailLabel: '', airports: [], ...(kind === 'transfer' ? { fees: { ...DEFAULT_TRANSFER_FEES } } : {}), options: kind === 'transfer' ? transferVariants() : [blankOption([])] }
    setX({ services: [...x.services, s] }); setOpenId(id)
  }
  const save = async () => {
    const c = clean(x); setBusy(true)
    try { await staffApi.saveServices(c); onSaved(c); dropDraft('content:services'); toast('Saved. Guests see it now.') } catch (e) { toast(e instanceof ApiError && e.status !== 0 ? `We could not save: ${e.data.message ?? e.code}` : 'We could not save. Check your connection and try again.') }
    setBusy(false)
  }
  return (
    <>
      <Card title={mode === 'pricing' ? 'Transfer and activity prices' : 'Services'} sub={mode === 'pricing' ? 'Every price and charge for the services guests can add. Prices are fixed. Staff confirm availability in the chat.' : 'What guests can add on the review page: transfers, activities and anything else you offer. A service stays hidden until you switch it to Shown. Prices are set in Pricing.'}>
        {mode === 'services' && <div className="svc-add"><Button variant="secondary" disabled={x.services.length >= L.services} onClick={() => add('transfer')}><Plus size={16} /> Transfer</Button><Button variant="secondary" disabled={x.services.length >= L.services} onClick={() => add('activity')}><Plus size={16} /> Activity</Button><Button variant="secondary" disabled={x.services.length >= L.services} onClick={() => add('other')}><Plus size={16} /> Other</Button></div>}
        {x.services.length === 0 && <p className="muted-note">{mode === 'pricing' ? 'No services yet. Add a Transfer or an Activity in Services first.' : 'Nothing yet. Add a Transfer or an Activity to get started.'}</p>}
        {x.services.map((s, i) => (
          <ServiceBlock key={s.id} mode={mode} s={s} open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)} onChange={(p) => setService(s.id, p)}
            onMove={(d) => setX({ services: move(x.services, i, d) })} first={i === 0} last={i === x.services.length - 1} onDelete={() => { setX({ services: x.services.filter((v) => v.id !== s.id) }); setOpenId(null) }} />
        ))}
      </Card>
      {bad.length > 0 && <Notice tone="warning" title="Fix this before saving">{bad.map((b) => <p key={b}>{b}</p>)}</Notice>}
      <div className="save-bar">
        <Button disabled={!dirty || bad.length > 0 || busy} onClick={save}>{busy ? 'Saving…' : mode === 'pricing' ? 'Save prices' : 'Save services'}</Button>
        {dirty && <Button variant="ghost" onClick={() => setX(saved)}>Undo</Button>}
        {dirty && <small>You have changes that are not saved yet.</small>}
      </div>
    </>
  )
}

function ServiceBlock({ mode, s, open, onToggle, onChange, onMove, first, last, onDelete }: { mode: Mode; s: Service; open: boolean; onToggle: () => void; onChange: (p: Partial<Service>) => void; onMove: (d: number) => void; first: boolean; last: boolean; onDelete: () => void }) {
  const file = useRef<HTMLInputElement>(null), prices = mode === 'pricing', [place, setPlace] = useState(false), [openOpts, setOpenOpts] = useState<string[]>(s.options.length === 1 ? [s.options[0].id] : [])
  const setOpt = (id: string, p: Partial<ServiceOption>) => onChange({ options: s.options.map((o) => (o.id === id ? { ...o, ...p } : o)) })
  const pick = async (f?: File) => { if (!f) return; try { onChange({ photo: await keep(await resizeImage(f, 900, false, 300_000)), photoFocus: undefined }); toast('Picture added. Press Save services.') } catch (e) { toast(whyPhotoFailed(e)) } }
  return (
    <div className={`svc-block ${open ? 'is-open' : ''}`}>
      <div className="svc-head">
        <button type="button" className="svc-title" aria-expanded={open} onClick={onToggle}>
          <span className="svc-thumb" aria-hidden>{s.photo ? <Photo src={s.photo} alt="" focus={s.photoFocus} /> : s.kind === 'transfer' ? <Bus size={20} /> : s.kind === 'activity' ? <Compass size={20} /> : <Sparkles size={20} />}</span>
          <span className="svc-title__text"><b>{s.name || 'Untitled service'}</b><small>{KIND[s.kind]} · {s.options.length} option{s.options.length === 1 ? '' : 's'}{s.tagline ? ` · ${s.tagline}` : ''}</small></span>
          <ChevronDown size={18} className="svc-chev" aria-hidden />
        </button>
        {prices ? <small className="svc-state">{s.visible ? 'Shown to guests' : 'Hidden from guests'}</small> : <>
          <Switch checked={s.visible} onChange={(v) => onChange({ visible: v })} label={s.visible ? 'Shown' : 'Hidden'} />
          <button type="button" className="icon-btn" aria-label={`Move ${s.name || 'service'} up`} disabled={first} onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
          <button type="button" className="icon-btn" aria-label={`Move ${s.name || 'service'} down`} disabled={last} onClick={() => onMove(1)}><ArrowDown size={16} /></button>
        </>}
      </div>
      {open && (
        <div className="svc-body">
          {!prices && <>
          <h4 className="svc-sub">About this service</h4>
          <div className="svc-grid">
            <Field label="Name"><input value={s.name} maxLength={L.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Airport transfer" /></Field>
            <Field label="Short line under the name"><input value={s.tagline} maxLength={L.tagline} onChange={(e) => onChange({ tagline: e.target.value })} placeholder="Caticlan airport and jetty pickups" /></Field>
            <Field label="Longer description (optional)"><textarea rows={2} value={s.description} maxLength={L.description} onChange={(e) => onChange({ description: e.target.value })} /></Field>
            <div className="svc-photo">
              {s.photo ? <div className="svc-photo__frame"><Photo src={s.photo} alt="" focus={s.photoFocus} /></div> : <span>No picture</span>}
              <Button variant="secondary" onClick={() => file.current?.click()}><ImagePlus size={16} /> {s.photo ? 'Change' : 'Add picture'}</Button>
              {s.photo && <Button variant="secondary" onClick={() => setPlace(true)}><Move size={16} /> Placement and zoom</Button>}
              {s.photo && <Button variant="ghost" onClick={() => onChange({ photo: '', photoFocus: undefined })}>Remove</Button>}
              <input ref={file} type="file" accept="image/*,.heic,.heif,.avif,.bmp,.gif" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            {place && s.photo && <PhotoPlacement src={s.photo} name={s.name || 'service'} value={s.photoFocus} previews={[['16 / 7', 'Details screen'], ['5 / 3', 'Bubble card', 190]]} shapes={{ value: s.photoRatio ?? '', names: PHOTO_SHAPES }} onSave={(v, shape) => onChange({ photoFocus: v ?? undefined, photoRatio: (shape || undefined) as Service['photoRatio'] })} onClose={() => setPlace(false)} />}
          </div>
          <details className="opt-more svc-ask-details"><summary>What the guest fills in</summary>
          {s.kind === 'transfer' ? (
            <div className="svc-asks">
              <p className="muted-note">Transfers ask for the airport, flight number, date and time of each trip, and who is travelling (adults, kids 4 to 5, kids below 3 and foreign ID holders). Their name, phone and email come from the booking form. Staff get your transfer form filled in.</p>
              <Field label="Airports and jetties guests choose from (one per line, empty to let them type)"><textarea rows={Math.max(2, s.airports.length)} value={s.airports.join('\n')} onChange={(e) => onChange({ airports: e.target.value.split('\n').slice(0, L.airports) })} placeholder={'Caticlan Airport\nKalibo Airport'} /></Field>
            </div>
          ) : s.kind === 'activity' ? (
            <div className="svc-asks">
              <p className="muted-note">Activities ask for a date, a time and how many people join. Their name, phone and email come from the booking form. Staff get your activity form filled in.</p>
              <Switch checked={s.askTime} onChange={(v) => onChange({ askTime: v })} label="Ask for a time" />
            </div>
          ) : (
            <div className="svc-asks">
              <Switch checked={s.askDate} onChange={(v) => onChange({ askDate: v })} label="Ask for a date (within their stay)" />
              <Switch checked={s.askTime} onChange={(v) => onChange({ askTime: v })} label="Ask for a time" />
              <Field label="Extra question (leave empty for none)"><input value={s.detailLabel} maxLength={40} onChange={(e) => onChange({ detailLabel: e.target.value })} placeholder="Flight or boat number" /></Field>
            </div>
          )}
          </details>
          </>}
          {prices && s.kind === 'transfer' && <>
            <h4 className="svc-sub">Extra charges</h4>
            <p className="muted-note">Added automatically to a transfer: the late charge when the arrival time is at or after the time below (not for a drop-off only), and the foreign ID charge for each foreign ID holder the guest lists. Use 0 to turn one off.</p>
              <div className="svc-grid svc-fees">
                <Field label="Late arrival: charge from this time"><input type="time" value={s.fees?.lateAfter ?? ''} onChange={(e) => onChange({ fees: { ...(s.fees ?? DEFAULT_TRANSFER_FEES), lateAfter: e.target.value } })} /></Field>
                <Field label="Late arrival charge in pesos (0 for none)"><input type="number" inputMode="numeric" min={0} step={50} value={s.fees?.lateFee ?? 0} onChange={(e) => onChange({ fees: { ...(s.fees ?? DEFAULT_TRANSFER_FEES), lateFee: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} /></Field>
                <Field label="Foreign ID charge per head in pesos (0 for none)"><input type="number" inputMode="numeric" min={0} step={50} value={s.fees?.foreignIdFee ?? 0} onChange={(e) => onChange({ fees: { ...(s.fees ?? DEFAULT_TRANSFER_FEES), foreignIdFee: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} /></Field>
              </div>
          </>}
          <h4 className="svc-sub">{prices ? 'Prices' : 'Options'}</h4>
          <p className="muted-note">{prices ? 'Set how each option is priced. Add, rename or remove options in Services.' : 'To sell several things for one price, write what it includes (one per line) and it shows to guests as a package. Set the prices in Pricing.'}</p>
          {prices && s.options.length === 0 && <p className="muted-note">No options yet. Add them in Services.</p>}
          {s.options.map((o, i) => (
            <div className={`svc-opt svc-opt--card ${openOpts.includes(o.id) ? 'is-open' : ''}`} key={o.id}>
              <div className="opt-row">
              <button type="button" className="opt-head" aria-expanded={openOpts.includes(o.id)} onClick={() => setOpenOpts((cur) => (cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id]))}>
                <span className="opt-text"><span className="opt-title"><b>{o.name || 'Unnamed option'}</b>{o.upgrade && <em className="chip">Upgrade</em>}</span><small>{prices ? (o.name ? priceSummary(o) : 'Give the option a name in Services.') : optionLine(s, o)}</small></span>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
              {!prices && <span className="opt-move">
                <button type="button" className="icon-btn" aria-label={`Move ${o.name || 'option'} up`} disabled={i === 0} onClick={() => onChange({ options: move(s.options, i, -1) })}><ArrowUp size={16} /></button>
                <button type="button" className="icon-btn" aria-label={`Move ${o.name || 'option'} down`} disabled={i === s.options.length - 1} onClick={() => onChange({ options: move(s.options, i, 1) })}><ArrowDown size={16} /></button>
              </span>}
              </div>
              {openOpts.includes(o.id) && <div className="svc-grid">
                {!prices && <Field label="Option name"><input value={o.name} maxLength={L.name} onChange={(e) => setOpt(o.id, { name: e.target.value })} placeholder={isPackage(o) ? 'Island fun package' : 'Arrival pickup'} /></Field>}
                {!prices && <Field label="Note (optional)"><input value={o.note} maxLength={L.note} onChange={(e) => setOpt(o.id, { note: e.target.value })} placeholder="Up to 6 guests per van" /></Field>}
                {prices && o.basis !== 'age' && o.basis !== 'flat' && <Field label="Price in pesos"><input type="number" inputMode="numeric" min={0} step={50} value={o.price} onChange={(e) => setOpt(o.id, { price: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></Field>}
                {prices && <Field label="How is it priced?"><select value={isHeadRate(o) ? HEAD : isGrouped(o) ? GROUPED : o.basis} onChange={(e) => {
                  const v = e.target.value, basis = (v === GROUPED || v === HEAD ? 'age' : v) as ServiceOption['basis'], ages = basis === 'age' && !o.ages.length ? (v === HEAD ? [{ id: 'everyone', label: 'Everyone', from: 0, to: null, price: 0 }] : defaultAgeBands(o.price)) : o.ages
                  setOpt(o.id, {
                    basis, ages, sizes: v === GROUPED ? (o.sizes?.length ? o.sizes : [{ from: 1, to: 1, prices: Object.fromEntries(ages.map((a) => [a.id, a.price])) }]) : [],
                    headRates: v === HEAD ? (o.headRates?.length ? o.headRates : [{ from: 1, to: null, price: o.price || 0 }]) : undefined,
                    ...(basis === 'flat' && !o.caps?.length ? { caps: [{ upTo: 4, price: o.price }] } : {}),
                  })
                }}>{Object.entries(BASIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value={GROUPED}>{GROUPED_LABEL}</option><option value={HEAD}>{HEAD_LABEL}</option></select></Field>}
                {!prices && <Field label="Category (the heading guests see it under)"><input list={`cats-${s.id}`} value={o.category ?? ''} maxLength={L.category} onChange={(e) => setOpt(o.id, { category: e.target.value })} placeholder={s.kind === 'transfer' ? 'Caticlan' : 'Island tours'} /></Field>}
                {!prices && s.kind === 'transfer' && <Field label="Trip"><select value={o.leg} onChange={(e) => setOpt(o.id, { leg: e.target.value as ServiceOption['leg'] })}><option value="arrival">Arrival (airport to hotel)</option><option value="departure">Departure (hotel to airport)</option><option value="both">Round trip (arrival and return flight)</option></select></Field>}
                {!prices && s.kind === 'transfer' && <div className="svc-wide"><Switch checked={Boolean(o.upgrade)} onChange={(v) => setOpt(o.id, { upgrade: v })} label="List under “Upgrade service”" />{o.upgrade && <small className="field-hint">Upgrades with the same category (for example Boat) are choices of each other: guests take one. An upgrade with no category stands alone and can be added with any other.</small>}</div>}
                {prices && o.basis === 'flat' && <CapTable caps={o.caps ?? []} overflow={o.overflow ?? 'split'} onOverflow={(overflow) => setOpt(o.id, { overflow })} onChange={(caps) => setOpt(o.id, { caps, price: caps[0]?.price ?? 0 })} />}
                {prices && o.basis === 'age' && <AgeTable headRate={isHeadRate(o)} ages={o.ages} onChange={(ages) => setOpt(o.id, { ages })} />}
                {prices && isHeadRate(o) && <HeadRateTable rates={o.headRates ?? []} onChange={(headRates) => setOpt(o.id, { headRates })} />}
                {prices && o.basis === 'age' && !isHeadRate(o) && <SizeTable grouped={isGrouped(o)} ages={o.ages} sizes={o.sizes ?? []} onChange={(sizes) => setOpt(o.id, { sizes })} />}
                {prices && <details className="opt-more svc-wide"><summary>More settings</summary><div className="svc-grid">
                  {prices && <div className="svc-wide"><Switch checked={Boolean(o.perWay)} onChange={(v) => setOpt(o.id, { perWay: v || undefined, wayDefault: undefined })} label="Priced per way (guest chooses one way or both ways)" /></div>}
                  {prices && o.perWay && <Field label="Chosen to start with" hint="The price above is for one way. Both ways costs double."><select value={o.wayDefault === 1 ? '1' : '2'} onChange={(e) => setOpt(o.id, { wayDefault: e.target.value === '1' ? 1 : undefined })}><option value="2">Both ways</option><option value="1">One way</option></select></Field>}
                  {prices && o.basis === 'unit' && <Field label="What one is called (van, boat, trip)"><input value={o.unitLabel} maxLength={L.unitLabel} onChange={(e) => setOpt(o.id, { unitLabel: e.target.value })} placeholder="van" /></Field>}
                  {prices && o.basis === 'unit' && <Field label="Most a guest can book"><input type="number" min={1} max={L.maxQty} value={o.maxQty} onChange={(e) => setOpt(o.id, { maxQty: Math.min(L.maxQty, Math.max(1, Math.round(Number(e.target.value) || 1))) })} /></Field>}
                  {prices && o.basis !== 'unit' && <Field label="Fewest people (0 = no limit)"><input type="number" min={0} max={L.capacity} value={o.minPax ?? 0} onChange={(e) => setOpt(o.id, { minPax: Math.min(L.capacity, Math.max(0, Math.round(Number(e.target.value) || 0))) || undefined })} /></Field>}
                  {prices && o.basis !== 'unit' && <Field label="Most people (0 = no limit)"><input type="number" min={0} max={L.capacity} value={o.maxPax ?? 0} onChange={(e) => setOpt(o.id, { maxPax: Math.min(L.capacity, Math.max(0, Math.round(Number(e.target.value) || 0))) || undefined })} /></Field>}
                  {prices && o.basis === 'unit' && <Field label="People one fits (0 = not stated)"><input type="number" min={0} max={L.capacity} value={o.capacity ?? 0} onChange={(e) => setOpt(o.id, { capacity: Math.min(L.capacity, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></Field>}
                </div></details>}
                {!prices && <Field label="Package contents (one per line, empty for a single option)"><textarea rows={Math.max(2, o.includes.length)} value={o.includes.join('\n')} onChange={(e) => setOpt(o.id, { includes: e.target.value.split('\n').slice(0, L.includes) })} placeholder={'Island hopping\nParasailing'} /></Field>}
              </div>}
              {!prices && openOpts.includes(o.id) && <div className="svc-opt__foot"><span />{!prices && <span>
                  <button type="button" className="icon-btn" aria-label={`Remove ${o.name || 'option'}`} onClick={() => onChange({ options: s.options.filter((x) => x.id !== o.id) })}><Trash2 size={16} /></button>
                </span>}
              </div>}
            </div>
          ))}
          {!prices && <datalist id={`cats-${s.id}`}>{[...new Set(s.options.map((o) => (o.category ?? '').trim()).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>}
          {!prices && <div className="svc-foot"><Button variant="secondary" disabled={s.options.length >= L.options} onClick={() => { const b = blankOption(s.options.map((o) => o.id), s.kind); onChange({ options: [...s.options, b] }); setOpenOpts((cur) => [...cur, b.id]) }}><Plus size={16} /> Add option</Button>{s.kind === 'transfer' && <Button variant="secondary" disabled={s.options.length + transferVariants().length > L.options} onClick={() => onChange({ options: [...s.options, ...transferVariants().filter((v) => !s.options.some((o) => o.id === v.id))] })}>Add the standard variants and upgrades</Button>}<Button variant="ghost" onClick={onDelete}><Trash2 size={16} /> Delete this service</Button></div>}
        </div>
      )}
    </div>
  )
}

/** The price for each age group of one option: add, edit and delete rows. Leave "to" empty for "and up". */
function AgeTable({ headRate, ages, onChange }: { headRate: boolean; ages: AgeBand[]; onChange: (a: AgeBand[]) => void }) {
  const set = (id: string, patch: Partial<AgeBand>) => onChange(ages.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  const num = (v: string) => Math.max(0, Math.min(L.age, Math.round(Number(v) || 0)))
  return (
    <div className="age-table svc-wide">
      <h5>{headRate ? 'Ages' : 'Prices by age'}</h5>
      <p className="muted-note">{headRate ? 'Most tours need just ONE row: “Everyone”, from age 0, with “to” empty, set to “Pays the group rate”. Add another row only for an age that joins free (for example “Under 4”, from 0 to 3, set to “Free, still counts in the group”). Ages are in years and rows must not overlap.' : 'One row for each age group. Leave “to” empty for “and up”. Use a price of 0 for free. Ages are in years and groups must not overlap.'}</p>
      {ages.map((a) => (
        <div className="age-row" key={a.id}>
          <label className="input-label">Group name<input value={a.label} maxLength={L.ageLabel} onChange={(e) => set(a.id, { label: e.target.value })} placeholder="Kids (4-5 years old)" /></label>
          <label className="input-label">From age<input type="number" inputMode="numeric" min={0} max={L.age} value={a.from} onChange={(e) => set(a.id, { from: num(e.target.value) })} /></label>
          <label className="input-label">To age<input type="number" inputMode="numeric" min={0} max={L.age} value={a.to ?? ''} placeholder="and up" onChange={(e) => set(a.id, { to: e.target.value === '' ? null : num(e.target.value) })} /></label>
          {headRate
            ? <label className="input-label">How they are charged<select value={a.rule ?? ''} onChange={(e) => set(a.id, { rule: e.target.value === 'free' || e.target.value === 'ignored' ? e.target.value : undefined })}><option value="">Pays the group rate</option><option value="free">Free, still counts in the group</option><option value="ignored">Free, not counted in the group</option></select></label>
            : <label className="input-label">Price in pesos<input type="number" inputMode="numeric" min={0} step={50} value={a.price} onChange={(e) => set(a.id, { price: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>}
          <button type="button" className="icon-btn" aria-label={`Delete ${a.label || 'age group'}`} onClick={() => onChange(ages.filter((x) => x.id !== a.id))}><Trash2 size={16} /></button>
        </div>
      ))}
      {headRate && ages.every((a) => a.rule) && (() => {
        const open = ages.find((a) => a.to == null)   // an age group that already goes on "and up" can simply start paying
        return (
          <Notice tone="warning" title="Nobody pays yet">Every age group here is free, so guests would pay nothing. Choose the group that pays the rate.
            <div><Button variant="secondary" onClick={() => onChange(open ? ages.map((a) => (a === open ? { ...a, rule: undefined } : a)) : [...ages, { id: unique('everyone', ages.map((x) => x.id)), label: 'Everyone', from: ages.reduce((m, x) => Math.max(m, (x.to ?? x.from) + 1), 0), to: null, price: 0 }])}><Plus size={16} /> {open ? `Make “${open.label || 'the last group'}” pay the group rate` : 'Add “Everyone” who pays the group rate'}</Button></div>
          </Notice>
        )
      })()}
      <Button variant="secondary" disabled={ages.length >= L.ages} onClick={() => onChange([...ages, { id: unique('group', ages.map((x) => x.id)), label: '', from: (ages.map((x) => x.to ?? x.from).reduce((m, n) => Math.max(m, n), -1)) + 1, to: null, price: 0 }])}><Plus size={16} /> Add age group</Button>
    </div>
  )
}

/** One rate per head for each group size, e.g. 5 to 6 people: 1,200 each; 4 people: 1,400 each. */
function HeadRateTable({ rates, onChange }: { rates: HeadRate[]; onChange: (r: HeadRate[]) => void }) {
  const set = (k: number, patch: Partial<HeadRate>) => onChange(rates.map((r, i) => (i === k ? { ...r, ...patch } : r)))
  const whole = (v: string, min: number) => Math.max(min, Math.min(L.count, Math.round(Number(v) || 0)))
  const add = () => {
    const sorted = [...rates].sort((a, b) => a.from - b.from), last = sorted[sorted.length - 1]
    onChange([...sorted.map((r) => (r === last && r.to == null ? { ...r, to: r.from } : r)), { from: last ? (last.to ?? last.from) + 1 : 1, to: null, price: last?.price ?? 0 }])
  }
  return (
    <div className="age-table size-table svc-wide">
      <h5>Rate per head, by group size</h5>
      <p className="muted-note">Each row is a size of group and what each person who pays is charged. For example 1 person: 4,500; 2 people: 2,250; 5 to 6 people: 1,200. Ages set to free above do not pay. Set the fewest and most people below.</p>
      {rates.map((r, k) => (
        <div className="age-row size-row" key={k}>
          <label className="input-label">From people<input type="number" inputMode="numeric" min={1} max={L.count} value={r.from} onChange={(e) => set(k, { from: whole(e.target.value, 1) })} /></label>
          <label className="input-label">To people<input type="number" inputMode="numeric" min={1} max={L.count} value={r.to ?? ''} placeholder="or more" onChange={(e) => set(k, { to: e.target.value === '' ? null : whole(e.target.value, 1) })} /></label>
          <label className="input-label">Each person pays (pesos)<input type="number" inputMode="numeric" min={0} step={50} value={r.price} onChange={(e) => set(k, { price: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
          <button type="button" className="icon-btn" aria-label={`Delete the rate for ${sizeText(r)}`} onClick={() => onChange(rates.filter((_, i) => i !== k))}><Trash2 size={16} /></button>
        </div>
      ))}
      <Button variant="secondary" disabled={rates.length >= L.tiers} onClick={add}><Plus size={16} /> Add a group size</Button>
    </div>
  )
}

/** Different per-head prices for different group sizes (the number of people travelling). Optional: with no rows, the age prices above apply to any size. */
/** A price for the whole group, and how many people it covers. Add a row for every size band: 1 to 4 people, up to 8, up to 12. */
function CapTable({ caps, overflow, onOverflow, onChange }: { caps: GroupCap[]; overflow: 'split' | 'last'; onOverflow: (o: 'split' | 'last') => void; onChange: (c: GroupCap[]) => void }) {
  const sorted = [...caps].sort((a, b) => a.upTo - b.upTo)
  const set = (k: number, patch: Partial<GroupCap>) => onChange(sorted.map((c, i) => (i === k ? { ...c, ...patch } : c)))
  const dup = sorted.some((c, k) => k > 0 && sorted[k - 1].upTo === c.upTo)
  return (
    <div className="age-table size-table svc-wide">
      <h5>Price for the whole group, by how many people it covers</h5>
      <p className="muted-note">Each row is one price and the most people it covers. A group pays the smallest row that holds it: with “up to 4 people ₱1,500” and “up to 8 people ₱2,500”, 3 guests pay ₱1,500 and 6 guests pay ₱2,500. A group bigger than the biggest row is split: it pays the biggest row for as many people as that covers, then the right row for the rest. With rows up to 4, 8 and 12, a group of 15 pays the “up to 12” price plus the “up to 4” price for the other 3.</p>
      {sorted.map((c, k) => (
        <div className="age-row size-row" key={k}>
          <label className="input-label">Covers up to (people)<input type="number" inputMode="numeric" min={1} max={L.capacity} value={c.upTo} onChange={(e) => set(k, { upTo: Math.max(1, Math.min(L.capacity, Math.round(Number(e.target.value) || 1))) })} /></label>
          <label className="input-label">Price for the group (pesos)<input type="number" inputMode="numeric" min={0} step={50} value={c.price} onChange={(e) => set(k, { price: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
          <button type="button" className="icon-btn" aria-label={`Delete the price for ${capText(c)}`} disabled={sorted.length < 2} onClick={() => onChange(sorted.filter((_, i) => i !== k))}><Trash2 size={16} /></button>
        </div>
      ))}
      <label className="input-label">When a group is bigger than the biggest row
        <select value={overflow} onChange={(e) => onOverflow(e.target.value as 'split' | 'last')}>
          <option value="split">Split it: the biggest row, then the smaller rows for the rest</option>
          <option value="last">The biggest row's price applies to any bigger group too</option>
        </select>
      </label>
      {dup && <Notice tone="warning" title="Two rows cover the same number of people">Change one of them. Each row needs its own size.</Notice>}
      <Button variant="secondary" disabled={sorted.length >= L.caps} onClick={() => onChange([...sorted, { upTo: (sorted[sorted.length - 1]?.upTo ?? 0) + 4, price: sorted[sorted.length - 1]?.price ?? 0 }])}><Plus size={16} /> Add a size</Button>
    </div>
  )
}

function SizeTable({ grouped, ages, sizes, onChange }: { grouped: boolean; ages: AgeBand[]; sizes: SizeTier[]; onChange: (z: SizeTier[]) => void }) {
  const set = (k: number, patch: Partial<SizeTier>) => onChange(sizes.map((z, i) => (i === k ? { ...z, ...patch } : z)))
  const whole = (v: string, min: number) => Math.max(min, Math.min(L.count, Math.round(Number(v) || 0)))
  // the next row starts after the last one; a last row that went on "or more" ends where it started, so the rows never overlap
  const addRow = () => {
    const sorted = [...sizes].sort((a, b) => a.from - b.from), last = sorted[sorted.length - 1]
    const closed = sorted.map((z) => (z === last && z.to == null ? { ...z, to: z.from } : z))
    const from = last ? (last.to ?? last.from) + 1 : 1
    onChange([...closed, { from, to: null, prices: Object.fromEntries(ages.map((a) => [a.id, (last?.prices[a.id] ?? a.price)])) }])
  }
  return (
    <div className="age-table size-table svc-wide">
      <h5>{grouped ? 'Price for each age group, by group size' : 'Price per head by group size (optional)'}</h5>
      <p className="muted-note">{grouped ? 'Each row is a size of group. Fill in what each age group pays when the group is that size, for example 1 to 4 people: adults 800 and kids 400; 5 or more: adults 700 and kids 350. A group size with no row uses the age prices above. Set the fewest and most people below.' : 'Use this when the price for each person depends on how many people travel together, for example 1 to 2 people pay more each than 6 or more. A group size with no row uses the age prices above.'}</p>
      {sizes.map((z, k) => (
        <div className="age-row size-row" key={k}>
          <label className="input-label">From people<input type="number" inputMode="numeric" min={1} max={L.count} value={z.from} onChange={(e) => set(k, { from: whole(e.target.value, 1) })} /></label>
          <label className="input-label">To people<input type="number" inputMode="numeric" min={1} max={L.count} value={z.to ?? ''} placeholder="or more" onChange={(e) => set(k, { to: e.target.value === '' ? null : whole(e.target.value, 1) })} /></label>
          {ages.map((a) => <label className="input-label" key={a.id}>{a.label || 'Group'} (pesos)<input type="number" inputMode="numeric" min={0} step={50} value={z.prices[a.id] ?? a.price} onChange={(e) => set(k, { prices: { ...z.prices, [a.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} /></label>)}
          <button type="button" className="icon-btn" aria-label={`Delete the price for ${sizeText(z)}`} onClick={() => onChange(sizes.filter((_, i) => i !== k))}><Trash2 size={16} /></button>
        </div>
      ))}
      <Button variant="secondary" disabled={sizes.length >= L.tiers} onClick={addRow}><Plus size={16} /> Add a group size</Button>
    </div>
  )
}
