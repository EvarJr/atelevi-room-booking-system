import { useSyncExternalStore } from 'react'

// A tiny store: one immutable state object, optionally saved in the browser so a demo survives a refresh.
export function createStore<T>(initial: T, opts?: { key?: string; storage?: 'local' | 'session'; strip?: (s: T) => T; revive?: (saved: T, fresh: T) => T }) {
  const area = (): Storage | null => {
    try { return opts?.storage === 'session' ? sessionStorage : localStorage } catch { return null }
  }
  let state = initial
  if (opts?.key) {
    try {
      const raw = area()?.getItem(opts.key)
      if (raw) { const saved = JSON.parse(raw) as T; state = opts.revive ? opts.revive(saved, initial) : saved }
    } catch { /* storage blocked or corrupt: start fresh */ }
  }
  const listeners = new Set<() => void>()
  const save = () => {
    if (!opts?.key) return
    try { area()?.setItem(opts.key, JSON.stringify(opts.strip ? opts.strip(state) : state)) } catch { /* ignore */ }
  }
  const emit = () => listeners.forEach((l) => l())
  if (opts?.key && opts.storage !== 'session') {
    window.addEventListener('storage', (e) => {
      if (e.key !== opts.key || !e.newValue) return
      try { state = JSON.parse(e.newValue) as T; emit() } catch { /* ignore */ }
    })
  }
  return {
    get: () => state,
    set(next: T | ((s: T) => T)) { state = typeof next === 'function' ? (next as (s: T) => T)(state) : next; save(); emit() },
    subscribe(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb) } },
    use: () => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => state),
  }
}
