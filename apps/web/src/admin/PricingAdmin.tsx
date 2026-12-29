import { Fragment, useEffect, useMemo, useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { publishLive, restoreLive } from '../lib/siteSync'
import { app, LIVE, discardDraft, editDraft, hasDraftChanges, publishDraft, restoreVersion, search } from '../state'
import { addDays, fmtRange, timeAgo, todayIso } from '@atelevi/domain/dates'
import { PricingService } from '@atelevi/domain/pricing'
import type { QuoteRequest, RoomSelection, Settings } from '@atelevi/domain/types'
import { Button, Modal, Notice, Switch, peso, toast } from '../ui'
import { Card, Confirm, Field } from './kit'
import { loadSheetNames, sheetNames } from '../lib/sheetNames'
import { loadRoomMeta, roomMeta, staffName, staffNameFull } from '../lib/roomMeta'

const TABS = ['Rate cards', 'Extra persons', 'Kids', 'Seasons', 'Promos', 'Minimum stay', 'Charges', 'Versions', 'Test a price'] as const
type Tab = (typeof TABS)[number]

export function reasonText(reason: string, detail?: string | number) {
  switch (reason) {
    case 'min-stay': return `Minimum stay is ${detail} nights for these dates.`
    case 'capacity': return 'Adults are more than the room capacity. Use extra persons for the rest.'
    case 'extra-limit': return 'Extra persons are above the limit for this room.'
    case 'kids-limit': return 'There are more kids than this room takes.'
    case 'no-rate': return `No price is set for ${String(detail).split(':')[1]} guests in this room.`
    case 'dates': return 'Check-out must be after check-in.'
    case 'no-rooms': return 'Pick at least one room.'
    case 'duplicate-room': return 'The same room is listed twice.'
    default: return reason
  }
}

export function diffSettings(a: Settings, b: Settings, roomName: (id: string) => string): string[] {
  const out: string[] = []
  for (const r of b.rooms) {
    const o = a.rooms.find((x) => x.id === r.id)
    if (!o) { out.push(`${roomName(r.id)}: new room`); continue }
    for (const n of Object.keys(r.rates)) if (o.rates[+n] !== r.rates[+n]) out.push(`${roomName(r.id)}, ${n} guest${+n > 1 ? 's' : ''}: ${o.rates[+n] != null ? peso(o.rates[+n]) : 'none'} to ${peso(r.rates[+n])}`)
    for (const n of Object.keys(o.rates)) if (r.rates[+n] == null) out.push(`${roomName(r.id)}, ${n} guests: price removed`)
    if (o.capacity !== r.capacity) out.push(`${roomName(r.id)}: capacity ${o.capacity} to ${r.capacity}`)
    if (o.maxExtra !== r.maxExtra) out.push(`${roomName(r.id)}: extra persons limit ${o.maxExtra} to ${r.maxExtra}`)
    if (o.extraFee !== r.extraFee) out.push(`${roomName(r.id)}: extra person fee ${peso(o.extraFee)} to ${peso(r.extraFee)}`)
  }
  const j = (x: unknown) => JSON.stringify(x)
  if (j(a.kidRules) !== j(b.kidRules)) out.push('Kids pricing rules changed')
  if (j(a.seasons) !== j(b.seasons)) out.push('Seasons changed')
  if (j(a.promos) !== j(b.promos)) out.push('Promos changed')
  if (j(a.stayRules) !== j(b.stayRules)) out.push('Minimum stay rules changed')
  if (j(a.charges ?? []) !== j(b.charges ?? [])) out.push('Taxes and charges changed')
  return out
}

/** The fewest guests a room's price list starts at (1 when every count is priced). */
const lowestRate = (t: Record<number, number>) => { const k = Object.keys(t).map(Number).filter((n) => n >= 1); return k.length ? Math.min(...k) : 1 }

function validate(d: Settings, roomName: (id: string) => string): string[] {
  const e: string[] = []
  for (const c of d.charges ?? []) { if (!c.name.trim()) e.push('A charge needs a name.'); if (!(c.value >= 0) || (c.type === 'fixed' && !Number.isInteger(c.value))) e.push(`${c.name || 'A charge'}: the amount must be zero or more${c.type === 'fixed' ? ', in whole pesos' : ''}.`) }
  for (const r of d.rooms) {
    for (let n = lowestRate(r.rates); n <= r.capacity; n++) { const v = r.rates[n]; if (!Number.isInteger(v) || v <= 0) e.push(`${roomName(r.id)}: the price for ${n} guest${n > 1 ? 's' : ''} must be a whole number above 0.`) }
    if (!Number.isInteger(r.extraFee) || r.extraFee < 0) e.push(`${roomName(r.id)}: the extra person fee must be a whole number.`)
  }
  const k = [...d.kidRules].sort((a, b) => a.from - b.from)
  k.forEach((r, i) => { if (r.from > r.to) e.push(`Kids rule ${i + 1}: “from” age is above “to”.`); if (i > 0 && r.from <= k[i - 1].to) e.push(`Kids rules overlap around age ${r.from}.`) })
  d.seasons.forEach((s) => { if (s.start > s.end) e.push(`${s.name}: the start date is after the end date.`) })
  d.promos.forEach((p) => { if (p.start > p.end) e.push(`${p.name}: the start date is after the end date.`); if (p.type === 'percent' && (p.value < 0 || p.value > 100)) e.push(`${p.name}: a percent must be between 0 and 100.`) })
  return e
}

export function PricingAdmin() {
  const st = app.use()
  const [tab, setTab] = useState<Tab>('Rate cards')
  const [roomId, setRoomId] = useState(st.draft.rooms[0].id)
  const [review, setReview] = useState(false)
  const [publish, setPublish] = useState(false)
  const [note, setNote] = useState('')
  const [restore, setRestore] = useState<number | null>(null)
  const meta = roomMeta.use()
  useEffect(() => { void loadRoomMeta(); if (LIVE) void loadSheetNames() }, [])
  // the admin label is what staff call a room here; rooms are grouped by their category
  const roomName = (id: string) => staffName(st.rooms.find((r) => r.id === id)?.name ?? id, meta[id]) + (!meta[id]?.label && st.rooms.filter((r) => r.name === st.rooms.find((x) => x.id === id)?.name).length > 1 && sheetNames.get()[id] ? ` · ${sheetNames.get()[id]}` : '')
  const sheet = sheetNames.use()
  const nameOf = (id: string) => st.rooms.find((r) => r.id === id)?.name ?? id
  const dupe = (id: string) => !meta[id]?.label && st.rooms.filter((r) => r.name === nameOf(id)).length > 1
  // rooms sharing a name and no label are told apart by their spreadsheet name
  const roomFull = (id: string) => staffNameFull(nameOf(id), meta[id]) + (dupe(id) && sheet[id] ? ` · ${sheet[id]}` : '')
  const catOf = (id: string) => meta[id]?.category?.trim() || ''
  const cats = [...new Set(st.draft.rooms.map((r) => catOf(r.id)).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const roomOptions = (list: Settings['rooms']) => (cats.length ? [...cats, ''].map((c) => ({ c, rs: list.filter((r) => catOf(r.id) === c) })).filter((g) => g.rs.length).map((g) => g.c ? <optgroup key={g.c} label={g.c}>{g.rs.map((r) => <option key={r.id} value={r.id}>{roomFull(r.id)}</option>)}</optgroup> : <optgroup key="none" label="No category">{g.rs.map((r) => <option key={r.id} value={r.id}>{roomFull(r.id)}</option>)}</optgroup>) : list.map((r) => <option key={r.id} value={r.id}>{roomFull(r.id)}</option>))
  const d = st.draft
  const dirty = hasDraftChanges(st)
  const errors = useMemo(() => validate(d, roomName), [d, st.rooms])
  const changes = diffSettings(st.published, d, roomName)
  const room = d.rooms.find((r) => r.id === roomId) ?? d.rooms[0]
  const setRoom = (fn: (r: Settings['rooms'][number]) => void) => editDraft((x) => fn(x.rooms.find((r) => r.id === room.id)!))
  const num = (v: string) => (v === '' ? 0 : Math.round(Number(v)) || 0)

  return (
    <>
      <div className="pricing-head"><span className="version-chip">Live prices: version {st.published.version}</span>{dirty && <span className="version-chip version-chip--draft">Unpublished changes</span>}</div>
      <div className="pricing-tabs" role="tablist">{TABS.map((t) => <button role="tab" aria-selected={tab === t} key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === 'Rate cards' && (
        <div className="dash-grid pricing-grid">
          <Card title={`${roomName(room.id)} rates`} sub="Nightly price by number of guests" action={<select aria-label="Room" value={room.id} onChange={(e) => setRoomId(e.target.value)}>{roomOptions(d.rooms)}</select>}>
            <Field label="Prices start from" hint={lowestRate(room.rates) > 1 ? `Fewer than ${lowestRate(room.rates)} guests pay the ${lowestRate(room.rates)}-guest price.` : 'Every guest count has its own price. Raise this to set a minimum number of guests.'}>
              <select aria-label="Fewest guests priced" value={lowestRate(room.rates)} onChange={(e) => setRoom((r) => {
                const to = +e.target.value, from = lowestRate(r.rates)
                if (to > r.capacity) { const keep = r.rates[from] ?? 1500; r.rates = { [to]: keep }; r.capacity = to } // the room now starts above its old top row
                else if (to > from) for (let n = from; n < to; n++) delete r.rates[n]
                else for (let n = to; n < from; n++) r.rates[n] = r.rates[from] ?? 1500
              })}>{Array.from({ length: Math.max(room.capacity, 20) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} guest{n > 1 ? 's' : ''}{n === 1 ? ' (price every count)' : ' minimum'}</option>)}</select>
            </Field>
            <div className="rate-table">
              {Array.from({ length: room.capacity - lowestRate(room.rates) + 1 }, (_, i) => lowestRate(room.rates) + i).map((n) => (
                <label key={n}><span>{n} guest{n > 1 ? 's' : ''}</span><div><b>₱</b><input inputMode="numeric" aria-label={`Price for ${n} guests`} value={room.rates[n] ?? ''} onChange={(e) => setRoom((r) => { r.rates[n] = num(e.target.value) })} /></div></label>
              ))}
            </div>
            <div className="row-actions">
              <Button variant="secondary" onClick={() => setRoom((r) => { r.capacity += 1; r.rates[r.capacity] = (r.rates[r.capacity - 1] ?? 1500) + 300 })}><Plus size={16} /> Add a guest row</Button>
              <Button variant="ghost" disabled={room.capacity <= lowestRate(room.rates)} onClick={() => setRoom((r) => { delete r.rates[r.capacity]; r.capacity -= 1 })}>Remove last row</Button>
            </div>
            <Field label="Copy these rates to another room"><select defaultValue="" onChange={(e) => { const to = e.target.value; if (!to) return; editDraft((x) => { const t = x.rooms.find((r) => r.id === to)!; t.rates = { ...room.rates }; t.capacity = room.capacity }); toast('Rates copied to the draft'); e.currentTarget.value = '' }}><option value="">Choose a room…</option>{roomOptions(d.rooms.filter((r) => r.id !== room.id))}</select></Field>
          </Card>
          <QuotePreview roomId={room.id} draft={d} />
        </div>
      )}

      {tab === 'Extra persons' && (
        <Card title="Extra persons and kids" sub="An extra person is an adult beyond the room capacity. Each one has a fee per night. Kids never count as adults, but a room can only take so many.">
          <div className="grid-table"><div className="gt-head"><span>Room</span><span>Capacity</span><span>Most extra persons</span><span>Fee per person per night</span><span>Most kids</span></div>
            {[...cats, ''].map((c) => ({ c, rs: d.rooms.filter((r) => catOf(r.id) === c) })).filter((g) => g.rs.length).map((g) => <Fragment key={g.c || 'none'}>
              {cats.length > 0 && <div className="gt-group"><strong>{g.c || 'No category'}</strong><span>{g.rs.length} room{g.rs.length === 1 ? '' : 's'}</span></div>}
              {g.rs.map((r) => (
              <div className="gt-row" key={r.id}><span className="gt-name">{meta[r.id]?.label && <span className="room-label">{meta[r.id]!.label}</span>}{st.rooms.find((x) => x.id === r.id)?.name ?? r.id}</span><span className="gt-cell"><span className="gt-cell__label">Capacity</span>{r.capacity}</span>
                <label className="gt-cell"><span className="gt-cell__label">Most extra persons</span><input type="number" min={0} max={30} aria-label={`Most extra persons in ${roomName(r.id)}`} value={r.maxExtra} onChange={(e) => editDraft((x) => { x.rooms.find((y) => y.id === r.id)!.maxExtra = Math.max(0, num(e.target.value)) })} /></label>
                <label className="gt-cell"><span className="gt-cell__label">Fee per person per night</span><div className="money"><b>₱</b><input inputMode="numeric" aria-label={`Extra person fee in ${roomName(r.id)}`} value={r.extraFee} onChange={(e) => editDraft((x) => { x.rooms.find((y) => y.id === r.id)!.extraFee = num(e.target.value) })} /></div></label>
                <label className="gt-cell"><span className="gt-cell__label">Most kids</span><input type="number" min={0} max={30} placeholder="No limit" aria-label={`Most kids in ${roomName(r.id)}`} value={r.maxKids ?? ''} onChange={(e) => editDraft((x) => { const y = x.rooms.find((z) => z.id === r.id)!; if (e.target.value === '') delete y.maxKids; else y.maxKids = Math.max(0, Math.min(30, num(e.target.value))) })} /></label></div>
            ))}
            </Fragment>)}
          </div>
        </Card>
      )}

      {tab === 'Kids' && (
        <Card title="Kids pricing" sub="Rules by age. A kid never counts toward room capacity. The rule is applied for every night." action={<Button variant="secondary" onClick={() => editDraft((x) => { const last = x.kidRules[x.kidRules.length - 1]; x.kidRules.push({ from: (last?.to ?? -1) + 1, to: (last?.to ?? -1) + 1, type: 'free' }) })}><Plus size={16} /> Add rule</Button>}>
          <div className="grid-table kids"><div className="gt-head"><span>Age from</span><span>Age to</span><span>Rule</span><span>Amount</span><span /></div>
            {d.kidRules.map((r, i) => (
              <div className="gt-row" key={i}>
                <label className="gt-cell"><span className="gt-cell__label">Age from</span><input type="number" min={0} max={17} aria-label="Age from" value={r.from} onChange={(e) => editDraft((x) => { x.kidRules[i].from = num(e.target.value) })} /></label>
                <label className="gt-cell"><span className="gt-cell__label">Age to</span><input type="number" min={0} max={17} aria-label="Age to" value={r.to} onChange={(e) => editDraft((x) => { x.kidRules[i].to = num(e.target.value) })} /></label>
                <label className="gt-cell"><span className="gt-cell__label">Rule</span><select aria-label="Rule" value={r.type} onChange={(e) => editDraft((x) => { x.kidRules[i].type = e.target.value as 'free'; if (e.target.value === 'free') delete x.kidRules[i].value })}><option value="free">Stays free</option><option value="fixed">Fixed amount per night</option><option value="percent">Percent of one adult's share</option></select></label>
                {r.type === 'free' ? <span className="muted-note">No charge</span> : <label className="gt-cell"><span className="gt-cell__label">Amount</span><div className="money"><b>{r.type === 'fixed' ? '₱' : '%'}</b><input inputMode="numeric" aria-label="Amount" value={r.value ?? 0} onChange={(e) => editDraft((x) => { x.kidRules[i].value = num(e.target.value) })} /></div></label>}
                <button className="icon-button" aria-label="Remove rule" onClick={() => editDraft((x) => { x.kidRules.splice(i, 1) })}><Trash2 size={17} /></button>
              </div>
            ))}
          </div>
          <p className="muted-note">Ages with no rule stay free. Age 18 and up counts as an adult.</p>
        </Card>
      )}

      {tab === 'Seasons' && (
        <Card title="Seasons" sub="A season raises or lowers the room price for the nights inside it. If seasons overlap, the higher priority wins." action={<Button variant="secondary" onClick={() => editDraft((x) => { x.seasons.push({ id: 's' + Date.now(), name: 'New season', start: '2027-04-01', end: '2027-04-15', priority: 1, percent: 10 }) })}><Plus size={16} /> Add season</Button>}>
          <div className="cards-col">
            {d.seasons.map((s, i) => (
              <div className="edit-card" key={s.id}>
                <div className="edit-grid">
                  <Field label="Name"><input value={s.name} onChange={(e) => editDraft((x) => { x.seasons[i].name = e.target.value })} /></Field>
                  <Field label="Starts"><input type="date" value={s.start} onChange={(e) => editDraft((x) => { x.seasons[i].start = e.target.value })} /></Field>
                  <Field label="Ends"><input type="date" value={s.end} onChange={(e) => editDraft((x) => { x.seasons[i].end = e.target.value })} /></Field>
                  <Field label="Price change %" hint="Use a minus for a discount"><input type="number" value={s.percent ?? 0} onChange={(e) => editDraft((x) => { x.seasons[i].percent = Number(e.target.value) })} /></Field>
                  <Field label="Priority" hint="Higher wins"><input type="number" value={s.priority} onChange={(e) => editDraft((x) => { x.seasons[i].priority = num(e.target.value) })} /></Field>
                  <button className="icon-button" aria-label={`Remove ${s.name}`} onClick={() => editDraft((x) => { x.seasons.splice(i, 1) })}><Trash2 size={17} /></button>
                </div>
                {d.seasons.some((o, j) => j !== i && o.start <= s.end && s.start <= o.end) && <Notice tone="info" title="Overlaps another season">The one with the higher priority is used on shared nights.</Notice>}
              </div>
            ))}
            {d.seasons.length === 0 && <p className="muted-note">No seasons. Every night uses the normal rate.</p>}
          </div>
        </Card>
      )}

      {tab === 'Promos' && (
        <Card title="Promos and discounts" sub="Only the single best offer applies to a stay. Offers never stack." action={<Button variant="secondary" onClick={() => editDraft((x) => { x.promos.push({ id: 'p' + Date.now(), name: 'New promo', type: 'percent', value: 5, start: '2026-12-01', end: '2027-02-28', active: false }) })}><Plus size={16} /> Add promo</Button>}>
          <div className="cards-col">
            {d.promos.map((p, i) => (
              <div className="edit-card" key={p.id}>
                <div className="edit-grid">
                  <Field label="Name"><input value={p.name} onChange={(e) => editDraft((x) => { x.promos[i].name = e.target.value })} /></Field>
                  <Field label="Type"><select value={p.type} onChange={(e) => editDraft((x) => { x.promos[i].type = e.target.value as 'percent' })}><option value="percent">Percent off</option><option value="fixed">Peso amount off</option></select></Field>
                  <Field label={p.type === 'percent' ? 'Percent' : 'Amount (₱)'}><input type="number" value={p.value} onChange={(e) => editDraft((x) => { x.promos[i].value = Number(e.target.value) })} /></Field>
                  <Field label="Code" hint="Empty means automatic"><input value={p.code ?? ''} onChange={(e) => editDraft((x) => { x.promos[i].code = e.target.value.toUpperCase() || undefined })} /></Field>
                  <Field label="Check-in from"><input type="date" value={p.start} onChange={(e) => editDraft((x) => { x.promos[i].start = e.target.value })} /></Field>
                  <Field label="Check-in until"><input type="date" value={p.end} onChange={(e) => editDraft((x) => { x.promos[i].end = e.target.value })} /></Field>
                  <Field label="Minimum nights"><input type="number" min={0} value={p.minNights ?? 0} onChange={(e) => editDraft((x) => { x.promos[i].minNights = num(e.target.value) || undefined })} /></Field>
                  <div className="edit-actions"><Switch checked={p.active !== false} onChange={(v) => editDraft((x) => { x.promos[i].active = v })} label={p.active !== false ? 'On' : 'Off'} /><button className="icon-button" aria-label={`Remove ${p.name}`} onClick={() => editDraft((x) => { x.promos.splice(i, 1) })}><Trash2 size={17} /></button></div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'Charges' && (
        <Card title="Taxes, service charge and fees" sub="Each charge is either already inside your room rates (shown to guests as included) or added on top. Percent charges use the price after any promo." action={<Button variant="secondary" onClick={() => editDraft((x) => { (x.charges ??= []).push({ id: 'c' + Date.now(), name: 'New charge', type: 'percent', value: 10, mode: 'added', active: false }) })}><Plus size={16} /> Add charge</Button>}>
          <div className="cards-col">
            {(d.charges ?? []).length === 0 && <p className="muted-note">No charges. The guest sees only the room price.</p>}
            {(d.charges ?? []).map((c, i) => (
              <div className="edit-card" key={c.id}>
                <div className="edit-grid">
                  <Field label="Name"><input value={c.name} onChange={(e) => editDraft((x) => { x.charges![i].name = e.target.value })} /></Field>
                  <Field label="Type"><select value={c.type} onChange={(e) => editDraft((x) => { x.charges![i].type = e.target.value as 'percent' })}><option value="percent">Percent</option><option value="fixed">Peso amount</option></select></Field>
                  <Field label={c.type === 'percent' ? 'Percent' : 'Amount (₱)'}><input type="number" min={0} value={c.value} onChange={(e) => editDraft((x) => { x.charges![i].value = Number(e.target.value) })} /></Field>
                  {c.type === 'fixed' && <Field label="Charged"><select value={c.per ?? 'stay'} onChange={(e) => editDraft((x) => { x.charges![i].per = e.target.value as 'stay' })}><option value="stay">Once per stay</option><option value="night">Per night</option><option value="person">Per person per night</option></select></Field>}
                  <Field label="In the price?" hint={c.mode === 'included' ? 'Already inside the room rates' : 'Added on top of the room price'}><select value={c.mode} onChange={(e) => editDraft((x) => { x.charges![i].mode = e.target.value as 'added' })}><option value="added">Added on top</option><option value="included">Included in the rates</option></select></Field>
                  <div className="edit-actions"><Switch checked={c.active !== false} onChange={(v) => editDraft((x) => { x.charges![i].active = v })} label={c.active !== false ? 'On' : 'Off'} /><button className="icon-button" aria-label={`Remove ${c.name}`} onClick={() => editDraft((x) => { x.charges!.splice(i, 1) })}><Trash2 size={17} /></button></div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'Minimum stay' && (
        <Card title="Minimum stay" sub="If several rules apply, the longest one is used." action={<Button variant="secondary" onClick={() => editDraft((x) => { x.stayRules.push({ scope: 'all', nights: 2 }) })}><Plus size={16} /> Add rule</Button>}>
          <div className="grid-table stay"><div className="gt-head"><span>Applies to</span><span>Check-in from</span><span>Check-in until</span><span>Nights</span><span /></div>
            {d.stayRules.map((r, i) => (
              <div className="gt-row" key={i}>
                <label className="gt-cell"><span className="gt-cell__label">Applies to</span><select aria-label="Applies to" value={r.scope} onChange={(e) => editDraft((x) => { x.stayRules[i].scope = e.target.value })}><option value="all">All rooms</option>{roomOptions(d.rooms)}</select></label>
                <label className="gt-cell"><span className="gt-cell__label">Check-in from</span><input type="date" aria-label="From" value={r.from ?? ''} onChange={(e) => editDraft((x) => { x.stayRules[i].from = e.target.value || undefined })} /></label>
                <label className="gt-cell"><span className="gt-cell__label">Check-in until</span><input type="date" aria-label="Until" value={r.to ?? ''} onChange={(e) => editDraft((x) => { x.stayRules[i].to = e.target.value || undefined })} /></label>
                <label className="gt-cell"><span className="gt-cell__label">Nights</span><input type="number" min={1} aria-label="Nights" value={r.nights} onChange={(e) => editDraft((x) => { x.stayRules[i].nights = Math.max(1, num(e.target.value)) })} /></label>
                <button className="icon-button" aria-label="Remove rule" onClick={() => editDraft((x) => { x.stayRules.splice(i, 1) })}><Trash2 size={17} /></button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'Versions' && (
        <Card title="Price versions" sub="Every published change is saved. Inquiries keep the version the guest saw.">
          <ol className="versions">{[...st.versions].reverse().map((v) => (
            <li key={v.version}><div><strong>Version {v.version}{v.version === st.published.version ? ' · live' : ''}</strong><span>{v.note}</span><small>{v.by} · {timeAgo(v.at)}</small></div>{v.version !== st.published.version && <Button variant="secondary" onClick={() => setRestore(v.version)}><RotateCcw size={15} /> Restore</Button>}</li>
          ))}</ol>
        </Card>
      )}

      {tab === 'Test a price' && <TestPrice draft={d} published={st.published} roomName={roomName} roomOptions={roomOptions} />}

      {(dirty || errors.length > 0) && (
        <div className="save-bar save-bar--fixed" role="region" aria-label="Unpublished price changes">
          <span><i /> {errors.length ? `${errors.length} thing${errors.length > 1 ? 's' : ''} to fix before publishing` : `${changes.length} unpublished change${changes.length === 1 ? '' : 's'}`}</span>
          <div><Button variant="ghost" onClick={() => { discardDraft(); toast('Changes discarded') }}>Discard</Button><Button variant="secondary" onClick={() => setReview(true)}>Review changes</Button><Button disabled={errors.length > 0 || !dirty} onClick={() => setPublish(true)}>Publish prices</Button></div>
        </div>
      )}
      {review && (
        <Modal title="Review changes" onClose={() => setReview(false)}>
          {errors.length > 0 && <Notice tone="danger" title="Fix these first">{errors.map((x) => <span key={x}>{x}</span>)}</Notice>}
          {changes.length ? <ul className="diff-list">{changes.map((c) => <li key={c}>{c}</li>)}</ul> : <p>No changes.</p>}
          <div className="modal__foot"><Button onClick={() => setReview(false)}>Close</Button></div>
        </Modal>
      )}
      {publish && (
        <Modal title="Publish prices" onClose={() => setPublish(false)}>
          <p>Guests will see these prices straight away. Open inquiries keep the version they were quoted on.</p>
          <ul className="diff-list">{changes.map((c) => <li key={c}>{c}</li>)}</ul>
          <Field label="What changed? (shown in the version list)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Raised Family Room rates for January" /></Field>
          <div className="modal__foot"><Button variant="ghost" onClick={() => setPublish(false)}>Cancel</Button><Button onClick={async () => { const n = note || changes.slice(0, 2).join('; '); const ok = LIVE ? await publishLive(n) : (publishDraft(n), true); if (ok) { setPublish(false); setNote(''); toast('Prices published') } }}>Publish version {st.published.version + 1}</Button></div>
        </Modal>
      )}
      {restore !== null && <Confirm title={`Restore version ${restore}?`} confirmLabel="Restore and publish" onClose={() => setRestore(null)} onConfirm={async () => { const ok = LIVE ? await restoreLive(restore) : (restoreVersion(restore), true); if (ok) toast('Restored as a new version') }}><p>This publishes version {restore}’s prices as a new version. Nothing is deleted.</p></Confirm>}
    </>
  )
}

function QuotePreview({ roomId, draft }: { roomId: string; draft: Settings }) {
  const st = app.use(), s = search.get()
  const room = draft.rooms.find((r) => r.id === roomId)!
  const here = Math.min(s.adults, room.capacity + room.maxExtra)
  // no dates searched yet: show a sample stay a month away, so the preview is never empty
  const checkIn = s.checkIn || addDays(todayIso(), 30), checkOut = s.checkIn && s.checkOut ? s.checkOut : addDays(checkIn, 2)
  const req: QuoteRequest = { checkIn, checkOut, rooms: [{ roomId, adults: Math.min(here, room.capacity), extra: Math.max(0, here - room.capacity), kids: s.kids }] }
  const now = new PricingService(st.published).quote(req), next = new PricingService(draft).quote(req)
  return (
    <aside className="dash-card quote-preview">
      <span className="eyebrow">Live preview</span>
      <h3>Sample guest quote</h3>
      <p className="muted-note">{fmtRange(checkIn, checkOut)} · {here} adult{here > 1 ? 's' : ''}{s.kids.length ? `, ${s.kids.length} kid${s.kids.length > 1 ? 's' : ''}` : ''} in this room (from the guest search)</p>
      <div><span>Guests see now</span><strong>{now.ok ? peso(now.total) : '—'}</strong></div>
      <div><span>After you publish</span><strong>{next.ok ? peso(next.total) : '—'}</strong></div>
      {next.ok && next.promoName && <div><span>{next.promoName}</span><strong>−{peso(next.discount)}</strong></div>}
      {next.ok && next.charges.filter((c) => c.mode === 'added').map((c) => <div key={c.id}><span>{c.name}</span><strong>+{peso(c.amount)}</strong></div>)}
      {!next.ok && <Notice tone="warning" title="No quote for these dates">{reasonText(next.reason, next.detail)}</Notice>}
      {now.ok && next.ok && now.total !== next.total && <Notice tone="info" title={`${next.total > now.total ? '+' : '−'}${peso(Math.abs(next.total - now.total))} for this stay`}>Check the numbers, then publish.</Notice>}
    </aside>
  )
}

function TestPrice({ draft, published, roomName, roomOptions }: { draft: Settings; published: Settings; roomName: (id: string) => string; roomOptions: (list: Settings['rooms']) => React.ReactNode }) {
  const s = search.get()
  const [checkIn, setIn] = useState(s.checkIn), [checkOut, setOut] = useState(s.checkOut)
  const [rows, setRows] = useState<{ roomId: string; adults: number; extra: number; kids: string }[]>([{ roomId: 'twin', adults: 2, extra: 1, kids: '8' }])
  const [promo, setPromo] = useState('')
  const sel: RoomSelection[] = rows.map((r) => ({ roomId: r.roomId, adults: r.adults, extra: r.extra, kids: r.kids.split(/[ ,]+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n)) }))
  const req: QuoteRequest = { checkIn, checkOut, rooms: sel, promoCode: promo || undefined }
  const d = new PricingService(draft).quote(req), p = new PricingService(published).quote(req)
  return (
    <div className="dash-grid pricing-grid">
      <Card title="Test a price" sub="Works exactly like the guest page. It uses your draft, so you can check before publishing.">
        <div className="edit-grid">
          <Field label="Check-in"><input type="date" value={checkIn} onChange={(e) => setIn(e.target.value)} /></Field>
          <Field label="Check-out"><input type="date" value={checkOut} onChange={(e) => setOut(e.target.value)} /></Field>
          <Field label="Promo code"><input value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} /></Field>
        </div>
        {rows.map((r, i) => (
          <div className="edit-grid test-row" key={i}>
            <Field label="Room"><select value={r.roomId} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, roomId: e.target.value } : x))}>{roomOptions(draft.rooms)}</select></Field>
            <Field label="Adults"><input type="number" min={1} value={r.adults} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, adults: Number(e.target.value) } : x))} /></Field>
            <Field label="Extra persons"><input type="number" min={0} value={r.extra} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, extra: Number(e.target.value) } : x))} /></Field>
            <Field label="Kid ages" hint="e.g. 4, 8"><input value={r.kids} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, kids: e.target.value } : x))} /></Field>
            <button className="icon-button" aria-label="Remove room" disabled={rows.length < 2} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={17} /></button>
          </div>
        ))}
        <Button variant="secondary" disabled={rows.length >= draft.rooms.length} onClick={() => setRows([...rows, { roomId: draft.rooms.find((x) => !rows.some((r) => r.roomId === x.id))!.id, adults: 1, extra: 0, kids: '' }])}><Plus size={16} /> Add another room</Button>
      </Card>
      <aside className="dash-card quote-preview">
        <span className="eyebrow">Result</span><h3>What the guest would see</h3>
        {!d.ok ? <Notice tone="warning" title="No price for this stay">{reasonText(d.reason, d.detail)}</Notice> : (
          <>
            {rows.map((r) => { const mine = d.lines.filter((l) => l.roomId === r.roomId); const nights = mine.filter((l) => l.kind === 'room'); return <div key={r.roomId}><span>{roomName(r.roomId)}<small className="sub">{nights.length} night{nights.length > 1 ? 's' : ''}{nights.some((l) => l.seasonName) ? `, ${[...new Set(nights.map((l) => l.seasonName).filter(Boolean))].join(', ')}` : ''}</small></span><strong>{peso(mine.reduce((a, l) => a + l.amount, 0))}</strong></div> })}
            {d.discount > 0 && <div><span>{d.promoName}</span><strong>−{peso(d.discount)}</strong></div>}
            {d.charges.map((c) => <div key={c.id}><span>{c.name}{c.mode === 'included' && <small className="sub">included in the price</small>}</span><strong>{c.mode === 'added' ? '+' : ''}{peso(c.amount)}</strong></div>)}
            <div className="total-line"><span>Total (draft)</span><strong>{peso(d.total)}</strong></div>
            {p.ok && <div><span>Live prices today</span><strong>{peso(p.total)}</strong></div>}
          </>
        )}
      </aside>
    </div>
  )
}
