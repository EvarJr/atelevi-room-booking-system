import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Menu, MessageCircle, X } from 'lucide-react'
import { go } from '../ui'
import { t } from '../i18n'

export interface MenuTab { to: string; on: boolean; icon: ReactNode; label: string }

/** Phones: the burger button in the header and the panel that lists every page. It closes on a choice, on Escape and on a tap outside. */
export function MobileMenu({ tabs, messengerLink }: { tabs: MenuTab[]; messengerLink: string }) {
  const [open, setOpen] = useState(false)
  const path = tabs.find((x) => x.on)?.to
  useEffect(() => { setOpen(false) }, [path])
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', key); document.documentElement.classList.add('menu-open')
    return () => { window.removeEventListener('keydown', key); document.documentElement.classList.remove('menu-open') }
  }, [open])
  return (
    <>
      <button type="button" className="icon-button mobile-burger" aria-label={t('Menu')} aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(true)}><Menu size={24} /></button>
      {open && createPortal(
        <div className="mobile-menu-backdrop" onClick={() => setOpen(false)}>
          <nav id="mobile-menu" className="mobile-menu" aria-label={t('Main navigation')} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="icon-button mobile-menu__close" aria-label={t('Close')} onClick={() => setOpen(false)}><X size={22} /></button>
            {tabs.map((x) => (
              <button key={x.to} type="button" data-tab={x.to.slice(1) || 'home'} className={x.on ? 'on' : ''} aria-current={x.on ? 'page' : undefined} onClick={() => { setOpen(false); go(x.to) }}>
                <span className="mobile-menu__icon">{x.icon}</span><span>{x.label}</span>
              </button>
            ))}
            <a className="button button--secondary mobile-menu__msg" href={messengerLink} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {t('Contact on Messenger')}</a>
          </nav>
        </div>, document.body)}
    </>
  )
}
