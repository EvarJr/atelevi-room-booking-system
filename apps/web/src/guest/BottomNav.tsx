import type { ReactNode } from 'react'
import { go } from '../ui'
import { t } from '../i18n'

export interface NavTab { to: string; on: boolean; icon: ReactNode; label: string }

/** Phones: every page along the bottom edge, always in place. The page that sends the inquiry (the review) leaves it out so nothing competes with the Send button. */
export function BottomNav({ tabs }: { tabs: NavTab[] }) {
  return (
    <nav className="guest-tabs" aria-label={t('Main navigation')}>
      {tabs.map((x) => (
        <button key={x.to} type="button" data-tab={x.to.slice(1) || 'home'} className={x.on ? 'on' : ''} aria-current={x.on ? 'page' : undefined} onClick={() => go(x.to)}>
          <span className="guest-tabs__icon">{x.icon}</span>
          <span className="guest-tabs__label">{x.label}</span>
        </button>
      ))}
    </nav>
  )
}
