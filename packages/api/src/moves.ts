// Staff can move a stay to another room from the website. The sheets are never written to, so a move is kept here and laid over what the
// sheets and the site say: the board, the calendar and the collision check all show the stay in its new room. When the source later shows
// the stay in the new room itself (someone fixed the sheet), or the stay is gone, the move retires by itself and says so in the log.
import type { Source } from './conflicts'

export interface StayMove { id: string; src: Source; /** the room the source still says */ roomId: string; from: string; to: string; ident: string; label: string; toRoom: string; at: number; by: string }
export interface MoveLogEntry { at: number; by: string; text: string }

/** Stable name of a stay in its source: the booking code on the site, the written details in the sheets. */
export const moveId = (src: Source, roomId: string, from: string, to: string, ident: string) => `${src}|${roomId}|${from}|${to}|${ident.trim().toLowerCase().slice(0, 80)}`

/** The room a stay is shown in, and the room the source says when it was moved. */
export function applyMove(moves: StayMove[], src: Source, roomId: string, from: string, to: string, ident: string): { roomId: string; was?: string } {
  const id = moveId(src, roomId, from, to, ident), m = moves.find((x) => x.id === id)
  return m ? { roomId: m.toRoom, was: roomId } : { roomId }
}

export const addLog = (log: MoveLogEntry[], e: MoveLogEntry) => [e, ...log].slice(0, 100)
