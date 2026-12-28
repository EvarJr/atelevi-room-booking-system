// Owners: a room's 360 walk-through. Upload a 360 photo for each spot, name it, and place the arrows that lead from one spot to the next.
import { lazy, Suspense, useState } from 'react'
import { ArrowDown, ArrowUp, MapPin, Orbit, Trash2, X } from 'lucide-react'
import { TOUR_MAX_LINKS, TOUR_MAX_SPOTS, type TourSpot } from '@atelevi/domain/types'
import { Button, toast } from '../ui'
import { keep, resizeImage, whyPhotoFailed } from './RoomsContent'

const PanoViewer = lazy(() => import('../tour/PanoViewer').then((m) => ({ default: m.PanoViewer })))
const newId = () => Math.random().toString(36).slice(2, 10)
const move = <T,>(a: T[], i: number, d: number): T[] => { const j = i + d; if (j < 0 || j >= a.length) return a; const c = [...a]; [c[i], c[j]] = [c[j], c[i]]; return c }
/** A real 360 photo is twice as wide as it is tall. */
const looksFlat360 = (url: string) => new Promise<boolean>((ok) => { const i = new Image(); i.onload = () => ok(Math.abs(i.naturalWidth / i.naturalHeight - 2) < 0.12); i.onerror = () => ok(true); i.src = url })

export function TourEditor({ spots, onChange }: { spots: TourSpot[]; onChange: (s: TourSpot[]) => void }) {
  const [busy, setBusy] = useState(''), [open, setOpen] = useState<string | null>(null), [msg, setMsg] = useState('')
  const add = async (files: FileList | null) => {
    if (!files?.length) return
    setMsg(''); const made: TourSpot[] = [], bad: string[] = []
    for (const [i, f] of [...files].entries()) {
      if (spots.length + made.length >= TOUR_MAX_SPOTS) { bad.push(`only ${TOUR_MAX_SPOTS} spots fit in one room`); break }
      setBusy(`${i + 1} of ${files.length}`)
      try {
        const data = await resizeImage(f, 4096, false, 870_000)   // 4096 wide where it fits, smaller only when it must, so it stays inside the database limit
        if (!(await looksFlat360(data))) { bad.push(`${f.name}: this is not a flat 360 photo (it should be twice as wide as it is tall). In the Insta360 app or Studio, export it as a 360 photo, not a reframed one`); continue }
        made.push({ id: newId(), name: `Spot ${spots.length + made.length + 1}`, photo: await keep(data), links: [] })
      } catch (e) { bad.push(`${f.name}: ${whyPhotoFailed(e)}`) }
    }
    setBusy('')
    if (made.length) { onChange([...spots, ...made]); toast(made.length === 1 ? '360 spot added' : `${made.length} 360 spots added`) }
    if (bad.length) setMsg(`Could not add: ${bad.join(' · ')}`)
  }
  const set = (id: string, p: Partial<TourSpot>) => onChange(spots.map((s) => (s.id === id ? { ...s, ...p } : s)))
  const drop = (id: string) => onChange(spots.filter((s) => s.id !== id).map((s) => ({ ...s, links: s.links.filter((l) => l.to !== id) })))
  return (
    <div className="input-label" role="group" aria-label="360° walk-through">360° walk-through<small className="field-hint">Guests see a Walk through the room button. Shoot each spot with the Insta360, export it as a 360 photo (JPG), and upload it here. The first spot is where guests start.</small>
      <div className="tour-ed">
        {spots.map((s, i) => (
          <div className="tour-ed__row" key={s.id}>
            <img src={s.photo} alt="" />
            <div className="tour-ed__main">
              <input value={s.name} maxLength={40} aria-label={`Name of spot ${i + 1}`} onChange={(e) => set(s.id, { name: e.target.value })} placeholder="Bed area" />
              <small>{s.links.length ? `${s.links.length} arrow${s.links.length > 1 ? 's' : ''}` : 'No arrows yet'}</small>
            </div>
            <span className="tour-ed__act">
              <button type="button" className="icon-btn" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => onChange(move(spots, i, -1))}><ArrowUp size={16} /></button>
              <button type="button" className="icon-btn" aria-label={`Move ${s.name} down`} disabled={i === spots.length - 1} onClick={() => onChange(move(spots, i, 1))}><ArrowDown size={16} /></button>
              <button type="button" className="icon-btn" aria-label={`Preview and place arrows on ${s.name}`} onClick={() => setOpen(s.id)}><MapPin size={16} /></button>
              <button type="button" className="icon-btn" aria-label={`Remove ${s.name}`} onClick={() => drop(s.id)}><Trash2 size={16} /></button>
            </span>
          </div>
        ))}
        <label className={`button button--secondary tour-ed__add${busy || spots.length >= TOUR_MAX_SPOTS ? ' is-disabled' : ''}`}>
          <Orbit size={16} /> {busy ? `Adding ${busy}…` : 'Add 360 spot'}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={!!busy || spots.length >= TOUR_MAX_SPOTS} onChange={(e) => { void add(e.target.files); e.target.value = '' }} />
        </label>
        {msg && <p className="field-error" role="alert">{msg}</p>}
        <small className="muted-note">Tip: the Insta360 X5 saves very large photos. On a laptop, Insta360 Studio exports them best. Large photos are shrunk to fit automatically. Press the pin on a spot to preview it and place arrows.</small>
      </div>
      {open && <ArrowEditor spots={spots} start={open} onChange={onChange} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** Look around a spot as a guest would, and click where an arrow should go. */
function ArrowEditor({ spots, start, onChange, onClose }: { spots: TourSpot[]; start: string; onChange: (s: TourSpot[]) => void; onClose: () => void }) {
  const [scene, setScene] = useState(start), cur = spots.find((s) => s.id === scene) ?? spots[0]
  const others = spots.filter((s) => s.id !== cur.id), [target, setTarget] = useState('')
  const to = others.some((s) => s.id === target) ? target : others[0]?.id ?? ''
  const place = (spotId: string, pitch: number, yaw: number) => {
    const s = spots.find((x) => x.id === spotId); if (!s || !to) return
    if (s.links.length >= TOUR_MAX_LINKS) { toast(`Up to ${TOUR_MAX_LINKS} arrows in one spot`); return }
    onChange(spots.map((x) => (x.id === spotId ? { ...x, links: [...x.links.filter((l) => l.to !== to), { to, yaw: Math.round(yaw * 10) / 10, pitch: Math.round(pitch * 10) / 10 }] } : x)))
  }
  return (
    <div className="tour-ed__modal" role="dialog" aria-modal="true" aria-label="Place arrows">
      <header><strong>{cur.name}</strong><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
      <div className="tour-ed__stage"><Suspense fallback={<p className="pano__note">Loading…</p>}><PanoViewer spots={spots} scene={scene} onScene={setScene} onPick={place} /></Suspense></div>
      <footer>
        {others.length === 0 ? <p>Add a second spot to link them with arrows.</p> : (
          <>
            <label>The arrow leads to <select value={to} onChange={(e) => setTarget(e.target.value)}>{others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <p>Then click in the picture where the arrow should stand, for example on the bathroom door. Clicking again for the same place moves it.</p>
            <ul>{cur.links.map((l) => <li key={l.to}>{spots.find((s) => s.id === l.to)?.name}<button type="button" className="icon-btn" aria-label="Remove this arrow" onClick={() => onChange(spots.map((x) => (x.id === cur.id ? { ...x, links: x.links.filter((k) => k.to !== l.to) } : x)))}><X size={14} /></button></li>)}</ul>
          </>
        )}
        <Button onClick={onClose}>Done</Button>
      </footer>
    </div>
  )
}
