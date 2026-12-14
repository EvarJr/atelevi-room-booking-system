import { createStore } from './store'
import { staffApi } from './staffApi'
import { LIVE } from '../state'

export interface RoomMeta { label: string; category: string; /** Staff turned this room off: guests are not given it. */ off?: boolean }

/** Staff-only notes per room: an admin label and a category. Guests never receive them. */
export const roomMeta = createStore<Record<string, RoomMeta>>({})

export const loadRoomMeta = () => (LIVE ? staffApi.roomMeta().then((r) => roomMeta.set(r.meta ?? {})).catch(() => undefined) : Promise.resolve())

export async function saveRoomMeta(id: string, m: RoomMeta): Promise<void> {
  const off = m.off ?? roomMeta.get()[id]?.off
  const clean = { label: m.label.trim(), category: m.category.trim(), ...(off === undefined ? {} : { off }) }
  if (LIVE) await staffApi.saveRoomMeta(id, clean)
  roomMeta.set((all) => {
    const { [id]: _o, ...rest } = all
    return clean.label || clean.category || clean.off ? { ...rest, [id]: clean } : rest
  })
}

/** What staff call a room: its admin label when it has one, otherwise the guest-facing name. */
export const staffName = (name: string, m?: RoomMeta) => m?.label?.trim() || name
/** The same with the guest-facing name beside it, for lists where two rooms could look alike. */
export const staffNameFull = (name: string, m?: RoomMeta) => (m?.label?.trim() ? `${m.label.trim()} · ${name}` : name)
