// Which hotel a page is about.
//  - Staff: the hotel they are working on (the switcher in the staff header), kept on this device.
//  - Guests: the hotel they picked from the search results, kept for this visit only.
// With "several hotels" off nobody ever picks one, so both stay empty and the site is the one-hotel site.
import { createStore } from './store'

const STAFF_KEY = 'atelevi-staff-hotel', GUEST_KEY = 'atelevi-guest-hotel'
export interface PickedHotel { id: string; name: string; mode: 'live' | 'request' }

const read = (s: Storage, k: string) => { try { return s.getItem(k) || '' } catch { return '' } }
const write = (s: Storage, k: string, v: string) => { try { if (v) s.setItem(k, v); else s.removeItem(k) } catch { /* private mode: the choice lasts until the page is closed */ } }

export const chosenHotel = (): string => read(localStorage, STAFF_KEY)
export function rememberHotel(id: string) { write(localStorage, STAFF_KEY, id) }
/** Switch hotel: every staff page then loads that hotel's rooms, prices and inquiries. */
export function switchHotel(id: string) { rememberHotel(id); location.reload() }

export const pickedHotel = createStore<PickedHotel | null>(null, { key: GUEST_KEY, storage: 'session', revive: (saved) => (saved && typeof saved.id === 'string' ? saved : null) })
export const guestHotel = (): PickedHotel | null => pickedHotel.get()
/** The picked hotel when it is not the first one (the first keeps the site's own name and logo). */
export const otherHotel = (): PickedHotel | null => { const h = pickedHotel.get(); return h && h.id !== 'atelevi' ? h : null }
export const setGuestHotel = (h: PickedHotel | null) => pickedHotel.set(h)
/** The hotel a request is for: the guest's pick, else the staff member's, else none (the first hotel). */
export const activeHotel = () => guestHotel()?.id || chosenHotel()
/** An address for the active hotel (a query, so each hotel's cached answers stay apart). */
export function hotelPath(path: string): string { const h = activeHotel(); return h ? `${path}${path.includes('?') ? '&' : '?'}hotel=${encodeURIComponent(h)}` : path }
