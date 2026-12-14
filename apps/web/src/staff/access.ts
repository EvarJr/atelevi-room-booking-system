import { can, type Area } from '@atelevi/domain/roles'
import { staffSession } from './session'

/** What the signed-in person may do. This only decides what to show; the server refuses everything else on its own. */
export function useAccess() {
  const ss = staffSession.use()
  const user = ss.phase === 'in' ? ss.user : null
  const owner = user?.role === 'super'
  return { owner, job: user?.job ?? null, can: (area: Area, need: 'view' | 'edit' = 'view') => !!owner || (!!user && can(user.grants, area, need)) }
}
