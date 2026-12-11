import { createStore } from './store'
import { staffApi } from './staffApi'

/** Which spreadsheet room each system room is linked to, so staff can tell rooms with the same name apart.
 *  Staff screens only: guests never receive these names. */
export const sheetNames = createStore<Record<string, string>>({})

export function setSheetNames(names: Record<string, string>, sheetRooms?: { name: string; roomId: string | null }[]) {
  const out: Record<string, string> = {}
  for (const r of sheetRooms ?? []) if (r.roomId && !out[r.roomId]) out[r.roomId] = r.name
  for (const [id, v] of Object.entries(names)) { const first = v.split(';')[0].trim(); if (first) out[id] = first }
  sheetNames.set(out)
}
export const loadSheetNames = () => staffApi.sheet().then((r) => setSheetNames(r.config.names ?? {}, r.status?.sheetRooms)).catch(() => undefined)

/** "Family Room · ROOM 5": the site name plus the spreadsheet name, for staff. */
export const withSheet = (name: string, sheet?: string) => (sheet && sheet.toLowerCase() !== name.toLowerCase() ? `${name} · ${sheet}` : name)

/** The full name staff use for a room: spreadsheet name, admin label, room name, floor, each said once (the same as on the calendars). */
export function fullRoomName(room: { name: string; floor?: string; floorNote?: string }, label?: string, sheet?: string): string {
  const parts = [sheet, label, room.name, room.floorNote || room.floor].map((x) => (x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const low = parts.map((x) => x.toLowerCase())
  return parts.filter((_, i) => !low.some((q, j) => j !== i && q.includes(low[i]) && (q.length > low[i].length || j < i))).join(' · ')
}
