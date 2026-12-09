import { createStore } from '../lib/store'
import { staffApi } from '../lib/staffApi'

/** What needs attention in the inbox: counts per status, inquiries waiting over 2 hours, ones that need a room chosen, bookings arriving within 3 days. */
export interface InboxSummary { counts: Record<string, number>; waiting: number; needsRoom: number; arriving: number }
export const inboxSummary = createStore<InboxSummary>({ counts: {}, waiting: 0, needsRoom: 0, arriving: 0 })
/** The menu badge reads just the "needs a room" number. */
export const needRoom = { use: () => ({ count: inboxSummary.use().needsRoom }) }
export const refreshNeedRoom = () => staffApi.summary().then((r) => inboxSummary.set(r)).catch(() => undefined)
