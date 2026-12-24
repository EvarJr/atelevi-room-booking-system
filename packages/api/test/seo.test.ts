import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, seoReply, renderHtml, loadSeo, jsonLd, sitemapXml, llmsTxt } from '../src'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }], seasons: [], kidRules: [], stayRules: [], promos: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin Room', floorNote: null, description: 'Fan room near the beach', capacity: 2, maxExtra: 1 }]
const HTML = '<!doctype html><html><head><title>Atelevi Guest House · Boracay</title><meta name="description" content="x" /><meta property="og:url" content="https://atelevi.com/" /></head><body><div id="root"></div></body></html>'
let repo: MemoryRepository
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  await repo.putSetting('contact', { messenger: 'AteLevi.Tours', whatsapp: '+63 930 819 0255' }, null as never)
  await repo.putSetting('services', { services: [{ id: 'transfer', kind: 'transfer', name: 'Airport transfer', tagline: 'Pickups', description: 'We meet you', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [{ id: 'arr', name: 'Arrival', note: '', price: 1500, basis: 'unit', leg: 'arrival', unitLabel: 'van', maxQty: 4, includes: [], ages: [] }] }] }, null as never)
})
describe('what search engines and AI assistants read', () => {
  it('puts the page title, description, address and hotel facts into the app html', async () => {
    const d = await loadSeo(repo, 'https://atelevi.com'), out = renderHtml(HTML, '/rooms', d)
    expect(out).toContain('<title>Rooms and prices · Atelevi Travel &amp; Tours Services</title>'); expect(out).toContain('rel="canonical" href="https://atelevi.com/rooms"')
    expect(out).toContain('<noscript>'); expect(out).toContain('Twin Room'); expect(out).toContain('from ₱1,500 a night')
    const ld = JSON.parse(out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])
    const hotel = ld['@graph'][0]; expect(hotel['@type']).toContain('Hotel'); expect(hotel.sameAs).toEqual(['https://www.facebook.com/AteLevi.Tours', 'https://atelevitraveltours.com/']); expect(hotel.telephone).toBe('+639308190255')
    expect(hotel.containsPlace[0].name).toBe('Twin Room'); expect(hotel.hasOfferCatalog.itemListElement[0].itemOffered.name).toBe('Airport transfer')
    expect((out.match(/<title>/g) ?? []).length).toBe(1)
  })
  it('uses the title and description a super admin wrote, and keeps the automatic text for the rest', async () => {
    await repo.putSetting('search_listing', { '/': { title: 'Atelevi · Boracay stays and tours', description: 'Book rooms and tours at White Beach.' }, '/nope': { title: 'x' }, '/rooms': { title: '   ' } }, null as never)
    const d = await loadSeo(repo, 'https://atelevi.com')
    expect(Object.keys(d.listing)).toEqual(['/'])
    const home = renderHtml(HTML, '/', d), rooms = renderHtml(HTML, '/rooms', d)
    expect(home).toContain('<title>Atelevi · Boracay stays and tours</title>'); expect(home).toContain('name="description" content="Book rooms and tours at White Beach."'); expect(home).toContain('og:title" content="Atelevi · Boracay stays and tours"')
    expect(rooms).toContain('<title>Rooms and prices · Atelevi Travel &amp; Tours Services</title>')
    await repo.putSetting('search_listing', { '/': { title: 'Only a title' } }, null as never)
    expect(renderHtml(HTML, '/', await loadSeo(repo, 'https://atelevi.com'))).toMatch(/name="description" content="See every Atelevi offer in one place/)
  })
  it('tells search engines and assistants about the sister website and that nothing is paid online here', async () => {
    const d = await loadSeo(repo, 'https://atelevi.com'), out = renderHtml(HTML, '/', d)
    const ld = JSON.parse(out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])
    expect(ld['@graph'][0].sameAs).toContain('https://atelevitraveltours.com/')
    expect(llmsTxt(d)).toContain('no online payment on this site'); expect(llmsTxt(d)).toContain('https://atelevitraveltours.com/')
  })
  it('gives the Explore page its own address, FAQ data and a large share picture', async () => {
    await repo.putSetting('site', { name: 'Atelevi Guest House', heroImage: '/hero.jpg', explore: { faq: { items: [{ q: 'Do I pay online?', a: 'No. Staff confirm on Messenger.' }] } } }, null as never)
    const d = await loadSeo(repo, 'https://atelevi.com'), out = renderHtml(HTML, '/explore', d)
    expect(out).toContain('rel="canonical" href="https://atelevi.com/explore"'); expect(out).toContain('<title>About, location and answers · Atelevi Guest House</title>')
    expect(out).toContain('og:image" content="https://atelevi.com/hero.jpg"'); expect(out).toContain('summary_large_image')
    const ld = JSON.parse(out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]), faq = ld['@graph'].find((x: { '@type': string }) => x['@type'] === 'FAQPage')
    expect(faq.mainEntity[0].name).toBe('Do I pay online?'); expect(out).toContain('Staff confirm on Messenger')
    expect(sitemapXml(d, '2026-12-23')).toContain('<loc>https://atelevi.com/explore</loc>')
  })
  it('serves robots, sitemap and llms.txt, and leaves every other address alone', async () => {
    const get = async (p: string) => seoReply(repo, new URL('https://atelevi.com' + p), '2026-12-16', async () => new Response(HTML))
    expect(await (await get('/robots.txt'))!.text()).toContain('Sitemap: https://atelevi.com/sitemap.xml')
    const map = await (await get('/sitemap.xml'))!.text(); expect(map).toContain('<loc>https://atelevi.com/rooms</loc>'); expect(map).toContain('/transfers'); expect(map).not.toContain('/activities'); expect(map).not.toContain('/packages')
    expect(await (await get('/llms.txt'))!.text()).toContain('Twin Room')
    expect(await get('/assets/app.js')).toBeNull(); expect(await get('/api/rooms')).toBeNull()
    expect((await (await get('/'))!.text())).toContain('Atelevi Travel & Tours Services')
  })
  it('sends the plain app when the facts cannot be read, and never includes anything about guests', async () => {
    const down = async () => { throw new Error('db down') }
    const broken = Object.assign(Object.create(repo), { setting: down, livePrices: down, rooms: down }) as MemoryRepository
    const r = await seoReply(broken, new URL('https://atelevi.com/rooms'), '2026-12-16', async () => new Response(HTML))
    expect(await r!.text()).toBe(HTML)
    const all = JSON.stringify(jsonLd(await loadSeo(repo, 'https://atelevi.com'))) + llmsTxt(await loadSeo(repo, 'https://atelevi.com')) + sitemapXml(await loadSeo(repo, 'https://atelevi.com'), '2026-12-16')
    expect(all).not.toMatch(/ref ?code|BQ-|guest name/i)
  })
})
