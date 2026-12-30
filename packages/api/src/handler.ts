// The whole API as one function: Request in, Response out. It knows nothing about Cloudflare or Supabase;
// those arrive through `deps`, so the same code runs in production and in tests.
import { readCredit } from './credit'
import type { ActivityRow } from '@atelevi/domain/activity'
import { canEditInquiry, LOCKED } from './inquiry-access'
import { AvailabilityService } from '@atelevi/domain/availability'
import { addDays, toDay, todayIso } from '@atelevi/domain/dates'
import { sellingPrices } from './selling'
import { offerFor } from './hotel-offers'
import { DEFAULT_HOTEL } from '@atelevi/domain/hotels'
import { PricingService } from '@atelevi/domain/pricing'
import { REQUEST_LIMITS, serviceOnlyQuote } from '@atelevi/domain/servicerequest'
import type { BookedMap } from '@atelevi/domain/types'
import { RefCodeTaken, RoomAlreadyBooked, type ClosedNight, type Repository } from './repository'
import { closureNights, type Closure } from './closures'
import { activityBody, BadRequest, dateParam, inquiryBody, quoteBody, statusBody } from './validate'
import { DEFAULT_CATALOG, guestCatalog, priceExtras, type Catalog } from '@atelevi/domain/services'
import { guestReviews, readReviews } from '@atelevi/domain/reviews'
import { applyBundle, guestBundles, nightsOf, readBundles } from '@atelevi/domain/bundles'
import type { Identity } from './identity'
import type { Mailer } from './mailer'
import { readFormats } from '@atelevi/domain/formats'
import { readReach, hasReach } from '@atelevi/domain/reach'
import { guestsOf, readSplit, splitProblem, SPLIT_DEFAULT } from '@atelevi/domain/split'
import type { BackupTarget } from './backup'
import type { CalendarTarget } from './calendar'
import { err, json } from './http'
import { Preflight } from './preflight'
import { staffRoutes } from './staff-routes'
import { SecurityWatch } from './security-watch'
import { guestClosed } from './availability-check'

export interface Staff { id: string; role: 'admin' | 'super'; name?: string; username?: string; email?: string; mustChangePassword?: boolean; sessionHash?: string }
export interface Deps {
  repo: Repository
  now?: () => number
  turnstile: (token: string | undefined, ip: string) => Promise<boolean>
  auth: (req: Request) => Promise<Staff | null>
  allow: (key: string) => boolean // rate limit: false means too many requests
  identity?: Identity // where staff passwords live (Supabase Auth)
  mailer?: Mailer     // sends the sign-in codes
  fetcher?: typeof fetch // outgoing requests (the staff sheet); tests pass a fake
  googleStart?: (origin: string) => string // where to send a super admin to sign in with Google
  calendar?: CalendarTarget // the Google Calendar script (see docs/CALENDAR.md); unset means no calendar sync
  backup?: BackupTarget // the backup sheet's script (see docs/BACKUP.md); unset means backups are off
  watch?: SecurityWatch // counts what the site refuses, for the owners' Security page (one is made when none is given)
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0, O, 1, I, L
const refCode = () => {
  const b = crypto.getRandomValues(new Uint8Array(4))
  return 'BQ-' + Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('')
}

/** The API for one hotel. Every query inside it runs on `deps.repo`, which is already limited to that hotel. */
function createHotelHandler(deps0: Deps) {
  const watch = deps0.watch ?? new SecurityWatch(), deps: Deps = { ...deps0, watch }
  const now = deps.now ?? Date.now
  const { repo } = deps
  const staffHandler = staffRoutes(deps, now)

  const guestClosedNights = (from: string, to: string) => guestClosed(repo, from, to)

  async function bookedMap(from: string, to: string): Promise<BookedMap> {
    const map: BookedMap = {}
    for (const b of await guestClosedNights(from, to)) (map[b.roomId] ??= []).push([toDay(b.checkIn), toDay(b.checkOut)])
    return map
  }

  /** For a services-only request the dates are the days the services are for: a stretch of up to REQUEST_LIMITS.maxDays, starting today or later. */
  function checkDates(checkIn: string, checkOut: string, stay = true): Response | null {
    if (!stay && toDay(checkOut) - toDay(checkIn) > REQUEST_LIMITS.maxDays) return err(400, 'too-long', { message: 'Choose a shorter stretch of days.' })
    const today = todayIso(now())
    if (checkIn < today) return err(400, 'past-date', { message: 'Check-in cannot be in the past.' })
    if (checkIn > addDays(today, 550)) return err(400, 'too-far', { message: 'That date is too far ahead.' })
    if (checkOut <= checkIn) return err(400, 'dates', { message: 'Check-out must be after check-in.' })
    return null
  }

  const run = async (req: Request): Promise<Response> => {
    const url = new URL(req.url)
    const path = url.pathname.replace(/\/+$/, '')
    const ip = req.headers.get('cf-connecting-ip') ?? 'unknown'
    try {
      if (path === '/api/health' && req.method === 'GET') return json({ ok: true })
      if (Number(req.headers.get('content-length') ?? 0) > 1_200_000) { watch.note('too-large', ip, path); return err(413, 'too-large') } // the biggest thing sent here is one shrunk picture

      // staff sign-in and staff tools come first: they work even in maintenance mode
      const staffReply = await staffHandler(req, path, url, ip)
      if (staffReply) return staffReply

      // changing an inquiry's status needs a staff sign-in, not a guest
      const statusRoute = path.match(/^\/api\/inquiries\/([0-9a-f-]{36})\/status$/)
      if (statusRoute) {
        if (req.method !== 'PATCH') return err(405, 'method')
        const staff = await deps.auth(req)
        if (!staff) return err(401, 'sign-in-required')
        if (staff.mustChangePassword) return err(403, 'password-change-required')
        const { status, note, checked } = statusBody(await req.json().catch(() => { throw new BadRequest('body', 'expected JSON') }))
        try {
          const cur = await repo.inquiryView(statusRoute[1])
          if (cur && !canEditInquiry(staff, cur.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
          if (cur && status === 'Booked' && cur.inquiry.status !== 'Booked') {
            // the system rechecks the details before it blocks the room
            const items = await new Preflight(repo, todayIso(now())).check(cur.inquiry)
            if (items.some((x) => x.level === 'block')) return err(409, 'not-ready', { items, message: items.find((x) => x.level === 'block')!.detail })
            if (items.some((x) => x.level === 'warn') && !checked) return err(409, 'needs-check', { items, message: 'Check the details before booking.' })
          }
          const row = await repo.setStatus(statusRoute[1], status, staff.id, note)
          if (row && status === 'Booked' && cur && !cur.inquiry.bookedBy) await repo.setBookedBy(row.id, staff.id, staff.id).catch(() => undefined) // whoever books it is tagged as the one who booked it
          return row ? json({ id: row.id, status: row.status }) : err(404, 'not-found')
        } catch (e) {
          if (e instanceof RoomAlreadyBooked) return err(409, 'room-already-booked', { message: 'Another booking already holds these nights.' })
          throw e
        }
      }

      if (!path.startsWith('/api/')) return err(404, 'not-found')

      // uploaded pictures: public, and cached for a year because each upload gets its own address
      const img = path.match(/^\/api\/img\/([0-9a-f-]{36})$/)
      if (img && req.method === 'GET') {
        const row = await repo.getImage(img[1]); if (!row) return err(404, 'not-found')
        const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0))
        return new Response(bytes, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } })
      }

      // maintenance: guests get nothing but a notice; signed-in staff can preview
      const maint = await repo.setting<{ on: boolean; message?: string; returnDate?: string }>('maintenance', { on: false })
      if (maint.on && !(await deps.auth(req))) return json({ error: 'maintenance', message: maint.message ?? null, returnDate: maint.returnDate ?? null }, 503)

      if (!deps.allow(`${ip}:${req.method === 'POST' ? path : 'read'}`)) { watch.note('rate-limited', ip, path); return err(429, 'slow-down') }

      // Setup check: says only whether the database answers, with a status number and code. Never keys, addresses or messages.
      if (req.method === 'GET' && path === '/api/health/db') {
        try { await repo.rooms(); return json({ ok: true }) } catch (e) {
          const x = e as { status?: number; pgCode?: string; name?: string }
          return json({ ok: false, status: x.status ?? null, code: x.pgCode ?? null, kind: x.name ?? 'Error' }, 503)
        }
      }

      // the hotels guests can choose from: only the ones that are switched on, and never the net rate, markup, contacts or notes
      if (req.method === 'GET' && path === '/api/hotels') {
        // the upgrade is a switch: off means guests only ever see the one hotel they have today
        const on = (await repo.setting<{ on?: boolean }>('multi_hotel', { on: false })).on === true
        const all = (await repo.hotels()).filter((h) => h.active && (on || h.id === DEFAULT_HOTEL))
        return json({ enabled: on, hotels: all.map((h) => ({ id: h.id, name: h.name, area: h.area, address: h.address, description: h.description, stars: h.stars, photo: h.photo, mode: h.mode })) }, 200, 'public, max-age=60')
      }
      // which hotels can take these dates, and from how much (only when several hotels is on)
      if (req.method === 'GET' && path === '/api/hotels/offers') {
        const checkIn = dateParam(url.searchParams.get('checkIn'), 'checkIn'), checkOut = dateParam(url.searchParams.get('checkOut'), 'checkOut')
        const adults = Math.round(Number(url.searchParams.get('adults') ?? 2)); if (!(adults >= 1 && adults <= 30)) throw new BadRequest('adults', 'between 1 and 30')
        const bad = checkDates(checkIn, checkOut); if (bad) return bad
        if ((await repo.setting<{ on?: boolean }>('multi_hotel', { on: false })).on !== true) return json({ enabled: false, offers: [] })
        const hotels = (await repo.hotels()).filter((h) => h.active)
        const offers = await Promise.all(hotels.map((h) => offerFor(repo.forHotel(h.id), h, checkIn, checkOut, adults).catch(() => null)))
        return json({ enabled: true, offers: offers.filter((o) => o !== null) }, 200, 'public, max-age=20')
      }
      if (req.method === 'GET' && path === '/api/rooms') { await repo.count(todayIso(now()), '/'); return json({ rooms: await repo.rooms() }, 200, 'public, max-age=60') }
      // how guests reach the hotel: set by a super admin, shown on the Sent page
      if (req.method === 'GET' && path === '/api/contact') {
        type Contact = { messenger?: unknown; whatsapp?: unknown; map?: { show?: unknown; lat?: unknown; lng?: unknown } }
        // every hotel's inquiries go to the agency's own Messenger and WhatsApp (the first hotel's), unless that hotel was given its own
        const own = await repo.setting<Contact>('contact', {})
        const c = repo.hotelId !== DEFAULT_HOTEL && !own.messenger && !own.whatsapp ? { ...(await repo.forHotel(DEFAULT_HOTEL).setting<Contact>('contact', {})), map: own.map } : own
        const messenger = typeof c.messenger === 'string' && /^[A-Za-z0-9.\-_]{3,80}$/.test(c.messenger.trim()) ? c.messenger.trim() : null
        const whatsapp = typeof c.whatsapp === 'string' && /^\d{8,15}$/.test(c.whatsapp.replace(/[\s+\-()]/g, '')) ? c.whatsapp.replace(/[\s+\-()]/g, '') : null
        const m = c.map, lat = Number(m?.lat), lng = Number(m?.lng)
        const map = m && m.show === true && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null // hidden maps are never sent
        return json({ messenger, whatsapp, map }, 200, 'public, max-age=60')
      }
      // what a guest does on the site, kept anonymously (searched dates, rooms looked at, pages reached). A signed-in staff member's own activity is labelled as staff.
      if (req.method === 'POST' && path === '/api/activity') {
        const b = activityBody(await req.json().catch(() => { throw new BadRequest('body', 'expected JSON') }))
        if (!deps.allow(`visitor:${b.visitor}`)) return json({ ok: true })   // too many from one visitor: quietly ignored
        const staff = !!(await deps.auth(req)), t = now()
        await repo.addActivity(b.events.map((e): ActivityRow => ({ ...e, at: typeof e.at === 'number' ? Math.min(t, Math.max(t - 600_000, e.at)) : t, visitor: b.visitor, staff, ...(b.src ? { src: b.src } : {}) }))).catch(() => undefined)   // never fail a guest page for this
        return json({ ok: true })
      }
      // the "Developed by" credit in the footer (the name and the link only)
      if (req.method === 'GET' && path === '/api/credit') return json(readCredit(await repo.setting('credit', null)), 200, 'public, max-age=300')
      // what a super admin wrote about the hotel and its rooms: name, pictures, banner, room details
      if (req.method === 'GET' && path === '/api/site') {
        const hotel = await repo.setting<Record<string, unknown> | null>('site', null)
        const rooms = await repo.setting<unknown[]>('room_content', [])
        return json({ hotel, rooms }, 200, 'public, max-age=60')
      }
      // how guests may book: set by a super admin (room by room when no room is free for every night)
      if (req.method === 'GET' && path === '/api/booking') return json({ split: readSplit(await repo.setting('split_stay', SPLIT_DEFAULT)), reach: readReach(await repo.setting('reach', {})) }, 200, 'public, max-age=30')
      // the services guests can add on the review page (hidden ones are never sent)
      if (req.method === 'GET' && path === '/api/formats') return json(readFormats(await repo.setting('formats', {})), 200, 'public, max-age=60')
      if (req.method === 'GET' && path === '/api/services') {
        const [cat, packs] = await Promise.all([repo.setting<Catalog>('services', DEFAULT_CATALOG), repo.setting('bundles', [])])
        const guest = guestCatalog(cat)
        return json({ ...guest, bundles: guestBundles(readBundles(packs), guest) }, 200, 'public, max-age=60')
      }
      // reviews a super admin copied from the hotel's Facebook page (hidden ones are never sent)
      if (req.method === 'GET' && path === '/api/reviews') return json({ reviews: guestReviews(readReviews(await repo.setting('reviews', []))).map(({ text, label, month }) => ({ text, label, month })) }, 200, 'public, max-age=60')
      if (req.method === 'GET' && path === '/api/prices') { const p = await sellingPrices(repo); return json(p, 200, 'public, max-age=60') }

      if (req.method === 'GET' && path === '/api/interest') {
        const from = dateParam(url.searchParams.get('from'), 'from'), to = dateParam(url.searchParams.get('to'), 'to')
        if (to <= from || toDay(to) - toDay(from) > 60) throw new BadRequest('to', 'range must be between 1 and 60 days')
        // only how many asked for each room in the last 7 days: never who, never which inquiry
        return json({ rooms: await repo.interest(from, to, now() - 7 * 86_400_000) }, 200, 'public, max-age=60')
      }
      if (req.method === 'GET' && path === '/api/availability') {
        const from = dateParam(url.searchParams.get('from'), 'from'), to = dateParam(url.searchParams.get('to'), 'to')
        if (to <= from || toDay(to) - toDay(from) > 600) throw new BadRequest('to', 'range must be between 1 and 600 days')
        // only room and dates: never who booked, never the inquiry
        const closed = (await guestClosedNights(from, to)).map((b) => ({ roomId: b.roomId, checkIn: b.checkIn, checkOut: b.checkOut }))
        return json({ closed }, 200, 'public, max-age=20')
      }

      if (req.method === 'POST' && path === '/api/quote') {
        const b = quoteBody(await req.json().catch(() => { throw new BadRequest('body', 'expected JSON') }))
        const bad = checkDates(b.checkIn, b.checkOut); if (bad) return bad
        const { settings } = await sellingPrices(repo)
        return json({ quote: new PricingService(settings).quote(b) })
      }

      if (req.method === 'POST' && path === '/api/inquiries') {
        const b = inquiryBody(await req.json().catch(() => { throw new BadRequest('body', 'expected JSON') }))
        if (b.trap) return json({ refCode: 'BQ-0000', total: 0 }, 200) // looks like success, stores nothing
        // a way to reach the guest if they never send the message in Messenger or WhatsApp: a mobile number or their Messenger name
        if (readReach(await repo.setting('reach', {})).required && !hasReach(b.contact)) throw new BadRequest('contact', 'Add a mobile number or your Messenger name so we can reach you.')
        // everything this needs is read at the same time as the security check is verified, so the guest waits for the slowest one, not for all of them in a row
        const serviceOnly = b.rooms.length === 0
        const badDates = checkDates(b.checkIn, b.checkOut, !serviceOnly)
        const [human, again, live, catalog, booked, packs] = await Promise.all([
          deps.turnstile(b.turnstileToken, ip), repo.inquiryByKey(b.idempotencyKey),
          badDates ? null : sellingPrices(repo), badDates || !(b.extras.length || b.bundleId) ? null : repo.setting<Catalog>('services', DEFAULT_CATALOG), badDates || serviceOnly ? null : bookedMap(b.checkIn, b.checkOut),
          b.bundleId ? repo.setting('bundles', []) : null,
        ])
        if (!human) { watch.note('bot-check', ip, path); return err(403, 'bot-check-failed') }
        if (again) return json({ refCode: again.refCode, total: again.quote.total + (again.quote.extras?.total ?? 0), replayed: true })
        if (badDates) return badDates
        // a split stay (rooms moving on from one to the next) only when a super admin turned it on, and only if every guest's rooms cover the stay
        if (b.rooms.some((r) => r.slot != null)) {
          const split = readSplit(await repo.setting('split_stay', SPLIT_DEFAULT))
          if (!split.on) return err(422, 'split-off', { message: 'Booking room by room is not available right now.' })
          const why = splitProblem(b.rooms, b.checkIn, b.checkOut, split.minNights)
          if (why) return err(422, 'bad-split', { reason: why, message: 'The rooms you chose do not cover every night of your stay.' })
        }
        const { version, settings } = live!
        // who the services are for: the guests in the rooms, or the party of a services-only request
        const party = serviceOnly ? { adults: b.party!.adults, extra: 0, kids: b.party!.kids } : guestsOf(b.rooms)
        const quote = serviceOnly ? serviceOnlyQuote(version) : new PricingService(settings).quote({ checkIn: b.checkIn, checkOut: b.checkOut, rooms: b.rooms, promoCode: b.promoCode })
        if (!quote.ok) return err(422, 'no-quote', { reason: quote.reason, detail: quote.detail ?? null })
        // extra services are priced here from the saved catalog, never from what the page sent
        let withExtras = quote
        if (b.extras.length) {
          const r = priceExtras(catalog!, b.extras, { pax: party.adults + party.extra + party.kids.length, checkIn: b.checkIn, checkOut: b.checkOut })
          if (!r.ok) return err(422, 'bad-extras', { reason: r.reason, detail: r.detail, message: 'One of the extra services is no longer available. Review them and try again.' })
          withExtras = { ...quote, extras: r.extras }
        }
        // a package: the server checks the booking really has what the package needs, then takes its saving off
        if (b.bundleId) {
          const g = party
          const r = applyBundle(readBundles(packs), b.bundleId, { checkIn: b.checkIn, checkOut: b.checkOut, nights: serviceOnly ? 0 : nightsOf(b.checkIn, b.checkOut), rooms: b.rooms, roomTotal: quote.total, promoDiscount: quote.discount,
            lines: withExtras.extras?.lines ?? [], choices: b.bundleChoices, adults: g.adults + g.extra, kidAges: g.kids, pax: g.adults + g.extra + g.kids.length, catalog: guestCatalog(catalog!), lead: (id) => settings.rooms.find((x) => x.id === id)?.id ?? settings.rooms.find((x) => x.units?.includes(id))?.id ?? id }, withExtras.extras)
          if (!r.ok) return err(422, 'bad-bundle', { reason: 'missing' in r ? r.missing : [r.reason], message: 'That package does not match your booking. Review it and try again.' })
          // the per-person split the page worked out is kept only when it really adds up to the package's price and matches who is coming
          const sh = b.bundleShare, bundle = readBundles(packs).find((x) => x.id === b.bundleId), all = r.extras.total + withExtras.total
          const fits = sh && bundle && sh.adults.count === g.adults + g.extra && sh.kids.length === g.kids.length && sh.adults.amount + sh.kids.reduce((n, k) => n + k.amount, 0) === all
          withExtras = { ...withExtras, extras: { ...r.extras, ...(fits ? { package: { id: bundle!.id, name: bundle!.name, adults: sh!.adults, kids: sh!.kids, saving: r.discount, percent: r.percent } } : {}) } }
        }
        const grand = withExtras.total + (withExtras.extras?.total ?? 0)
        if (b.shownTotal != null && b.shownTotal !== grand) return err(409, 'price-changed', { quote: withExtras, grandTotal: grand })

        const avail = new AvailabilityService(settings.rooms, booked ?? {})
        const span = (r: (typeof b.rooms)[number]) => ({ roomId: r.roomId, from: toDay(r.from ?? b.checkIn), to: toDay(r.to ?? b.checkOut) })
        const taken = b.rooms.filter((r) => { const x = span(r); return avail.roomStatus(x.roomId, x.from, x.to).status !== 'available' }).map((r) => r.roomId)
        if (taken.length) return err(409, 'unavailable', { rooms: taken })

        const real = avail.placeRanges(b.rooms.map(span)); if (!real) return err(409, 'unavailable', { rooms: b.rooms.map((r) => r.roomId) })
        const placed = b.rooms.map((r, i) => ({ ...r, roomId: real[i] })) // identical rooms book real rooms that are free, never the same one twice
        const input = { idempotencyKey: b.idempotencyKey, checkIn: b.checkIn, checkOut: b.checkOut, adults: party.adults + party.extra, kids: party.kids, rooms: placed, promoCode: b.promoCode, request: b.request, contact: b.contact, source: b.source, quote: withExtras, priceVersion: version }
        for (let tries = 0; ; tries++) {
          try {
            const row = await repo.createInquiry({ ...input, refCode: refCode() })
            return json({ refCode: row.refCode, total: grand, quote: withExtras }, 201)
          } catch (e) {
            if (!(e instanceof RefCodeTaken) || tries >= 5) throw e
          }
        }
      }

      watch.note('probe', ip, path)   // an address that is not part of the site
      return err(404, 'not-found')
    } catch (e) {
      if (e instanceof BadRequest) return err(400, 'bad-request', { field: e.field, message: e.message })
      console.error('api error', e instanceof Error ? e.message : e) // details stay in the log, never in the response
      return err(500, 'server')
    }
  }
  // once a minute (at most) the counts are handed over to be kept; a failure there never touches the request
  return async function handle(req: Request): Promise<Response> {
    const res = await run(req)
    const rows = watch.take(now())
    if (rows.length) await repo.addSecurity(rows).catch(() => undefined)
    return res
  }
}

export function memoryLimiter(max: number, windowMs: number, clock: () => number = Date.now) {
  const hits = new Map<string, { n: number; reset: number }>()
  return (key: string) => {
    const t = clock(), h = hits.get(key)
    if (!h || t > h.reset) { hits.set(key, { n: 1, reset: t + windowMs }); return true }
    h.n++
    return h.n <= max
  }
}

const HOTEL_ID = /^[a-z0-9][a-z0-9-]{0,38}$/
const STAFF_PATH = /^\/api\/(staff|admin|master|planner)(\/|$)/

/**
 * One API for every hotel. The page says which hotel it means with an `x-hotel` header (staff) or `?hotel=` (guests, so cached answers stay apart);
 * with neither it is Atelevi Guest House, so everything that exists today keeps working. Each hotel's handler is made once and reused.
 */
export function createHandler(deps0: Deps) {
  const deps: Deps = { ...deps0, watch: deps0.watch ?? new SecurityWatch() }   // one watch for every hotel
  const made = new Map<string, (req: Request) => Promise<Response>>()
  const forHotel = (id: string) => {
    let h = made.get(id)
    if (!h) { h = createHotelHandler({ ...deps, repo: deps.repo.forHotel(id) }); made.set(id, h) }
    return h
  }
  return async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url)
    const asked = (req.headers.get('x-hotel') || url.searchParams.get('hotel') || '').trim().toLowerCase()
    if (!asked || asked === deps.repo.hotelId) return forHotel(deps.repo.hotelId)(req)
    // switched off by an owner: every request is answered as the original single-hotel site, whatever hotel it names
    const on = (await deps.repo.setting<{ on?: boolean }>('multi_hotel', { on: false }).catch(() => ({ on: false }))).on === true
    if (!on && !/^\/api\/admin\/(hotels|multi-hotel)/.test(url.pathname)) return forHotel(deps.repo.hotelId)(req)
    if (!HOTEL_ID.test(asked)) return err(400, 'bad-request', { field: 'hotel', message: 'Unknown hotel.' })
    const known = (await deps.repo.hotels().catch(() => [])).find((h) => h.id === asked)
    // guests only see hotels that are switched on; staff pages may open any hotel
    if (!known || (!known.active && !STAFF_PATH.test(url.pathname))) return err(404, 'hotel-not-found', { message: 'We could not find that hotel.' })
    return forHotel(asked)(req)
  }
}
