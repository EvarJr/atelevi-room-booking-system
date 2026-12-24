// What search engines and AI assistants read: real page titles, structured data about the hotel, a sitemap, robots and a plain summary.
// Only public facts are used: the same things guests see on the site. Never a guest, an inquiry or anything staff-only.
import { fromPrice, groupOf, guestCatalog, DEFAULT_CATALOG, GROUP_PATH, type Catalog, type ServiceGroup } from '@atelevi/domain/services'
import { guestBundles, readBundles } from '@atelevi/domain/bundles'
import type { Repository } from './repository'
import { BRAND_NAME, PAY_ONLINE_SITE } from '@atelevi/domain/brand'

export interface SeoRoom { id: string; name: string; tagline: string; description: string; capacity: number; maxExtra: number; bed: string; size: string; amenities: string[]; from: number; photo: string }
export interface SeoService { group: ServiceGroup; name: string; tagline: string; description: string; from: number }
export interface SeoData {
  origin: string; name: string; tagline: string; address: string; facebook: string; messenger: string; whatsapp: string; geo: { lat: number; lng: number } | null; logo: string; /** the big picture at the top of the home page, for link previews */ hero: string; faq: { q: string; a: string }[]
  rooms: SeoRoom[]; services: SeoService[]; packages: { name: string; tagline: string }[]
  /** What a super admin wrote for the Google result of a page. A missing or empty part is made automatically. */
  listing: Listing
}

/** The title and description under which a page shows in Google, by page address. */
export type Listing = Record<string, { title?: string; description?: string }>
export const LISTING_LIMITS = { title: 70, description: 300 } as const

/** Only the pages that exist, only text, trimmed and short; empty parts are dropped. */
export function readListing(raw: unknown): Listing {
  const out: Listing = {}
  if (!raw || typeof raw !== 'object') return out
  for (const path of SEO_PATHS) {
    const v = (raw as Record<string, unknown>)[path]
    if (!v || typeof v !== 'object') continue
    const title = typeof (v as any).title === 'string' ? (v as any).title.trim().slice(0, LISTING_LIMITS.title) : '', description = typeof (v as any).description === 'string' ? (v as any).description.trim().slice(0, LISTING_LIMITS.description) : ''
    if (title || description) out[path] = { ...(title ? { title } : {}), ...(description ? { description } : {}) }
  }
  return out
}

/** The pages that have their own address. Each is the guest page of the same name. */
export const SEO_PATHS = ['/', '/rooms', '/transfers', '/activities', '/packages', '/explore'] as const
export const isSeoPath = (p: string) => (SEO_PATHS as readonly string[]).includes(p)

const peso = (n: number) => '₱' + Math.round(n).toLocaleString('en-US')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)
const abs = (origin: string, u: string) => (!u ? '' : /^https?:\/\//.test(u) ? u : origin + (u.startsWith('/') ? u : '/' + u))

export async function loadSeo(repo: Repository, origin: string): Promise<SeoData> {
  const [site, contact, content, cat, packs, prices, rooms, listing] = await Promise.all([
    repo.setting<{ name?: string; tagline?: string; address?: string; logo?: string; heroImage?: string; blocks?: { faq?: boolean }; explore?: { faq?: { items?: { q?: string; a?: string }[] } } } | null>('site', null), repo.setting<{ messenger?: string; whatsapp?: string; map?: { show?: boolean; lat?: number; lng?: number } }>('contact', {}),
    repo.setting<{ id: string; tagline?: string; description?: string; bed?: string; size?: string; amenities?: string[]; photos?: string[]; visible?: boolean }[]>('room_content', []),
    repo.setting<Catalog>('services', DEFAULT_CATALOG), repo.setting('bundles', []), repo.livePrices(), repo.rooms(), repo.setting<unknown>('search_listing', {}),
  ])
  const hide = new Set(content.filter((c) => c.visible === false).map((c) => c.id))
  const messenger = typeof contact.messenger === 'string' && /^[A-Za-z0-9.\-_]{3,80}$/.test(contact.messenger.trim()) ? contact.messenger.trim() : ''
  const m = contact.map, lat = Number(m?.lat), lng = Number(m?.lng)
  const guest = guestCatalog(cat)
  return {
    origin, name: (site?.name || BRAND_NAME).slice(0, 80), tagline: (site?.tagline || 'Every Atelevi offer in one place: rooms, packages, transfers and activities in Boracay. See the real price, then chat with us to book.').slice(0, 300), address: (site?.address || '').slice(0, 200),
    facebook: messenger ? `https://www.facebook.com/${messenger}` : '', messenger, whatsapp: typeof contact.whatsapp === 'string' ? contact.whatsapp.replace(/[^\d]/g, '').slice(0, 15) : '',
    geo: m?.show === true && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null, logo: abs(origin, site?.logo ?? '/apple-touch-icon.png'), hero: abs(origin, site?.heroImage ?? ''),
    faq: site?.blocks?.faq === false ? [] : (site?.explore?.faq?.items ?? []).filter((x) => x.q && x.a).slice(0, 20).map((x) => ({ q: clip(String(x.q), 200), a: clip(String(x.a), 500) })),
    rooms: rooms.filter((r) => !hide.has(r.id)).map((r) => {
      const c = content.find((x) => x.id === r.id), pr = prices.settings.rooms.find((x) => x.id === r.id), rates = pr ? Object.values(pr.rates).filter((n) => n > 0) : []
      return { id: r.id, name: r.name, tagline: c?.tagline ?? '', description: clip(c?.description || r.description || '', 400), capacity: r.capacity, maxExtra: r.maxExtra, bed: c?.bed ?? '', size: c?.size ?? '', amenities: (c?.amenities ?? []).slice(0, 12), from: rates.length ? Math.min(...rates) : 0, photo: abs(origin, c?.photos?.[0] ?? '') }
    }),
    services: guest.services.map((s) => ({ group: groupOf(s.kind), name: s.name, tagline: s.tagline, description: clip(s.description, 300), from: fromPrice(s) })),
    packages: guestBundles(readBundles(packs), guest).map((b) => ({ name: b.name, tagline: b.tagline })),
    listing: readListing(listing),
  }
}

const names = (d: SeoData, g: ServiceGroup) => d.services.filter((s) => s.group === g).map((s) => s.name).slice(0, 4).join(', ')

const PAGES: Record<string, { title: (d: SeoData) => string; description: (d: SeoData) => string }> = {
  '/': { title: (d) => `${d.name} · Rooms, Tours & Transfers`, description: () => 'See every Atelevi offer in one place: rooms, packages, transfers and activities. Get the real price, then chat with our Boracay team to book. No online payment.' },
  '/rooms': { title: (d) => `Rooms and prices · ${d.name}`, description: (d) => `${d.rooms.length} room${d.rooms.length === 1 ? '' : 's'} at ${d.name}, Boracay${d.rooms.some((r) => r.from) ? `, from ${peso(Math.min(...d.rooms.filter((r) => r.from).map((r) => r.from)))} a night` : ''}. Pick your dates, see the real price, and our team assists you in chat.` },
  '/transfers': { title: (d) => `Airport and jetty transfers · ${d.name}`, description: (d) => `${names(d, 'transfer') || 'Transfers'} in Boracay. Fixed prices, and our local team assists you every step, with nothing charged until we confirm.` },
  '/activities': { title: (d) => `Island tours and activities · ${d.name}`, description: (d) => `${names(d, 'activity') || 'Tours and activities'} in Boracay. Fixed prices, and our local team assists you every step, with nothing charged until we confirm.` },
  '/explore': { title: (d) => `About, location and answers · ${d.name}`, description: (d) => `${d.name}${d.address ? `, ${d.address}` : ', Boracay'}: what is included in your stay, where we are, and answers to common questions about booking.` },
  '/packages': { title: (d) => `Packages · ${d.name}`, description: (d) => `${d.packages.map((p) => p.name).slice(0, 4).join(', ') || 'Stay and service packages'}: rooms, transfers and activities in one Boracay vacation package, planned and assisted by our local team.` },
}

/** The hotel as machine-readable facts (schema.org). Rooms and services come from the live site, so it never goes stale. */
export function jsonLd(d: SeoData) {
  const hotel: Record<string, unknown> = {
    '@type': ['TravelAgency', 'Hotel', 'LodgingBusiness'], '@id': d.origin + '/#hotel', name: d.name, description: d.tagline, url: d.origin + '/', image: d.logo || undefined, logo: d.logo || undefined,
    ...(d.address ? { address: { '@type': 'PostalAddress', streetAddress: d.address, addressRegion: 'Aklan', addressCountry: 'PH' } } : { address: { '@type': 'PostalAddress', addressLocality: 'Boracay Island, Malay', addressRegion: 'Aklan', addressCountry: 'PH' } }),
    ...(d.geo ? { geo: { '@type': 'GeoCoordinates', latitude: d.geo.lat, longitude: d.geo.lng } } : {}),
    sameAs: [...(d.facebook ? [d.facebook] : []), PAY_ONLINE_SITE.url], ...(d.whatsapp ? { telephone: '+' + d.whatsapp } : {}),
    ...(d.rooms.some((r) => r.from) ? { priceRange: `From ${peso(Math.min(...d.rooms.filter((r) => r.from).map((r) => r.from)))} per night` } : {}), currenciesAccepted: 'PHP',
    ...(d.rooms.length ? { containsPlace: d.rooms.map((r) => ({ '@type': 'HotelRoom', name: r.name, description: r.description || r.tagline || undefined, image: r.photo || undefined, bed: r.bed || undefined, floorSize: r.size || undefined, occupancy: { '@type': 'QuantitativeValue', maxValue: r.capacity + r.maxExtra }, amenityFeature: r.amenities.map((a) => ({ '@type': 'LocationFeatureSpecification', name: a, value: true })), ...(r.from ? { makesOffer: { '@type': 'Offer', priceCurrency: 'PHP', price: r.from, description: 'Lowest nightly rate' } } : {}) })) } : {}),
    ...(d.services.length ? { hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Transfers and activities', itemListElement: d.services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.name, description: s.description || s.tagline || undefined }, ...(s.from ? { priceCurrency: 'PHP', price: s.from } : {}) })) } } : {}),
  }
  const faq = d.faq.length ? [{ '@type': 'FAQPage', '@id': d.origin + '/explore#faq', mainEntity: d.faq.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) }] : []
  return { '@context': 'https://schema.org', '@graph': [hotel, ...faq, { '@type': 'WebSite', '@id': d.origin + '/#site', url: d.origin + '/', name: d.name, inLanguage: ['en', 'tl'] }] }
}

/** A plain-text copy of what the pages say, for assistants and crawlers that do not run the site's scripts. */
export function summaryHtml(d: SeoData): string {
  const li = (s: string) => `<li>${s}</li>`
  return [
    `<h1>${esc(d.name)}, Boracay</h1><p>${esc(d.tagline)}</p>`,
    d.address ? `<p>Address: ${esc(d.address)}</p>` : '',
    d.rooms.length ? `<h2>Rooms</h2><ul>${d.rooms.map((r) => li(`<a href="/rooms">${esc(r.name)}</a>: sleeps ${r.capacity}${r.maxExtra ? ` (up to ${r.capacity + r.maxExtra} with extra persons)` : ''}${r.bed ? `, ${esc(r.bed)}` : ''}${r.from ? `, from ${peso(r.from)} a night` : ''}. ${esc(r.tagline || r.description)}${r.amenities.length ? ` Amenities: ${esc(r.amenities.join(', '))}.` : ''}`)).join('')}</ul>` : '',
    d.services.length ? `<h2>Transfers and activities</h2><ul>${d.services.map((s) => li(`<a href="${GROUP_PATH[s.group]}">${esc(s.name)}</a>${s.from ? `: from ${peso(s.from)}` : ''}. ${esc(s.tagline || s.description)}`)).join('')}</ul>` : '',
    d.packages.length ? `<h2>Packages</h2><ul>${d.packages.map((p) => li(`<a href="/packages">${esc(p.name)}</a>. ${esc(p.tagline)}`)).join('')}</ul>` : '',
    d.faq.length ? `<h2>Questions</h2><dl>${d.faq.map((x) => `<dt>${esc(x.q)}</dt><dd>${esc(x.a)}</dd>`).join('')}</dl>` : '',
    `<h2>How to book</h2><p>Choose your dates on the website and see the real price, then send your inquiry in Messenger${d.facebook ? ` (${esc(d.facebook)})` : ''}. Nothing is charged until we confirm with you.</p>`,
  ].join('')
}

/** What Google shows for a page when nobody wrote it by hand. */
export function autoListing(path: string, d: SeoData): { title: string; description: string } {
  const page = PAGES[path] ?? PAGES['/']
  return { title: page.title(d), description: clip(page.description(d), LISTING_LIMITS.description) }
}

/** The page's own title, description, address and facts, put into the app's HTML before it is sent. */
export function renderHtml(html: string, path: string, d: SeoData): string {
  const auto = autoListing(path, d), mine = d.listing[path] ?? {}
  const title = esc(mine.title || auto.title), desc = esc(clip(mine.description || auto.description, LISTING_LIMITS.description)), url = d.origin + (path === '/' ? '/' : path)
  const head = [
    `<link rel="canonical" href="${url}" />`, `<meta property="og:title" content="${title}" />`, `<meta property="og:description" content="${desc}" />`, `<meta property="og:url" content="${url}" />`,
    d.hero || d.logo ? `<meta property="og:image" content="${esc(d.hero || d.logo)}" />` : '', `<meta property="og:locale" content="en_PH" />`, `<meta name="twitter:card" content="${d.hero ? 'summary_large_image' : 'summary'}" />`,
    `<script type="application/ld+json">${JSON.stringify(jsonLd(d)).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${desc}" />`)
    .replace(/<meta property="og:url"[^>]*>\s*/, '')
    .replace(/<meta property="og:site_name"[^>]*>/, `<meta property="og:site_name" content="${esc(d.name)}" />`)
    .replace('</head>', `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root"></div>\n    <noscript>${summaryHtml(d)}</noscript>`)
}

export const robotsTxt = (origin: string) => `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\n\nSitemap: ${origin}/sitemap.xml\n`

export function sitemapXml(d: SeoData, today: string): string {
  const paths = ['/', '/rooms', ...(['transfer', 'activity'] as const).filter((g) => d.services.some((s) => s.group === g)).map((g) => GROUP_PATH[g]), ...(d.packages.length ? ['/packages'] : []), '/explore']
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${d.origin}${p === '/' ? '/' : p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`
}

/** A short plain-language summary for AI assistants (the llms.txt convention). */
export function llmsTxt(d: SeoData): string {
  const lines = [`# ${d.name}`, '', `> Travel agency in Boracay. We assist guests with their vacation: rooms, airport transfers, island tours and activities. ${d.tagline}`, '', d.address ? `Location: ${d.address}, Boracay, Philippines.` : 'Location: Boracay Island, Malay, Aklan, Philippines.', '']
  if (d.rooms.length) lines.push('## Rooms', ...d.rooms.map((r) => `- [${r.name}](${d.origin}/rooms): sleeps ${r.capacity}${r.bed ? `, ${r.bed}` : ''}${r.from ? `, from ${peso(r.from)} a night` : ''}. ${r.tagline || r.description}`), '')
  if (d.services.length) lines.push('## Transfers and activities', ...d.services.map((s) => `- [${s.name}](${d.origin}${GROUP_PATH[s.group]})${s.from ? `: from ${peso(s.from)}` : ''}. ${s.tagline || s.description}`), '')
  if (d.packages.length) lines.push('## Packages', ...d.packages.map((p) => `- [${p.name}](${d.origin}/packages): ${p.tagline}`), '')
  lines.push('## How to book', `Pick dates on ${d.origin}/ to see the real price, then send the inquiry in Messenger${d.facebook ? ` (${d.facebook})` : ''}. Prices are fixed and there is no online payment on this site: staff confirm in the chat.`, '', `Want to pay online for tours and transfers right away? Use ${PAY_ONLINE_SITE.url} (no rooms, no chat).`, '')
  return lines.join('\n')
}

/** robots.txt, sitemap.xml, llms.txt and the guest pages with their facts in them. Null for any other address, so the Worker serves it as usual.
 *  `appHtml` gives the built app's index.html. If the database cannot be read, the page is sent as it is: guests never wait on this. */
export async function seoReply(repo: Repository, url: URL, today: string, appHtml: () => Promise<Response>): Promise<Response | null> {
  const origin = url.origin, p = url.pathname.replace(/(.)\/+$/, '$1')
  const text = (body: string, type: string) => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'public, max-age=300' } })
  if (p === '/robots.txt') return text(robotsTxt(origin), 'text/plain')
  if (p !== '/sitemap.xml' && p !== '/llms.txt' && !isSeoPath(p)) return null
  const shell = p === '/sitemap.xml' || p === '/llms.txt' ? null : await appHtml()
  try {
    const d = await loadSeo(repo, origin)
    if (p === '/sitemap.xml') return text(sitemapXml(d, today), 'application/xml')
    if (p === '/llms.txt') return text(llmsTxt(d), 'text/plain')
    const html = renderHtml(await shell!.clone().text(), p, d)
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } })
  } catch (e) {
    console.error('seo', e instanceof Error ? e.message : e)
    return shell // the plain app
  }
}
