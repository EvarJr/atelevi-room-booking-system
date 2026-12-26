import { dropAllDrafts } from '../lib/drafts'
import { createStore } from '../lib/store'
import { ApiError, staffApi, type StaffUser } from '../lib/staffApi'
import { go } from '../ui'
import { rememberHotel } from '../lib/hotel'

export type StaffSession =
  | { phase: 'loading' }
  | { phase: 'out'; notice?: string }
  | { phase: 'off' }                        // staff sign-in is not set up on the server yet
  | { phase: 'in'; user: StaffUser }
export const staffSession = createStore<StaffSession>({ phase: 'loading' })

/** A hint, not a permission: it only tells the guest pages that a staff check is worth making. The server still decides. */
const HINT = 'atelevi.staffHint'
const hint = (on: boolean) => { try { on ? localStorage.setItem(HINT, '1') : localStorage.removeItem(HINT) } catch { /* private mode */ } }
export const maybeStaff = () => { try { return localStorage.getItem(HINT) === '1' } catch { return false } }

export async function refreshStaff() {
  try { staffSession.set({ phase: 'in', user: (await staffApi.me()).user }); hint(true) } catch (e) {
    hint(false)
    staffSession.set(e instanceof ApiError && e.code === 'staff-sign-in-off' ? { phase: 'off' } : { phase: 'out' })
  }
}
export const setStaff = (user: StaffUser) => { hint(true); staffSession.set({ phase: 'in', user }) }
export async function signOutStaff() { rememberHotel(''); hint(false); dropAllDrafts(); try { await staffApi.logout() } catch { /* the cookie may already be gone */ } staffSession.set({ phase: 'out' }); go('/login') }

/** Google sends the person back to /auth/callback with a short-lived token in the address. Use it once, then clear the address. */
export async function finishGoogleSignIn() {
  if (location.pathname !== '/auth/callback') return
  const token = new URLSearchParams(location.hash.slice(1)).get('access_token')
  history.replaceState(null, '', '/')
  if (!token) { staffSession.set({ phase: 'out', notice: 'Google sign-in did not finish. Try again.' }); location.hash = '#/login'; return }
  try { setStaff((await staffApi.google(token)).user); location.hash = '#/staff' } catch (e) {
    staffSession.set({ phase: 'out', notice: e instanceof ApiError ? e.text : 'Google sign-in did not work. Try again.' }); location.hash = '#/login'
  }
}
