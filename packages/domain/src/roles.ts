// Who may do what. An Owner (super admin) may do everything. Everyone else has a job, and each job has a checklist:
// for every area of the system, none, view (look only) or edit (look and change).
// The Owner can adjust each job's checklist; the defaults below are what a fresh install starts with.

export const AREAS = ['inquiries', 'calendar', 'planner', 'payments', 'cashier', 'balances', 'verify', 'roomcheck', 'expenses', 'dashboard', 'reports', 'export', 'housekeeping', 'hkahead', 'stock', 'log'] as const
export type Area = (typeof AREAS)[number]
export type Level = 'none' | 'view' | 'edit'
export type Grants = Record<Area, Level>

export const JOBS = ['manager', 'front', 'csr', 'cashier', 'housekeeping', 'auditor'] as const
export type Job = (typeof JOBS)[number]
export const isJob = (v: unknown): v is Job => typeof v === 'string' && (JOBS as readonly string[]).includes(v)

export const JOB_NAME: Record<Job, string> = { manager: 'Manager', front: 'Front desk', csr: 'Customer representative', cashier: 'Cashier / Accountant', housekeeping: 'Housekeeping', auditor: 'Auditor' }
export const JOB_BLURB: Record<Job, string> = {
  manager: 'Runs the day. Sees everything about the business except the owners’ settings.',
  front: 'Answers guests, books rooms and takes payments at check-in. Sees no profit figures.',
  csr: 'Answers guests and quotes. Sees inquiries and the calendar. No payments, no money figures.',
  cashier: 'Handles money: payments, the cash count, expenses and balances.',
  housekeeping: 'Cleaners and the supervisor. Rooms to clean and linen stock only.',
  auditor: 'Looks at everything, changes nothing. For your accountant or a partner.',
}

export const AREA_NAME: Record<Area, string> = {
  inquiries: 'Inquiries', calendar: 'Calendar', planner: 'Planner (move, add and change bookings)', payments: 'Record a payment on a booking', cashier: 'Cashier and cash count (Z-reading)',
  balances: 'Balances and booking prices', verify: 'Verify a booking’s money', roomcheck: 'Room check (the manual record of each room against the system)', expenses: 'Expenses', dashboard: 'Dashboard', reports: 'Reports',
  export: 'Excel download', housekeeping: 'Housekeeping', hkahead: 'Housekeeping: see every upcoming day (without it: yesterday, today and tomorrow only)', stock: 'Linens and stock', log: 'Change log',
}
/** Areas where "edit" makes no sense, so the checklist offers none or yes only. */
export const VIEW_ONLY: readonly Area[] = ['calendar', 'dashboard', 'reports', 'export', 'log', 'hkahead']
/** Areas that are a single yes or no. */
export const YES_NO: readonly Area[] = ['verify']

const all = (l: Level): Grants => Object.fromEntries(AREAS.map((a) => [a, l])) as Grants
const mk = (o: Partial<Grants>): Grants => ({ ...all('none'), ...o })

export const DEFAULT_GRANTS: Record<Job, Grants> = {
  manager: mk({ inquiries: 'edit', calendar: 'view', planner: 'edit', payments: 'edit', cashier: 'edit', balances: 'edit', verify: 'edit', roomcheck: 'edit', expenses: 'edit', dashboard: 'view', reports: 'view', export: 'view', housekeeping: 'edit', hkahead: 'view', stock: 'edit' }),
  front: mk({ inquiries: 'edit', calendar: 'view', planner: 'edit', payments: 'edit', roomcheck: 'edit', housekeeping: 'view', hkahead: 'view' }),
  csr: mk({ inquiries: 'edit', calendar: 'view', planner: 'view' }),
  cashier: mk({ inquiries: 'view', calendar: 'view', payments: 'edit', cashier: 'edit', balances: 'view', expenses: 'edit', export: 'view' }),
  housekeeping: mk({ housekeeping: 'edit', stock: 'edit' }),
  auditor: mk({ inquiries: 'view', calendar: 'view', planner: 'view', payments: 'view', roomcheck: 'view', cashier: 'view', balances: 'view', expenses: 'view', dashboard: 'view', reports: 'view', export: 'view', housekeeping: 'view', hkahead: 'view', stock: 'view', log: 'view' }),
}

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 }
const isLevel = (v: unknown): v is Level => v === 'none' || v === 'view' || v === 'edit'

/** The saved checklists: only what an owner changed. Anything missing or odd falls back to the default. */
export type RoleSettings = Partial<Record<Job, Partial<Grants>>>
export function readRoleSettings(v: unknown): RoleSettings {
  const out: RoleSettings = {}
  if (!v || typeof v !== 'object') return out
  for (const j of JOBS) {
    const row = (v as Record<string, unknown>)[j]
    if (!row || typeof row !== 'object') continue
    const g: Partial<Grants> = {}
    for (const a of AREAS) { const l = (row as Record<string, unknown>)[a]; if (isLevel(l)) g[a] = clampLevel(a, l) }
    out[j] = g
  }
  return out
}
function clampLevel(a: Area, l: Level): Level {
  if (VIEW_ONLY.includes(a) && l === 'edit') return 'view'
  return l
}
export const grantsOfJob = (job: Job, saved: RoleSettings = {}): Grants => ({ ...DEFAULT_GRANTS[job], ...(saved[job] ?? {}) })

/** What a person may do. Owners may do everything; an admin with no job yet is Front desk. */
export function grantsOf(role: 'admin' | 'super', job: Job | null | undefined, saved: RoleSettings = {}): Grants {
  if (role === 'super') return all('edit')
  return grantsOfJob(job && isJob(job) ? job : 'front', saved)
}
export const can = (g: Grants, area: Area, need: 'view' | 'edit' = 'view'): boolean => RANK[g[area]] >= RANK[need]
export const canAny = (g: Grants, areas: readonly Area[], need: 'view' | 'edit' = 'view'): boolean => areas.some((a) => can(g, a, need))

/** The checklist the Owner saves: just the differences from the defaults, so a later default change still reaches untouched jobs. */
export function differences(next: Record<Job, Grants>): RoleSettings {
  const out: RoleSettings = {}
  for (const j of JOBS) {
    const d: Partial<Grants> = {}
    for (const a of AREAS) if (clampLevel(a, next[j][a]) !== DEFAULT_GRANTS[j][a]) d[a] = clampLevel(a, next[j][a])
    if (Object.keys(d).length) out[j] = d
  }
  return out
}

// ---------- which request needs which permission ----------
export type Need = 'owner' | { any: readonly Area[]; level: 'view' | 'edit' }
const SEE_MONEY: readonly Area[] = ['reports', 'dashboard', 'export', 'balances', 'cashier']

/**
 * What a signed-in request to /api/staff/* or /api/admin/* needs. Anything not listed is owners only,
 * so a new route is closed to everyone else until it is listed here on purpose.
 */
export function needFor(method: string, path: string): Need {
  const read = method === 'GET' || method === 'HEAD'
  const lvl = read ? 'view' : 'edit'
  const at = (any: readonly Area[], level: 'view' | 'edit' = lvl): Need => ({ any, level })
  let m: RegExpMatchArray | null
  if (path === '/api/staff/calendar/mark') return at(['inquiries', 'planner'], 'edit')
  if (path === '/api/staff/calendar') return read ? at(['calendar', 'dashboard', 'reports', 'export', 'balances'], 'view') : 'owner'
  if (path.startsWith('/api/staff/planner')) return at(['planner'])
  if (path.startsWith('/api/staff/housekeeping')) return at(['housekeeping'])
  if (path.startsWith('/api/staff/stock')) return at(['stock'])
  if ((m = path.match(/^\/api\/staff\/inquiries\/[0-9a-f-]{36}\/payments(?:\/[^/]+)?$/))) {
    if (method === 'DELETE') return 'owner'
    return read ? at(['payments', 'balances', 'cashier', 'inquiries'], 'view') : at(['payments'], 'edit')
  }
  if (path.startsWith('/api/staff/inquiries')) return at(['inquiries'])
  if (!path.startsWith('/api/admin/')) return 'owner'
  // the owners' books, seen by the jobs that may see them
  if (path === '/api/admin/finance') return read ? at(['reports', 'dashboard', 'export', 'balances'], 'view') : 'owner'
  if (path === '/api/admin/bookings') return read ? at(SEE_MONEY, 'view') : 'owner'
  if (path === '/api/admin/bookings/price' || path === '/api/admin/bookings/hide' || path === '/api/admin/bookings/manual') return at(['balances'], 'edit')
  if (path === '/api/admin/bookings/payments') return method === 'POST' ? at(['payments'], 'edit') : 'owner'
  if (path.startsWith('/api/admin/bookings/payments/')) return 'owner'
  if (path.startsWith('/api/admin/roomcheck/sheet')) return 'owner'   // the sheet connection is the owners'
  if (path === '/api/admin/roomcheck' || path.startsWith('/api/admin/roomcheck/')) return at(['roomcheck'])
  if (path === '/api/admin/payments/verify') return at(['verify'], 'edit')
  if (path === '/api/admin/payments') return read ? at(SEE_MONEY, 'view') : 'owner'
  if (path === '/api/admin/zreadings') return at(['cashier'], 'edit')
  if (path === '/api/admin/expenses' || path === '/api/admin/expenses/lists' || /^\/api\/admin\/expenses\/ex-/.test(path)) return read ? at(['expenses', 'dashboard', 'reports', 'export'], 'view') : at(['expenses'], 'edit')
  if (path === '/api/admin/reports' || path === '/api/admin/demand' || path === '/api/admin/activity') return read ? at(['reports', 'export', 'dashboard'], 'view') : 'owner'
  if (path === '/api/admin/log') return read ? at(['log'], 'view') : 'owner'
  return 'owner'
}

/** Is this person allowed to make this request? */
export function allowed(g: Grants, isOwner: boolean, method: string, path: string): boolean {
  if (isOwner) return true
  const n = needFor(method, path)
  return n === 'owner' ? false : canAny(g, n.any, n.level)
}

/** Which kinds of money a person may see on the web: used to hide numbers, not to protect them (the server does that). */
export const seesProfit = (g: Grants): boolean => can(g, 'dashboard') || can(g, 'reports')
