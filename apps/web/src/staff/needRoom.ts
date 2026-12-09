import { createStore } from '../lib/store'
import { staffApi } from '../lib/staffApi'

/** How many open inquiries still need staff to choose the real room. Shown on the menu and at the top of the inbox. */
export const needRoom = createStore<{ count: number }>({ count: 0 })
export const refreshNeedRoom = () => staffApi.needsRoom().then((r) => needRoom.set({ count: r.count })).catch(() => undefined)
