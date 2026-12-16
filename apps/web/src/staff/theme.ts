// Night mode for the staff screens. One class on <html> (only while a staff screen is showing); the choice is remembered on this device.
import { useSyncExternalStore } from 'react'

const KEY = 'atelevi.staffTheme'
const read = (): boolean => { try { return localStorage.getItem(KEY) === 'dark' } catch { return false } }
const subs = new Set<() => void>()
let dark = read()

const apply = () => document.documentElement.classList.toggle('staff-dark', dark)

export function setNight(on: boolean): void {
  dark = on
  try { localStorage.setItem(KEY, on ? 'dark' : 'light') } catch { /* private mode: the choice just is not remembered */ }
  apply(); subs.forEach((f) => f())
}

/** Call once from the staff shell: turns the class on while staff screens show, off when the guest site shows. */
export function applyNight(staffScreen: boolean): void {
  document.documentElement.classList.toggle('staff-dark', staffScreen && dark)
}

export const useNight = (): boolean => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => dark)
