import { createStore } from './store'
import { staffApi } from './staffApi'
import { LIVE } from '../state'

export interface RoomMeta { label: string; category: string }

/** Staff-only notes per room: an admin label and a category. Guests never receive them. */
export const roomMeta = createStore<Record<string, RoomMeta>>({})

export const loadRoomMeta = () => (LIVE ? staffApi.roomMeta().then((r) => roomMeta.set(r.meta ?? {})).catch(() => undefined) : Promise.resolve())

export async function saveRoomMeta(id: string, m: RoomMeta): Promise<void> {
  const clean = { label: m.label.trim(), category: m.category.trim() }
  if (LIVE) await staffApi.saveRoomMeta(id, clean)
  roomMeta.set((all) => {
    const { [id]: _o, ...rest } = all
    return clean.label || clean.category ? { ...rest, [id]: clean } : rest
  })
}
