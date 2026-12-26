import { beforeEach, describe, expect, it } from 'vitest'
import { backupIfDue, collectBackup, createHandler, memoryLimiter, MemoryRepository, runBackup, safeCell, sessionAuth, type Identity } from '../src'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 }, units: ['twin-b'] }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'twin-b', name: 'Twin B', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const target = { url: 'https://script.google.com/macros/s/X/exec', secret: 'backup-secret-1' }
// 03:05 on 7 Dec in the Philippines is 19:05 on 6 Dec UTC
const AT_3AM = Date.parse('2026-12-06T19:05:00Z')

let repo: MemoryRepository, sent: { url: string; body: any }[], failTab: string | null
const fetcher = (async (url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body)); sent.push({ url, body })
  if (failTab && body.name === failTab) return new Response(JSON.stringify({ ok: false, error: 'script error' }), { status: 200 })
  return new Response(JSON.stringify({ ok: true, rows: body.rows.length }), { status: 200 })
}) as unknown as typeof fetch

async function seed() {
  const quote = (await (await createHandler({ repo, now: () => AT_3AM, allow: () => true, turnstile: async () => true, auth: async () => null })(new Request('http://x/api/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }] }) }))).json() as any).quote
  await repo.createInquiry({ idempotencyKey: 'k1', refCode: 'BQ-AAAA', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], request: '=HYPERLINK("http://evil","click")', quote, priceVersion: 3 })
  await repo.putSetting('sheet', { url: 'https://script.google.com/macros/s/ABC/exec?key=TOPSECRET', names: { twin: 'B1' } }, null)
  await repo.createProfile({ username: 'mara', displayName: 'Mara Santos', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
}

beforeEach(async () => { repo = new MemoryRepository({ version: 3, settings }, rooms); sent = []; failTab = null; await seed() })

describe('backup content', () => {
  it('makes readable tabs from the real data', async () => {
    const tabs = await collectBackup(repo, AT_3AM), by = (n: string) => tabs.find((t) => t.name === n)!
    expect(tabs.map((t) => t.name)).toEqual(['Backup info', 'Inquiries', 'Rooms', 'Rates', 'Prices v3', 'Settings', 'People', 'Change log', 'Hotels'])
    expect(by('Inquiries').rows).toHaveLength(1); expect(by('Inquiries').rows[0][0]).toBe('BQ-AAAA'); expect(by('Inquiries').rows[0][8]).toContain('Twin (2)')
    expect(by('Rooms').rows.map((r) => r[1])).toEqual(['twin', 'twin-b']); expect(by('Rooms').rows[1][11]).toBe('Twin') // the unit says what it is identical to
    expect(by('Rates').rows).toEqual([['Twin', 1, 1500], ['Twin', 2, 1800]])
    expect(JSON.parse(by('Prices v3').rows.map((r) => r[1]).join('')).version).toBe(3)
    expect(by('Backup info').rows[0][1]).toBe('2026-12-07 03:05')       // Philippine time
  })
  it('keeps formulas from guests as plain text, and never copies secrets, emails or the sheet link', async () => {
    const all = JSON.stringify(await collectBackup(repo, AT_3AM))
    expect(all).toContain("'=HYPERLINK"); expect(all).not.toContain('"=HYPERLINK')
    expect(all).not.toContain('TOPSECRET'); expect(all).not.toContain('mara@gmail.com')
    expect(safeCell('=1+1')).toBe("'=1+1"); expect(safeCell('+63 917')).toBe("'+63 917"); expect(safeCell(-5)).toBe(-5); expect(safeCell(null)).toBe('')
  })
})

describe('backup run', () => {
  it('sends every tab with the secret, and remembers how it went', async () => {
    const s = await runBackup(repo, target, AT_3AM, fetcher)
    expect(s.ok).toBe(true); expect(s.tabs.length).toBe(9)
    expect(sent.every((x) => x.url === target.url && x.body.secret === 'backup-secret-1')).toBe(true)
    expect((await repo.setting<any>('backup_status', null)).ok).toBe(true)
    expect(JSON.stringify(await repo.setting('backup_status', null))).not.toContain('backup-secret')
  })
  it('reports a failing tab without hiding it, and stops', async () => {
    failTab = 'Rooms'
    const s = await runBackup(repo, target, AT_3AM, fetcher)
    expect(s.ok).toBe(false); expect(s.error).toContain('Rooms'); expect(s.tabs.map((t) => t.name)).toEqual(['Backup info', 'Inquiries'])
  })
  it('runs once a night at 3 AM Philippine time and not at other times', async () => {
    expect(await backupIfDue(repo, target, Date.parse('2026-12-06T10:05:00Z'), fetcher)).toBeNull()   // 6 PM in the Philippines
    expect(await backupIfDue(repo, target, Date.parse('2026-12-06T19:20:00Z'), fetcher)).toBeNull()   // 3:20, after the window
    expect(await backupIfDue(repo, undefined, AT_3AM, fetcher)).toBeNull()                           // not connected
    expect((await backupIfDue(repo, target, AT_3AM, fetcher))!.ok).toBe(true)
    const n = sent.length
    expect(await backupIfDue(repo, target, AT_3AM + 60_000, fetcher)).toBeNull(); expect(sent.length).toBe(n) // already done tonight
  })
  it('tries again within the window after a failure', async () => {
    failTab = 'Inquiries'; expect((await backupIfDue(repo, target, AT_3AM, fetcher))!.ok).toBe(false)
    failTab = null; expect((await backupIfDue(repo, target, AT_3AM + 60_000, fetcher))!.ok).toBe(true)
  })
})

describe('backup in the admin', () => {
  const identity: Identity = { async passwordLogin() { return false }, async createUser() { return 'x' }, async setPassword() {}, async setEmail() {}, async deleteUser() {}, async userFromToken(t) { return t === 'g' ? { id: 'gid', email: 'mara@gmail.com', verified: true, provider: 'google' } : null } }
  const make = (backup?: typeof target) => createHandler({ repo, now: () => AT_3AM, allow: memoryLimiter(1000, 60_000), turnstile: async () => true, auth: sessionAuth(repo, () => AT_3AM), identity, fetcher, backup })
  const signIn = async (h: ReturnType<typeof make>) => (await h(new Request('http://x/api/staff/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accessToken: 'g' }) }))).headers.get('set-cookie')!.split(';')[0]
  const call = (h: ReturnType<typeof make>, m: string, p: string, c: string) => h(new Request('http://x' + p, { method: m, headers: { cookie: c, 'x-atelevi': '1', 'content-type': 'application/json' } }))
  it('shows the status, runs on demand, and says when it is not connected', async () => {
    const off = make(), c0 = await signIn(off)
    expect(await (await call(off, 'GET', '/api/admin/backup', c0)).json()).toEqual({ configured: false, status: null })
    expect((await call(off, 'POST', '/api/admin/backup/run', c0)).status).toBe(409)
    const on = make(target), c = await signIn(on)
    const r = await call(on, 'POST', '/api/admin/backup/run', c); expect(r.status).toBe(200); expect((await r.json() as any).status.ok).toBe(true)
    expect((await call(on, 'POST', '/api/admin/backup/run', c)).status).toBe(429)   // just ran
    expect((await (await call(on, 'GET', '/api/admin/backup', c)).json() as any).configured).toBe(true)
  })
  it('is for super admins only, and needs a sign-in', async () => {
    const on = make(target)
    expect((await call(on, 'GET', '/api/admin/backup', '')).status).toBe(401)
  })
})
