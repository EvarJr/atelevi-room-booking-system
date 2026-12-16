import { collectEvents, fingerprint, type BoardStay } from './calendar'
import { histOid, layerOf, type BoardEdit, type StayMove } from './moves'
import type { Repository } from './repository'
import { sheetUrlOk } from './sheet'

/** The staff board: a spreadsheet the site writes, in the shape of the booking sheet (dates down the side, rooms across the top). */
export interface BoardConfig { url: string }
export const DEFAULT_BOARD: BoardConfig = { url: '' }
export interface BoardStatus { at: number; ok: boolean; stays: number; months: number; rebuilt: number; pending: number; error: string | null; hash: string | null }

const SYNC_GAP_MS = 50_000
const RESEND_MS = 6 * 3_600_000
export const BOARD_MONTHS = 12
export const HIST_CAP = 6000

/** "2026-12" and the 11 months after it. */
export function boardMonths(todayIso: string, n = BOARD_MONTHS): string[] {
  let y = +todayIso.slice(0, 4), m = +todayIso.slice(5, 7)
  const out: string[] = []
  for (let i = 0; i < n; i++) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++ } }
  return out
}

const sig = (b: BoardStay) => `${b.roomId}|${b.from}|${b.to}|${b.text.split('\n')[0].toLowerCase()}`

/**
 * What the board script needs: the rooms in their order, and every booking that touches the months shown.
 * The sheets stop listing a stay once it is over, so a stay that has finished this month is remembered here until the month ends:
 * redrawing the month never erases the days that already passed.
 */
export async function boardPayload(repo: Repository, todayIso: string, collect: (todayIso: string) => ReturnType<typeof collectEvents> = (t) => collectEvents(repo, t), hist0?: BoardStay[], withMoves = false, everything = false) {
  const { rooms, board, movable } = await collect(todayIso)
  const monthStart = `${todayIso.slice(0, 7)}-01`
  const before = hist0 ?? await repo.setting<BoardStay[]>('board_hist', [])
  const kept = new Map<string, BoardStay>()
  // Every finished stay is remembered for good (oldest dropped past the cap), so the books keep past months once the sheets stop listing them.
  for (const b of before) kept.set(sig(b), b)
  for (const b of board) if (b.to <= todayIso) kept.set(sig(b), b)
  // an older copy of a stay that is still listed (its words changed, say) is replaced by the live one, never kept beside it
  const liveOid = new Set(board.map((b) => b.oid).filter(Boolean) as string[])
  for (const [k, b] of kept) if (liveOid.has(histOid(b)) && !board.some((x) => sig(x) === k)) kept.delete(k)
  const hist = [...kept.values()].sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0)).slice(-HIST_CAP)
  if (JSON.stringify(hist) !== JSON.stringify(before)) await repo.putSetting('board_hist', hist, null)
  // What staff changed on the board applies to the remembered stays too, or a finished stay they deleted would come straight back from this memory.
  const [edits, moves] = await Promise.all([repo.setting<BoardEdit[]>('board_edits', []), repo.setting<StayMove[]>('stay_moves', [])])
  const gone = new Set(edits.filter((e) => e.kind === 'remove').map((e) => e.target))
  const typedIds = new Set(edits.filter((e) => e.kind === 'add').map((e) => e.id))
  const merged = new Map<string, BoardStay>()
  for (const b of hist) {
    const o = histOid(b)
    if (gone.has(o) || liveOid.has(o) || (b.src === 'board' && !typedIds.has(b.key.replace(/^board:/, '')))) continue
    // room, dates and words: a finished stay shows what staff changed on it, even after its source stopped listing it
    const ly = layerOf(moves, edits, o, b.roomId, b.from, b.to), text = ly.text
    merged.set(sig(b), { ...b, roomId: ly.roomId, from: ly.from, to: ly.to, ...(text ? { text, who: text.split('\n')[0].trim() } : {}) })
  }
  for (const b of board) merged.set(sig(b), b)
  const months = boardMonths(todayIso), first = `${months[0]}-01`, [ly, lm] = months[months.length - 1].split('-').map(Number)
  const end = `${lm === 12 ? ly + 1 : ly}-${String(lm === 12 ? 1 : lm + 1).padStart(2, '0')}-01`
  const stays: BoardStay[] = [...merged.values()].filter((b) => b.to > b.from && (everything || (b.to > first && b.from < end))).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.key < b.key ? -1 : 1))
  return { today: todayIso, months, rooms, stays, ...(withMoves ? { movable } : {}) }
}

/** Send the merged bookings to the board script. It rewrites only the month tabs whose bookings changed; the others stay as they are. */
export async function syncBoard(repo: Repository, fetcher: typeof fetch, nowMs: number, todayIso: string, force = false, collect?: (todayIso: string) => ReturnType<typeof collectEvents>): Promise<BoardStatus | null> {
  const all = await repo.settingsOf(['board', 'board_status', 'board_hist', 'board_edit']) // one read for the four
  const cfg = { ...DEFAULT_BOARD, ...((all.board ?? {}) as Partial<BoardConfig>) }
  if (!cfg.url) return null
  const last = (all.board_status ?? null) as BoardStatus | null
  if (!force && last && nowMs - last.at < SYNC_GAP_MS) return null
  const payload = await boardPayload(repo, todayIso, collect, (all.board_hist ?? []) as BoardStay[], !!(all.board_edit as { key?: string } | undefined)?.key)
  const hash = fingerprint(payload)
  if (!force && last?.ok && last.hash === hash && nowMs - last.at < RESEND_MS) return null
  const status: BoardStatus = { at: nowMs, ok: false, stays: payload.stays.length, months: payload.months.length, rebuilt: 0, pending: 0, error: null, hash: null }
  try {
    if (!cfg.url.startsWith('https://script.google.com/') || !sheetUrlOk(cfg.url)) throw new Error('Use your Apps Script web app link (https://script.google.com/...).')
    const res = await fetcher(cfg.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow', signal: AbortSignal.timeout(25_000) })
    const text = await res.text()
    if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Google sent a web page, not an answer. Check the script link and that it is deployed for Anyone.')
    const out = (() => { try { return JSON.parse(text) as { ok?: boolean; error?: string; rebuilt?: number; pending?: number } } catch { return {} as { ok?: boolean; error?: string; rebuilt?: number; pending?: number } } })()
    if (!res.ok || out.ok !== true) throw new Error(out.error ? String(out.error).slice(0, 200) : `the board script did not accept it (${res.status})`)
    Object.assign(status, { ok: true, rebuilt: out.rebuilt ?? 0, pending: out.pending ?? 0 })
    status.hash = status.pending > 0 ? null : hash // a big first run is finished over the next minutes
  } catch (e) { status.error = e instanceof Error ? e.message.slice(0, 300) : 'The board could not be updated.' }
  await repo.putSetting('board_status', status, null)
  return status
}
