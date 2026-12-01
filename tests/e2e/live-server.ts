// Runs the real API handler (in-memory database) and serves the built site, so the live guest flow can be tested in a browser.
// Usage: VITE_DEMO= npm run build && npx tsx tests/e2e/live-server.ts   (port 4180)
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { createHandler, MemoryRepository } from '../../packages/api/src'
import { seedRooms, seedSettings } from '../../apps/web/src/data/seed'

const settings = seedSettings()
const rooms = seedRooms().map((r) => { const c = settings.rooms.find((x) => x.id === r.id)!; return { id: r.id, name: r.name, floorNote: r.floorNote, description: r.description, capacity: c.capacity, maxExtra: c.maxExtra } })
export const repo = new MemoryRepository({ version: settings.version, settings }, rooms)
repo.blocks.push({ roomId: rooms[0].id, checkIn: '2027-01-05', checkOut: '2027-01-08' })

let maintenance = false
let botOk = true
const handle = createHandler({
  repo, now: () => Date.now(), allow: () => true,
  turnstile: async (t) => botOk && t !== 'bad',
  auth: async () => null,
})
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const dist = join(__dirname, '../../apps/web/dist')

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x')
  if (url.pathname === '/__test/maintenance') { maintenance = url.searchParams.get('on') === '1'; repo.settings['maintenance'] = maintenance ? { on: true, message: 'Back soon' } : { on: false }; res.end('ok'); return }
  if (url.pathname === '/__test/contact') { repo.settings['contact'] = url.searchParams.get('on') === '1' ? { messenger: 'atelevi.guesthouse', whatsapp: '+63 917 123 4567' } : {}; res.end('ok'); return }
  if (url.pathname === '/__test/inquiries') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(repo.inquiries)); return }
  if (url.pathname.startsWith('/api/')) {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer)
    const r = await handle(new Request('http://x' + req.url, { method: req.method, headers: req.headers as Record<string, string>, body: ['GET', 'HEAD'].includes(req.method!) ? undefined : Buffer.concat(chunks) }))
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return
  }
  try {
    const file = url.pathname === '/' ? '/index.html' : url.pathname
    const body = await readFile(join(dist, file)); res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(body)
  } catch { res.writeHead(200, { 'content-type': 'text/html' }); res.end(await readFile(join(dist, 'index.html'))) }
}).listen(4180, () => console.log('live test server on 4180'))
