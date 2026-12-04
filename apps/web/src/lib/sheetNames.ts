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
