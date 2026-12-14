// Changes staff make to stays: moving one to another room, and what they type in the staff board's month grid (a new stay, new words or a
// new check-out, a removal). They are laid over what the sheets and the site say (see moves.ts); the sheets themselves are never edited.
import { addDays } from '@atelevi/domain/dates'
import { gatherStays, refreshConflicts, sameBooking, type Item } from './conflicts'
import { addLog, type BoardEdit, type MoveLogEntry, type StayMove } from './moves'
import type { Repository } from './repository'
import { randomToken } from './staff'

export type EditResult = { ok: true; text: string; report?: unknown } | { ok: false; status: number; code: string; message: string }
const fail = (status: number, code: string, message: string): EditResult => ({ ok: false, status, code, message })
const overlaps = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from < b.to && b.from < a.to
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/** Two first lines name the same stay: equal, or one is the start of the other (the board may cut long names). */
const sameFirst = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x)) }
const ISO = /^\d{4}-\d{2}-\d{2}$/

async function note(repo: Repository, nowMs: number, by: string, text: string, actorId: string | null) {
  await repo.putSetting('stay_moves_log', addLog(await repo.setting<MoveLogEntry[]>('stay_moves_log', []), { at: nowMs, by, text }), actorId)
  await repo.audit(actorId, 'stay.edit', text.slice(0, 200))
}
const allOf = (g: Awaited<ReturnType<typeof gatherStays>>): Item[] => [...g.site, ...g.sheet, ...g.grid, ...g.typed, ...g.past]
const taken = (all: Item[], me: Item | null, roomId: string, from: string, to: string) => all.find((i) => i !== me && i.roomId === roomId && overlaps(i, { from, to }))

/** Move a stay to another room (or back to the room its source says). */
export async function performMove(repo: Repository, nowMs: number, today: string, id: string, toRoom: string, by: string, actorId: string | null): Promise<EditResult> {
  const g = await gatherStays(repo, today), all = allOf(g)
  const me = all.find((i) => i.oid === id)
  if (!me) return fail(404, 'gone', 'That stay is not listed any more. Check again.')
  const original = me.was ?? me.roomId
  if (!g.roomInfo.some((r) => r.id === toRoom)) return fail(400, 'room', 'Choose a room from the list.')
  if (toRoom !== me.roomId && toRoom !== original && taken(all, me, toRoom, me.from, me.to)) return fail(409, 'taken', `${g.roomName(toRoom)} already has a guest on those nights. Choose another room.`)
  const others = g.moves.filter((m) => m.id !== id)
  const src = me.src, ident = me.ident ?? ''
  const move: StayMove = { id, src, roomId: original, from: me.from, to: me.to, ident, label: me.label, toRoom, at: nowMs, by }
  await repo.putSetting('stay_moves', toRoom === original ? others : [...others, move], actorId)
  const text = toRoom === original ? `${me.label || 'A stay'} (${me.from} to ${me.to}) is back in ${g.roomName(original)}.` : `${me.label || 'A stay'} (${me.from} to ${me.to}) moved from ${g.roomName(me.roomId)} to ${g.roomName(toRoom)}.`
  await note(repo, nowMs, by, text, actorId)
  return { ok: true, text, report: await refreshConflicts(repo, nowMs, today, true) }
}

/** "ANA CRUZ 2 PAX > 3" means three nights. */
export function parseTyped(raw: string): { text: string; nights?: number } {
  const m = raw.match(/^([\s\S]*?)\s*>\s*(\d{1,2})\s*(?:n|nights?)?\s*$/i)
  return m ? { text: m[1].trim(), nights: Math.max(1, Math.min(60, +m[2])) } : { text: raw.trim() }
}

export interface GridEdit { date: string; room: string; lane: boolean; oldText: string; newText: string; rows: number }
interface Recent { kind: 'add' | 'remove'; first: string; from: string; roomId: string; at: number; oid?: string; add?: BoardEdit }
const RECENT_MS = 5 * 60_000

/** What someone typed in a cell of a month tab on the staff board. */
export async function applyGridEdit(repo: Repository, nowMs: number, today: string, input: GridEdit, by: string): Promise<EditResult> {
  if (!ISO.test(input.date)) return fail(400, 'bad-request', 'That cell is not a day of the month.')
  const g = await gatherStays(repo, today, true), all = allOf(g) // finished stays of this month are on the board too, so they can be edited
  const rooms = g.roomInfo.filter((r) => r.name === input.room.trim())
  if (rooms.length !== 1) return fail(422, 'room', rooms.length ? `Two rooms are called "${input.room}". Rename one on the site so edits know which one you mean.` : `The site has no room called "${input.room}". Wait for the board to update and try again.`)
  const room = rooms[0], date = input.date
  const cover = all.filter((i) => i.roomId === room.id && i.from <= date && date < i.to)
  let pick: Item | undefined
  if (cover.length) {
    const named = input.oldText ? cover.filter((i) => sameFirst(i.first ?? i.label, input.oldText.split('\n')[0])) : []
    const pool = (named.length ? named : cover).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : (a.oid ?? '') < (b.oid ?? '') ? -1 : 1))
    pick = pool[Math.min(input.lane ? 1 : 0, pool.length - 1)]
  }
  const { text, nights } = parseTyped(input.newText)
  const edits = g.edits.slice()
  const recent = (await repo.setting<Recent[]>('board_recent', [])).filter((r) => nowMs - r.at < RECENT_MS)
  const finish = async (msg: string, keep = recent): Promise<EditResult> => {
    await repo.putSetting('board_edits', edits, null); await repo.putSetting('board_recent', keep.slice(-10), null)
    await note(repo, nowMs, by, msg, null)
    return { ok: true, text: msg, report: await refreshConflicts(repo, nowMs, today, true) }
  }
  const where = (r: string) => g.roomName(r)

  // ---- a stay is in this cell
  if (pick) {
    const me = pick, label = me.label || 'A stay'
    if (!text) {
      // cleared: the stay is removed from the board. If the same stay was just typed in another room, this is a drag, so it is a move.
      const dragged = recent.find((r) => r.kind === 'add' && r.add && r.add.kind === 'add' && r.roomId !== me.roomId && r.from === me.from && sameFirst(r.first, me.first ?? me.label))
      if (dragged?.add && dragged.add.kind === 'add') {
        const k = edits.findIndex((e) => e.id === dragged.add!.id); if (k >= 0) edits.splice(k, 1)
        await repo.putSetting('board_edits', edits, null)
        const r = await performMove(repo, nowMs, today, me.oid ?? '', dragged.roomId, by, null)
        await repo.putSetting('board_recent', recent.filter((x) => x !== dragged), null)
        return r
      }
      if (me.src === 'board') { const k = edits.findIndex((e) => e.kind === 'add' && e.id === me.ident); if (k >= 0) { recent.push({ kind: 'remove', first: me.first ?? '', from: me.from, roomId: me.roomId, at: nowMs, add: edits[k] }); edits.splice(k, 1) } }
      else {
        const gid = `rm-${randomToken(8)}`
        edits.push({ id: gid, kind: 'remove', target: me.oid ?? '', label: me.label, at: nowMs, by })
        // the same booking is often written in two places (the site and a sheet). Hiding one copy would let the other show it again, so its copies are hidden with it.
        for (const x of all) if (x !== me && x.oid && x.oid !== me.oid && x.src !== 'board' && x.roomId === me.roomId && x.from < me.to && me.from < x.to && sameBooking(me, x) && !edits.some((e) => e.kind === 'remove' && e.target === x.oid)) edits.push({ id: `rm-${randomToken(8)}`, kind: 'remove', target: x.oid, label: x.label, at: nowMs, by, group: gid })
        recent.push({ kind: 'remove', first: me.first ?? '', from: me.from, roomId: me.roomId, at: nowMs, oid: me.oid }) }
      return finish(`${label} (${me.from} to ${me.to}) was removed from the staff board in ${where(me.roomId)}${me.src === 'board' ? '' : '. The booking itself is not cancelled in the ' + (me.src === 'site' ? 'site' : 'sheet') + '.'}`)
    }
    const to = nights ? addDays(me.from, nights) : me.to
    const textChanged = norm(text) !== norm(me.label) && norm(text) !== norm(me.first ?? '')
    if (!textChanged && to === me.to) return { ok: true, text: 'Nothing changed.' }
    const clash = to > me.to ? taken(all, me, room.id, me.to, to) : undefined
    if (clash) return fail(409, 'taken', `${where(room.id)} already has ${clash.label || 'a guest'} from ${clash.from}. Use a shorter number of nights.`)
    if (me.src === 'board') {
      const k = edits.findIndex((e) => e.kind === 'add' && e.id === me.ident)
      if (k >= 0) { const a = edits[k] as Extract<BoardEdit, { kind: 'add' }>; edits[k] = { ...a, ...(textChanged ? { text } : {}), to } }
    } else {
      const k = edits.findIndex((e) => e.kind === 'edit' && e.target === me.oid), prev = k >= 0 ? (edits[k] as Extract<BoardEdit, { kind: 'edit' }>) : null
      const next: BoardEdit = { id: prev?.id ?? `ed-${randomToken(8)}`, kind: 'edit', target: me.oid ?? '', ...(textChanged ? { text } : prev?.text ? { text: prev.text } : {}), ...(to !== me.to || prev?.to ? { to } : {}), label: me.label, at: nowMs, by }
      if (k >= 0) edits[k] = next; else edits.push(next)
    }
    const parts = [textChanged ? `the words are now "${text.replace(/\n/g, ' / ')}"` : '', to !== me.to ? `check-out is now ${to}` : ''].filter(Boolean).join(' and ')
    return finish(`${label} in ${where(me.roomId)}: ${parts}.`)
  }

  // ---- the cell was empty
  if (!text) return { ok: true, text: 'The cell is empty. Nothing to change.' }
  // the same stay was just cleared in another room: this is a drag, so move it here (the removal is undone)
  const removed = recent.find((r) => r.kind === 'remove' && r.roomId !== room.id && r.from === date && sameFirst(r.first, text.split('\n')[0]))
  if (removed) {
    if (removed.add && removed.add.kind === 'add') { edits.push({ ...removed.add, roomId: room.id }); return finish(`${removed.add.text.split('\n')[0]} moved from ${where(removed.roomId)} to ${where(room.id)}.`, recent.filter((x) => x !== removed)) }
    const k = edits.findIndex((e) => e.kind === 'remove' && e.target === removed.oid)
    if (k >= 0) edits.splice(k, 1)
    await repo.putSetting('board_edits', edits, null)
    await repo.putSetting('board_recent', recent.filter((x) => x !== removed), null)
    return performMove(repo, nowMs, today, removed.oid ?? '', room.id, by, null)
  }
  const n = nights ?? (input.rows > 1 ? Math.min(60, input.rows) : 1), to = addDays(date, n)
  const clash = taken(all, null, room.id, date, to)
  if (clash) return fail(409, 'taken', `${where(room.id)} already has ${clash.label || 'a guest'} on ${clash.from > date ? 'the night of ' + clash.from : 'these nights'}. Type ">${Math.max(1, Math.round((Date.parse(clash.from) - Date.parse(date)) / 86_400_000))}" after the details to stop before it.`)
  const add: BoardEdit = { id: `add-${randomToken(8)}`, kind: 'add', roomId: room.id, from: date, to, text, at: nowMs, by }
  edits.push(add)
  const keep = [...recent, { kind: 'add' as const, first: text.split('\n')[0], from: date, roomId: room.id, at: nowMs, add }]
  return finish(`${text.split('\n')[0]} added in ${where(room.id)}, ${date} to ${to} (${n} night${n === 1 ? '' : 's'}).`, keep)
}

/** Undo one thing staff typed on the board: an added stay disappears, an edit or a removal is taken back. */
export async function undoBoardEdit(repo: Repository, nowMs: number, today: string, id: string, by: string, actorId: string | null): Promise<EditResult> {
  const edits = await repo.setting<BoardEdit[]>('board_edits', [])
  const k = edits.findIndex((e) => e.id === id)
  if (k < 0) return fail(404, 'gone', 'That change is already gone.')
  const e = edits[k]; edits.splice(k, 1)
  if (e.kind === 'remove') for (let j = edits.length - 1; j >= 0; j--) { const o = edits[j]; if (o.kind === 'remove' && (o.group === e.id || (e.group && (o.group === e.group || o.id === e.group)))) edits.splice(j, 1) }
  await repo.putSetting('board_edits', edits, actorId)
  const text = e.kind === 'add' ? `The stay "${e.text.split('\n')[0]}" added on the board (${e.from} to ${e.to}) was taken away.` : `${e.label || 'A stay'}: the board ${e.kind === 'remove' ? 'removal' : 'edit'} was undone.`
  await note(repo, nowMs, by, text, actorId)
  return { ok: true, text, report: await refreshConflicts(repo, nowMs, today, true) }
}
