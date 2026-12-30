import { createStore } from '../lib/store'
import { staffApi, type RoomCheckAlerts } from '../lib/staffApi'

/** Rooms where the manual record and the system record disagree (the last two weeks), and how many rooms nobody has checked today. The menu badge and the Dashboard read this. */
export const roomAlerts = createStore<RoomCheckAlerts | null>(null)
export const refreshRoomAlerts = () => staffApi.roomCheckAlerts().then((r) => roomAlerts.set(r)).catch(() => undefined)
