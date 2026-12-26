// Nightly copy of the important data into a private backup spreadsheet, through a small Google Apps Script web app
// (scripts/apps-script/backup.gs). It is a readable copy for the owners, not something the site restores from.
// What is copied: inquiries, rooms and rates, prices, other site settings, people (no emails, no passwords), the change log.
// What never is: the staff sheet link (it holds a key), passwords, session data, guest page visits.
import type { Repository } from './repository'

export interface BackupTarget { url: string; secret: string }
export interface BackupTab { name: string; header: string[]; rows: (string | number)[][] }
export interface BackupStatus { at: number; ok: boolean; tabs: { name: string; rows: number }[]; error: string | null }

const MANILA = 'Asia/Manila'
/** "2026-12-06 03:00" in Philippine time, the way staff read it in the sheet. */
export const manilaStamp = (ms: number) => new Date(ms).toLocaleString('sv-SE', { timeZone: MANILA }).slice(0, 16)
const manilaParts = (ms: number) => { const [d, t] = manilaStamp(ms).split(' '); const [h, m] = t.split(':').map(Number); return { day: d, hour: h, minute: m } }

/** A cell that starts with = + - @ would be read as a formula by the sheet; keep guest-typed text as plain text. */
export function safeCell(v: unknown): string | number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : ''
  if (v == null) return ''
  let s = typeof v === 'string' ? v : typeof v === 'boolean' ? (v ? 'yes' : 'no') : JSON.stringify(v)
  if (s.length > 40_000) s = s.slice(0, 40_000) + '…'
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}
const tab = (name: string, header: string[], rows: unknown[][]): BackupTab => ({ name, header, rows: rows.map((r) => r.map(safeCell)) })

type Room = { id: string; name?: string; floorNote?: string; tagline?: string; description?: string; bed?: string; size?: string; visible?: boolean; badge?: string; photos?: string[] }

export async function collectBackup(repo: Repository, nowMs: number): Promise<BackupTab[]> {
  const names = new Map((await repo.roomNames()).map((r) => [r.id, r.name]))
  const nm = (id: string) => names.get(id) ?? id

  // inquiries, newest first, in pages
  const inquiries = []
  for (let before: number | undefined; inquiries.length < 5000;) {
    const page = await repo.listInquiries({ limit: 500, before, allHotels: true })
    inquiries.push(...page)
    if (page.length < 500) break
    before = page[page.length - 1].createdAt
  }
  const inq = tab('Inquiries', ['Reference', 'Received (PH time)', 'Status', 'Check-in', 'Check-out', 'Nights', 'Adults', 'Kids (ages)', 'Rooms', 'Total (₱)', 'Promo', 'Guest request', 'Guest Messenger name', 'Price version', 'Hotel'],
    inquiries.map((i) => [i.refCode, manilaStamp(i.createdAt), i.status, i.checkIn, i.checkOut, i.quote.nights, i.adults, i.kids.join(', '),
      i.selection.map((r) => `${nm(r.roomId)} (${r.adults}${r.extra ? `+${r.extra}` : ''})`).join('; '), i.total, i.promoCode ?? '', i.request ?? '', i.messengerName ?? '', i.quote.settingsVersion, i.hotelId ?? 'atelevi']))

  const { version, settings } = await repo.livePrices()
  const content = await repo.setting<Room[]>('room_content', [])
  const meta = await repo.setting<Record<string, { label?: string; category?: string }>>('room_meta', {})
  const sheetNames = (await repo.setting<{ names?: Record<string, string> }>('sheet', {})).names ?? {}
  const price = new Map(settings.rooms.map((r) => [r.id, r]))
  const unitOf = new Map(settings.rooms.flatMap((r) => (r.units ?? []).map((u) => [u, r.id] as const)))
  // every real room, in the order guests see them
  const ids = [...new Set([...content.map((c) => c.id), ...names.keys()])]
  const rooms = tab('Rooms', ['Order', 'Room id', 'Name', 'Admin label', 'Category', 'Shown to guests', 'Badge', 'Sleeps', 'Extra persons', 'Extra person fee (₱)', 'Most kids', 'Identical to', 'Name in the sheet', 'Floor note', 'Tagline', 'Bed', 'Size', 'Photos', 'Description'],
    ids.map((id, n) => { const c = content.find((x) => x.id === id), p = price.get(id) ?? price.get(unitOf.get(id) ?? ''); return [n + 1, id, c?.name ?? nm(id), meta[id]?.label ?? '', meta[id]?.category ?? '', c?.visible ? 'yes' : 'no', c?.badge ?? '', p?.capacity ?? '', p?.maxExtra ?? '', p?.extraFee ?? '', p?.maxKids ?? '', unitOf.has(id) ? nm(unitOf.get(id)!) : '', sheetNames[id] ?? '', c?.floorNote ?? '', c?.tagline ?? '', c?.bed ?? '', c?.size ?? '', c?.photos?.length ?? 0, c?.description ?? ''] }))
  const rates = tab('Rates', ['Room', 'Guests', 'Price per night (₱)'],
    settings.rooms.flatMap((r) => Object.entries(r.rates).map(([g, v]) => [nm(r.id), Number(g), v])))
  // the full live prices as text, so they can be put back exactly: split into cells of 30,000 characters
  const json = JSON.stringify(settings), parts: string[][] = []
  for (let i = 0; i < json.length; i += 30_000) parts.push([String(parts.length + 1), json.slice(i, i + 30_000)])
  const prices = tab(`Prices v${version}`.slice(0, 30), ['Part', 'Live prices as JSON (join the parts in order)'], parts.length ? parts : [['1', '{}']])

  const other = await Promise.all(['site', 'contact', 'maintenance', 'closures', 'room_meta'].map(async (k) => [k, JSON.stringify(await repo.setting<unknown>(k, null))]))
  const settingsTab = tab('Settings', ['Setting', 'Value (JSON)'], other)

  const people = tab('People', ['Name', 'Username', 'Role', 'Sign-in', 'Active', 'Last sign-in (PH time)'],
    (await repo.listProfiles()).sort((a, b) => a.createdAt - b.createdAt).map((p) => [p.displayName, p.username, p.role === 'super' ? 'Super admin' : 'Admin', p.provider, p.active ? 'yes' : 'no', p.lastSignIn ? manilaStamp(p.lastSignIn) : '']))
  const log = tab('Change log', ['Time (PH time)', 'Who', 'Action', 'Target', 'Detail'],
    (await repo.listAudit(500)).map((a) => [manilaStamp(a.at), a.by ?? '', a.action, a.target ?? '', a.detail == null ? '' : JSON.stringify(a.detail)]))
  const info = tab('Backup info', ['What', 'Value'], [['Backed up at (PH time)', manilaStamp(nowMs)], ['Inquiries', inquiries.length], ['Rooms', ids.length], ['Live price version', version], ['Note', 'A readable copy for the owners. The Rates and Prices tabs hold the live prices.']])
  // the hotels (no contacts or private notes: those stay in the database)
  const hotelsTab = tab('Hotels', ['Hotel id', 'Name', 'Area', 'Mode', 'Markup %', 'Markup ₱ per night', 'Shown to guests'],
    (await repo.hotels()).map((h) => [h.id, h.name, h.area, h.mode === 'live' ? 'Live' : 'On request', h.markupPct, h.markupFixed, h.active ? 'yes' : 'no']))
  return [info, inq, rooms, rates, prices, settingsTab, people, log, hotelsTab]
}

/** Send one tab; the script replaces that tab's contents. */
export async function postTab(target: BackupTarget, t: BackupTab, f: typeof fetch = (i, n) => fetch(i, n)): Promise<number> {
  const res = await f(target.url.trim(), { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: target.secret.trim(), ...t }), redirect: 'follow', signal: AbortSignal.timeout(25_000) })
  const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; rows?: number }
  if (!res.ok || out.ok !== true) throw new Error(out.error ? `${t.name}: ${out.error}` : `${t.name}: the backup script did not accept it (${res.status})`)
  return out.rows ?? t.rows.length
}

/** Copy everything to the backup sheet and remember how it went. The old copy of a tab stays if that tab fails. */
export async function runBackup(repo: Repository, target: BackupTarget, nowMs: number, f?: typeof fetch): Promise<BackupStatus> {
  const status: BackupStatus = { at: nowMs, ok: false, tabs: [], error: null }
  try {
    for (const t of await collectBackup(repo, nowMs)) { await postTab(target, t, f); status.tabs.push({ name: t.name, rows: t.rows.length }) }
    status.ok = true
  } catch (e) { status.error = e instanceof Error ? e.message.slice(0, 300) : 'The backup failed.' }
  await repo.putSetting('backup_status', status, null)
  return status
}

/** Called every minute by the cron: runs once a night between 03:00 and 03:10 Philippine time, retrying within that window if it failed. */
export async function backupIfDue(repo: Repository, target: BackupTarget | undefined, nowMs: number, f?: typeof fetch): Promise<BackupStatus | null> {
  if (!target?.url || !target.secret) return null
  const p = manilaParts(nowMs)
  if (p.hour !== 3 || p.minute >= 10) return null
  const last = await repo.setting<BackupStatus | null>('backup_status', null)
  if (last?.ok && manilaParts(last.at).day === p.day) return null
  return runBackup(repo, target, nowMs, f)
}
