// Which hotel the staff are working on. Only set by a signed-in staff member (the switcher in the staff header); everyone else is on the first hotel.
const KEY = 'atelevi-staff-hotel'

export const chosenHotel = (): string => { try { return localStorage.getItem(KEY) || '' } catch { return '' } }
export function rememberHotel(id: string) { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY) } catch { /* private mode: the choice lasts until the page is closed */ } }
/** Switch hotel: every page then loads that hotel's rooms, prices and inquiries. */
export function switchHotel(id: string) { rememberHotel(id); location.reload() }
/** A guest-side address for the chosen hotel (a query, so each hotel's cached answers stay apart). */
export function hotelPath(path: string): string { const h = chosenHotel(); return h ? `${path}${path.includes('?') ? '&' : '?'}hotel=${encodeURIComponent(h)}` : path }
