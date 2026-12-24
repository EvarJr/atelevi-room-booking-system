import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ZoomIn, ZoomOut } from 'lucide-react'
import { t } from '../i18n'

/** A picture on its own, full screen and uncropped. Tap it to zoom in, tap again to fit; Escape, the X or a tap outside closes it. */
export function PhotoViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', key, true)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key, true) }
  }, [onClose])
  return createPortal(
    <div className={`photo-viewer${zoomed ? ' is-zoomed' : ''}`} role="dialog" aria-modal="true" aria-label={alt} onClick={(e) => { e.stopPropagation(); onClose() }}>
      <button type="button" className="photo-viewer__btn photo-viewer__close" aria-label={t('Close')} onClick={(e) => { e.stopPropagation(); onClose() }}><X size={22} /></button>
      <button type="button" className="photo-viewer__btn photo-viewer__zoom" aria-label={zoomed ? t('Fit to screen') : t('Zoom in')} aria-pressed={zoomed} onClick={(e) => { e.stopPropagation(); setZoomed(!zoomed) }}>{zoomed ? <ZoomOut size={20} /> : <ZoomIn size={20} />}</button>
      <div className="photo-viewer__scroll"><img src={src} alt={alt} onClick={(e) => { e.stopPropagation(); setZoomed(!zoomed) }} /></div>
    </div>, document.body)
}
