import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { REVIEW_LIMITS as L, type Review } from '@atelevi/domain/reviews'
import { ApiError, staffApi } from '../lib/staffApi'
import { dropDraft, useDraft } from '../lib/drafts'
import { app } from '../state'
import { Button, Notice, Switch, toast } from '../ui'
import { Card, Field } from './kit'

/** Reviews on the guest site. Facebook gives no free way to pull a page's reviews, so a super admin copies the good ones here. */
export function ReviewsAdmin() {
  const [saved, setSaved] = useState<Review[] | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => { staffApi.reviews().then((r) => setSaved(r.reviews)).catch(() => setFailed(true)) }, [])
  if (failed) return <Notice tone="danger" title="We could not load the reviews">Check your connection and open this tab again.</Notice>
  if (!saved) return <p className="muted-note">Loading…</p>
  return <Editor saved={saved} onSaved={setSaved} />
}

const newId = (taken: string[]) => { let n = taken.length + 1; while (taken.includes(`review-${n}`)) n++; return `review-${n}` }

function Editor({ saved, onSaved }: { saved: Review[]; onSaved: (r: Review[]) => void }) {
  const [x, setX] = useDraft<Review[]>('content:reviews', saved), [busy, setBusy] = useState(false)
  const page = app.use().hotel.messengerPage
  const dirty = JSON.stringify(x) !== JSON.stringify(saved)
  const bad = x.some((r) => !r.text.trim())
  const set = (id: string, patch: Partial<Review>) => setX(x.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const save = async () => {
    setBusy(true)
    const out = x.map((r) => ({ ...r, text: r.text.trim(), label: r.label.trim() }))
    try { await staffApi.saveReviews(out); onSaved(out); setX(out); dropDraft('content:reviews'); toast('Saved. Guests see visible reviews now.') }
    catch (e) { toast(e instanceof ApiError && e.status !== 0 ? `We could not save: ${e.text}` : 'We could not save. Check your connection and try again.') }
    setBusy(false)
  }
  return (
    <>
      <Card title="Guest reviews" sub="Copy your best Facebook reviews here. They show on the home page with a link to all of them on your page.">
        <Notice tone="info" title="Guest names are never shown">Write only what the guest said. Leave out their name. The label can say who they are in general, for example “Family of four” or “Stayed 5 nights”.</Notice>
        {page && <p className="muted-note">Your reviews on Facebook: <a href={`https://www.facebook.com/${encodeURIComponent(page)}/reviews`} target="_blank" rel="noreferrer">open them</a>, copy a review, paste it below.</p>}
        {x.length === 0 && <p className="muted-note">No reviews yet. Add one to show it on the home page.</p>}
        {x.map((r) => (
          <div className="rev-block" key={r.id}>
            <Field label="What the guest wrote"><textarea rows={3} value={r.text} maxLength={L.text} onChange={(e) => set(r.id, { text: e.target.value })} placeholder="Clean room, friendly staff and the airport pickup was on time." /></Field>
            <div className="svc-grid">
              <Field label="Label (optional)"><input value={r.label} maxLength={L.label} onChange={(e) => set(r.id, { label: e.target.value })} placeholder="Couple, stayed 4 nights" /></Field>
              <Field label="Month (optional)"><input type="month" value={r.month} onChange={(e) => set(r.id, { month: e.target.value })} /></Field>
            </div>
            <div className="svc-grid">
              <Switch checked={r.visible} onChange={(on) => set(r.id, { visible: on })} label="Show to guests" />
              <Button variant="ghost" onClick={() => setX(x.filter((y) => y.id !== r.id))}><Trash2 size={16} /> Remove</Button>
            </div>
          </div>
        ))}
        <Button variant="ghost" disabled={x.length >= L.reviews} onClick={() => setX([{ id: newId(x.map((r) => r.id)), text: '', label: '', month: '', visible: true }, ...x])}><Plus size={16} /> Add a review</Button>
      </Card>
      {bad && <Notice tone="warning" title="Fix this before saving">Every review needs its words. Remove the empty one or write in it.</Notice>}
      <div className="save-bar">
        <Button disabled={!dirty || bad || busy} onClick={save}>{busy ? 'Saving…' : 'Save reviews'}</Button>
        {dirty && <Button variant="ghost" onClick={() => setX(saved)}>Undo</Button>}
        {dirty && <small>You have changes that are not saved yet.</small>}
      </div>
    </>
  )
}
