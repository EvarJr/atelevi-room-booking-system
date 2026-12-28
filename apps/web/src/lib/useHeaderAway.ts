import { useEffect } from 'react'

/** Phones: a top header slides away while scrolling down and comes back on the first scroll up, near the top or at the end of the page.
 *  The state is written on <html> as `class`, for the CSS to act on. One hook for the guest pages and the staff pages. */
export function useHeaderAway(cls: string) {
  useEffect(() => {
    let last = window.scrollY, away = false
    const on = () => {
      const y = window.scrollY, dy = y - last, end = y + window.innerHeight >= document.documentElement.scrollHeight - 40
      if (y < 80 || end || dy < -6) away = false; else if (dy > 6) away = true
      document.documentElement.classList.toggle(cls, away); last = y
    }
    window.addEventListener('scroll', on, { passive: true }); return () => { window.removeEventListener('scroll', on); document.documentElement.classList.remove(cls) }
  }, [cls])
}
