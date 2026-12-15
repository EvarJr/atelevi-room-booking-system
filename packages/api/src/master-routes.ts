// The master switch's routes (owner only): is the site, or are the two sheets, the final truth for bookings.
import { todayIso } from '@atelevi/domain/dates'
import { err, json } from './http'
import { syncBoard } from './board'
import { readMaster } from './master'
import { syncGrid } from './grid'
import { syncSheet } from './sheet'
import { body, masterBody } from './validate'
import type { Profile } from './repository'
import type { Deps } from './handler'

export async function masterRoutes(deps: Deps, now: () => number, req: Request, path: string, self: Profile): Promise<Response | null> {
  if (path !== '/api/admin/master') return null
  const { repo } = deps
  // the master switch: is the site, or are the two sheets, the final truth for bookings
  const masterInfo = async () => {
    const all = await repo.settingsOf(['master', 'board', 'board_edit', 'sheet_status', 'grid_status', 'sheet', 'grid', 'sheet_stays', 'grid_stays'])
    const ok = (s: unknown) => !!(s as { ok?: boolean } | null)?.ok
    return {
      master: readMaster(all.master),
      board: { connected: !!(all.board as { url?: string } | undefined)?.url, editing: !!(all.board_edit as { key?: string } | undefined)?.key },
      sheet1: { connected: !!(all.sheet as { url?: string } | undefined)?.url, lastRead: (all.sheet_status as { at?: number } | null)?.at ?? null, healthy: ok(all.sheet_status), stays: ((all.sheet_stays ?? []) as unknown[]).length },
      sheet2: { connected: !!(all.grid as { url?: string } | undefined)?.url, lastRead: (all.grid_status as { at?: number } | null)?.at ?? null, healthy: ok(all.grid_status), stays: ((all.grid_stays ?? []) as unknown[]).length },
    }
  }
  if (path === '/api/admin/master' && req.method === 'GET') return json(await masterInfo())
  if (path === '/api/admin/master' && req.method === 'PUT') {
    const b = masterBody(await body(req)), cur = await masterInfo()
    if (b.on === cur.master.on) return json({ ...cur, fresh: null })
    let fresh: { sheet1: boolean | null; sheet2: boolean | null } | null = null
    if (b.on) {
      if (!cur.board.connected) return err(409, 'no-board', { message: 'Connect the staff board first, so staff have a sheet to work in once the old sheets stop counting.' })
      // one last read of both sheets, so what the site keeps is as new as it can be
      const f = deps.fetcher ?? fetch, t = now(), day = todayIso(t)
      const s1 = cur.sheet1.connected ? await syncSheet(repo, f, t, day).catch(() => null) : null
      const s2 = cur.sheet2.connected ? await syncGrid(repo, f, t, day, true).catch(() => null) : null
      fresh = { sheet1: cur.sheet1.connected ? !!s1?.ok : null, sheet2: cur.sheet2.connected ? !!s2?.ok : null }
    }
    await repo.putSetting('master', { on: b.on, since: now(), by: self.displayName ?? self.username ?? 'owner' }, self.id)
    await repo.audit(self.id, b.on ? 'master.on' : 'master.off', b.on ? 'The site is the final truth' : 'The sheets are read again', { fresh })
    if (b.on) await syncBoard(repo, deps.fetcher ?? fetch, now(), todayIso(now()), true).catch(() => null)
    return json({ ...(await masterInfo()), fresh })
  }

  return null
}
