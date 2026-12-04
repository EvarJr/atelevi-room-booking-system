// Unsaved edits survive leaving the page. Anything typed into a form is kept in this browser tab (sessionStorage) until it is
// saved or cancelled, so a misclick on another menu item, a refresh or a closed pop-up never loses work.
// It is wiped when staff sign out, and never leaves the browser.
import { useEffect, useRef, useState } from 'react'
import { toast } from '../ui'

const P = 'atelevi:draft:'
const unsaved = new Set<string>()
if (typeof window !== 'undefined') window.addEventListener('beforeunload', (e) => { if (unsaved.size) { e.preventDefault(); e.returnValue = '' } }) // closing the tab would lose it

export function readDraft<T>(key: string): T | undefined {
  try { const v = sessionStorage.getItem(P + key); return v === null ? undefined : (JSON.parse(v) as T) } catch { return undefined }
}
export function writeDraft(key: string, value: unknown) { try { sessionStorage.setItem(P + key, JSON.stringify(value)) } catch { /* storage full or blocked: the form still works */ } }
export function dropDraft(...keys: string[]) { for (const k of keys) { unsaved.delete(k); try { sessionStorage.removeItem(P + k) } catch { /* ignore */ } } }
export const hasDraft = (key: string) => readDraft(key) !== undefined
export function dropAllDrafts() { unsaved.clear(); try { Object.keys(sessionStorage).filter((k) => k.startsWith(P)).forEach((k) => sessionStorage.removeItem(k)) } catch { /* ignore */ } }

/** Like useState, but the value is kept while it differs from `initial` (what is saved), and comes back after leaving the page. */
export function useDraft<T>(key: string, initial: T, opts: { quiet?: boolean } = {}) {
  const base = useRef(initial); base.current = initial
  const [restored] = useState(() => readDraft(key) !== undefined)
  const [value, setValue] = useState<T>(() => readDraft<T>(key) ?? initial)
  const baseJson = JSON.stringify(initial)
  useEffect(() => {
    if (JSON.stringify(value) === baseJson) dropDraft(key)
    else { writeDraft(key, value); unsaved.add(key) }
  }, [value, baseJson, key])
  useEffect(() => () => { unsaved.delete(key) }, [key])
  useEffect(() => { if (restored && !opts.quiet) toast('Restored your unsaved changes') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return [value, setValue, restored] as const
}
