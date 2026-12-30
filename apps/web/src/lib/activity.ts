// Tells the server, anonymously, what a guest did: the dates and guests searched, the rooms opened and chosen, the pages reached.
// A random code kept in the browser stands for the guest. Nothing typed by the guest (name, phone, message) is ever included.
// "Do Not Track" and "Global Privacy Control" switch it off. Signed-in staff are recognised by the server and labelled as admin searches.
import { PAGE_OF_PATH, type ActivityIn, type SendProblem } from '@atelevi/domain/activity'
import { sourceOf } from '@atelevi/domain/source'
import { LIVE, search } from '../state'
import { hotelPath } from './hotel'

const KEY = 'atelevi-visitor', SEEN = 'atelevi-act-seen', SRC = 'atelevi-src'
let memory = '', queue: ActivityIn[] = [], timer = 0
const seen = new Set<string>()

const off = (): boolean => {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean }
  return !LIVE || n.doNotTrack === '1' || n.globalPrivacyControl === true
}
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => (x % 36).toString(36)).join('')
function visitor(): string {
  try { let v = localStorage.getItem(KEY); if (!v || !/^[a-z0-9]{8,32}$/.test(v)) { v = code(); localStorage.setItem(KEY, v) } return v } catch { return memory || (memory = code()) }
}
/** Where this visit came from, worked out once when the guest arrives: a ?src= name in the link, else the site they came from. Only a short word is kept. */
let source = ''
function sourceNow(): string {
  if (source) return source
  try { source = sessionStorage.getItem(SRC) ?? '' } catch { /* ignore */ }
  if (source) return source
  const q = new URLSearchParams(location.search), hq = new URLSearchParams(location.hash.split('?')[1] ?? '')
  const s = sourceOf({ src: q.get('src') ?? q.get('utm_source') ?? hq.get('src'), referrer: document.referrer, ownHost: location.hostname }) || 'direct'
  source = s; try { sessionStorage.setItem(SRC, s) } catch { /* ignore */ }
  return s
}
/** Each thing is reported once per browser session (opening the same room ten times is one look). */
function once(key: string): boolean {
  if (!seen.size) { try { for (const k of JSON.parse(sessionStorage.getItem(SEEN) ?? '[]') as string[]) seen.add(k) } catch { /* ignore */ } }
  if (seen.has(key)) return false
  seen.add(key); try { sessionStorage.setItem(SEEN, JSON.stringify([...seen].slice(-300))) } catch { /* ignore */ }
  return true
}

function flush() {
  window.clearTimeout(timer); timer = 0
  if (!queue.length) return
  const events = queue.splice(0, 25), body = JSON.stringify({ visitor: visitor(), events, src: sourceNow() }), url = hotelPath('/api/activity')
  try {
    // a request that may finish after the page is gone (keepalive); the header lets the server recognise a signed-in staff member
    void fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', 'x-atelevi': '1' }, body, keepalive: true }).catch(() => undefined)
  } catch { /* a counter must never break the page */ }
  if (queue.length) timer = window.setTimeout(() => flush(), 500)
}
export function track(e: Omit<ActivityIn, 'at'>, onceKey?: string) {
  if (off() || (onceKey && !once(onceKey))) return
  queue.push({ ...e, at: Date.now() })
  if (!timer) timer = window.setTimeout(() => flush(), 2500)
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flush())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

export const trackPath = (path: string) => { const page = PAGE_OF_PATH[path]; if (page) { track({ kind: 'page', page }, `page:${path}:${Math.floor(Date.now() / 1_800_000)}`); if (page === 'sent') track({ kind: 'sent' }, `sent:${search.get().lastCode ?? 'x'}`) } }
export const trackRoomView = (roomId: string) => track({ kind: 'room_view', roomId }, `view:${roomId}`)
export const trackPicks = (ids: string[]) => { for (const roomId of ids) track({ kind: 'room_pick', roomId }, `pick:${roomId}`) }
/** The dates and guests of a search, reported when the guest reaches the available rooms. */
export const trackSearch = (s: { checkIn: string; checkOut: string; adults: number; kids: unknown[]; rooms: number }) => {
  if (!s.checkIn || !s.checkOut || s.checkOut < s.checkIn) return
  track({ kind: 'search', checkIn: s.checkIn, checkOut: s.checkOut, adults: Math.min(99, Math.max(1, s.adults)), kids: Math.min(99, s.kids.length), rooms: Math.min(99, Math.max(1, s.rooms)) }, `search:${s.checkIn}:${s.checkOut}:${s.adults}:${s.kids.length}:${s.rooms}`)
}

/** The dates and guests of a search that showed no free room, so the team can see which dates are wanted but full. */
export const trackNoRooms = (s: { checkIn: string; checkOut: string; adults: number; kids: unknown[]; rooms: number }) => {
  if (!s.checkIn || !s.checkOut || s.checkOut < s.checkIn) return
  track({ kind: 'no_rooms', checkIn: s.checkIn, checkOut: s.checkOut, adults: Math.min(99, Math.max(1, s.adults)), kids: Math.min(99, s.kids.length), rooms: Math.min(99, Math.max(1, s.rooms)) }, `none:${s.checkIn}:${s.checkOut}:${s.adults}:${s.kids.length}:${s.rooms}`)
}

/** The price a guest saw: the cheapest room on the results page, or their total on the review page. */
export const trackPrice = (page: 'results' | 'review', total: number) => {
  if (!Number.isFinite(total) || total < 0 || total > 100_000_000) return
  track({ kind: 'price', page, total: Math.round(total) }, `price:${page}:${Math.round(total)}`)
}

/** A guest pressed Send. */
export const trackSendTry = () => track({ kind: 'send_try' })
/** Pressing Send did not send the inquiry, and why. */
export const trackSendFail = (reason: SendProblem) => track({ kind: 'send_fail', reason })
