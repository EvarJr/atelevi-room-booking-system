import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, memoryLimiter, MemoryRepository, sessionAuth, type Identity, type Mailer } from '../src'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const NOW0 = Date.parse('2026-12-02T04:00:00Z')
const GOOD = 'sunrise-lantern-42'

let repo: MemoryRepository, now: number, botOk: boolean, handle: (r: Request) => Promise<Response>
let users: Map<string, { id: string; password: string }>, google: Map<string, { id: string; email: string; verified: boolean; provider: string }>, mails: { to: string; subject: string; text: string }[], mailFails: boolean

const identity: Identity = {
  async passwordLogin(email, password) { return users.get(email)?.password === password },
  async createUser(email, password) { if (users.has(email)) throw Object.assign(new Error('exists'), { status: 422 }); const id = crypto.randomUUID(); users.set(email, { id, password }); return id },
  async setPassword(id, password) { for (const u of users.values()) if (u.id === id) u.password = password },
  async setEmail(id, email) { const hit = [...users].find(([, u]) => u.id === id); if (hit) { users.delete(hit[0]); users.set(email, hit[1]) } },
  async deleteUser(id) { for (const [e, u] of users) if (u.id === id) users.delete(e) },
  async userFromToken(t) { return google.get(t) ?? null },
}
const mailer: Mailer = { async send(m) { if (mailFails) throw new Error('down'); mails.push(m) } }

const cookieOf = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]
const call = (method: string, path: string, body?: unknown, cookie = '', extra: Record<string, string> = {}) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie, 'x-atelevi': '1' } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) }))

async function signInSuper(email = 'mara@gmail.com') {
  google.set('g-' + email, { id: 'gid-' + email, email, verified: true, provider: 'google' })
  const r = await call('POST', '/api/staff/google', { accessToken: 'g-' + email })
  return cookieOf(r)
}
async function addAdmin(cookie: string, over: Record<string, unknown> = {}) {
  const r = await call('POST', '/api/admin/people', { kind: 'admin', displayName: 'Joy Cruz', username: 'joy', email: 'joy@example.com', password: GOOD, ...over }, cookie)
  return { r, j: await r.json() as any }
}
async function adminSignIn(username = 'joy', password = GOOD) {
  const r = await call('POST', '/api/staff/login', { username, password, turnstileToken: 'ok' })
  if (r.status !== 200) return { r, cookie: '' }
  const { challengeId } = await r.json() as any
  const code = mails[mails.length - 1].text.match(/code is (\d{6})/)![1]
  const v = await call('POST', '/api/staff/verify', { challengeId, code })
  return { r: v, cookie: cookieOf(v) }
}

beforeEach(async () => {
  now = NOW0; botOk = true; mailFails = false; users = new Map(); google = new Map(); mails = []
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  handle = createHandler({ repo, now: () => now, allow: () => true, turnstile: async () => botOk, auth: sessionAuth(repo, () => now), identity, mailer })
  await repo.createProfile({ username: 'mara', displayName: 'Mara Santos', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
})

describe('an admin with no email', () => {
  it('is created without an email, never shows a placeholder, and signs in with the password alone', async () => {
    const sup = await signInSuper()
    const { r, j } = await addAdmin(sup, { email: '' })
    expect(r.status).toBe(201); expect(j.person.email).toBe('')
    const list = await (await call('GET', '/api/admin/people', undefined, sup)).json() as any
    expect(JSON.stringify(list)).not.toContain('staff.atelevi.com')
    const login = await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })
    expect(login.status).toBe(200)
    expect(((await login.json()) as any).user.username).toBe('joy'); expect(login.headers.get('set-cookie')).toMatch(/^__Host-atelevi=/)
    expect(mails.length).toBe(0)
    const bad = await call('POST', '/api/staff/login', { username: 'joy', password: 'wrong-password-99', turnstileToken: 'ok' })
    expect(bad.status).toBe(401)
  })
  it('lets two admins have no email at the same time', async () => {
    const sup = await signInSuper()
    expect((await addAdmin(sup, { email: undefined })).r.status).toBe(201)
    expect((await addAdmin(sup, { username: 'ben', displayName: 'Ben', email: '' })).r.status).toBe(201)
  })
  it('can add an email later and remove it again; codes are asked only while there is one', async () => {
    const sup = await signInSuper()
    const { j } = await addAdmin(sup, { email: '' })
    const id = j.person.id
    expect((await call('PATCH', `/api/admin/people/${id}`, { email: 'joy@example.com' }, sup)).status).toBe(200)
    const withMail = await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })
    expect(((await withMail.json()) as any).challengeId).toBeTruthy(); expect(mails.length).toBe(1)
    const cleared = await call('PATCH', `/api/admin/people/${id}`, { email: '' }, sup)
    expect(cleared.status).toBe(200); expect(((await cleared.json()) as any).person.email).toBe('')
    const again = await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })
    expect(again.status).toBe(200); expect(((await again.json()) as any).challengeId).toBeUndefined()
  })
  it('still refuses a bad email and a super admin without one', async () => {
    const sup = await signInSuper()
    expect((await addAdmin(sup, { email: 'not-an-email' })).r.status).toBe(400)
    const me = (await repo.listProfiles()).find((p) => p.role === 'super')!
    expect((await call('PATCH', `/api/admin/people/${me.id}`, { email: '' }, sup)).status).toBe(400)
    expect((await call('POST', '/api/admin/people', { kind: 'super', displayName: 'X', email: '' }, sup)).status).toBe(400)
  })
})

describe('a super admin with no email', () => {
  it('is created with a username and password, signs in with them alone, and has the full super admin powers', async () => {
    const sup = await signInSuper()
    const r = await call('POST', '/api/admin/people', { kind: 'super', displayName: 'Ben Owner', username: 'ben', email: '', password: GOOD }, sup)
    expect(r.status).toBe(201)
    const j = await r.json() as any
    expect(j.person).toMatchObject({ role: 'super', email: '', google: false })
    const login = await call('POST', '/api/staff/login', { username: 'ben', password: GOOD, turnstileToken: 'ok' })
    expect(login.status).toBe(200)
    let cookie = cookieOf(login)
    expect((await call('GET', '/api/admin/formats', undefined, cookie)).status).toBe(403) // must choose their own password first, like an admin
    const pc = await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, cookie); expect(pc.status).toBe(200); cookie = cookieOf(pc) || cookie
    expect((await call('GET', '/api/staff/me', undefined, cookie).then((x) => x.json()) as any).user).toMatchObject({ role: 'super', google: false })
    expect((await call('GET', '/api/admin/formats', undefined, cookie)).status).toBe(200)
    expect((await call('PATCH', '/api/staff/me', { username: 'ben2' }, cookie)).status).toBe(200)
    expect((await call('PATCH', `/api/admin/people/${j.person.id}`, { newPassword: GOOD + 'x' }, sup)).status).toBe(200)
    expect((await call('POST', '/api/admin/people', { kind: 'super', displayName: 'Weak', username: 'weak', email: '', password: 'short' }, sup)).status).toBe(400)
  })
  it('still needs the Google email when no password is given', async () => {
    const sup = await signInSuper()
    expect((await call('POST', '/api/admin/people', { kind: 'super', displayName: 'No Mail' }, sup)).status).toBe(400)
    const ok = await call('POST', '/api/admin/people', { kind: 'super', displayName: 'Nina', email: 'nina@gmail.com' }, sup)
    expect(ok.status).toBe(201); expect(((await ok.json()) as any).person.google).toBe(true)
  })
})

describe('super admin sign-in with Google', () => {
  it('sends a person back to the sign-in page when Google sign-in is not wired', async () => {
    const r = await handle(new Request('https://site.test/api/staff/google-start'))
    expect(r.status).toBe(302); expect(r.headers.get('location')).toBe('https://site.test/#/login')
  })
  it('sends the browser to Google through the sign-in provider', async () => {
    const h = createHandler({ repo, now: () => now, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => now), identity, mailer, googleStart: (o) => `https://x.supabase.co/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(o + '/auth/callback')}` })
    const r = await h(new Request('https://site.test/api/staff/google-start'))
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toBe('https://x.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fsite.test%2Fauth%2Fcallback')
  })
  it('lets in a saved account, links it, and sets a locked-down cookie', async () => {
    google.set('t', { id: 'gid-1', email: 'mara@gmail.com', verified: true, provider: 'google' })
    const r = await call('POST', '/api/staff/google', { accessToken: 't' })
    expect(r.status).toBe(200)
    const c = r.headers.get('set-cookie')!
    expect(c).toMatch(/^__Host-atelevi=/); expect(c).toContain('HttpOnly'); expect(c).toContain('Secure'); expect(c).toContain('SameSite=Strict'); expect(c).toContain('Path=/')
    expect(c).not.toContain('Domain')
    expect((await repo.profileByEmail('mara@gmail.com'))!.authUserId).toBe('gid-1')
    expect(((await (await call('GET', '/api/staff/me', undefined, cookieOf(r))).json()) as any).user.role).toBe('super')
  })
  it('turns away a Google account that is not saved here, even though Google says it is real', async () => {
    google.set('t', { id: 'x', email: 'stranger@gmail.com', verified: true, provider: 'google' })
    const r = await call('POST', '/api/staff/google', { accessToken: 't' })
    expect(r.status).toBe(403); expect(r.headers.get('set-cookie')).toBeNull()
  })
  it('refuses an unverified email, a non-Google login, and a bad token', async () => {
    google.set('u', { id: 'x', email: 'mara@gmail.com', verified: false, provider: 'google' })
    google.set('p', { id: 'x', email: 'mara@gmail.com', verified: true, provider: 'email' })
    for (const t of ['u', 'p', 'nope']) expect((await call('POST', '/api/staff/google', { accessToken: t })).status).toBe(t === 'nope' ? 401 : 401)
  })
  it('refuses a turned-off super admin and a Google account linked to someone else', async () => {
    const p = await repo.profileByEmail('mara@gmail.com'); await repo.updateProfile(p!.id, { authUserId: 'someone-else' })
    google.set('t', { id: 'gid-new', email: 'mara@gmail.com', verified: true, provider: 'google' })
    expect((await call('POST', '/api/staff/google', { accessToken: 't' })).status).toBe(403)
    await repo.updateProfile(p!.id, { authUserId: null, active: false })
    expect((await call('POST', '/api/staff/google', { accessToken: 't' })).status).toBe(403)
  })
})

describe('creating and managing admins (super admin only)', () => {
  it('creates an admin with a custom name and password, who must change it on first sign-in', async () => {
    const cookie = await signInSuper()
    const { r, j } = await addAdmin(cookie)
    expect(r.status).toBe(201); expect(j.person.username).toBe('joy'); expect(j.person.mustChangePassword).toBe(true)
    expect(users.get('joy@example.com')!.password).toBe(GOOD)
    expect(JSON.stringify(j)).not.toContain(GOOD)
  })
  it('rejects weak passwords, repeated usernames and repeated emails', async () => {
    const cookie = await signInSuper()
    for (const password of ['short7!', 'joyjoyjoyjoy1', 'password123', 'aaaaaaaaaaaa']) expect((await addAdmin(cookie, { password })).r.status).toBe(400)
    await addAdmin(cookie)
    expect((await addAdmin(cookie, { email: 'other@example.com' })).r.status).toBe(409)
    expect((await addAdmin(cookie, { username: 'joy2' })).r.status).toBe(409)
    expect((await addAdmin(cookie, { username: 'joy3', email: 'JOY@example.com' })).r.status).toBe(409)
  })
  it('shows the database size to owners only, with a forecast', async () => {
    const cookie = await signInSuper()
    const r = await call('GET', '/api/admin/db-usage', undefined, cookie)
    expect(r.status).toBe(200)
    const j = await r.json() as any
    expect(j.available).toBe(true); expect(j.limitBytes).toBe(500 * 1024 * 1024); expect(j.level).toBe('ok'); expect(j.tables[0].name).toBe('inquiries')
    expect((await call('GET', '/api/admin/db-usage')).status).toBe(401)
  })
  it('does not leave a sign-in account behind when the profile cannot be saved', async () => {
    const cookie = await signInSuper(); await addAdmin(cookie)
    await addAdmin(cookie, { username: 'joy', email: 'new@example.com' })
    expect(users.has('new@example.com')).toBe(false)
  })
  it('adds a second super admin by Google email, with no password', async () => {
    const cookie = await signInSuper()
    const r = await call('POST', '/api/admin/people', { kind: 'super', displayName: 'Lee', email: 'Lee@Gmail.com' }, cookie)
    expect(r.status).toBe(201); expect(((await r.json()) as any).person.email).toBe('lee@gmail.com')
    google.set('lt', { id: 'g2', email: 'lee@gmail.com', verified: true, provider: 'google' })
    expect((await call('POST', '/api/staff/google', { accessToken: 'lt' })).status).toBe(200)
  })
  it('keeps admins out of the people screens', async () => {
    const cookie = await signInSuper(); await addAdmin(cookie)
    const joy = await adminSignIn(); const pc = await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, joy.cookie)
    expect(pc.status).toBe(200)
    expect((await call('GET', '/api/admin/people', undefined, joy.cookie)).status).toBe(403)
    expect((await call('POST', '/api/admin/people', { kind: 'super', displayName: 'X', email: 'x@gmail.com' }, joy.cookie)).status).toBe(403)
  })
  it('turning someone off signs them out and stops new sign-ins; it never deletes them', async () => {
    const cookie = await signInSuper(); const { j } = await addAdmin(cookie)
    const joy = await adminSignIn(); await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, joy.cookie)
    expect((await call('PATCH', `/api/admin/people/${j.person.id}`, { active: false }, cookie)).status).toBe(200)
    expect((await call('GET', '/api/staff/me', undefined, joy.cookie)).status).toBe(401)
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: 'a-better-passphrase-9', turnstileToken: 'ok' })).status).toBe(401)
    expect((await call('DELETE', `/api/admin/people/${j.person.id}`, undefined, cookie)).status).toBe(405)
  })
  it('will not let a super admin turn off themselves or the last super admin', async () => {
    const cookie = await signInSuper(); const mara = (await repo.profileByEmail('mara@gmail.com'))!
    expect((await call('PATCH', `/api/admin/people/${mara.id}`, { active: false }, cookie)).status).toBe(400)
    await call('POST', '/api/admin/people', { kind: 'super', displayName: 'Lee', email: 'lee@gmail.com' }, cookie)
    const lee = (await repo.profileByEmail('lee@gmail.com'))!
    expect((await call('PATCH', `/api/admin/people/${lee.id}`, { active: false }, cookie)).status).toBe(200)
  })
  it('a password reset signs the admin out and forces a new password', async () => {
    const cookie = await signInSuper(); const { j } = await addAdmin(cookie)
    const joy = await adminSignIn(); await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, joy.cookie)
    const r = await call('PATCH', `/api/admin/people/${j.person.id}`, { newPassword: 'temporary-words-77' }, cookie)
    expect(r.status).toBe(200); expect(((await r.json()) as any).person.mustChangePassword).toBe(true)
    expect((await call('GET', '/api/staff/me', undefined, joy.cookie)).status).toBe(401)
    expect(users.get('joy@example.com')!.password).toBe('temporary-words-77')
  })
  it('lets a super admin change an admin name, username and email', async () => {
    const cookie = await signInSuper(); const { j } = await addAdmin(cookie)
    const r = await call('PATCH', `/api/admin/people/${j.person.id}`, { displayName: 'Joy D.', username: 'joyd', email: 'joyd@example.com' }, cookie)
    expect(r.status).toBe(200); expect(users.has('joyd@example.com')).toBe(true); expect(users.has('joy@example.com')).toBe(false)
    expect((await adminSignIn('joyd')).r.status).toBe(200)
  })
})

describe('admin sign-in: password, then a code by email', () => {
  beforeEach(async () => { const cookie = await signInSuper(); await addAdmin(cookie); mails = [] })

  it('sends a 6-digit code, never returns it, and shows only a hidden email', async () => {
    const r = await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })
    const t = await r.text()
    expect(r.status).toBe(200); expect(r.headers.get('set-cookie')).toBeNull()
    expect(mails).toHaveLength(1); expect(mails[0].to).toBe('joy@example.com')
    const code = mails[0].text.match(/code is (\d{6})/)![1]
    expect(t).not.toContain(code); expect(t).not.toContain('joy@example.com'); expect(JSON.parse(t).emailHint).toMatch(/^j\*+@example\.com$/)
  })
  it('signs in with the right code and forces a password change first', async () => {
    const s = await adminSignIn(); expect(s.r.status).toBe(200); expect(s.cookie).toContain('__Host-atelevi=')
    expect(((await s.r.json()) as any).user.mustChangePassword).toBe(true)
    expect((await call('GET', '/api/staff/inquiries', undefined, s.cookie)).status).toBe(403)
    expect((await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, s.cookie)).status).toBe(200)
    expect((await call('GET', '/api/staff/inquiries', undefined, s.cookie)).status).toBe(200)
  })
  it('gives the same answer for a wrong password and an unknown username', async () => {
    const a = await call('POST', '/api/staff/login', { username: 'joy', password: 'wrong-password-1', turnstileToken: 'ok' })
    const b = await call('POST', '/api/staff/login', { username: 'nobody', password: 'wrong-password-1', turnstileToken: 'ok' })
    expect(a.status).toBe(401); expect(await a.text()).toBe(await b.text()); expect(mails).toHaveLength(0)
  })
  it('locks the account for 15 minutes after 5 wrong passwords, even with the right one', async () => {
    for (let i = 0; i < 5; i++) await call('POST', '/api/staff/login', { username: 'joy', password: 'wrong-password-1', turnstileToken: 'ok' })
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).status).toBe(423)
    now += 16 * 60_000
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).status).toBe(200)
  })
  it('an owner can unlock a locked account at once, without waiting or resetting the password', async () => {
    const sup = await signInSuper()
    const j = await (await call('GET', '/api/admin/people', undefined, sup)).json() as any
    const id = j.people.find((x: any) => x.username === 'joy').id
    for (let i = 0; i < 5; i++) await call('POST', '/api/staff/login', { username: 'joy', password: 'wrong-password-1', turnstileToken: 'ok' })
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).status).toBe(423)
    expect(((await (await call('GET', '/api/admin/people', undefined, sup)).json()) as any).people.find((x: any) => x.id === id).locked).toBe(true)
    expect((await call('PATCH', `/api/admin/people/${id}`, { unlock: true }, sup)).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/people', undefined, sup)).json()) as any).people.find((x: any) => x.id === id).locked).toBe(false)
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).status).toBe(200)
  })
  it('stops after 5 wrong codes and needs a fresh sign-in', async () => {
    const { challengeId } = await (await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).json() as any
    const real = mails[0].text.match(/code is (\d{6})/)![1]; const wrong = real === '000000' ? '111111' : '000000'
    let last = 0; for (let i = 0; i < 5; i++) last = (await call('POST', '/api/staff/verify', { challengeId, code: wrong })).status
    expect(last).toBe(401)
    expect((await call('POST', '/api/staff/verify', { challengeId, code: real })).status).toBe(401) // the right code no longer works
  })
  it('a code expires after 10 minutes and works only once', async () => {
    const r = await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' }); const { challengeId } = await r.json() as any
    const code = mails[0].text.match(/code is (\d{6})/)![1]
    now += 11 * 60_000
    expect((await call('POST', '/api/staff/verify', { challengeId, code })).status).toBe(401)
    const r2 = await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' }); const c2 = (await r2.json() as any).challengeId
    const code2 = mails[1].text.match(/code is (\d{6})/)![1]
    expect((await call('POST', '/api/staff/verify', { challengeId: c2, code: code2 })).status).toBe(200)
    expect((await call('POST', '/api/staff/verify', { challengeId: c2, code: code2 })).status).toBe(401)
  })
  it('a resent code replaces the old one', async () => {
    const { challengeId } = await (await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).json() as any
    const first = mails[0].text.match(/code is (\d{6})/)![1]
    await call('POST', '/api/staff/resend', { challengeId }); const second = mails[1].text.match(/code is (\d{6})/)![1]
    if (first !== second) expect((await call('POST', '/api/staff/verify', { challengeId, code: first })).status).toBe(401)
    expect((await call('POST', '/api/staff/verify', { challengeId, code: second })).status).toBe(200)
  })
  it('needs the bot check, and says so plainly when the email cannot be sent', async () => {
    botOk = false; expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'x' })).status).toBe(403)
    botOk = true; mailFails = true
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, turnstileToken: 'ok' })).status).toBe(502)
  })
  it('is switched off, not open, when the email or password service is not set up', async () => {
    const h = createHandler({ repo, now: () => now, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => now) })
    const r = await h(new Request('http://x/api/staff/login', { method: 'POST', body: JSON.stringify({ username: 'joy', password: GOOD }) }))
    expect(r.status).toBe(503)
  })
  it('turns away a request with unknown fields', async () => {
    expect((await call('POST', '/api/staff/login', { username: 'joy', password: GOOD, role: 'super' })).status).toBe(400)
  })
})

describe('sessions', () => {
  it('ignores a change-making request that lacks our header (cross-site requests cannot add it)', async () => {
    const cookie = await signInSuper()
    const r = await handle(new Request('http://x/api/admin/people', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ kind: 'super', displayName: 'X', email: 'x@gmail.com' }) }))
    expect(r.status).toBe(401)
  })
  it('signs out after 2 quiet hours and after 12 hours in total', async () => {
    const cookie = await signInSuper()
    now += 119 * 60_000; expect((await call('GET', '/api/staff/me', undefined, cookie)).status).toBe(200)
    now += 119 * 60_000; expect((await call('GET', '/api/staff/me', undefined, cookie)).status).toBe(200)
    now += 121 * 60_000; expect((await call('GET', '/api/staff/me', undefined, cookie)).status).toBe(401)
    const c2 = await signInSuper(); for (let i = 0; i < 6; i++) { now += 110 * 60_000; expect((await call('GET', '/api/staff/me', undefined, c2)).status).toBe(200) }
    now += 70 * 60_000 // 12 hours and 10 minutes since sign-in, though never quiet for two hours
    expect((await call('GET', '/api/staff/me', undefined, c2)).status).toBe(401)
  })
  it('logout ends the session and clears the cookie; the token is stored only as a hash', async () => {
    const cookie = await signInSuper()
    expect(repo.sessions[0].tokenHash).not.toContain(cookie.split('=')[1])
    const r = await call('POST', '/api/staff/logout', {}, cookie)
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0')
    expect((await call('GET', '/api/staff/me', undefined, cookie)).status).toBe(401)
  })
  it('does not accept a made-up or empty cookie', async () => {
    expect((await call('GET', '/api/staff/me', undefined, '__Host-atelevi=forged')).status).toBe(401)
    expect((await call('GET', '/api/staff/me')).status).toBe(401)
  })
  it('lets staff in during maintenance, and still holds guests out', async () => {
    const cookie = await signInSuper(); repo.settings['maintenance'] = { on: true }
    expect((await call('GET', '/api/rooms')).status).toBe(503)
    expect((await call('GET', '/api/staff/me', undefined, cookie)).status).toBe(200)
  })
})

describe('own details', () => {
  it('lets an admin change their own name, username and password; old sessions elsewhere end', async () => {
    const cookie = await signInSuper(); await addAdmin(cookie)
    const a = await adminSignIn(); mails = []; const b = await adminSignIn()
    await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, a.cookie)
    expect((await call('GET', '/api/staff/me', undefined, b.cookie)).status).toBe(401)
    const r = await call('PATCH', '/api/staff/me', { displayName: 'Joy D.', username: 'joyd' }, a.cookie)
    expect(r.status).toBe(200); expect(((await r.json()) as any).user.username).toBe('joyd')
    expect((await adminSignIn('joyd', 'a-better-passphrase-9')).r.status).toBe(200)
  })
  it('needs the current password to change it, and refuses a weak new one', async () => {
    const cookie = await signInSuper(); await addAdmin(cookie); const a = await adminSignIn()
    expect((await call('POST', '/api/staff/password', { current: 'not-it-at-all-1', next: 'a-better-passphrase-9' }, a.cookie)).status).toBe(401)
    expect((await call('POST', '/api/staff/password', { current: GOOD, next: 'short' }, a.cookie)).status).toBe(400)
    expect((await call('POST', '/api/staff/password', { current: GOOD, next: GOOD }, a.cookie)).status).toBe(400)
  })
  it('refuses a username that someone else has, and tells Google accounts there is no password here', async () => {
    const cookie = await signInSuper(); await addAdmin(cookie); await addAdmin(cookie, { username: 'sam', email: 'sam@example.com' })
    const a = await adminSignIn('sam'); await call('POST', '/api/staff/password', { current: GOOD, next: 'a-better-passphrase-9' }, a.cookie)
    expect((await call('PATCH', '/api/staff/me', { username: 'joy' }, a.cookie)).status).toBe(409)
    expect((await call('POST', '/api/staff/password', { current: 'x', next: 'y' }, cookie)).status).toBe(400)
  })
})

describe('inquiries for staff', () => {
  const send = (k: string) => call('POST', '/api/inquiries', { idempotencyKey: k, checkIn: '2026-12-10', checkOut: '2026-12-12', rooms: [{ roomId: 'twin', adults: 2 }], turnstileToken: 'ok', contact: { name: '', phone: '09171234567', email: '' },  request: 'Late arrival' })
  it('lists newest first, filters, searches by reference, and pages', async () => {
    const cookie = await signInSuper()
    const ref: string[] = []
    for (const [i, k] of ['a', 'b', 'c'].entries()) { ref.push(((await (await send(k)).json()) as any).refCode); repo.inquiries[i].createdAt = NOW0 + i * 1000 }
    const all = (await (await call('GET', '/api/staff/inquiries', undefined, cookie)).json()) as any
    expect(all.inquiries.map((i: any) => i.refCode)).toEqual([...ref].reverse())
    const q = (await (await call('GET', `/api/staff/inquiries?q=${ref[0].slice(3).toLowerCase()}`, undefined, cookie)).json()) as any
    expect(q.inquiries.map((i: any) => i.refCode)).toContain(ref[0])
    const p1 = (await (await call('GET', '/api/staff/inquiries?limit=2', undefined, cookie)).json()) as any
    expect(p1.inquiries).toHaveLength(2); expect(p1.next).not.toBeNull()
    const p2 = (await (await call('GET', `/api/staff/inquiries?limit=2&before=${p1.next}`, undefined, cookie)).json()) as any
    expect(p2.inquiries).toHaveLength(1); expect(p2.next).toBeNull()
    expect((await call('GET', '/api/staff/inquiries?status=Booked', undefined, cookie)).status).toBe(200)
    expect((await call('GET', '/api/staff/inquiries?status=nonsense', undefined, cookie)).status).toBe(400)
    expect((await call('GET', '/api/staff/inquiries?limit=5000', undefined, cookie)).status).toBe(400)
  })
  it('needs a sign-in, and shows the full detail with who changed the status', async () => {
    expect((await call('GET', '/api/staff/inquiries')).status).toBe(401)
    const cookie = await signInSuper(); const sent = (await (await send('z')).json()) as any
    const id = repo.inquiries[0].id
    const s = await call('PATCH', `/api/inquiries/${id}/status`, { status: 'Replied', note: 'answered on Messenger' }, cookie)
    expect(s.status).toBe(200)
    const d = (await (await call('GET', `/api/staff/inquiries/${id}`, undefined, cookie)).json()) as any
    expect(d.inquiry.refCode).toBe(sent.refCode); expect(d.inquiry.status).toBe('Replied'); expect(d.inquiry.request).toBe('Late arrival')
    expect(d.events.at(-1)).toMatchObject({ from: 'New', to: 'Replied', note: 'answered on Messenger', by: 'Mara Santos' })
    expect((await call('GET', '/api/staff/inquiries/00000000-0000-0000-0000-000000000000', undefined, cookie)).status).toBe(404)
  })
  it('never exposes a guest name: there is none to expose', async () => {
    const cookie = await signInSuper(); await send('n')
    expect(await (await call('GET', '/api/staff/inquiries', undefined, cookie)).text()).not.toMatch(/firstName|first_name|guestName/i)
  })
})

describe('audit trail', () => {
  it('records sign-ins, failures, and people changes without secrets', async () => {
    const cookie = await signInSuper(); await addAdmin(cookie)
    await call('POST', '/api/staff/login', { username: 'joy', password: 'wrong-password-1', turnstileToken: 'ok' })
    const actions = repo.auditLog.map((a) => a.action)
    expect(actions).toEqual(expect.arrayContaining(['staff.sign-in', 'people.add-admin', 'staff.sign-in-failed']))
    const dump = JSON.stringify(repo.auditLog); expect(dump).not.toContain(GOOD); expect(dump).not.toContain('wrong-password-1')
  })
})

describe('with email codes switched off (no mailer set up)', () => {
  it('signs an admin in with just the right username and password, and refuses wrong ones', async () => {
    const { r } = await addAdmin(await signInSuper())
    expect(r.status).toBe(201)
    const off = createHandler({ repo, now: () => now, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => now), identity })
    const post = (b: unknown) => off(new Request('http://x/api/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }))
    const ok = await post({ username: 'joy', password: GOOD, turnstileToken: 'ok' })
    expect(ok.status).toBe(200); expect((await ok.json() as any).user.username).toBe('joy'); expect(ok.headers.get('set-cookie')).toContain('__Host-atelevi')
    expect((await post({ username: 'joy', password: 'wrong-password-1', turnstileToken: 'ok' })).status).toBe(401)
  })
})

describe('Booked by: the admin who handles an inquiry', () => {
  const inquiry = async () => {
    const quote = (await call('POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }] }).then((r) => r.json()) as any).quote
    return (await repo.createInquiry({ idempotencyKey: 'bb-' + Math.random(), refCode: 'BQ-' + Math.random().toString(36).slice(2, 6).toUpperCase(), checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3 })).id
  }
  async function crew() {
    const sup = await signInSuper()
    const joy = await addAdmin(sup); const sam = await addAdmin(sup, { displayName: 'Sam Reyes', username: 'sam', email: 'sam@example.com' })
    for (const id of [joy.j.person.id, sam.j.person.id]) await repo.updateProfile(id, { mustChangePassword: false })
    const joyC = (await adminSignIn('joy')).cookie, samC = (await adminSignIn('sam')).cookie
    return { sup, joyC, samC, joyId: joy.j.person.id as string, samId: sam.j.person.id as string }
  }
  const tag = (id: string, staffId: string | null, c: string) => call('PUT', `/api/staff/inquiries/${id}/booked-by`, { staffId }, c)
  const status = (id: string, c: string, s = 'Replied') => call('PATCH', `/api/inquiries/${id}/status`, { status: s, checked: true }, c)
  const view = async (id: string, c: string) => (await (await call('GET', `/api/staff/inquiries/${id}`, undefined, c)).json() as any).inquiry

  it('lets an admin tag themselves; only they and super admins can then edit, everyone else can view', async () => {
    const { sup, joyC, samC, joyId } = await crew(); const id = await inquiry()
    expect((await tag(id, joyId, joyC)).status).toBe(200)
    const j = await view(id, joyC), s = await view(id, samC), m = await view(id, sup)
    expect([j.bookedByName, j.canEdit, s.bookedByName, s.canEdit, m.canEdit]).toEqual(['Joy Cruz', true, 'Joy Cruz', false, true])
    expect((await status(id, samC)).status).toBe(403)
    expect((await call('PUT', `/api/staff/inquiries/${id}/messenger-name`, { name: 'x' }, samC)).status).toBe(403)
    expect((await call('PATCH', `/api/staff/inquiries/${id}/selection`, { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }] }, samC)).status).toBe(403)
    expect((await tag(id, null, samC)).status).toBe(403) // cannot remove or take over someone else's tag
    expect((await status(id, joyC)).status).toBe(200)   // the tagged admin edits as normal
    expect((await status(id, sup, 'Positive inquiry')).status).toBe(200) // super admins are not affected
    expect((await call('GET', '/api/staff/inquiries', undefined, samC).then((r) => r.json()) as any).inquiries.find((i: any) => i.id === id).canEdit).toBe(false)
  })
  it('accepts the Quoted status (quote sent, waiting for the guest) and then Booked', async () => {
    const { sup } = await crew(); const id = await inquiry()
    expect((await status(id, sup, 'Quoted')).status).toBe(200)
    expect((await view(id, sup)).status).toBe('Quoted')
  })
  it('keeps untagged inquiries open to every admin, and tags whoever marks it Booked', async () => {
    const { samC, joyC } = await crew(); const id = await inquiry()
    expect((await view(id, joyC)).canEdit).toBe(true)
    expect((await status(id, samC, 'Booked')).status).toBe(200)
    const v = await view(id, joyC)
    expect([v.bookedByName, v.canEdit]).toEqual(['Sam Reyes', false])
    expect((await status(id, joyC, 'Replied')).status).toBe(403)
  })
  it('lets an admin tag only themselves, and a super admin tag or move it to anyone', async () => {
    const { sup, joyC, samId, joyId } = await crew(); const id = await inquiry()
    expect((await tag(id, samId, joyC)).status).toBe(403)
    expect((await tag(id, joyId, joyC)).status).toBe(200)
    expect((await tag(id, null, joyC)).status).toBe(200) // the admin can release it
    expect((await tag(id, samId, sup)).status).toBe(200)
    expect((await view(id, sup)).bookedByName).toBe('Sam Reyes')
    expect((await tag(id, joyId, joyC)).status).toBe(403) // now Sam's
    expect((await tag(id, null, sup)).status).toBe(200)
    expect((await tag(id, 'not-an-id', sup)).status).toBe(400)
    expect((await tag('00000000-0000-0000-0000-000000000000', null, sup)).status).toBe(404)
  })
  it('needs a sign-in', async () => { expect((await tag(await inquiry(), null, '')).status).toBe(401) })
})

describe('Choosing the real room, and the check before Booked', () => {
  const unitSettings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 }, units: ['twin-2f', 'twin-3f'] }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
  const unitRooms = ['twin', 'twin-2f', 'twin-3f'].map((id) => ({ id, name: id, floorNote: null, description: null, capacity: 2, maxExtra: 1 }))
  async function setup() {
    repo = new MemoryRepository({ version: 3, settings: unitSettings }, unitRooms)
    handle = createHandler({ repo, now: () => now, allow: () => true, turnstile: async () => botOk, auth: sessionAuth(repo, () => now), identity, mailer })
    await repo.createProfile({ username: 'mara', displayName: 'Mara Santos', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
    const sup = await signInSuper()
    const quote = (await call('POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }] }).then((r) => r.json()) as any).quote
    const mk = async (extra: Record<string, unknown> = {}) => (await repo.createInquiry({ idempotencyKey: 'rc-' + Math.random(), refCode: 'BQ-' + Math.random().toString(36).slice(2, 6).toUpperCase(), checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3, ...extra } as any)).id as string
    return { sup, mk }
  }
  const get = async (id: string, c: string) => await (await call('GET', `/api/staff/inquiries/${id}`, undefined, c)).json() as any
  const book = (id: string, c: string, checked = true) => call('PATCH', `/api/inquiries/${id}/status`, { status: 'Booked', checked }, c)

  it('flags an inquiry for a type with identical rooms until staff choose the room', async () => {
    const { sup, mk } = await setup(); const id = await mk()
    expect((await get(id, sup)).inquiry.roomsToChoose).toBe(1)
    expect((await call('GET', '/api/staff/inquiries', undefined, sup).then((r) => r.json()) as any).inquiries[0].roomsToChoose).toBe(1)
    const pre = (await call('GET', `/api/staff/inquiries/${id}/preflight`, undefined, sup).then((r) => r.json()) as any).items
    expect(pre.find((x: any) => x.id === 'rooms').level).toBe('block')
  })
  it('refuses Booked until a room is chosen, then asks to confirm the details, then books that room', async () => {
    const { sup, mk } = await setup(); const id = await mk()
    const r1 = await book(id, sup); expect(r1.status).toBe(409); expect((await r1.json() as any).error).toBe('not-ready')
    const a = await call('PUT', `/api/staff/inquiries/${id}/rooms`, { rooms: ['twin-3f'] }, sup); expect(a.status).toBe(200)
    expect((await a.json() as any).inquiry.roomsToChoose).toBe(0)
    const r2 = await book(id, sup, false); expect(r2.status).toBe(409); expect((await r2.json() as any).error).toBe('needs-check')
    expect((await book(id, sup)).status).toBe(200)
    // only the chosen floor is taken: a second guest for the same type still gets another room
    const other = await mk(); expect((await get(other, sup)).inquiry.roomsToChoose).toBe(1)
    expect((await call('PUT', `/api/staff/inquiries/${other}/rooms`, { rooms: ['twin-3f'] }, sup)).status).toBe(409)
    expect((await call('PUT', `/api/staff/inquiries/${other}/rooms`, { rooms: ['twin-2f'] }, sup)).status).toBe(200)
  })
  it('rejects a room of another type, a wrong count, and a past check-in', async () => {
    const { sup, mk } = await setup(); const id = await mk()
    expect((await call('PUT', `/api/staff/inquiries/${id}/rooms`, { rooms: ['nope'] }, sup)).status).toBe(422)
    expect((await call('PUT', `/api/staff/inquiries/${id}/rooms`, { rooms: ['twin', 'twin-2f'] }, sup)).status).toBe(400)
    const old = await mk({ checkIn: '2026-11-20', checkOut: '2026-11-22' })
    await call('PUT', `/api/staff/inquiries/${old}/rooms`, { rooms: ['twin-2f'] }, sup)
    const r = await book(old, sup); expect(r.status).toBe(409); expect((await r.json() as any).message).toContain('passed')
  })
  it('does not let an admin choose the room of an inquiry tagged to someone else', async () => {
    const { sup, mk } = await setup(); const id = await mk()
    const joy = await addAdmin(sup); await repo.updateProfile(joy.j.person.id, { mustChangePassword: false }); const joyC = (await adminSignIn('joy')).cookie
    await call('PUT', `/api/staff/inquiries/${id}/booked-by`, { staffId: (await (await call('GET', '/api/admin/people', undefined, sup)).json() as any).people[0].id }, sup)
    expect((await call('PUT', `/api/staff/inquiries/${id}/rooms`, { rooms: ['twin-2f'] }, joyC)).status).toBe(403)
  })
})

describe('Inbox summary', () => {
  it('counts statuses, long waits, rooms to choose and arrivals', async () => {
    const sup = await signInSuper()
    const quote = (await call('POST', '/api/quote', { checkIn: '2026-12-04', checkOut: '2026-12-06', rooms: [{ roomId: 'twin', adults: 2 }] }).then((r) => r.json()) as any).quote
    const mk = async (ci: string, co: string) => (await repo.createInquiry({ idempotencyKey: 's-' + Math.random(), refCode: 'BQ-' + Math.random().toString(36).slice(2, 6).toUpperCase(), checkIn: ci, checkOut: co, adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3 } as any)).id as string
    const a = await mk('2026-12-04', '2026-12-06'); await mk('2026-12-20', '2026-12-22')
    for (const i of repo.inquiries) i.createdAt = NOW0 - 3 * 3_600_000 // both have waited over 2 hours
    expect((await call('PATCH', `/api/inquiries/${a}/status`, { status: 'Booked', checked: true }, sup)).status).toBe(200)
    const s = await call('GET', '/api/staff/inquiries/summary', undefined, sup).then((r) => r.json()) as any
    expect(s.counts).toEqual({ New: 1, Booked: 1 }); expect(s.waiting).toBe(1); expect(s.needsRoom).toBe(0); expect(s.arriving).toBe(1)
  })
})
