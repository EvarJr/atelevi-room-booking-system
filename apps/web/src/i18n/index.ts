import { setDateLocale } from '@atelevi/domain/dates'
import { createStore } from '../lib/store'
import { TL } from './tl'

/** The guest site speaks Tagalog first. The choice is remembered in the browser. Staff screens are always English. */
export type Lang = 'tl' | 'en'
export const langStore = createStore<Lang>('tl', { key: 'atelevi-lang-v1', revive: (saved, fresh) => (saved === 'en' || saved === 'tl' ? saved : fresh) })
export const useLang = () => langStore.use()
export const setLang = (l: Lang) => langStore.set(l)

let active: Lang = langStore.get()
/** App calls this on every render with the language that applies to the screen being shown (staff: always English). */
export function setActive(l: Lang) {
  active = l
  setDateLocale(l)
  if (typeof document !== 'undefined') document.documentElement.lang = l === 'tl' ? 'fil' : 'en'
}
export const activeLang = () => active

/** The English text is the key. Anything without a Tagalog version stays in English, so a missing word never breaks a page. `{name}` is replaced from vars. */
export function t(en: string, vars?: Record<string, string | number>): string {
  const text = active === 'tl' ? (TL[en] ?? en) : en
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text
}

// ---------- counted words (Tagalog does not add an "s") ----------
const en = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
export const nightsText = (n: number) => (active === 'tl' ? `${n} gabi` : en(n, 'night', 'nights'))
export const adultsText = (n: number) => (active === 'tl' ? `${n} matanda` : en(n, 'adult', 'adults'))
export const kidsText = (n: number) => (active === 'tl' ? `${n} bata` : en(n, 'kid', 'kids'))
export const roomsText = (n: number) => (active === 'tl' ? `${n} kuwarto` : en(n, 'room', 'rooms'))
export const guestsCount = (n: number) => (active === 'tl' ? `${n} bisita` : en(n, 'guest', 'guests'))
export const extraText = (n: number) => (active === 'tl' ? `${n} dagdag na tao` : en(n, 'extra person', 'extra persons'))
export const guestsText = (adults: number, kids: number[]) => `${adultsText(adults)}${kids.length ? `, ${kidsText(kids.length)}` : ''}`
