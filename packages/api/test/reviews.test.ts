import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, MemoryRepository, sessionAuth, type Identity } from '../src'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }], seasons: [], kidRules: [{ from: 0, to: 17, type: 'free' as const }], stayRules: [], promos: [] }
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const NOW = Date.parse('2026-12-02T04:00:00Z')
const google = new Map<string, { id: string; email: string; verified: boolean; provider: string }>()
const identity: Identity = { passwordLogin: async (e: string, pw: string) => e === 'joy@gmail.com' && pw === 'pw', createUser: async () => 'x', setPassword: async () => {}, setEmail: async () => {}, deleteUser: async () => {}, userFromToken: async (t: string) => google.get(t) ?? null } as unknown as Identity
let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, cookie: string
const call = (method: string, path: string, body?: unknown, c = cookie) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms.map((r) => ({ ...r })))
  handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity })
  await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
  google.set('g1', { id: 'gid1', email: 'mara@gmail.com', verified: true, provider: 'google' })
  cookie = ((await call('POST', '/api/staff/google', { accessToken: 'g1' }, '')).headers.get('set-cookie') ?? '').split(';')[0]
})
const r1 = { id: 'a', text: 'Clean rooms and the pickup was on time.', label: 'Family of four', month: '2026-11', visible: true }

describe('guest reviews', () => {
  it('shows guests only visible reviews, newest first, with nothing else attached', async () => {
    expect((await call('PUT', '/api/admin/reviews', { reviews: [r1, { ...r1, id: 'b', text: 'Hidden one', visible: false }, { ...r1, id: 'c', text: 'Older one', month: '2026-03' }] })).status).toBe(200)
    const got = await (await call('GET', '/api/reviews', undefined, '')).json()
    expect(got.reviews.map((r: { text: string }) => r.text)).toEqual(['Clean rooms and the pickup was on time.', 'Older one'])
    expect(Object.keys(got.reviews[0]).sort()).toEqual(['label', 'month', 'text'])
  })
  it('lets only a signed-in super admin save, and rejects empty or odd reviews', async () => {
    expect((await call('PUT', '/api/admin/reviews', { reviews: [r1] }, '')).status).toBeGreaterThanOrEqual(401)
    expect((await call('PUT', '/api/admin/reviews', { reviews: [{ ...r1, text: '  ' }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/reviews', { reviews: [{ ...r1, month: 'March' }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/reviews', { reviews: [r1, r1] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/reviews', { reviews: [{ ...r1, name: 'Ana Cruz' }] })).status).toBe(400)
  })
})
