import { useEffect, useState } from 'react'

/** Full screen for the planner: covers the page, locks the page scroll, Esc exits. `portrait` says whether the phone is upright. */
export function useFullScreen() {
  const [full, setFull] = useState(false)
  const [portrait, setPortrait] = useState(() => typeof window !== 'undefined' && window.matchMedia('(orientation: portrait)').matches)
  useEffect(() => { const m = window.matchMedia('(orientation: portrait)'), f = () => setPortrait(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  useEffect(() => {
    if (!full) return
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }; window.addEventListener('keydown', k)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k) }
  }, [full])
  return { full, setFull, portrait }
}
