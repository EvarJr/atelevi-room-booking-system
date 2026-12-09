import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Which tab was last open on a page, kept in this browser so coming back lands where you left off. */
export function useTab<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(`atelevi-tab:${key}`) as T | null; return s && allowed.includes(s) ? s : fallback } catch { return fallback }
  })
  return [v, (n: T) => { setV(n); try { localStorage.setItem(`atelevi-tab:${key}`, n) } catch { /* private mode */ } }]
}

export interface TabDef<T extends string> { id: T; label: string; hint?: string; dot?: boolean }

/** A row of page sections. On a phone it scrolls sideways; the selected one is always in view. */
export function SectionTabs<T extends string>({ tabs, value, onChange, label }: { tabs: TabDef<T>[]; value: T; onChange: (v: T) => void; label: string }) {
  const bar = useRef<HTMLDivElement>(null)
  // Keep the chosen tab visible by moving only the tab row sideways. scrollIntoView would also move the whole page up to the tabs on every change.
  useEffect(() => {
    const row = bar.current, on = row?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (row && on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2
  }, [value])
  return (
    <div className="section-tabs" role="tablist" aria-label={label} ref={bar}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={value === t.id} aria-controls={`panel-${t.id}`} className={value === t.id ? 'active' : ''}
          onClick={() => onChange(t.id)}>
          <span>{t.label}</span>{t.hint && <small>{t.hint}</small>}{t.dot && <i className="tab-dot" aria-label="needs attention" />}
        </button>
      ))}
    </div>
  )
}

export const TabPanel = ({ id, children }: { id: string; children: ReactNode }) => <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className="tab-panel">{children}</div>
