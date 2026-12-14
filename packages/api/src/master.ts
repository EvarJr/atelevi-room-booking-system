// The master switch. Off: Sheet 1 and Sheet 2 are read every minute and feed the site (today's setup).
// On: the site's own copy is the final truth. The sheets are no longer read, so typing in them changes nothing; what the site last
// read from them stays as the site's bookings, and staff change bookings on the site or the staff board. Switching off reads the sheets again.
import type { Repository } from './repository'

export interface MasterState { on: boolean; since: number | null; by: string | null }
export const readMaster = (v: unknown): MasterState => {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<MasterState>
  return { on: o.on === true, since: typeof o.since === 'number' ? o.since : null, by: typeof o.by === 'string' ? o.by : null }
}
export const masterOn = async (repo: Repository): Promise<boolean> => readMaster(await repo.setting('master', {})).on
