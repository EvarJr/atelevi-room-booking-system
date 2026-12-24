import { useEffect, useState } from 'react'
import { ApiError, staffApi } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card, Field } from './kit'

const PAGES: [string, string][] = [['/', 'Home page'], ['/rooms', 'Rooms'], ['/packages', 'Packages'], ['/transfers', 'Transfers'], ['/activities', 'Activities'], ['/explore', 'Explore']]
type Page = { title: string; description: string }
type Loaded = { auto: Record<string, Page>; limits: { title: number; description: number }; host: string }

/** How each guest page reads in Google: the blue title and the grey text under it. Blank keeps the automatic one. Super admins only. */
export function SearchListingCard() {
  const [info, setInfo] = useState<Loaded | null>(null), [mine, setMine] = useState<Record<string, Page>>({}), [open, setOpen] = useState('/'), [error, setError] = useState(''), [busy, setBusy] = useState(false), [saved, setSaved] = useState('')
  useEffect(() => {
    staffApi.searchListing().then((r) => {
      setInfo({ auto: r.auto, limits: r.limits, host: r.host })
      const m: Record<string, Page> = {}; for (const [p] of PAGES) m[p] = { title: r.listing[p]?.title ?? '', description: r.listing[p]?.description ?? '' }
      setMine(m); setSaved(JSON.stringify(m))
    }).catch(() => setError('Could not load this. Try again in a moment.'))
  }, [])
  if (!info) return <Card title="Google search">{error ? <Notice tone="danger" title={error} /> : <p className="muted-note">Loading…</p>}</Card>
  const set = (p: string, k: keyof Page, v: string) => setMine({ ...mine, [p]: { ...mine[p], [k]: v } })
  const dirty = JSON.stringify(mine) !== saved
  const save = async () => {
    setBusy(true); setError('')
    try { await staffApi.saveSearchListing(mine); setSaved(JSON.stringify(mine)); toast('Saved. Google shows the change after it visits the page again.') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save. Try again.') }
    setBusy(false)
  }
  const cur = mine[open] ?? { title: '', description: '' }, auto = info.auto[open]
  const title = cur.title.trim() || auto.title, description = cur.description.trim() || auto.description
  return (
    <Card title="Google search" sub="The title and the text under it when someone finds the website on Google. Leave a box empty to keep the automatic one, which follows your hotel name, rooms and services.">
      {error && <Notice tone="danger" title={error} />}
      <div className="listing-tabs" role="tablist" aria-label="Page">
        {PAGES.map(([p, label]) => <button key={p} type="button" role="tab" aria-selected={open === p} className={`listing-tab${open === p ? ' on' : ''}`} onClick={() => setOpen(p)}>{label}{(mine[p]?.title.trim() || mine[p]?.description.trim()) ? ' ✎' : ''}</button>)}
      </div>
      <div className="listing-preview" aria-label="How it looks in Google">
        <span className="listing-preview__host">{info.host}{open === '/' ? '' : open}</span>
        <span className="listing-preview__title">{title.length > 60 ? title.slice(0, 59).trimEnd() + '…' : title}</span>
        <span className="listing-preview__text">{description.length > 160 ? description.slice(0, 159).trimEnd() + '…' : description}</span>
      </div>
      <Field label="Title" hint={`Under 60 letters shows fully. ${cur.title.length}/${info.limits.title}`}>
        <input value={cur.title} maxLength={info.limits.title} placeholder={auto.title} onChange={(e) => set(open, 'title', e.target.value)} />
      </Field>
      <Field label="Description" hint={`Around 150 letters shows fully. ${cur.description.length}/${info.limits.description}`}>
        <textarea rows={3} value={cur.description} maxLength={info.limits.description} placeholder={auto.description} onChange={(e) => set(open, 'description', e.target.value)} />
      </Field>
      <div className="promo-row">
        <Button onClick={() => void save()} disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save'}</Button>
        {(cur.title || cur.description) && <Button variant="ghost" onClick={() => setMine({ ...mine, [open]: { title: '', description: '' } })}>Use the automatic text</Button>}
      </div>
      <p className="muted-note">Google decides what it finally shows and may rewrite the text. A change can take days to appear. To ask Google to look again sooner, use "Request indexing" in Search Console.</p>
    </Card>
  )
}
