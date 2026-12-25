import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { app, setHotel } from '../state'
import { useDraft } from '../lib/drafts'
import { Button, Notice, Switch, toast } from '../ui'
import { Card, Field } from './kit'
import { HIGHLIGHT_ICON } from '../lib/highlightIcons'
import { DEFAULT_EXPLORE, EXPLORE_LIMITS as L, withExploreDefaults, type Chip, type Explore } from '@atelevi/domain/explore'

/** Rows you can add, remove and move: used for the short lists on the page. */
function Rows<T>({ label, rows, onChange, max, blank, render, addLabel }: { label: string; rows: T[]; onChange: (r: T[]) => void; max: number; blank: T; render: (row: T, set: (patch: Partial<T>) => void, i: number) => React.ReactNode; addLabel: string }) {
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= rows.length) return; const n = [...rows]; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  return (
    <div className="hl-edit">
      {rows.map((r, i) => (
        <div className="xp-row" key={i}>
          {render(r, (patch) => onChange(rows.map((x, j) => (j === i ? { ...x, ...patch } : x))), i)}
          <span className="hl-row__tools">
            <button type="button" className="icon-btn" aria-label={`Move ${label} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></button>
            <button type="button" className="icon-btn" aria-label={`Move ${label} ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></button>
            <button type="button" className="icon-btn" aria-label={`Remove ${label} ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
          </span>
        </div>
      ))}
      <div><Button variant="secondary" disabled={rows.length >= max} onClick={() => onChange([...rows, blank])}>{addLabel}</Button></div>
    </div>
  )
}

const iconSelect = (value: Chip['icon'], onChange: (v: Chip['icon']) => void, label: string) => (
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Chip['icon'])}>{Object.entries(HIGHLIGHT_ICON).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
)

export function ExploreEditor({ section = 'explore' }: { section?: 'explore' | 'home' }) {
  const hotel = app.use().hotel, saved = hotel.explore
  const home = section === 'home'
  const [raw, setX] = useDraft<Explore>('content:explore', saved)
  const x = { ...withExploreDefaults(raw), pets: withExploreDefaults(saved).pets } // an unsaved edit from an older version can be missing newer parts; the pet policy is edited in Rooms → Pets, never here
  const dirty = JSON.stringify(x) !== JSON.stringify(saved)
  const emptyItem = (list: string[]) => list.some((s) => !s.trim())
  const emptyChip = (list: Chip[]) => list.some((c) => !c.text.trim())
  const bad = !x.heroTitle.trim() || !x.heroButton.trim() || [x.story.title, x.amenities.title, x.location.title, x.dining.title, x.activities.title, x.tips.title, x.rules.title].some((t) => !t.trim())
    || emptyItem(x.amenities.items) || emptyItem(x.activities.items) || emptyItem(x.tips.items) || emptyItem(x.rules.items) || emptyChip(x.location.chips) || emptyChip(x.dining.chips) || !x.faq.title.trim() || x.faq.items.some((f) => !f.q.trim() || !f.a.trim())
  const clean = (e: Explore): Explore => ({ ...e, heroEyebrow: e.heroEyebrow.trim(), heroTitle: e.heroTitle.trim(), heroText: e.heroText.trim(), heroButton: e.heroButton.trim(), faq: { ...e.faq, eyebrow: e.faq.eyebrow.trim(), title: e.faq.title.trim() } })
  const list = (key: 'amenities' | 'activities' | 'tips' | 'rules', label: string, add: string, placeholder: string) => (
    <Rows<string> label={label} rows={x[key].items} max={L.items} blank="" addLabel={add} onChange={(items) => setX({ ...x, [key]: { ...x[key], items } })}
      render={(row, _set, i) => <input aria-label={`${label} ${i + 1}`} placeholder={placeholder} maxLength={L.item} value={row} onChange={(e) => setX({ ...x, [key]: { ...x[key], items: x[key].items.map((v, j) => (j === i ? e.target.value : v)) } })} />} />
  )
  const chipRows = (key: 'location' | 'dining', label: string) => (
    <Rows<Chip> label={label} rows={x[key].chips} max={L.chips} blank={{ icon: 'clock', text: '' }} addLabel="Add a short line" onChange={(chips) => setX({ ...x, [key]: { ...x[key], chips } })}
      render={(row, set, i) => <>{iconSelect(row.icon, (icon) => set({ icon }), `Icon for ${label} ${i + 1}`)}<input aria-label={`${label} ${i + 1}`} placeholder="Like 7 min to the beach" maxLength={L.chip} value={row.text} onChange={(e) => set({ text: e.target.value })} /></>} />
  )
  const title = (key: 'story' | 'amenities' | 'location' | 'dining' | 'activities' | 'tips' | 'rules') => (
    <Field label="Heading"><input maxLength={L.title} value={x[key].title} onChange={(e) => setX({ ...x, [key]: { ...x[key], title: e.target.value } })} /></Field>
  )
  return (
    <Card title={home ? 'Home page: Good to know' : 'Explore the hotel: the words'} sub={home ? 'The questions and answers at the bottom of the home page. The first one opens by default.' : 'Everything written on the Explore the hotel page. Use the switches above to hide a whole section. Your changes show to guests when you press Save.'}
      action={home ? <Switch checked={hotel.blocks.faq !== false} onChange={(v) => setHotel({ blocks: { ...hotel.blocks, faq: v } }, `Home page Good to know ${v ? 'shown' : 'hidden'}`)} label={hotel.blocks.faq !== false ? 'Shown' : 'Hidden'} /> : undefined}>
      {!home && <>
      <div className="xp-group">
        <h4>Top of the page</h4>
        <Field label="Small line above the title" hint="Leave empty to hide it."><input maxLength={L.title} value={x.heroEyebrow} onChange={(e) => setX({ ...x, heroEyebrow: e.target.value })} /></Field>
        <Field label="Title"><input maxLength={120} value={x.heroTitle} onChange={(e) => setX({ ...x, heroTitle: e.target.value })} /></Field>
        <Field label="Line under the title" hint="Leave empty to hide it."><input maxLength={200} value={x.heroText} onChange={(e) => setX({ ...x, heroText: e.target.value })} /></Field>
        <Field label="Button text" hint="The button takes guests to the room search."><input maxLength={40} value={x.heroButton} onChange={(e) => setX({ ...x, heroButton: e.target.value })} /></Field>
      </div>
      <div className="xp-group"><h4>Our story</h4>{title('story')}<Field label="Text" hint="A new line stays a new line."><textarea rows={4} maxLength={L.text} value={x.story.text} onChange={(e) => setX({ ...x, story: { ...x.story, text: e.target.value } })} /></Field></div>
      <div className="xp-group"><h4>In every room</h4>{title('amenities')}{list('amenities', 'Room feature', 'Add a feature', 'Like Wi-Fi')}</div>
      <div className="xp-group"><h4>Where we are</h4>{title('location')}<p className="muted-note">The map and address are set in the Map and Hotel details cards above.</p>{chipRows('location', 'Distance')}</div>
      <div className="xp-group"><h4>Eat nearby</h4>{title('dining')}<Field label="Text"><textarea rows={3} maxLength={L.text} value={x.dining.text} onChange={(e) => setX({ ...x, dining: { ...x.dining, text: e.target.value } })} /></Field>{chipRows('dining', 'Place')}</div>
      <div className="xp-group"><h4>Things to do</h4>{title('activities')}{list('activities', 'Activity', 'Add an activity', 'Like Island hopping')}</div>
      <div className="xp-group"><h4>Good to know</h4>{title('tips')}{list('tips', 'Tip', 'Add a tip', 'Like Check-in from 2:00 PM')}</div>
      <div className="xp-group"><h4>House rules</h4>{title('rules')}{list('rules', 'Rule', 'Add a rule', 'Like Quiet hours from 10:00 PM')}</div>
      </>}
      {home && <div className="xp-group">
        <h4>Questions guests ask</h4>
        <Field label="Small line above the heading" hint="Leave empty to hide it."><input maxLength={L.title} value={x.faq.eyebrow} onChange={(e) => setX({ ...x, faq: { ...x.faq, eyebrow: e.target.value } })} /></Field>
        <Field label="Heading"><input maxLength={L.title} value={x.faq.title} onChange={(e) => setX({ ...x, faq: { ...x.faq, title: e.target.value } })} /></Field>
        <Rows<{ q: string; a: string }> label="Question" rows={x.faq.items} max={L.faq} blank={{ q: '', a: '' }} addLabel="Add a question" onChange={(items) => setX({ ...x, faq: { ...x.faq, items } })}
          render={(row, set, i) => <div className="faq-edit"><input aria-label={`Question ${i + 1}`} placeholder="Like Do I pay online?" maxLength={L.item} value={row.q} onChange={(e) => set({ q: e.target.value })} /><textarea aria-label={`Answer ${i + 1}`} rows={2} placeholder="The answer guests will read" maxLength={L.answer} value={row.a} onChange={(e) => set({ a: e.target.value })} /></div>} />
      </div>}
      {bad && <Notice tone="warning" title="Something is empty">Headings, the title and the button need text, and so does every row. Fill it in or remove the row.</Notice>}
      <div className="promo-row">
        <Button disabled={!dirty || bad} onClick={() => { setHotel({ explore: clean(x) }, 'Explore the hotel page'); toast('Saved. Guests see it now.') }}>Save the page</Button>
        {dirty && <Button variant="ghost" onClick={() => setX(saved)}>Undo</Button>}
        <Button variant="ghost" onClick={() => setX(home ? { ...x, faq: structuredClone(DEFAULT_EXPLORE.faq) } : { ...structuredClone(DEFAULT_EXPLORE), faq: x.faq })}>Use the standard text</Button>
      </div>
    </Card>
  )
}
