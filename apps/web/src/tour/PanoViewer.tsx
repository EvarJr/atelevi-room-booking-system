// The 360 viewer. Pannellum (small, free) is only downloaded when someone opens a tour, so room pages stay fast.
import { useEffect, useRef, useState } from 'react'
import type { TourSpot } from '@atelevi/domain/types'
import { t } from '../i18n'

interface PView { destroy(): void; loadScene(id: string, pitch?: number, yaw?: number): void; getScene(): string; mouseEventToCoords(e: MouseEvent): [number, number]; on(ev: string, fn: (...a: unknown[]) => void): void; getYaw(): number; getPitch(): number }
type Pannellum = { viewer(el: HTMLElement, cfg: unknown): PView }
let loading: Promise<Pannellum> | null = null
const load = (): Promise<Pannellum> => (loading ??= Promise.all([import('pannellum/build/pannellum.js'), import('pannellum/build/pannellum.css')]).then(() => (window as unknown as { pannellum: Pannellum }).pannellum))

export interface PanoProps {
  spots: TourSpot[]
  /** The spot to show. Change it to walk there. */
  scene: string
  onScene: (id: string) => void
  /** Staff only: called with where in the picture a click landed, to place an arrow. */
  onPick?: (spotId: string, pitch: number, yaw: number) => void
  /** Staff only: a spot's arrows shown as pins with their target's name, and which to highlight. */
  label?: string
}

export function PanoViewer({ spots, scene, onScene, onPick }: PanoProps) {
  const box = useRef<HTMLDivElement>(null), view = useRef<PView | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const cb = useRef({ onScene, onPick }); cb.current = { onScene, onPick }
  const key = JSON.stringify(spots.map((s) => [s.id, s.photo, s.name, s.links]))
  useEffect(() => {
    let dead = false
    setState('loading')
    void load().then((p) => {
      if (dead || !box.current) return
      view.current?.destroy()
      const scenes = Object.fromEntries(spots.map((s) => [s.id, {
        type: 'equirectangular', panorama: s.photo, title: s.name, autoLoad: true,
        hotSpots: s.links.map((l) => { const to = spots.find((x) => x.id === l.to); return { type: 'scene', sceneId: l.to, pitch: l.pitch, yaw: l.yaw, text: to?.name ?? '', cssClass: 'tour-arrow' } }),
      }]))
      const v = p.viewer(box.current, { default: { firstScene: spots.some((s) => s.id === scene) ? scene : spots[0].id, sceneFadeDuration: 700, autoLoad: true, showControls: true, compass: false, hfov: 100, minHfov: 50, maxHfov: 120, mouseZoom: true, keyboardZoom: true }, scenes })
      v.on('scenechange', (id) => cb.current.onScene(String(id)))
      v.on('load', () => !dead && setState('ready'))
      v.on('error', () => !dead && setState('failed'))
      // a click (not the end of a drag, and not on an arrow) tells the editor where in the picture it landed
      let down: [number, number] | null = null
      box.current.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY] })
      box.current.addEventListener('click', (e) => {
        const f = cb.current.onPick; if (!f || !view.current || (e.target as HTMLElement).closest('.pnlm-hotspot, .pnlm-controls-container')) return
        if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return
        const [pitch, yaw] = view.current.mouseEventToCoords(e); f(view.current.getScene(), pitch, yaw)
      })
      view.current = v
    }).catch(() => !dead && setState('failed'))
    return () => { dead = true; view.current?.destroy(); view.current = null }
    // the viewer is rebuilt only when the tour itself changes, never when the guest just walks to another spot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { const v = view.current; if (v && scene && v.getScene() !== scene) { try { v.loadScene(scene) } catch { /* the scene is not there yet */ } } }, [scene])
  return (
    <div className="pano">
      <div ref={box} className="pano__box" />
      {state === 'loading' && <p className="pano__note" role="status">{t('Loading the 360 view…')}</p>}
      {state === 'failed' && <p className="pano__note pano__note--bad" role="alert">{t('The 360 view could not open on this device. Try another browser, or check your connection.')}</p>}
    </div>
  )
}
