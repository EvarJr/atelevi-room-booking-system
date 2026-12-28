// The room's 360 walk-through: a button on the room page, and a full-screen viewer with the spots to walk between.
import { lazy, Suspense, useEffect, useState } from 'react'
import { Orbit, X } from 'lucide-react'
import type { RoomInfo } from '@atelevi/domain/types'
import { t } from '../i18n'

const PanoViewer = lazy(() => import('../tour/PanoViewer').then((m) => ({ default: m.PanoViewer })))

export function RoomTour({ info }: { info: RoomInfo }) {
  const [open, setOpen] = useState(false), spots = info.tour ?? [], [scene, setScene] = useState(spots[0]?.id ?? '')
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', k); document.documentElement.classList.add('tour360-open')
    return () => { window.removeEventListener('keydown', k); document.documentElement.classList.remove('tour360-open') }
  }, [open])
  if (!spots.length) return null
  return (
    <>
      <button type="button" className="tour-open" onClick={() => { setScene(spots[0].id); setOpen(true) }}><span><Orbit size={22} /></span><strong>{t('Walk through the room in 360°')}</strong></button>
      {open && (
        <div className="tour360" role="dialog" aria-modal="true" aria-label={t('{name} in 360°', { name: info.name })}>
          <header className="tour360__bar">
            <div><strong>{info.name}</strong><small>{spots.find((s) => s.id === scene)?.name}</small></div>
            <button type="button" className="tour360__close" onClick={() => setOpen(false)} aria-label={t('Close')}><X size={22} /></button>
          </header>
          <div className="tour360__stage">
            <Suspense fallback={<p className="pano__note" role="status">{t('Loading the 360 view…')}</p>}><PanoViewer spots={spots} scene={scene} onScene={setScene} /></Suspense>
            <p className="tour360__hint">{t('Drag to look around. Tap an arrow to walk on.')}</p>
          </div>
          {spots.length > 1 && (
            <nav className="tour360__spots" aria-label={t('Places in the room')}>
              {spots.map((s) => <button type="button" key={s.id} className={s.id === scene ? 'on' : ''} aria-current={s.id === scene} onClick={() => setScene(s.id)}><img src={s.photo} alt="" loading="lazy" /><span>{s.name}</span></button>)}
            </nav>
          )}
        </div>
      )}
    </>
  )
}
