// The planner's routes: one view, and four changes (move or resize, add, remove, undo). Rules live in stayedit.ts; this only reads the request.
import { todayIso } from '@atelevi/domain/dates'
import { err, json } from './http'
import { plannerView } from './planner'
import { plannerAdd, plannerEdit, plannerRemove, undoBoardEdit, type EditResult } from './stayedit'
import { body, plannerAddBody, plannerRemoveBody, plannerStayBody, plannerUndoBody } from './validate'
import type { Profile } from './repository'
import type { Deps } from './handler'

/** an edit result as a response; the planner adds what its undo needs */
export const editReply = (r: EditResult): Response => r.ok ? json({ ok: true, text: r.text, moves: undefined, report: r.report ?? null }) : err(r.status, r.code, { message: r.message })

export async function plannerRoutes(deps: Deps, now: () => number, req: Request, path: string, self: Profile): Promise<Response | null> {
  if (!path.startsWith('/api/staff/planner')) return null
  const { repo } = deps
  if (path === '/api/staff/planner' && req.method === 'GET') return json(await plannerView(repo, todayIso(now())))
  if (req.method !== 'POST') return null
  if (!deps.allow(`${self.id}:planner`)) return err(429, 'slow-down', { message: 'Too many changes at once. Try again in a moment.' })
  const by = self.displayName ?? self.username ?? 'staff', today = todayIso(now())
  const done = (r: Awaited<ReturnType<typeof plannerEdit>>) => (r.ok ? json({ ok: true, text: r.text, id: r.id ?? null, before: r.before ?? null, editId: r.editId ?? null, restore: r.restore ?? null }) : editReply(r))
  if (path === '/api/staff/planner/stay') { const b = plannerStayBody(await body(req)); return done(await plannerEdit(repo, now(), today, b.id, b, by, self.id)) }
  if (path === '/api/staff/planner/add') { const b = plannerAddBody(await body(req)); return done(await plannerAdd(repo, now(), today, b, by, self.id)) }
  if (path === '/api/staff/planner/remove') { const b = plannerRemoveBody(await body(req)); return done(await plannerRemove(repo, now(), today, b.id, by, self.id)) }
  if (path === '/api/staff/planner/undo') { const b = plannerUndoBody(await body(req)); return done(await undoBoardEdit(repo, now(), today, b.editId, by, self.id)) }
  return null
}
