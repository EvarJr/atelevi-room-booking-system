import { useRef, useState } from 'react'
import type { PhotoFocus } from '@atelevi/domain/types'
import { Button, Modal, Photo, coverFactor } from '../ui'
import { Field } from './kit'

/** Choose which part of a photo stays in view, and how close it is zoomed. */
/** The frame shapes a super admin can pick for a picture. */
export const PHOTO_SHAPES: Record<string, string> = { whole: 'Whole picture', '2 / 1': 'Banner', '16 / 9': 'Wide', '4 / 3': 'Standard', '1 / 1': 'Square', '3 / 4': 'Tall' }

export function PhotoPlacement({ src, name, value, onSave, onClose, previews = [['16 / 10', 'Room card'], ['1 / 1', 'Small thumbnail', 96]], shapes }: { src: string; name: string; value: PhotoFocus | null | undefined; onSave: (v: PhotoFocus | null, shape?: string) => void; onClose: () => void; previews?: [string, string, number?][]; shapes?: { value: string; names: Record<string, string> } }) {
  const [shape, setShape] = useState(shapes?.value || (value ? '16 / 9' : 'whole'))
  const [v, setV] = useState<PhotoFocus>({ x: value?.x ?? 50, y: value?.y ?? 50, z: value?.z ?? 1 })
  const fitWhole = () => {
    const im = document.querySelector<HTMLImageElement>('.placement__box img:not([aria-hidden])'), el = im?.parentElement
    if (im && el && im.naturalWidth && el.clientWidth && el.clientHeight) setZ(1 / coverFactor(im.naturalWidth, im.naturalHeight, el.clientWidth, el.clientHeight))
  }
  const setZ = (z: number) => setV((c) => ({ ...c, z: Math.min(3, Math.max(0.2, Math.round(z * 100) / 100)) }))
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const at = (e: React.PointerEvent) => { const b = stage.current!.getBoundingClientRect(); setV((p) => ({ ...p, x: Math.round(Math.min(100, Math.max(0, ((e.clientX - b.left) / b.width) * 100))), y: Math.round(Math.min(100, Math.max(0, ((e.clientY - b.top) / b.height) * 100))) })) }
  const fx = { x: v.x, y: v.y, z: v.z }
  const whole = shape === 'whole'
  // with a chosen shape every preview takes that shape; "whole picture" shows it uncropped
  const box = (ratio: string, w?: number) => <div className="placement__box" style={{ ...(whole ? {} : { aspectRatio: shapes && shape ? shape : ratio }), ...(w ? { width: w } : {}) }}>{whole ? <img src={src} alt="" style={{ height: 'auto', objectFit: 'contain' }} /> : <Photo src={src} focus={fx} alt="" />}</div>
  return (
    <Modal title={`Photo placement: ${name}`} onClose={onClose} wide>
      <p className="muted-note">Click or drag on the picture to choose the part that must stay in view. The previews show how it is cropped.</p>
      <div className="placement">
        <div ref={stage} className="placement__stage" onPointerDown={(e) => { drag.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); at(e) }} onPointerMove={(e) => { if (drag.current) at(e) }} onPointerUp={() => { drag.current = false }}>
          <img src={src} alt={`${name}, full photo`} draggable={false} />
          <i className="placement__dot" style={{ left: `${v.x}%`, top: `${v.y}%` }} />
        </div>
        <div className="placement__prev">
          {shapes && <Field label="Card shape" hint="How tall the picture's frame is on the cards. Whole picture shows it uncropped."><div className="placement__ratios" role="group" aria-label="Card shape">{Object.entries(shapes.names).map(([k, label]) => <button type="button" key={k} className={shape === k ? 'active' : ''} aria-pressed={shape === k} onClick={() => setShape(k)}>{label}</button>)}</div></Field>}
          {previews.map(([ratio, label, w]) => <figure key={label}>{box(ratio, w)}<figcaption>{label}</figcaption></figure>)}
          <Field label={`Horizontal: ${v.x}%`} hint="Left to right. Moves which part of the picture stays in view."><input type="range" min={0} max={100} step={1} value={v.x} onChange={(e) => setV({ ...v, x: Number(e.target.value) })} /></Field>
          <Field label={`Vertical: ${v.y}%`} hint="Top to bottom."><input type="range" min={0} max={100} step={1} value={v.y} onChange={(e) => setV({ ...v, y: Number(e.target.value) })} /></Field>
          <Field label={`Zoom: ${Math.round((v.z ?? 1) * 100)}%`} hint="100% fills the card, cropping the photo. Lower shows more of it. Fit whole photo shows all of it, with a soft blur of the photo behind if the shape differs. Above 100% moves in closer.">
            <div className="zoom-row">
              <button type="button" className="zoom-step" aria-label="Zoom out 10%" onClick={() => setZ((v.z ?? 1) - 0.1)}>−</button>
              <input type="range" aria-label="Zoom percent" min={20} max={300} step={5} value={Math.round((v.z ?? 1) * 100)} onChange={(e) => setZ(Number(e.target.value) / 100)} />
              <button type="button" className="zoom-step" aria-label="Zoom in 10%" onClick={() => setZ((v.z ?? 1) + 0.1)}>+</button>
              <label className="zoom-num"><input type="number" aria-label="Zoom percent number" min={20} max={300} step={5} value={Math.round((v.z ?? 1) * 100)} onChange={(e) => e.target.value && setZ(Number(e.target.value) / 100)} />%</label>
            </div>
            <div className="zoom-presets"><button type="button" onClick={fitWhole}>Fit whole photo</button><button type="button" onClick={() => setZ(1)}>Fill the frame</button></div>
          </Field>
        </div>
      </div>
      <div className="sel-actions">
        <Button onClick={() => { onSave(v.x === 50 && v.y === 50 && (v.z ?? 1) === 1 ? null : { x: v.x, y: v.y, ...((v.z ?? 1) !== 1 ? { z: v.z } : {}) }, shape); onClose() }}>Save placement</Button>
        <Button variant="ghost" onClick={() => setV({ x: 50, y: 50, z: 1 })}>Reset to centre</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  )
}
