// Changes staff make to stays: moving one to another room, and what they type in the staff board's month grid (a new stay, new words or a
// new check-out, a removal). They are laid over what the sheets and the site say (see moves.ts); the sheets themselves are never edited.
import { addDays, editFloor, EDIT_BACK_DAYS, nightsOverlap } from '@atelevi/domain/dates'
import { gatherStays, refreshConflicts, sameBooking, type Item } from './conflicts'
import { addLog, moveId, type BoardEdit, type MoveLogEntry, type StayMove } from './moves'
import { archiveStays } from './archive'
import { isStayKey, readLedger, stayKey } from '@atelevi/domain/ledger'
import { readPayments } from '@atelevi/domain/payments'
import type { Repository } from './repository'
import { randomToken } from './staff'

export type EditResult = { ok: true; text: string; report?: unknown } | { ok: false; status: number; code: string; message: string }
const fail = (status: number, code: string, message: string): EditResult => ({ ok: false, status, code, message })
const overlaps = nightsOverlap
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
      const next: BoardEdit = { id: prev?.id ?? `ed-${randomToken(8)}`, kind: 'edit', target: me.oid ?? '', ...(textChanged ? { text } : prev?.text ? { text: prev.text } : {}), ...(prev?.from ? { from: prev.from } : {}), ...(to !== me.to || prev?.to ? { to } : {}), label: me.label, at: nowMs, by }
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


// ---------------------------------------------------------------------------------------------------------------------------------
// The planner: staff drag stays about on a timeline. Every change is laid over the sources like the board's edits (nothing is written
// to the sheets), is logged, and can be undone. A site booking's dates belong to its inquiry, so only its room can change here.
// ---------------------------------------------------------------------------------------------------------------------------------
const NIGHTS_MAX = 60
const OLD = `This stay ended more than ${EDIT_BACK_DAYS} days ago, so it is read-only here. Stays that ended in the last ${EDIT_BACK_DAYS} days can still be changed.`
/** a stay's own address (room, check-in, check-out) in its source, read back from its name */
const origin = (oid: string) => { const p = oid.split('|'); return { roomId: p[1] ?? '', from: p[2] ?? '', to: p[3] ?? '' } }
/** the same booking written in other places (a sheet and the second sheet, say) */
const copiesOf = (all: Item[], me: Item) => all.filter((x) => x !== me && x.roomId === me.roomId && overlaps(x, me) && sameBooking(me, x))

/** The name a stay has in the books (where its price and payments hang), found by its overlay name. */
async function bookKeyOf(repo: Repository, today: string, oid: string): Promise<string | null> {
  const s = (await archiveStays(repo, today, true)).stays.find((x) => (x as { oid?: string }).oid === oid)
  return s ? stayKey(s.roomId, s.from, s.to, (s.who || s.text.split('\n')[0] || '').trim()) : null
}
/** A stay changed room or dates, so its book key changed: carry its price and payments to the new key. */
async function carryBooks(repo: Repository, from: string | null, to: string | null, actorId: string | null): Promise<void> {
  if (!from || !to || from === to || !isStayKey(from) || !isStayKey(to)) return
  const ledger = readLedger(await repo.setting('ledger', {}))
  if (ledger[from] && !ledger[to]) { ledger[to] = ledger[from]; delete ledger[from]; await repo.putSetting('ledger', ledger, actorId) }
  const book = readPayments(await repo.setting('payments', {}))
  if (book.items.some((p) => p.inquiryId === from) || book.verified[from]) {
    for (const p of book.items) if (p.inquiryId === from) p.inquiryId = to
    if (book.verified[from] && !book.verified[to]) { book.verified[to] = book.verified[from]; delete book.verified[from] }
    await repo.putSetting('payments', book, actorId)
  }
}
const planOk = (g: Awaited<ReturnType<typeof gatherStays>>, roomId: string) => g.roomInfo.some((r) => r.id === roomId)

export interface StayPatch { roomId?: string; from?: string; to?: string }
export type PlannerResult = EditResult & { id?: string; before?: { roomId: string; from: string; to: string }; editId?: string; restore?: { roomId: string; from: string; to: string; text: string } }

/** Move a stay to another room, shift it, or change its first or last night. */
export async function plannerEdit(repo: Repository, nowMs: number, today: string, id: string, patch: StayPatch, by: string, actorId: string | null): Promise<PlannerResult> {
  const g = await gatherStays(repo, today, true), all = allOf(g), me = all.find((i) => i.oid === id)
  if (!me) return fail(404, 'gone', 'That stay is not listed any more. Refresh the planner.')
  const floor = editFloor(today)
  if (me.to <= floor) return fail(409, 'finished', OLD)
  const roomId = patch.roomId ?? me.roomId, from = patch.from ?? me.from, to = patch.to ?? me.to
  if (!ISO.test(from) || !ISO.test(to)) return fail(400, 'bad-request', 'Those dates are not valid.')
  if (to <= from) return fail(400, 'dates', 'The check-out must be after the check-in.')
  if ((from !== me.from && from < floor) || to <= floor) return fail(409, 'finished', OLD)
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > NIGHTS_MAX) return fail(400, 'dates', `A stay can be at most ${NIGHTS_MAX} nights.`)
  if (!planOk(g, roomId)) return fail(400, 'room', 'Choose a room from the list.')
  const dates = from !== me.from || to !== me.to, room = roomId !== me.roomId
  if (!dates && !room) return { ok: true, text: 'Nothing changed.' }
  const group = [me, ...copiesOf(all, me)]
  if (dates && group.some((x) => x.src === 'site')) return fail(409, 'site-dates', 'This is a booking from the site. Change its dates on the inquiry, so the guest\'s price and the books stay right.')
  const clash = all.find((i) => !group.includes(i) && i.roomId === roomId && overlaps(i, { from, to }))
  if (clash) return fail(409, 'taken', `${g.roomName(roomId)} already has ${clash.first || clash.label || 'a guest'} from ${clash.from} to ${clash.to}.`)
  const before = { roomId: me.roomId, from: me.from, to: me.to }
  const oldKey = await bookKeyOf(repo, today, me.oid ?? '')
  const edits = g.edits.slice()
  let moves = g.moves.slice(), newId = me.oid ?? ''
  if (me.src === 'board') {
    // a stay typed in the planner or on the board: its own record is changed
    const k = edits.findIndex((e) => e.kind === 'add' && e.id === me.ident)
    if (k < 0) return fail(404, 'gone', 'That stay is not listed any more. Refresh the planner.')
    const a = edits[k] as Extract<BoardEdit, { kind: 'add' }>
    edits[k] = { ...a, roomId, from, to }
    moves = moves.filter((m) => m.id !== me.oid)
    newId = moveId('board', roomId, from, to, a.id)
  } else {
    for (const x of group) {
      const o = origin(x.oid ?? '')
      if (dates) {
        const k = edits.findIndex((e) => e.kind === 'edit' && e.target === x.oid), prev = k >= 0 ? (edits[k] as Extract<BoardEdit, { kind: 'edit' }>) : null
        const next: BoardEdit = { id: prev?.id ?? `ed-${randomToken(8)}`, kind: 'edit', target: x.oid ?? '', ...(prev?.text ? { text: prev.text } : {}), ...(from !== o.from ? { from } : {}), ...(to !== o.to ? { to } : {}), label: x.label, at: nowMs, by }
        const empty = !next.text && !next.from && !next.to
        if (k >= 0) { if (empty) edits.splice(k, 1); else edits[k] = next } else if (!empty) edits.push(next)
      }
      if (room) {
        const original = x.was ?? x.roomId
        moves = moves.filter((m) => m.id !== x.oid)
        if (roomId !== original) moves.push({ id: x.oid ?? '', src: x.src, roomId: original, from: o.from, to: o.to, ident: x.ident ?? '', label: x.label, toRoom: roomId, at: nowMs, by })
      }
    }
  }
  await repo.putSetting('board_edits', edits, actorId); await repo.putSetting('stay_moves', moves, actorId)
  await carryBooks(repo, oldKey, await bookKeyOf(repo, today, newId), actorId)
  const who = me.first || me.label || 'A stay'
  const bits = [room ? `moved from ${g.roomName(me.roomId)} to ${g.roomName(roomId)}` : '', dates ? `now ${from} to ${to}` : ''].filter(Boolean).join(', ')
  const text = `${who} (${me.from} to ${me.to}): ${bits}.`
  await note(repo, nowMs, by, text, actorId)
  return { ok: true, text, id: newId, before, report: await refreshConflicts(repo, nowMs, today, true) }
}

/** Add a booking by dragging across free nights. It closes the dates for guests like any stay on the board. */
export async function plannerAdd(repo: Repository, nowMs: number, today: string, b: { roomId: string; from: string; to: string; text: string; cents: number | null }, by: string, actorId: string | null): Promise<PlannerResult> {
  const g = await gatherStays(repo, today, true), all = allOf(g)
  if (!planOk(g, b.roomId)) return fail(400, 'room', 'Choose a room from the list.')
  if (!ISO.test(b.from) || !ISO.test(b.to) || b.to <= b.from) return fail(400, 'dates', 'The check-out must be after the check-in.')
  if ((Date.parse(b.to) - Date.parse(b.from)) / 86_400_000 > NIGHTS_MAX) return fail(400, 'dates', `A stay can be at most ${NIGHTS_MAX} nights.`)
  if (b.from < editFloor(today)) return fail(400, 'dates', `Pick dates from the last ${EDIT_BACK_DAYS} days on. Older days are read-only.`)
  const clash = taken(all, null, b.roomId, b.from, b.to)
  if (clash) return fail(409, 'taken', `${g.roomName(b.roomId)} already has ${clash.first || clash.label || 'a guest'} from ${clash.from} to ${clash.to}.`)
  const add: BoardEdit = { id: `add-${randomToken(8)}`, kind: 'add', roomId: b.roomId, from: b.from, to: b.to, text: b.text, at: nowMs, by }
  await repo.putSetting('board_edits', [...g.edits, add], actorId)
  const id = moveId('board', b.roomId, b.from, b.to, add.id)
  if (b.cents != null) {
    const key = await bookKeyOf(repo, today, id)
    if (key) { const ledger = readLedger(await repo.setting('ledger', {})); ledger[key] = { ...(ledger[key] ?? {}), cents: b.cents, by, at: nowMs }; await repo.putSetting('ledger', ledger, actorId) }
  }
  const text = `${b.text.split('\n')[0]} added in ${g.roomName(b.roomId)}, ${b.from} to ${b.to}.`
  await note(repo, nowMs, by, text, actorId)
  return { ok: true, text, id, editId: add.id, report: await refreshConflicts(repo, nowMs, today, true) }
}

/** Take a stay off the planner. A booking with money recorded on it stays until its payments are cleared. */
export async function plannerRemove(repo: Repository, nowMs: number, today: string, id: string, by: string, actorId: string | null): Promise<PlannerResult> {
  const g = await gatherStays(repo, today, true), all = allOf(g), me = all.find((i) => i.oid === id)
  if (!me) return fail(404, 'gone', 'That stay is not listed any more. Refresh the planner.')
  if (me.to <= editFloor(today)) return fail(409, 'finished', OLD)
  const group = [me, ...copiesOf(all, me)]
  if (group.some((x) => x.src === 'site')) return fail(409, 'site-remove', 'This is a booking from the site. Change its status on the inquiry (for example to Cancelled).')
  const key = await bookKeyOf(repo, today, me.oid ?? '')
  if (key && readPayments(await repo.setting('payments', {})).items.some((p) => p.inquiryId === key)) return fail(409, 'has-payments', 'This booking has payments recorded. Remove them in Balances first.')
  const edits = g.edits.slice(), who = me.first || me.label || 'A stay'
  let editId: string | undefined, restore: PlannerResult['restore']
  if (me.src === 'board') {
    const k = edits.findIndex((e) => e.kind === 'add' && e.id === me.ident)
    if (k < 0) return fail(404, 'gone', 'That stay is not listed any more. Refresh the planner.')
    const a = edits[k] as Extract<BoardEdit, { kind: 'add' }>
    restore = { roomId: a.roomId, from: a.from, to: a.to, text: a.text }
    edits.splice(k, 1)
  } else {
    const gid = `rm-${randomToken(8)}`; editId = gid
    edits.push({ id: gid, kind: 'remove', target: me.oid ?? '', label: me.label, at: nowMs, by })
    for (const x of group.slice(1)) if (x.src !== 'board' && !edits.some((e) => e.kind === 'remove' && e.target === x.oid)) edits.push({ id: `rm-${randomToken(8)}`, kind: 'remove', target: x.oid ?? '', label: x.label, at: nowMs, by, group: gid })
  }
  await repo.putSetting('board_edits', edits, actorId)
  await repo.putSetting('stay_moves', g.moves.filter((m) => m.id !== me.oid), actorId)
  const text = `${who} (${me.from} to ${me.to}) was taken off the planner in ${g.roomName(me.roomId)}.`
  await note(repo, nowMs, by, text, actorId)
  return { ok: true, text, ...(editId ? { editId } : {}), ...(restore ? { restore } : {}), report: await refreshConflicts(repo, nowMs, today, true) }
}
