// Staff can move a stay to another room from the website. The sheets are never written to, so a move is kept here and laid over what the
// sheets and the site say: the board, the calendar and the collision check all show the stay in its new room. When the source later shows
// the stay in the new room itself (someone fixed the sheet), or the stay is gone, the move retires by itself and says so in the log.
import type { Source } from './conflicts'

export interface StayMove { id: string; src: Source; /** the room the source still says */ roomId: string; from: string; to: string; ident: string; label: string; toRoom: string; at: number; by: string }
export interface MoveLogEntry { at: number; by: string; text: string }

/** Stable name of a stay in its source: the booking code on the site, the written details in the sheets. */
export const moveId = (src: Source, roomId: string, from: string, to: string, ident: string) => `${src}|${roomId}|${from}|${to}|${ident.trim().toLowerCase().slice(0, 80)}`

/** The name a remembered stay (kept by the staff board after its source stops listing it) had when it was live; worked out again for stays saved before they carried one. */
export const histOid = (b: { src: Source; roomId: string; from: string; to: string; ref: string; key: string; who: string; oid?: string }): string =>
  b.oid ?? moveId(b.src, b.roomId, b.from, b.to, b.src === 'site' ? b.ref : b.src === 'board' ? b.key.replace(/^board:/, '') : b.who)

/** The room a stay is shown in, and the room the source says when it was moved. */
export function applyMove(moves: StayMove[], src: Source, roomId: string, from: string, to: string, ident: string): { roomId: string; was?: string } {
  const id = moveId(src, roomId, from, to, ident), m = moves.find((x) => x.id === id)
  return m ? { roomId: m.toRoom, was: roomId } : { roomId }
}

export const addLog = (log: MoveLogEntry[], e: MoveLogEntry) => [e, ...log].slice(0, 100)

/**
 * What staff typed in the month grid of the staff board. `add` is a stay that exists only here; `edit` changes the words or the check-out of a
 * stay the sheets or the site list; `remove` hides one. The sheets are not touched: these are laid over them like a move.
 */
export type BoardEdit =
  | { id: string; kind: 'add'; roomId: string; from: string; to: string; text: string; at: number; by: string }
  | { id: string; kind: 'edit'; target: string; text?: string; /** a new check-in (the planner moves a stay's dates) */ from?: string; to?: string; label: string; at: number; by: string }
  | { id: string; kind: 'remove'; target: string; label: string; at: number; by: string; group?: string }

/** Everything laid over one stay, found by its name: where it is shown, its words, its dates, or that it is hidden. */
export function layerOf(moves: StayMove[], edits: BoardEdit[], oid: string, roomId: string, from: string, to: string): { oid: string; roomId: string; was?: string; from: string; to: string; text?: string; hidden: boolean } {
  const m = moves.find((x) => x.id === oid)
  let ed: { text?: string; from?: string; to?: string } | undefined, hidden = false
  for (const e of edits) { if (e.kind === 'edit' && e.target === oid) ed = e; if (e.kind === 'remove' && e.target === oid) hidden = true }
  const f = ed?.from ?? from, t = ed?.to ?? to, ok = t > f // a changed check-in and check-out only count together, when they still make a stay
  return { oid, roomId: m ? m.toRoom : roomId, ...(m ? { was: roomId } : {}), from: ok ? f : from, to: ok ? t : to, ...(ed?.text ? { text: ed.text } : {}), hidden }
}
/** The same, for a stay named by its source, address and words. */
export const layer = (moves: StayMove[], edits: BoardEdit[], src: Source, roomId: string, from: string, to: string, ident: string) => layerOf(moves, edits, moveId(src, roomId, from, to, ident), roomId, from, to)
