// Owners: add the hotels the agency sells, and keep each one's details, rate markup and supplier notes.
import { useEffect, useState } from 'react'
import { Building2, Plus } from 'lucide-react'
import { staffApi, ApiError, type Hotel, type HotelInput } from '../lib/staffApi'
import { DEFAULT_HOTEL } from '@atelevi/domain/hotels'
import { chosenHotel, rememberHotel, switchHotel } from '../lib/hotel'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'
import { keep, resizeImage, whyPhotoFailed } from './RoomsContent'

const BLANK: HotelInput = { name: '', area: '', address: '', description: '', stars: null, photo: '', mode: 'request', markupPct: 0, markupFixed: 0, contact: { person: '', phone: '', email: '' }, notes: '', active: true, sortOrder: 0 }
const toInput = ({ id: _id, ...h }: Hotel): HotelInput => h

function HotelForm({ start, id, onSaved, onCancel }: { start: HotelInput; id?: string; onSaved: () => void; onCancel?: () => void }) {
  const [d, setD] = useState(start), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const set = (p: Partial<HotelInput>) => setD((x) => ({ ...x, ...p }))
  const num = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(/,/g, '')))
  const pick = async (f?: File) => { if (!f) return; try { set({ photo: await keep(await resizeImage(f, 1200, false, 350_000)) }) } catch (e) { toast(whyPhotoFailed(e)) } }
  const save = async () => {
    setBusy(true); setErr('')
    try { id ? await staffApi.saveHotel(id, d) : await staffApi.addHotel(d); toast(id ? 'Hotel saved' : 'Hotel added'); onSaved() }
    catch (e) { setErr(e instanceof ApiError ? (e.message || 'Could not save.') : 'Could not save. Check your connection.') } finally { setBusy(false) }
  }
  return (
    <div className="cards-col">
      <div className="svc-grid">
        <Field label="Hotel name"><input value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="Sunset Palms Hotel" /></Field>
        <Field label="Area" hint="For example Station 1, Bulabog, Diniwid."><input value={d.area} maxLength={80} onChange={(e) => set({ area: e.target.value })} /></Field>
        <Field label="Stars"><select value={d.stars ?? ''} onChange={(e) => set({ stars: e.target.value ? Number(e.target.value) : null })}><option value="">Not rated</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}</select></Field>
        <Field label="Order in the list" hint="Smaller numbers come first."><input inputMode="numeric" value={d.sortOrder} onChange={(e) => set({ sortOrder: Math.max(0, Math.round(num(e.target.value)) || 0) })} /></Field>
      </div>
      <Field label="Address"><input value={d.address} maxLength={200} onChange={(e) => set({ address: e.target.value })} /></Field>
      <Field label="About the hotel" hint="Two or three lines guests read on the hotel card."><textarea rows={3} value={d.description} maxLength={2000} onChange={(e) => set({ description: e.target.value })} /></Field>
      <Field label="Main photo">
        {d.photo && <img className="hotel-thumb" src={d.photo} alt="" />}
        <input type="file" accept="image/*" onChange={(e) => void pick(e.target.files?.[0])} />
      </Field>
      <strong className="field-title">Availability</strong>
      <Field label="How rooms are shown" hint="Live: you keep its rooms up to date here, so guests see what is really free. On request: guests see the rooms as subject to confirmation, and your team checks with the hotel.">
        <select value={d.mode} onChange={(e) => set({ mode: e.target.value as Hotel['mode'] })}><option value="request">On request (we confirm with the hotel)</option><option value="live">Live (we track the rooms)</option></select>
      </Field>
      <strong className="field-title">Your selling price</strong>
      <div className="svc-grid">
        <Field label="Markup, percent" hint="Added to the hotel's net rate. Guests only see the total."><input inputMode="decimal" value={d.markupPct} onChange={(e) => set({ markupPct: Math.min(300, Math.max(0, num(e.target.value) || 0)) })} /></Field>
        <Field label="Markup, pesos per night" hint="Added after the percent."><input inputMode="numeric" value={d.markupFixed} onChange={(e) => set({ markupFixed: Math.min(100000, Math.max(0, Math.round(num(e.target.value)) || 0)) })} /></Field>
      </div>
      <strong className="field-title">Staff only: who to call at the hotel</strong>
      <div className="svc-grid">
        <Field label="Contact person"><input value={d.contact.person} maxLength={120} onChange={(e) => set({ contact: { ...d.contact, person: e.target.value } })} /></Field>
        <Field label="Phone or Messenger"><input value={d.contact.phone} maxLength={40} onChange={(e) => set({ contact: { ...d.contact, phone: e.target.value } })} /></Field>
        <Field label="Email"><input value={d.contact.email} maxLength={120} onChange={(e) => set({ contact: { ...d.contact, email: e.target.value } })} /></Field>
      </div>
      <Field label="Notes for your team" hint="Cancellation rules, the deadline to confirm, anything to remember. Guests never see this."><textarea rows={3} value={d.notes} maxLength={3000} onChange={(e) => set({ notes: e.target.value })} /></Field>
      <label className="check-row"><input type="checkbox" checked={d.active} disabled={id === DEFAULT_HOTEL} onChange={(e) => set({ active: e.target.checked })} /> Shown to guests</label>
      {err && <Notice tone="danger" title="Not saved">{err}</Notice>}
      <div className="np-actions"><Button disabled={busy || d.name.trim().length < 2} onClick={() => void save()}>{busy ? 'Saving…' : id ? 'Save hotel' : 'Add hotel'}</Button>{onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}</div>
    </div>
  )
}

export function HotelsAdmin() {
  const [list, setList] = useState<Hotel[] | null>(null), [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState(false), [bad, setBad] = useState(false)
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => { staffApi.multiHotel().then((m) => setOn(m.on)).catch(() => setOn(false)) }, [])
  const flip = async (v: boolean) => { try { setOn((await staffApi.setMultiHotel(v)).on); if (!v) rememberHotel(''); toast(v ? 'Several hotels is on.' : 'Several hotels is off. The site works as one hotel again.') } catch { toast('Could not change it. Try again.') } }
  const load = () => staffApi.hotels().then((r) => { setList(r.hotels); setBad(false) }).catch(() => setBad(true))
  useEffect(() => { void load() }, [])
  const mine = chosenHotel() || DEFAULT_HOTEL
  return (
    <div className="cards-col content-col">
      <Card title="Several hotels" sub="The master switch. Off: the site works exactly as it does today, with Atelevi Guest House only, and the hotels below are kept but hidden from guests and from the switcher. You can turn it on or off at any time without losing anything.">
        <label className="check-row"><input type="checkbox" disabled={on === null} checked={on === true} onChange={(e) => void flip(e.target.checked)} /> Sell rooms from several hotels</label>
      </Card>
      <Card title="Hotels" sub="Every hotel you sell rooms from. Pick the one you are working on with the switcher at the top of the page; its rooms, prices and inquiries stay apart from the others."
        action={<Button onClick={() => { setAdding(true); setOpen(null) }}><Plus size={16} /> Add a hotel</Button>}>
        {bad && <Notice tone="danger" title="Could not load the hotels">Check your connection and reload the page. If this keeps happening, run migration 0016_hotels.sql in Supabase.</Notice>}
        {!list && !bad && <p className="muted-note" aria-busy="true">Loading…</p>}
        {adding && <div className="hotel-new"><strong>New hotel</strong><p className="muted-note">It starts with no rooms and no prices. Switch to it, then add its rooms and rates from Rooms and Pricing.</p><HotelForm start={BLANK} onSaved={() => { setAdding(false); void load() }} onCancel={() => setAdding(false)} /></div>}
        {list?.map((h) => (
          <section key={h.id} className={`svc-block${open === h.id ? ' open' : ''}`}>
            <header className="svc-head" onClick={() => setOpen(open === h.id ? null : h.id)}>
              <strong><Building2 size={16} /> {h.name}</strong>
              <small>{[h.area, h.mode === 'live' ? 'Live' : 'On request', h.active ? 'Shown to guests' : 'Hidden', h.id === mine ? 'Working on this one' : ''].filter(Boolean).join(' · ')}</small>
            </header>
            {open === h.id && (
              <div className="svc-body">
                {h.id !== mine && <div><Button variant="secondary" onClick={() => switchHotel(h.id === DEFAULT_HOTEL ? '' : h.id)}>Work on this hotel</Button></div>}
                <HotelForm key={h.id + JSON.stringify(h)} id={h.id} start={toInput(h)} onSaved={() => void load()} />
              </div>
            )}
          </section>
        ))}
      </Card>
    </div>
  )
}
