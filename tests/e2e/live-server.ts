// Runs the real API handler (in-memory database) and serves the built site, so the live guest flow can be tested in a browser.
// Usage: VITE_DEMO= npm run build && npx tsx tests/e2e/live-server.ts   (port 4180)
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { createHandler, MemoryRepository, sessionAuth, type Identity, type Mailer } from '../../packages/api/src'
import { seedRooms, seedSettings } from '../../apps/web/src/data/seed'
import { defaultHotel } from '../../packages/domain/src/hotels'

const settings = seedSettings()
const rooms = seedRooms().map((r) => { const c = settings.rooms.find((x) => x.id === r.id)!; return { id: r.id, name: r.name, floorNote: r.floorNote, description: r.description, capacity: c.capacity, maxExtra: c.maxExtra } })
export const repo = new MemoryRepository({ version: settings.version, settings }, rooms)
repo.settings['reach'] = { required: false } // most flows send without a number; reach-flow turns the rule on
repo.blocks.push({ roomId: rooms[0].id, checkIn: '2027-01-05', checkOut: '2027-01-08' })

let maintenance = false
let botOk = true
// staff sign-in fakes: passwords live in a map, emails are kept so the test can read the code
const users = new Map<string, { id: string; password: string }>()
const mails: { to: string; subject: string; text: string }[] = []
const identity: Identity = {
  async passwordLogin(email, password) { return users.get(email)?.password === password },
  async createUser(email, password) { const id = crypto.randomUUID(); users.set(email, { id, password }); return id },
  async setPassword(id, password) { for (const u of users.values()) if (u.id === id) u.password = password },
  async setEmail(id, email) { const hit = [...users].find(([, u]) => u.id === id); if (hit) { users.delete(hit[0]); users.set(email, hit[1]) } },
  async deleteUser(id) { for (const [e, u] of users) if (u.id === id) users.delete(e) },
  async userFromToken(t) { return t === 'g-mara' ? { id: 'gid-mara', email: 'mara@gmail.com', verified: true, provider: 'google' } : null },
}
const mailer: Mailer = { async send(m) { mails.push(m) } }
void repo.createProfile({ username: 'mara', displayName: 'Mara Santos', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
let lastCalendar: unknown = null
const handle = createHandler({
  repo, now: () => Date.now(), allow: () => true,
  turnstile: async (t) => botOk && t !== 'bad',
  auth: sessionAuth(repo), identity, mailer,
  backup: { url: 'https://script.google.com/macros/s/TEST/exec', secret: 'test-backup-secret' },
  calendar: { url: 'https://script.google.com/macros/s/CAL/exec', secret: 'test-calendar-secret' },
  fetcher: (async (_u: unknown, init?: RequestInit) => { if (init?.method === 'POST' && String(init.body).includes('"events"')) lastCalendar = JSON.parse(String(init.body)); return init?.method === 'POST' ? new Response(JSON.stringify({ ok: true, rows: 1 })) : new Response('Room,Check-in,Check-out,Notes\nTwin Room,2027-04-01,2027-04-05,x\nGarden,2027-04-02,2027-04-03,\nPenthouse,2027-04-02,2027-04-03,\nCabana,2027-04-10,2027-04-11,\n@covered,2027-03-01,2027-04-30\n@covered,2027-06-01,2027-07-01') }) as unknown as typeof fetch, // the staff sheet
  googleStart: (origin) => `${origin}/__test/google`,
})
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const dist = join(__dirname, '../../apps/web/dist')

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x')
  if (url.pathname === '/__test/maintenance') { maintenance = url.searchParams.get('on') === '1'; repo.settings['maintenance'] = maintenance ? { on: true, message: 'Back soon' } : { on: false }; res.end('ok'); return }
  if (url.pathname === '/__test/credit') { repo.settings['credit'] = { label: 'Developed by Test Dev', url: 'https://example.com/me' }; res.end('ok'); return }
  if (url.pathname === '/__test/seed-security') { // what the security watch found lately: ?n=400 puts that many refused requests into the last few minutes
    const n = Number(url.searchParams.get('n') ?? 0), at = Date.now()
    repo.security.length = 0
    if (n > 0) repo.security.push({ at: at - 120_000, kind: 'rate-limited', n, ips: [{ ip: '203.0.113.9', n: Math.round(n * 0.8) }, { ip: '198.51.100.4', n: Math.round(n * 0.2) }], paths: [{ path: '/api/rooms', n }] }, { at: at - 3_600_000 * 5, kind: 'probe', n: 4, ips: [{ ip: '203.0.113.9', n: 4 }], paths: [{ path: '/api/wp-login.php', n: 4 }] })
    res.end('ok'); return
  }
  if (url.pathname === '/__test/block-all') { // every room taken for ?from=..&to=.. (the nights from, up to but not including to)
    const blocks = (repo as unknown as { blocks: { roomId: string; checkIn: string; checkOut: string }[] }).blocks
    for (const r of rooms) blocks.push({ roomId: r.id, checkIn: url.searchParams.get('from')!, checkOut: url.searchParams.get('to')! }); res.end('ok'); return
  }
  if (url.pathname === '/__test/reach') { repo.settings['reach'] = { required: url.searchParams.get('on') === '1' }; res.end('ok'); return }
  if (url.pathname === '/__test/contact') { repo.settings['contact'] = url.searchParams.get('on') === '1' ? { messenger: 'atelevi.guesthouse', whatsapp: '+63 917 123 4567' } : {}; res.end('ok'); return }
  if (url.pathname === '/__test/google') { res.writeHead(302, { location: '/auth/callback#access_token=g-mara' }); res.end(); return }
  if (url.pathname === '/__test/lastmail') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(mails[mails.length - 1] ?? null)); return }
  if (url.pathname === '/__test/hotels') { // several hotels on or off; on adds a second hotel with one room at a net rate of 3000 plus 10%
    const on = url.searchParams.get('on') === '1'; repo.settings['multi_hotel'] = { on }
    if (on) {
      await repo.saveHotel({ ...defaultHotel(), id: 'sunset', name: 'Sunset Palms', area: 'Station 1', description: 'Quiet beachfront.', stars: 4, mode: 'live', markupPct: 10, sortOrder: 1 }, null)
      const b = repo.forHotel('sunset')
      await b.addRoom({ id: 'sunset--deluxe', name: 'Deluxe Sea View', capacity: 2, maxExtra: 0 })
      await b.publishPrices({ version: 0, rooms: [{ id: 'sunset--deluxe', capacity: 2, maxExtra: 0, extraFee: 0, rates: { 1: 3000, 2: 3000 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] }, 'start', 'nobody')
    }
    res.end('ok'); return
  }
  if (url.pathname === '/__test/identical') { // give a room two identical rooms (no price of their own)
    const lead = repo.prices.settings.rooms.find((r) => r.id === url.searchParams.get('lead'))!, base = repo.roomList.find((r) => r.id === lead.id)!
    for (const id of ['unit-b', 'unit-c']) repo.roomList.push({ ...base, id, name: base.name + ' ' + id })
    lead.units = ['unit-b', 'unit-c']; res.end('ok'); return
  }
  if (url.pathname === '/__test/split-scene') { // no room free for the whole stay, but two rooms that together cover it
    const a = url.searchParams.get('from')!, b = url.searchParams.get('to')!, m = url.searchParams.get('mid')!
    const blocks = (repo as unknown as { blocks: { roomId: string; checkIn: string; checkOut: string }[] }).blocks
    blocks.length = 0
    rooms.forEach((r, n) => { if (n >= 2) blocks.push({ roomId: r.id, checkIn: a, checkOut: b }); else if (n === 0) blocks.push({ roomId: r.id, checkIn: m, checkOut: b }); else blocks.push({ roomId: r.id, checkIn: a, checkOut: m }) })
    repo.settings['split_stay'] = { on: url.searchParams.get('on') === '1', minNights: 2 }; res.end(JSON.stringify({ rooms: rooms.slice(0, 2).map((r) => r.name) })); return
  }
  if (url.pathname === '/__test/seed-stays') { // stays typed on the staff board: [{room: index, from, to, text}]
    const list = JSON.parse(url.searchParams.get('list')!) as { room: number; from: string; to: string; text: string }[]
    await repo.putSetting('board_edits', list.map((x, n) => ({ id: 'seed' + n, kind: 'add', roomId: rooms[x.room].id, from: x.from, to: x.to, text: x.text, at: Date.now(), by: 'test' })), null); res.end('ok'); return
  }
  if (url.pathname === '/__test/room-sizes') { // sizes written in the rooms' details: ?list=[["Room name or index","24 sqm"]]
    const list = JSON.parse(url.searchParams.get('list')!) as [number, string][]
    await repo.putSetting('room_content', list.map(([i, size]) => ({ id: rooms[i].id, name: rooms[i].name, tagline: '', floor: '', floorNote: '', description: '', bed: '', size, visible: true, amenities: [], photos: [] })), null); res.end('ok'); return
  }
  if (url.pathname === '/__test/seed-inquiry') {
    const r = await handle(new Request('http://x/api/inquiries', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idempotencyKey: 'seed-' + Date.now(), checkIn: '2027-03-10', checkOut: '2027-03-12', rooms: [{ roomId: rooms[1].id, adults: 1 }], turnstileToken: 'ok', request: 'Late arrival please' }) }))
    res.setHeader('content-type', 'application/json'); res.end(await r.text()); return
  }
  if (url.pathname === '/__test/set-status') { const i = repo.inquiries[repo.inquiries.length - 1]; if (url.searchParams.get('to') === 'Booked') (repo as unknown as { blocks: unknown[] }).blocks = []; await repo.setStatus(i.id, url.searchParams.get('to') as never, 'test'); res.end('ok'); return }
  if (url.pathname === '/__test/lastcalendar') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(lastCalendar)); return }
  if (url.pathname === '/__test/inquiries') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(repo.inquiries)); return }
  if (url.pathname.startsWith('/api/')) {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer)
    const r = await handle(new Request('http://' + req.headers.host + req.url, { method: req.method, headers: req.headers as Record<string, string>, body: ['GET', 'HEAD'].includes(req.method!) ? undefined : Buffer.concat(chunks) }))
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return
  }
  try {
    const file = url.pathname === '/' ? '/index.html' : url.pathname
    const body = await readFile(join(dist, file)); res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(body)
  } catch { res.writeHead(200, { 'content-type': 'text/html' }); res.end(await readFile(join(dist, 'index.html'))) }
}).listen(4180, () => console.log('live test server on 4180'))
