// Room check routes. Who may use them is decided before this (needFor in the domain): the checklist's "Room check" for the page, owners only for the sheet connection.
import { todayIso } from '@atelevi/domain/dates'
import { cleanMark } from '@atelevi/domain/roomcheck'
import { err, json } from './http'
import { isDay, dayRows, roomCheckAlerts, saveManual, syncRoomChecks, type RoomCheckSheetConfig, type RoomCheckSheetStatus } from './roomcheck'
import { body, boardBody, BadRequest } from './validate'
import type { Profile } from './repository'
import type { Deps } from './handler'

export async function roomCheckRoutes(deps: Deps, now: () => number, req: Request, path: string, self: Profile): Promise<Response | null> {
  if (path !== '/api/admin/roomcheck' && !path.startsWith('/api/admin/roomcheck/')) return null
  const { repo } = deps, today = todayIso(now()), by = self.displayName ?? self.username ?? 'staff'
  if (path === '/api/admin/roomcheck' && req.method === 'GET') {
    const day = new URL(req.url).searchParams.get('day') ?? today
    if (!isDay(day)) return err(400, 'bad-day', { message: 'Use a date like 2027-01-31.' })
    return json({ day, today, rows: await dayRows(repo, today, day, by, now()) })
  }
  if (path === '/api/admin/roomcheck/alerts' && req.method === 'GET') return json(await roomCheckAlerts(repo, today))
  if (path === '/api/admin/roomcheck' && req.method === 'PUT') {
    if (!deps.allow(`${self.id}:roomcheck`)) return err(429, 'slow-down', { message: 'Too many changes at once. Try again in a moment.' })
    const o = (await body(req)) as { day?: unknown; roomId?: unknown; manual?: unknown; note?: unknown }
    if (!isDay(o.day)) throw new BadRequest('day', 'Use a date like 2027-01-31.')
    if (typeof o.roomId !== 'string' || !o.roomId || o.roomId.length > 60) throw new BadRequest('roomId', 'Pick a room.')
    if (o.day > today) throw new BadRequest('day', 'A room can only be checked for today or a day that has passed.')
    const mark = cleanMark(o.manual)
    if (!mark) throw new BadRequest('manual', 'Say whether the room is occupied, vacant or closed.')
    const note = typeof o.note === 'string' ? o.note.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    const row = await saveManual(repo, today, o.day, o.roomId, mark, note, by, self.id, now())
    if (!row) return err(404, 'no-room', { message: 'That room is not in the list.' })
    await repo.audit(self.id, 'roomcheck.save', `${row.room} ${o.day}: ${row.state}`, { day: o.day, roomId: o.roomId, state: row.state })
    // the sheet follows within a few minutes (the Worker's regular run), so the front desk never waits for Google
    return json({ ok: true, row })
  }
  if (path === '/api/admin/roomcheck/sheet') {
    if (req.method === 'GET') return json({ config: { url: '', ...(await repo.setting<Partial<RoomCheckSheetConfig>>('roomcheck_sheet', {})) }, status: await repo.setting<RoomCheckSheetStatus | null>('roomcheck_status', null) })
    if (req.method === 'PUT') {
      const b = boardBody(await body(req))
      await repo.putSetting('roomcheck_sheet', b, self.id)
      await repo.putSetting('roomcheck_sent', {}, self.id)
      await repo.putSetting('roomcheck_status', { at: 0, ok: false, days: 0, error: null } satisfies RoomCheckSheetStatus, self.id)
      await repo.audit(self.id, 'roomcheck.sheet', 'Room check sheet connection')
      return json({ ok: true })
    }
  }
  if (path === '/api/admin/roomcheck/sheet/sync' && req.method === 'POST') {
    if (!deps.allow(`${self.id}:roomcheck-sync`)) return err(429, 'slow-down')
    const status = await syncRoomChecks(repo, deps.fetcher ?? fetch, now(), today, true)
    await repo.audit(self.id, 'roomcheck.run', status?.ok ? 'ok' : 'failed', { days: status?.days ?? 0 })
    return json({ status })
  }
  return null
}
