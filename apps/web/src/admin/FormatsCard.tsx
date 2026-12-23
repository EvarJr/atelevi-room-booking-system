import { useEffect, useRef, useState } from 'react'
import { Bold, Italic, RotateCcw } from 'lucide-react'
import { bold, DEFAULT_FORMATS, FORMAT_LIMIT, FORMAT_TOKENS, fillTemplate, italic, type FormatKey, type Formats } from '@atelevi/domain/formats'
import { ApiError, staffApi } from '../lib/staffApi'
import { formats as store } from '../state'
import { Button, Notice, toast } from '../ui'
import { Card } from './kit'

const SECTIONS: { key: FormatKey; title: string; sub: string }[] = [
  { key: 'quotation', title: 'Quotation: rooms', sub: 'What staff copy and send to confirm a room booking. The room lines are worked out from the prices; you set the layout around them.' },
  { key: 'packageQuotation', title: 'Quotation: tour package', sub: 'Used when the booking is a tour package: the package, the price per person, the total, the down payment and what is included.' },
  { key: 'requestQuotation', title: 'Quotation: transfers and activities (no room)', sub: 'Used when a guest asks only for transfers or activities, without a room.' },
  { key: 'bookingForm', title: 'Room booking form', sub: 'The form for the lead guest, filled in from what the guest typed. Also added to the quotation when staff tick it.' },
  { key: 'transferBoth', title: 'Transfer form: round trip', sub: 'Sent when a guest adds a round trip. It is also put in the inquiry message the guest sends.' },
  { key: 'transferArrival', title: 'Transfer form: arrival only', sub: 'For a one way pickup to the hotel.' },
  { key: 'transferDeparture', title: 'Transfer form: departure only', sub: 'For a one way drop-off from the hotel.' },
  { key: 'activityDetails', title: 'Activity details (under a transfer form)', sub: 'Added at the end of the transfer form when the guest also booked activities.' },
  { key: 'activityDay', title: 'Activity details: one day', sub: 'The line used for each day that has an activity.' },
  { key: 'activityForm', title: 'Activity form', sub: 'For an activity booked without a transfer.' },
]
const SAMPLE: Record<string, string> = {
  hotel: 'Atelevi Guest House', lead_guest: 'Maria Santos', phone: '0917 123 4567', email: 'maria@example.com', airport: 'Caticlan Airport', flight: 'Z2 100', date_time: 'Jan 13, 2027 9:00 AM',
  adults: '2', foreign_ids: '1', kids_4_5: '1', kids_below_3: '0', return_airport: 'Caticlan Airport', return_flight: 'Z2 101', return_date_time: 'Jan 15, 2027 6:45 PM',
  activity_details: 'ACTIVITY DETAILS:\n\nDay2(Activity/date): Island hopping 8:00 AM, Jan 14, 2027', days: 'Day2(Activity/date): Island hopping 8:00 AM, Jan 14, 2027', day: '2', activity: 'Island hopping 8:00 AM', date: 'Jan 14, 2027', persons: '3',
  rooms: '2,800 x 2 nights for 2 pax', extras: 'Transfer: Round trip 800 x 2 adults', total: '7,400', down_payment: '3,700', dp_percent: '50', booking_form: 'ROOM BOOKING FORM\n\nLEAD GUEST NAME: Maria Santos',
  package_name: 'BORACAY TRANSIENT ROOM PACKAGE', stay: '4D3N - February 23-26, 2027', room_list: '', prices: '3,816 x 6 pax adult\nFree x 1 pax Infant\n3,000 x 1 pax 9yo', inclusions: 'Caticlan airport/port Round trip transfer\nfree Island Hopping Joiner',
  pax: '3', arrival_date: 'Jan 13, 2027', return_date: 'Jan 15, 2027',
}
const preview = (k: FormatKey, text: string) => fillTemplate(text, k === 'bookingForm' ? { ...SAMPLE, rooms: '1' } : k === 'packageQuotation' ? { ...SAMPLE, total: '25,896', down_payment: '12,948' } : SAMPLE)

/** The wording of the quotation and the forms. Super admins only. A {{token}} is replaced with the guest's answer; Bold and Italic style the selected letters so they show in Messenger. */
export function FormatsCard() {
  const [saved, setSaved] = useState<Formats | null>(null), [draft, setDraft] = useState<Formats | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { staffApi.formats().then((f) => { setSaved(f); setDraft(f) }).catch(() => setError('Could not load these. Try again in a moment.')) }, [])
  const dirty = !!saved && !!draft && (Object.keys(DEFAULT_FORMATS) as FormatKey[]).some((k) => saved[k] !== draft[k])
  const save = async () => {
    if (!draft) return
    setBusy(true); setError('')
    try { const r = await staffApi.saveFormats(draft); setSaved(r.formats); setDraft(r.formats); store.set(r.formats); toast('Saved. Guests and staff use it now.') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save. Try again.') } finally { setBusy(false) }
  }
  if (!draft) return <Card title="Quotation and form formats">{error ? <Notice tone="danger" title={error} /> : <p className="muted-note">Loading…</p>}</Card>
  return (
    <>
      <Card title="Quotation and form formats" sub="Super admins only. Change the wording and layout of what staff send. What the guest typed fills the {{tokens}}."
        action={<Button disabled={!dirty || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save formats'}</Button>}>
        {error && <Notice tone="danger" title={error} />}
        <p className="muted-note">Where a guest left something out, its line stays blank for them to fill in. The transfer forms (with the activity details) are also added to the message a guest sends from the review page.</p>
      </Card>
      {SECTIONS.map((s) => <FormatEditor key={s.key} section={s} value={draft[s.key]} onChange={(v) => setDraft({ ...draft, [s.key]: v })} />)}
      <div className="sticky-save"><Button disabled={!dirty || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save formats'}</Button></div>
    </>
  )
}

function FormatEditor({ section, value, onChange }: { section: (typeof SECTIONS)[number]; value: string; onChange: (v: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null), k = section.key, tokens = FORMAT_TOKENS[k]
  const edit = (fn: (selected: string) => string) => {
    const el = box.current; if (!el) return
    const a = el.selectionStart, b = el.selectionEnd, next = value.slice(0, a) + fn(value.slice(a, b)) + value.slice(b)
    onChange(next); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a, a + (next.length - value.length) + (b - a)) })
  }
  const unknown = [...value.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]).filter((x) => !tokens.some((t) => t.token === x))
  const changed = value !== DEFAULT_FORMATS[k]
  return (
    <Card title={section.title} sub={section.sub} action={changed ? <Button variant="ghost" onClick={() => onChange(DEFAULT_FORMATS[k])}><RotateCcw size={15} /> Use the standard wording</Button> : undefined}>
      <div className="fmt-grid">
        <div className="fmt-edit">
          <div className="fmt-tools" role="toolbar" aria-label="Style the selected text">
            <Button variant="secondary" onClick={() => edit((x) => bold(x))}><Bold size={15} /> Bold</Button>
            <Button variant="secondary" onClick={() => edit((x) => italic(x))}><Italic size={15} /> Italic</Button>
            <span className="muted-note">Select some letters first. Bold and italic show in Messenger and WhatsApp.</span>
          </div>
          <textarea ref={box} className="fmt-text" aria-label={section.title} value={value} maxLength={FORMAT_LIMIT} rows={Math.min(26, value.split('\n').length + 2)} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
          <div className="fmt-tokens"><span className="muted-note">Tap to add what the guest entered:</span>
            {tokens.map((t) => <button type="button" key={t.token} className="chip" title={t.means} onClick={() => edit(() => `{{${t.token}}}`)}>{`{{${t.token}}}`}</button>)}
          </div>
          {unknown.length > 0 && <Notice tone="warning" title="This token is not known here">{unknown.map((x) => `{{${x}}}`).join(', ')} cannot be saved. Use the ones listed above.</Notice>}
        </div>
        <div className="fmt-prev"><span className="eyebrow">Example</span><pre className="msg-preview">{preview(k, value)}</pre></div>
      </div>
    </Card>
  )
}
