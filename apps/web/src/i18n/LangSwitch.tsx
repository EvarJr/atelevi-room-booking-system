import { Languages } from 'lucide-react'
import { setLang, useLang, type Lang } from './index'

/** Two small buttons in the header. The one in use is highlighted. */
export function LangSwitch({ className = '' }: { className?: string }) {
  const lang = useLang()
  const pick = (l: Lang, label: string, short: string) => (
    <button type="button" className={lang === l ? 'on' : ''} aria-pressed={lang === l} aria-label={label} lang={l === 'tl' ? 'fil' : 'en'} onClick={() => setLang(l)}>{short}</button>
  )
  return (
    <div data-tour="lang" className={`lang-switch ${className}`} role="group" aria-label="Language / Wika">
      <Languages size={15} aria-hidden="true" />
      {pick('tl', 'Tagalog', 'Tagalog')}
      {pick('en', 'English', 'English')}
    </div>
  )
}
