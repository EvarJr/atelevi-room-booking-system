import { PawPrint, Plus, Trash2 } from 'lucide-react'
import { app, setHotel, updateRoom } from '../state'
import { useDraft, dropDraft } from '../lib/drafts'
import { Button, toast } from '../ui'
import { Card, Field } from './kit'
import { EXPLORE_LIMITS as L, withExploreDefaults } from '@atelevi/domain/explore'

type Draft = { title: string; items: string[]; rooms: string[] }

/** The pet policy guests read on a room, and which rooms it applies to. One place, one Save. */
export function PetsCard() {
  const st = app.use()
  const saved = withExploreDefaults(st.hotel.explore).pets
  const allowed = st.rooms.filter((r) => r.pets).map((r) => r.id)
  const [d, setD] = useDraft<Draft>('content:pets', { title: saved.title, items: saved.items, rooms: allowed })
  const dirty = JSON.stringify(d) !== JSON.stringify({ title: saved.title, items: saved.items, rooms: allowed })
  const blank = d.items.some((x) => !x.trim()) || !d.title.trim()
  const on = (id: string) => d.rooms.includes(id)
  const toggle = (id: string) => setD({ ...d, rooms: on(id) ? d.rooms.filter((x) => x !== id) : [...d.rooms, id] })
  const save = () => {
    setHotel({ explore: { ...withExploreDefaults(st.hotel.explore), pets: { title: d.title.trim(), items: d.items.map((x) => x.trim()) } } }, 'Pet policy')
    for (const r of st.rooms) if (!!r.pets !== on(r.id)) updateRoom(r.id, { pets: on(r.id) || undefined }, on(r.id) ? 'Pets welcome' : 'Pets not allowed')
    dropDraft('content:pets'); toast('Saved. Guests see the policy on the rooms you ticked.')
  }
  return (
    <Card title="Pets" sub="Guests see this policy, and a Pets welcome tag, only on the rooms you tick. Leave every room unticked if no room takes pets.">
      <div className="cards-col">
        <Field label="Title" hint="The heading guests see above the policy."><input value={d.title} maxLength={L.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
        <div>
          <strong className="field-title">What guests must do</strong>
          <p className="muted-note">One short line each. Guests with pets read these before they ask for the room.</p>
          <div className="hl-edit">
            {d.items.map((x, i) => (
              <div className="xp-row" key={i}>
                <input aria-label={`Pet rule ${i + 1}`} value={x} maxLength={L.item} onChange={(e) => setD({ ...d, items: d.items.map((y, j) => (j === i ? e.target.value : y)) })} />
                <button type="button" className="icon-btn" aria-label={`Remove pet rule ${i + 1}`} onClick={() => setD({ ...d, items: d.items.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>
              </div>
            ))}
            <div><Button variant="secondary" disabled={d.items.length >= L.items} onClick={() => setD({ ...d, items: [...d.items, ''] })}><Plus size={16} /> Add a line</Button></div>
          </div>
        </div>
        <div>
          <strong className="field-title"><PawPrint size={16} /> Which rooms take pets</strong>
          <p className="muted-note">{d.rooms.length} of {st.rooms.length} rooms ticked. <button type="button" className="link-button" onClick={() => setD({ ...d, rooms: st.rooms.map((r) => r.id) })}>Tick all</button> · <button type="button" className="link-button" onClick={() => setD({ ...d, rooms: [] })}>Untick all</button></p>
          <div className="room-pick" data-testid="pet-rooms">
            {st.rooms.map((r) => {
              const facts = [r.floor && `Floor ${r.floor}`, r.floorNote, r.bed].filter(Boolean).join(' · ')
              return (
                <label key={r.id} className={`room-pick__item${on(r.id) ? ' is-on' : ''}`}>
                  <input type="checkbox" checked={on(r.id)} onChange={() => toggle(r.id)} />
                  <span className="room-pick__text"><strong>{r.name}{r.visible ? '' : ' (hidden)'}</strong><small>{facts || 'No floor or bed details yet'}</small><small className="room-pick__id">{r.id}</small></span>
                </label>
              )
            })}
          </div>
        </div>
        <div><Button disabled={!dirty || blank} onClick={save}>Save pet policy</Button></div>
      </div>
    </Card>
  )
}
