// Everything staff do: sign in, change their own details, look at inquiries, and (super admins) manage people.
import type { Closure } from './closures'
import { ProfileTaken, type Profile, type Repository } from './repository'
import { canEditInquiry, LOCKED } from './inquiry-access'
import { groupOf, Preflight, roomsToChoose } from './preflight'
import { readFormats } from '@atelevi/domain/formats'
import { EXPENSE_LIMITS, readExpenseBook } from '@atelevi/domain/expenses'
import { SECURITY_DAYS, securityReport } from '@atelevi/domain/security'
import { finishedBy, HK_LIMITS, readHousekeeping, turnoverKey, turnovers, withState, type CleanState } from '@atelevi/domain/housekeeping'
import { markProblem, readMarks, trimMarks } from '@atelevi/domain/staymarks'
import { manilaDay, newTally, profileOf, roomRecords, scoreRoom, sqmOf, tallyKey, type Celebration } from '@atelevi/domain/housegame'
import { levelOf, readStock, STOCK_LIMITS } from '@atelevi/domain/stock'
import { collectedOn, expectedDrawer, PAY_LIMITS, paidCents, readPayments } from '@atelevi/domain/payments'
import { allowed, can, AREA_NAME, DEFAULT_GRANTS, differences, grantsOf, JOBS, JOB_NAME, readRoleSettings, type Grants } from '@atelevi/domain/roles'
import { plannerRoutes } from './planner-routes'
import { masterRoutes } from './master-routes'
import { roomCheckRoutes } from './roomcheck-routes'
import { boardPayload } from './board'
import { archiveStays } from './archive'
import { bookingRows } from './bookings'
import { isStayKey, LEDGER_CAP, readLedger, salesByMonth } from '@atelevi/domain/ledger'
import { readCapital } from '@atelevi/domain/finance'
import { readBundles } from '@atelevi/domain/bundles'
import { readReviews } from '@atelevi/domain/reviews'
import { roomIdFor } from '@atelevi/domain/hotels'
import { sellingPrices } from './selling'
import { stayMarkBody, creditBody, reviewsBody, bundlesBody, body, BadRequest, rolesBody, hideBody, bookingPaymentBody, bookingPriceBody, manualBookingBody, moneyCheckBody, capitalBody, paymentBody, zReadingBody, cleanBody, cleanersBody, stockAdjustBody, stockEditBody, stockItemBody, expenseBody, expenseListsBody, formatsBody, boardBody, gridBody, moveBody, servicesBody, splitBody, listingBody, sheetWriteBody, googleBody, imageBody, inquiryListQuery, loginBody, maintenanceBody, meBody, passwordBody, personCreateBody, newRoomBody, closuresBody, roomMetaBody, unitsBody, roomContentBody, selectionBody, pricesBody, hotelBody, assignRoomsBody, messengerNameBody, bookedByBody, settingsBody, sheetBody, siteBody, personPatchBody, resendBody, verifyBody } from './validate'
import { clearCookie, CODE_MINUTES, CODE_TRIES, codeHash, hasEmail, LOCK_MINUTES, LOCK_TRIES, maskEmail, newCode, passwordProblem, placeholderEmail, randomToken, safeEqual, sessionCookie, SESSION_HOURS, sha256, shownEmail } from './staff'
import { AvailabilityService } from '@atelevi/domain/availability'
import { PricingService } from '@atelevi/domain/pricing'
import type { BookedMap, InquiryStatus, RoomSelection, Settings } from '@atelevi/domain/types'
import { toDay, todayIso } from '@atelevi/domain/dates'
import { DEFAULT_CATALOG, repriceExtras, type Catalog } from '@atelevi/domain/services'
import { readSplit, SPLIT_DEFAULT } from '@atelevi/domain/split'
import { loadSeo, autoListing, readListing, SEO_PATHS, LISTING_LIMITS } from './seo'
import { checkAvailability } from './availability-check'
import { readDbUsage } from './db-usage'
import { DEFAULT_HOTEL, hotelSlug, defaultHotel } from '@atelevi/domain/hotels'
import { DEFAULT_SHEET, scanColors, syncSheet, type SheetConfig, type SheetStatus } from './sheet'
import { runBackup, type BackupStatus } from './backup'
import { syncSheetWrites, type SheetWriteSettings, type SheetWriteStatus } from './sheetwrite'
import { activityReport, ACTIVITY_DAYS } from '@atelevi/domain/activity'
import { creditPasswordOk, hashCredit, readCredit, CREDIT_LOCK, type CreditSaved } from './credit'
import { syncCalendar, type CalendarStatus } from './calendar'
import { DEFAULT_GRID, syncGrid, type GridConfig, type GridStatus } from './grid'
import { DEFAULT_BOARD, syncBoard, type BoardConfig, type BoardStatus } from './board'
import { refreshConflicts, type ConflictReport } from './conflicts'
import type { BoardEdit, MoveLogEntry, StayMove } from './moves'
import { closedNightsFor } from './overlay'
import { applyGridEdit, performMove, undoBoardEdit, type EditResult } from './stayedit'
import { editReply as reply } from './planner-routes'
import { err, json } from './http'
import type { Deps, Staff } from './handler'

const me = (p: Profile, grants?: Grants) => ({ id: p.id, name: p.displayName, username: p.username, email: shownEmail(p.email), role: p.role, job: p.role === 'super' ? null : p.job ?? 'front', grants: grants ?? grantsOf(p.role, p.job), google: p.provider === 'google', mustChangePassword: p.mustChangePassword })
const person = (p: Profile, now: number) => ({ id: p.id, name: p.displayName, username: p.username, email: shownEmail(p.email), role: p.role, job: p.role === 'super' ? null : p.job ?? 'front', google: p.provider === 'google', active: p.active, mustChangePassword: p.mustChangePassword, lastSignIn: p.lastSignIn, locked: (p.lockedUntil ?? 0) > now, signIn: p.provider === 'google' ? 'Google' : 'Password and email code' })
const json404 = () => err(404, 'not-found')

/** The price settings without one room: its prices, its seasonal prices and extra-person fees, and its place in promos. */
/** Make `units` the identical rooms of listing `lead`. Rooms that join stop being priced on their own; rooms that leave become priced rooms again, starting from the listing's prices. */
function withUnits(s: Settings, lead: string, units: string[]): Settings {
  const l = s.rooms.find((r) => r.id === lead)
  if (!l) return s
  const was = l.units ?? [], joined = units.filter((u) => !was.includes(u)), left = was.filter((u) => !units.includes(u))
  let out: Settings = s
  for (const u of joined) out = withoutRoom(out, u)
  const { units: _old, ...base } = l
  const rooms = out.rooms.map((r) => (r.id === lead ? { ...base, ...(units.length ? { units } : {}), rates: { ...l.rates } } : r))
  for (const u of left) rooms.push({ ...base, id: u, rates: { ...l.rates } })
  return { ...out, rooms }
}
function withoutRoom(s: Settings, id: string): Settings {
  return {
    ...s, rooms: s.rooms.filter((r) => r.id !== id),
    seasons: s.seasons.map((x) => { const { [id]: _a, ...rates } = x.rates ?? {}; const { [id]: _b, ...extraFee } = x.extraFee ?? {}; return { ...x, ...(x.rates ? { rates } : {}), ...(x.extraFee ? { extraFee } : {}) } }),
    promos: s.promos.map((p) => { if (!p.rooms?.includes(id)) return p; const rooms = p.rooms.filter((r) => r !== id); return rooms.length ? { ...p, rooms } : { ...p, rooms, active: false } }),
  }
}

/** A new room joins every package that lists its rooms one by one (a package that allows any room already has it). The room is hidden from guests until staff show it. Returns how many packages it was added to. */
async function addRoomToPackages(repo: Repository, roomId: string, by: string | null): Promise<number> {
  const raw = await repo.setting<{ items?: { type?: string; roomIds?: string[] }[] }[]>('bundles', [])
  let n = 0
  const next = raw.map((b) => {
    let touched = false
    const items = (b.items ?? []).map((i) => (i.type === 'room' && i.roomIds?.length && !i.roomIds.includes(roomId) ? (touched = true, { ...i, roomIds: [...i.roomIds, roomId] }) : i))
    if (touched) n++
    return touched ? { ...b, items } : b
  })
  if (n) await repo.putSetting('bundles', next, by)
  return n
}

export function staffRoutes(deps: Deps, now: () => number) {
  const { repo } = deps
  /** What this person may do: owners everything, everyone else their job's checklist (with the owner's changes). */
  const grantsFor = async (p: Profile): Promise<Grants> => grantsOf(p.role, p.job, p.role === 'super' ? {} : readRoleSettings(await repo.setting('role_perms', {})))
  const meOf = async (p: Profile) => me(p, await grantsFor(p))
  /** a request address without the ids in it, for the log */
  const shape = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\/(pay|ex|st|z)-[A-Za-z0-9_-]+/g, '/:id')
  /** The board's rooms with their floor area, read from the Size written in each room's details. */
  const withSqm = async <R extends { id: string }>(rooms: R[]) => { const c = await repo.setting<{ id: string; size?: string }[]>('room_content', []); return rooms.map((r) => ({ ...r, sqm: sqmOf(c.find((x) => x.id === r.id)?.size) })) }
  const off = () => err(503, 'staff-sign-in-off', { message: 'Staff sign-in is not set up yet.' })

  async function startSession(p: Profile, ip: string, ua: string, how: string): Promise<Response> {
    const token = randomToken(32), t = now()
    await repo.createSession({ tokenHash: await sha256(token), profileId: p.id, createdAt: t, expiresAt: t + SESSION_HOURS * 3600_000, lastSeen: t }, ip, ua.slice(0, 200))
    await repo.updateProfile(p.id, { lastSignIn: t, failedAttempts: 0, lockedUntil: null })
    await repo.audit(p.id, 'staff.sign-in', p.username, { how })
    return json({ user: await meOf(p) }, 200, 'no-store', { 'set-cookie': sessionCookie(token) })
  }

  async function sendCode(p: Profile, challengeId: string): Promise<void> {
    const code = newCode()
    await repo.saveChallenge(challengeId, { codeHash: await codeHash(challengeId, code), attempts: 0, expiresAt: now() + CODE_MINUTES * 60_000 })
    await deps.mailer!.send({
      to: p.email, subject: `Your Atelevi sign-in code: ${code}`,
      text: `Hi ${p.displayName},\n\nYour sign-in code is ${code}.\nIt works for ${CODE_MINUTES} minutes and only once.\n\nIf you did not try to sign in, ignore this email and tell your super admin.\n\nAtelevi Guest House`,
    })
  }

  /** Move a stay to another room (or back). Used by the staff website and by the staff board sheet. */
  async function moveStayNow(id: string, toRoom: string, by: string, actorId: string | null): Promise<Response> {
    const r = await performMove(repo, now(), todayIso(now()), id, toRoom, by, actorId)
    if (!r.ok) return reply(r)
    return json({ ok: true, text: r.text, moves: await repo.setting<StayMove[]>('stay_moves', []), log: await repo.setting<MoveLogEntry[]>('stay_moves_log', []), report: r.report ?? null })
  }

  const QUIET = new Set(['/api/staff/logout', '/api/staff/me', '/api/staff/password'])
  /** Everything a signed-in person changes is written to the change log, owners included, on top of the detailed entry each action writes. */
  return async function staff(req: Request, path: string, url: URL, ip: string): Promise<Response | null> {
    const ctx: { self?: Profile } = {}
    const res = await handle(req, path, url, ip, ctx)
    if (res && ctx.self && req.method !== 'GET' && req.method !== 'HEAD' && res.status < 400 && !QUIET.has(path)) {
      await repo.audit(ctx.self.id, 'activity', `${req.method} ${shape(path)}`, { role: ctx.self.role, job: ctx.self.role === 'super' ? null : ctx.self.job ?? 'front' }).catch(() => undefined)
    }
    return res
  }
  async function handle(req: Request, path: string, url: URL, ip: string, ctx: { self?: Profile }): Promise<Response | null> {
    if (!path.startsWith('/api/staff') && !path.startsWith('/api/admin')) return null
    const ua = req.headers.get('user-agent') ?? ''
    if (!deps.identity) return off() // the email code is optional: with no mailer set up, a correct password signs the admin in
    const identity = deps.identity

    // ---------- before sign-in ----------
    if (path === '/api/staff/login' && req.method === 'POST') {
      if (!deps.allow(`${ip}:staff-login`)) { deps.watch?.note('rate-limited', ip, path); return err(429, 'slow-down') }
      const b = loginBody(await body(req))
      if (!(await deps.turnstile(b.turnstileToken, ip))) { deps.watch?.note('bot-check', ip, path); return err(403, 'bot-check-failed') }
      const p = await repo.profileByUsername(b.username)
      const usable = p && p.active && p.provider === 'password'
      if (usable && (p.lockedUntil ?? 0) > now()) return err(423, 'locked', { message: `Too many tries. Try again in ${LOCK_MINUTES} minutes.` })
      const ok = await identity.passwordLogin(usable ? p.email : 'nobody@invalid.example', b.password) // same work either way, so the timing does not reveal who exists
      if (!usable || !ok) {
        deps.watch?.note('sign-in-failed', ip, path)
        if (usable) {
          const fails = p.failedAttempts + 1
          await repo.updateProfile(p.id, fails >= LOCK_TRIES ? { failedAttempts: 0, lockedUntil: now() + LOCK_MINUTES * 60_000 } : { failedAttempts: fails })
          await repo.audit(p.id, 'staff.sign-in-failed', p.username, { fails })
        }
        return err(401, 'invalid-login', { message: 'That username and password do not match.' })
      }
      await repo.updateProfile(p.id, { failedAttempts: 0 })
      if (!deps.mailer || !hasEmail(p.email)) return startSession(p, ip, ua, 'password') // email codes are switched off, or this admin has no email
      const challengeId = crypto.randomUUID()
      await repo.createChallenge({ id: challengeId, profileId: p.id, codeHash: '', attempts: 0, expiresAt: 0 })
      try { await sendCode(p, challengeId) } catch { await repo.deleteChallenge(challengeId); return err(502, 'email-failed', { message: 'We could not send the code. Try again in a minute.' }) }
      return json({ challengeId, emailHint: maskEmail(p.email) })
    }

    // the staff board sheet: someone typed in a cell of a month tab
    if (path === '/api/staff/board-edit' && req.method === 'POST') {
      if (!deps.allow('board-move')) return err(429, 'slow-down', { message: 'Too many edits at once. Try again in a minute.' })
      const o = (await body(req)) as Record<string, unknown>
      const stored = (await repo.setting<{ key?: string }>('board_edit', {})).key
      if (!stored || typeof o.key !== 'string' || !safeEqual(stored, o.key)) return err(403, 'edit-off', { message: 'Editing from the board is switched off, or its key is wrong. A super admin can check it on the site.' })
      const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)
      const date = str(o.date, 10), room = str(o.room, 200), oldText = str(o.oldText, 400), newText = str(o.newText, 400)
      if (!date || !room || oldText === null || newText === null) return err(400, 'bad-request', { message: 'That edit could not be read.' })
      const by = `${typeof o.by === 'string' && o.by ? o.by.replace(/[^\w@.\- ]/g, '').slice(0, 60) : 'someone'} (staff board)`
      const r = await applyGridEdit(repo, now(), todayIso(now()), { date, room, lane: o.lane === true, oldText, newText, rows: Math.max(1, Math.min(60, Number(o.rows) || 1)) }, by)
      // remembered so staff can see on the site that the sheet's edits arrive (and what became of the last one)
      await repo.putSetting('board_edit_seen', { at: now(), date, cleared: newText === '', ok: r.ok, text: r.ok ? r.text : 'That edit was not applied.' }, null)
      return r.ok ? json({ ok: true, text: r.text }) : reply(r)
    }

    // the board script asks whether the site is reachable and accepts its key
    if (path === '/api/staff/board-ping' && req.method === 'POST') {
      if (!deps.allow('board-move')) return err(429, 'slow-down', { message: 'Too many tries. Try again in a minute.' })
      const o = (await body(req)) as Record<string, unknown>
      const stored = (await repo.setting<{ key?: string }>('board_edit', {})).key
      if (!stored || typeof o.key !== 'string' || !safeEqual(stored, o.key)) return err(403, 'edit-off', { message: 'Editing from the board is switched off, or its key is wrong.' })
      return json({ ok: true })
    }

    // the staff board sheet moves a stay: it sends the board's own edit key, not a sign-in
    if (path === '/api/staff/board-move' && req.method === 'POST') {
      if (!deps.allow('board-move')) return err(429, 'slow-down', { message: 'Too many edits at once. Try again in a minute.' })
      const o = (await body(req)) as { key?: unknown; id?: unknown; toRoom?: unknown; by?: unknown }
      const stored = (await repo.setting<{ key?: string }>('board_edit', {})).key
      if (!stored || typeof o.key !== 'string' || !safeEqual(stored, o.key)) return err(403, 'edit-off', { message: 'Editing from the board is switched off, or its key is wrong. A super admin can check it on the site.' })
      if (typeof o.id !== 'string' || typeof o.toRoom !== 'string' || o.id.length > 300 || o.toRoom.length > 80) return err(400, 'bad-request', { message: 'Pick a stay and a room.' })
      const by = `${typeof o.by === 'string' && o.by ? o.by.replace(/[^\w@.\- ]/g, '').slice(0, 60) : 'someone'} (staff board)`
      return moveStayNow(o.id, o.toRoom, by, null)
    }

    if (path === '/api/staff/resend' && req.method === 'POST') {
      if (!deps.mailer) return off()
      if (!deps.allow(`${ip}:staff-resend`)) { deps.watch?.note('rate-limited', ip, path); return err(429, 'slow-down') }
      const b = resendBody(await body(req))
      const c = await repo.challengeById(b.challengeId)
      const p = c && (await repo.profileById(c.profileId))
      if (!c || !p || !p.active) return err(401, 'code-expired', { message: 'Sign in again to get a new code.' })
      try { await sendCode(p, c.id) } catch { return err(502, 'email-failed', { message: 'We could not send the code. Try again in a minute.' }) }
      return json({ ok: true, emailHint: maskEmail(p.email) })
    }

    if (path === '/api/staff/verify' && req.method === 'POST') {
      if (!deps.mailer) return off()
      if (!deps.allow(`${ip}:staff-verify`)) { deps.watch?.note('rate-limited', ip, path); return err(429, 'slow-down') }
      const b = verifyBody(await body(req))
      const c = await repo.challengeById(b.challengeId)
      const p = c && (await repo.profileById(c.profileId))
      if (!c || !p || !p.active || c.expiresAt < now() || !c.codeHash) { if (c) await repo.deleteChallenge(c.id); return err(401, 'code-expired', { message: 'That code has expired. Sign in again to get a new one.' }) }
      if (!safeEqual(c.codeHash, await codeHash(c.id, b.code))) {
        const tries = c.attempts + 1
        if (tries >= CODE_TRIES) { await repo.deleteChallenge(c.id); await repo.audit(p.id, 'staff.code-locked', p.username); return err(401, 'code-expired', { message: 'Too many wrong codes. Sign in again.' }) }
        await repo.saveChallenge(c.id, { attempts: tries })
        return err(401, 'wrong-code', { message: 'That code is not right.', triesLeft: CODE_TRIES - tries })
      }
      await repo.deleteChallenge(c.id)
      return startSession(p, ip, ua, 'password+email')
    }

    if (path === '/api/staff/google-start' && req.method === 'GET') {
      if (!deps.googleStart) return new Response(null, { status: 302, headers: { location: `${url.origin}/#/login`, 'cache-control': 'no-store' } }) // a page, not raw JSON, for someone who tapped the button
      return new Response(null, { status: 302, headers: { location: deps.googleStart(url.origin), 'cache-control': 'no-store' } })
    }

    if (path === '/api/staff/google' && req.method === 'POST') {
      if (!deps.allow(`${ip}:staff-google`)) { deps.watch?.note('rate-limited', ip, path); return err(429, 'slow-down') }
      const b = googleBody(await body(req))
      const g = await identity.userFromToken(b.accessToken)
      if (!g || !g.verified || g.provider !== 'google') return err(401, 'invalid-login', { message: 'Google sign-in did not work. Try again.' })
      const p = await repo.profileByEmail(g.email)
      if (!p || !p.active || p.role !== 'super' || (p.authUserId && p.authUserId !== g.id)) {
        await repo.audit(null, 'staff.google-refused', g.email)
        return err(403, 'not-allowed', { message: 'This Google account is not registered as a super admin here.' })
      }
      if (!p.authUserId) await repo.updateProfile(p.id, { authUserId: g.id })
      return startSession(p, ip, ua, 'google')
    }

    // ---------- signed in ----------
    const who: Staff | null = await deps.auth(req)
    if (!who) return err(401, 'sign-in-required')
    const self = await repo.profileById(who.id)
    if (!self) return err(401, 'sign-in-required')
    const free = path === '/api/staff/me' || path === '/api/staff/logout' || path === '/api/staff/password'
    if (self.mustChangePassword && !free) return err(403, 'password-change-required', { message: 'Choose a new password first.' })

    if (path === '/api/staff/me' && req.method === 'GET') return json({ user: await meOf(self) })

    if (path === '/api/staff/logout' && req.method === 'POST') {
      if (who.sessionHash) await repo.deleteSession(who.sessionHash)
      await repo.audit(self.id, 'staff.sign-out', self.username)
      return json({ ok: true }, 200, 'no-store', { 'set-cookie': clearCookie() })
    }

    if (path === '/api/staff/me' && req.method === 'PATCH') {
      const b = meBody(await body(req))
      if (b.username && self.provider === 'google') return err(400, 'bad-request', { field: 'username', message: 'Accounts that sign in with Google have no username to change.' })
      try { const p = await repo.updateProfile(self.id, b); await repo.audit(self.id, 'staff.edit-self', self.username, b); return json({ user: await meOf(p!) }) }
      catch (e) { if (e instanceof ProfileTaken) return err(409, `${e.field}-taken`, { message: 'That username is already used.' }); throw e }
    }

    if (path === '/api/staff/password' && req.method === 'POST') {
      if (self.provider !== 'password' || !self.authUserId) return err(400, 'google-account', { message: 'Your password is managed by Google.' })
      if (!deps.allow(`${self.id}:staff-password`)) return err(429, 'slow-down')
      const b = passwordBody(await body(req))
      if (!(await identity.passwordLogin(self.email, b.current))) return err(401, 'invalid-login', { message: 'Your current password is not right.' })
      const bad = passwordProblem(b.next, self.username)
      if (bad) return err(400, 'weak-password', { message: bad })
      if (b.next === b.current) return err(400, 'weak-password', { message: 'Choose a different password from the current one.' })
      await identity.setPassword(self.authUserId, b.next)
      await repo.updateProfile(self.id, { mustChangePassword: false })
      await repo.deleteSessionsFor(self.id, who.sessionHash)
      await repo.audit(self.id, 'staff.password-changed', self.username)
      return json({ ok: true })
    }

    // ---------- who may do what ----------
    // Every request below needs a permission (see needFor in the domain). A request nobody listed is for owners only.
    const grants = await grantsFor(self)
    if (!allowed(grants, self.role === 'super', req.method, path)) {
      deps.watch?.note('denied', ip, path)
      await repo.audit(self.id, 'access.denied', `${req.method} ${shape(path)}`, { role: self.role, job: self.role === 'super' ? null : self.job ?? 'front' }).catch(() => undefined)
      return err(403, 'not-allowed', { message: 'Your job does not include this. Ask an owner if you need it.' })
    }
    ctx.self = self

    // ---------- housekeeping and linens ----------
    { const r = await plannerRoutes(deps, now, req, path, self); if (r) return r }
    if (path === '/api/staff/calendar' && req.method === 'GET') { const b = await archiveStays(repo, todayIso(now())), marks = readMarks(await repo.setting('stay_marks', {})); return json({ today: b.today, months: b.months, rooms: b.rooms, stays: b.stays.map((s) => ({ key: s.key, roomId: s.roomId, from: s.from, to: s.to, who: s.who, text: s.text, pax: s.pax, ref: s.ref, mark: marks[s.key]?.s ?? null, markBy: marks[s.key]?.by ?? '' })) }) }
    if (path === '/api/staff/calendar/mark' && req.method === 'PUT') {
      const b = stayMarkBody(await body(req)), marks = readMarks(await repo.setting('stay_marks', {})), st = (await archiveStays(repo, todayIso(now()))).stays.find((x) => x.key === b.key)
      if (!st) return err(404, 'not-found', { message: 'That booking is not on the calendar any more.' })
      if (b.status) { const why = markProblem(b.status, st.from, todayIso(now())); if (why) return err(409, 'conflict', { message: why }); marks[b.key] = { s: b.status, at: now(), by: self.displayName ?? self.username ?? 'staff' } } else delete marks[b.key]
      await repo.putSetting('stay_marks', trimMarks(marks), self.id)
      return json({ ok: true, mark: marks[b.key]?.s ?? null, by: marks[b.key]?.by ?? '' })
    }
    if (path === '/api/staff/housekeeping' && req.method === 'GET') {
      const t0 = todayIso(now()), addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
      const ahead = self.role === 'super' || can(await grantsFor(self), 'hkahead', 'view')   // without it: yesterday, today and tomorrow only
      let from = url.searchParams.get('from') ?? addDays(t0, -1), to = url.searchParams.get('to') ?? addDays(t0, 14)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from || Date.parse(to) - Date.parse(from) > 120 * 86_400_000) return err(400, 'bad-request', { message: 'Pick a shorter, valid range of dates.' })
      if (!ahead) { if (from < addDays(t0, -1)) from = addDays(t0, -1); if (to > addDays(t0, 1)) to = addDays(t0, 1); if (to < from) to = from }
      const [b, book] = await Promise.all([boardPayload(repo, t0), repo.setting('housekeeping', {})])
      const hk = readHousekeeping(book), sized = await withSqm(b.rooms)
      // the game: everyone's level and streak, and this week's points
      const weekFrom = now() - 7 * 86_400_000, week: Record<string, { name: string; xp: number; rooms: number }> = {}
      for (const v of Object.values(hk.state)) if (v.scored && v.readyAt && v.readyAt >= weekFrom && v.cleaner) { const w = (week[tallyKey(v.cleaner)] ??= { name: v.cleaner, xp: 0, rooms: 0 }); w.xp += v.xp ?? 0; w.rooms++ }
      return json({ today: t0, turnovers: withState(turnovers(b.stays, sized, from, to), hk).map((r) => ({ ...r, canUndo: finishedBy(hk.state[r.key], self.id, self.displayName ?? self.username ?? 'staff') })), cleaners: hk.cleaners, rooms: sized.map((r) => ({ id: r.id, name: r.name, sqm: r.sqm })), game: { month: manilaDay(now()).slice(0, 7), records: roomRecords(Object.values(hk.tally), sized), monthRecords: roomRecords(Object.values(hk.tally), sized, manilaDay(now()).slice(0, 7)), profiles: Object.values(hk.tally).map((t) => profileOf(t, t0)), week: Object.values(week).sort((a, z) => z.xp - a.xp) } })
    }
    if (path === '/api/staff/housekeeping' && req.method === 'PUT') {
      const b = cleanBody(await body(req)), hk = readHousekeeping(await repo.setting('housekeeping', {})), key = turnoverKey(b.roomId, b.date), cur = hk.state[key], t = now()
      if (self.role !== 'super' && !can(await grantsFor(self), 'hkahead', 'view')) {   // days ahead are for those who may see them
        const d0 = todayIso(t), near = (n: number) => new Date(Date.parse(d0 + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
        if (b.date < near(-1) || b.date > near(1)) return err(403, 'forbidden', { message: 'You can work on yesterday, today and tomorrow’s rooms.' })
      }
      if (b.status === 'cleaning' && cur?.status !== 'cleaning' && cur?.status !== 'ready' && b.date !== todayIso(t)) return err(409, 'conflict', { message: 'Cleaning can only be started on the day of the checkout.' })
      const by = self.displayName ?? self.username ?? 'staff', status = b.status ?? cur?.status ?? 'pending'
      const st: CleanState = { ...cur, cleaner: b.cleaner ?? cur?.cleaner ?? '', status, at: t, by }
      // taking a finished room back: only the person who marked it ready, and the points they got for it go back too
      if (cur?.status === 'ready' && status !== 'ready') {
        if (!finishedBy(cur, self.id, by)) return err(403, 'forbidden', { message: 'Only the person who marked this room ready can undo it.' })
        if (cur.scored && cur.undo && cur.cleaner) { hk.tally[tallyKey(cur.cleaner)] = cur.undo; delete st.scored; delete st.xp }
        delete st.undo; delete st.doneBy
      }
      // the time record: starts when cleaning starts, stops when the room is ready
      if (status === 'pending') { delete st.startedAt; delete st.readyAt; st.secs = null }
      if (status === 'cleaning' && cur?.status !== 'cleaning') { if (cur?.status !== 'ready' || !st.startedAt) st.startedAt = t; delete st.readyAt }
      let celebration: Celebration | null = null
      if (status === 'ready' && cur?.status !== 'ready') {
        st.readyAt = t; st.secs = st.startedAt ? Math.round((t - st.startedAt) / 1000) : null; st.doneBy = self.id
        if (!st.scored && st.cleaner) {   // each room is scored once
          const bd = await boardPayload(repo, todayIso(t)), tv = turnovers(bd.stays, await withSqm(bd.rooms), b.date, b.date).find((x) => x.key === key), rush = tv?.sameDay ?? false
          const tk = tallyKey(st.cleaner), tally = hk.tally[tk] ?? newTally(st.cleaner)
          const before = JSON.parse(JSON.stringify(tally)) as typeof tally   // so the room can be undone with its points
          celebration = scoreRoom(tally, { rush, secs: st.secs, now: t, sqm: tv?.sqm ?? null, roomId: b.roomId, rooms: bd.rooms }); hk.tally[tk] = tally
          st.scored = true; st.xp = celebration.award.xp; st.undo = before
          for (const [k2, v2] of Object.entries(hk.state)) if (k2 !== key && v2.undo && tallyKey(v2.cleaner) === tk) delete v2.undo   // only the latest finished room can be undone with its points
        }
      }
      hk.state[key] = st
      if (b.cleaner && !hk.cleaners.some((c) => c.toLowerCase() === b.cleaner!.toLowerCase())) hk.cleaners.push(b.cleaner)
      for (const [k, v] of Object.entries(hk.state)) if (t - v.at > HK_LIMITS.keep) delete hk.state[k] // old turnovers are forgotten (points and levels are kept)
      await repo.putSetting('housekeeping', hk, self.id)
      const tk = st.cleaner ? hk.tally[tallyKey(st.cleaner)] : undefined
      const { undo: _snapshot, ...shown } = st   // the points snapshot stays on the server
      return json({ ok: true, state: shown, canUndo: finishedBy(st, self.id, by), cleaners: hk.cleaners, celebration: celebration ? { award: celebration.award, level: celebration.level, leveledUp: celebration.leveledUp, newBadges: celebration.newBadges } : null, profile: tk ? profileOf(tk, todayIso(t)) : null })
    }
    if (path === '/api/staff/housekeeping/cleaners' && req.method === 'PUT') {
      const b = cleanersBody(await body(req)), hk = readHousekeeping(await repo.setting('housekeeping', {}))
      await repo.putSetting('housekeeping', { ...hk, cleaners: b.cleaners }, self.id)
      return json({ ok: true, cleaners: b.cleaners })
    }
    if (path === '/api/staff/stock' && req.method === 'GET') return json(readStock(await repo.setting('stock', {})))
    if (path === '/api/staff/stock/items' && req.method === 'POST') {
      const b = stockItemBody(await body(req)), book = readStock(await repo.setting('stock', {}))
      if (book.items.length >= STOCK_LIMITS.items) return err(400, 'too-many', { message: 'That is the most items the list can hold.' })
      const item = { id: `st-${randomToken(8)}`, ...b }
      book.items.push(item)
      book.log.unshift({ at: now(), by: self.displayName ?? self.username ?? 'staff', itemId: item.id, item: item.name, from: 0, to: item.qty, note: 'Item added' })
      book.log.length = Math.min(book.log.length, STOCK_LIMITS.log)
      await repo.putSetting('stock', book, self.id)
      return json({ item, ...book }, 201)
    }
    const st = path.match(/^\/api\/staff\/stock\/items\/(st-[A-Za-z0-9_-]{4,40})(\/adjust)?$/)
    if (st) {
      const book = readStock(await repo.setting('stock', {})), k = book.items.findIndex((x) => x.id === st[1])
      if (k < 0) return json404()
      const by = self.displayName ?? self.username ?? 'staff'
      if (st[2] && req.method === 'POST') {
        const b = stockAdjustBody(await body(req)), it = book.items[k], from = it.qty
        const to = b.mode === 'set' ? b.amount : b.mode === 'in' ? from + b.amount : from - b.amount
        if (to < 0) return err(400, 'not-enough', { message: `Only ${from} ${it.unit} on hand. You cannot take out ${b.amount}.` })
        if (to > STOCK_LIMITS.qty) return err(400, 'too-many', { message: 'That is too many.' })
        it.qty = to
        book.log.unshift({ at: now(), by, itemId: it.id, item: it.name, from, to, note: b.note })
        book.log.length = Math.min(book.log.length, STOCK_LIMITS.log)
        await repo.putSetting('stock', book, self.id)
        return json({ item: it, ...book, level: levelOf(it) })
      }
      if (!st[2] && req.method === 'PUT') {
        const b = stockEditBody(await body(req))
        book.items[k] = { ...book.items[k], ...b }
        await repo.putSetting('stock', book, self.id)
        return json({ item: book.items[k], ...book })
      }
      if (!st[2] && req.method === 'DELETE') {
        const [gone] = book.items.splice(k, 1)
        book.log.unshift({ at: now(), by, itemId: gone.id, item: gone.name, from: gone.qty, to: 0, note: 'Item removed' })
        book.log.length = Math.min(book.log.length, STOCK_LIMITS.log)
        await repo.putSetting('stock', book, self.id)
        return json({ ok: true, ...book })
      }
    }

    // ---------- money received against an inquiry ----------
    const pay = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/payments(?:\/(pay-[A-Za-z0-9_-]{4,40}))?$/)
    if (pay) {
      const view = await repo.inquiryView(pay[1]); if (!view) return json404()
      const book = readPayments(await repo.setting('payments', {})), mine = () => book.items.filter((p) => p.inquiryId === pay[1])
      const totalCents = (view.inquiry.total + (view.inquiry.quote.extras?.total ?? 0)) * 100
      if (req.method === 'GET' && !pay[2]) return json({ payments: mine(), methods: book.methods, totalCents })
      if (req.method === 'POST' && !pay[2]) {
        if (!canEditInquiry(self, view.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
        const b = paymentBody(await body(req))
        if (book.items.length >= PAY_LIMITS.items) return err(400, 'too-many', { message: 'The payment list is full. Ask the owner to clear old entries.' })
        const item = { id: `pay-${randomToken(8)}`, inquiryId: pay[1], ref: view.inquiry.refCode, ...b, by: self.displayName ?? self.username ?? 'staff', at: now() }
        if (!book.methods.some((m) => m.toLowerCase() === b.method.toLowerCase())) book.methods.push(b.method)
        book.items.push(item)
        await repo.putSetting('payments', book, self.id)
        await repo.audit(self.id, 'payment.add', `${view.inquiry.refCode} ${b.method} ${b.cents / 100}`, {})
        return json({ payment: item, payments: mine(), methods: book.methods, totalCents }, 201)
      }
      if (req.method === 'DELETE' && pay[2]) {
        if (self.role !== 'super') return err(403, 'super-only', { message: 'Only a super admin can remove a payment. Ask the owner to correct it.' })
        const k = book.items.findIndex((p) => p.id === pay[2] && p.inquiryId === pay[1]); if (k < 0) return json404()
        const [gone] = book.items.splice(k, 1)
        await repo.putSetting('payments', book, self.id)
        await repo.audit(self.id, 'payment.remove', `${gone.ref} ${gone.method} ${gone.cents / 100}`, {})
        return json({ payments: mine(), methods: book.methods, totalCents })
      }
    }

    // every inquiry goes out with who it is tagged to and whether this viewer may edit it
    const names = async () => new Map((await repo.listProfiles()).map((p) => [p.id, p.displayName]))
    const tagged = <T extends { bookedBy: string | null; status: InquiryStatus; selection: RoomSelection[] }>(i: T, nm: Map<string, string>, st: Settings) => ({ ...i, bookedByName: i.bookedBy ? nm.get(i.bookedBy) ?? 'a former admin' : null, canEdit: canEditInquiry(self, i.bookedBy) && can(grants, 'inquiries', 'edit'), canPay: canEditInquiry(self, i.bookedBy) && can(grants, 'payments', 'edit'), roomsToChoose: roomsToChoose(st, i) })
    const liveSettings = async () => (await repo.livePrices()).settings
    if (path === '/api/staff/inquiries' && req.method === 'GET') {
      const q = inquiryListQuery(url.searchParams)
      // across hotels only while several hotels is on
      const across = q.allHotels && (await repo.setting<{ on?: boolean }>('multi_hotel', { on: false })).on === true
      const rows = await repo.listInquiries({ ...q, allHotels: across, limit: q.limit + 1 })
      const more = rows.length > q.limit
      const page = rows.slice(0, q.limit)
      const nm = await names(), st = await liveSettings()
      return json({ inquiries: page.map((i) => tagged(i, nm, st)), next: more ? page[page.length - 1].createdAt : null })
    }
    // what needs attention, for the strip at the top of the inbox and the menu badge
    if (path === '/api/staff/inquiries/summary' && req.method === 'GET') {
      const st = await liveSettings(), t = now(), today = todayIso(t)
      const all = await repo.listInquiries({ limit: 500 })
      const open = all.filter((i) => i.checkOut >= today)
      const counts: Record<string, number> = {}; for (const i of all) counts[i.status] = (counts[i.status] ?? 0) + 1
      const soon = toDay(today) + 3
      return json({
        counts,
        waiting: open.filter((i) => i.status === 'New' && t - i.createdAt > 2 * 3_600_000).length,
        needsRoom: open.filter((i) => roomsToChoose(st, { status: i.status, selection: i.selection }) > 0).length,
        arriving: all.filter((i) => i.status === 'Booked' && toDay(i.checkIn) >= toDay(today) && toDay(i.checkIn) <= soon).length,
        note: all.length >= 500 ? 'Counts cover the latest 500 inquiries.' : null,
      })
    }
    // the notification: open inquiries where staff still have to choose the real room
    if (path === '/api/staff/inquiries/needs-room' && req.method === 'GET') {
      const st = await liveSettings()
      const open = (await repo.listInquiries({ limit: 500 })).filter((i) => i.checkOut >= todayIso(now()))
      return json({ count: open.filter((i) => roomsToChoose(st, { status: i.status, selection: i.selection }) > 0).length })
    }
    const one = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})$/)
    if (one && req.method === 'GET') { const v = await repo.inquiryView(one[1]); return v ? json({ ...v, inquiry: tagged(v.inquiry, await names(), await liveSettings()) }) : json404() }

    // tag the inquiry to an admin. An admin can tag or release only themselves, and only while it is theirs or nobody's. Super admins can tag anyone.
    const bb = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/booked-by$/)
    if (bb && req.method === 'PUT') {
      const { staffId } = bookedByBody(await body(req))
      const cur = await repo.inquiryView(bb[1]); if (!cur) return json404()
      if (!canEditInquiry(self, cur.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
      if (self.role !== 'super' && staffId !== null && staffId !== self.id) return err(403, 'own-only', { message: 'You can tag an inquiry to yourself. A super admin can tag it to someone else.' })
      if (staffId) { const p = await repo.profileById(staffId); if (!p || !p.active) return err(422, 'no-such-admin', { message: 'That admin is not active.' }) }
      try { await repo.setBookedBy(bb[1], staffId, self.id) }
      catch (e) { if ((e as { pgCode?: string }).pgCode === '42703') return err(409, 'needs-migration', { message: 'Run the database step 0010_inquiry_booked_by.sql in Supabase first, then try again.' }); throw e }
      const v = await repo.inquiryView(bb[1]); return v ? json({ ...v, inquiry: tagged(v.inquiry, await names(), await liveSettings()) }) : json404()
    }

    // "Before you book": what still needs a look. Read-only, so everyone who can open the inquiry can see it.
    const pf = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/preflight$/)
    if (pf && req.method === 'GET') {
      const v = await repo.inquiryView(pf[1]); if (!v) return json404()
      return json({ items: await new Preflight(repo, todayIso(now())).check(v.inquiry) })
    }

    // staff pick which real room (which floor) each line of an inquiry gets, among identical rooms. That room is the one blocked when it is booked.
    const asg = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/rooms$/)
    if (asg && req.method === 'PUT') {
      const ids = assignRoomsBody(await body(req))
      const cur = await repo.inquiryView(asg[1]); if (!cur) return json404()
      if (!canEditInquiry(self, cur.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
      if (cur.inquiry.status === 'Booked') return err(409, 'booked', { message: 'This inquiry is booked. Move it back to Replied first, then change the room.' })
      if (cur.inquiry.selection.some((r) => r.slot != null)) return err(409, 'split', { message: 'This guest booked room by room, so the rooms cannot be changed here. Ask the guest to send a new inquiry, then mark this one Cancelled.' })
      const i = cur.inquiry, { version, settings } = await sellingPrices(repo)
      if (ids.length !== i.selection.length) return err(400, 'rooms', { message: 'Pick a room for every line.' })
      const booked: BookedMap = {}
      for (const c of await closedNightsFor(repo, i.checkIn, i.checkOut)) (booked[c.roomId] ??= []).push([toDay(c.checkIn), toDay(c.checkOut)])
      const avail = new AvailabilityService(settings.rooms, booked)
      for (let n = 0; n < ids.length; n++) {
        if (!groupOf(settings, i.selection[n].roomId).includes(ids[n])) return err(422, 'wrong-room', { message: 'That room is not the same type the guest picked.' })
        if (!avail.freeUnits(ids[n], toDay(i.checkIn), toDay(i.checkOut)).includes(ids[n])) return err(409, 'unavailable', { rooms: [ids[n]], message: 'That room is already taken for these nights.' })
      }
      const rooms = i.selection.map((r, n) => ({ ...r, roomId: ids[n], chosen: true }))
      const label = (id: string) => settings.rooms.find((r) => r.id === id)?.id ?? id
      const result = await repo.updateSelection(asg[1], { checkIn: i.checkIn, checkOut: i.checkOut, rooms, adults: i.adults, kids: i.kids, quote: i.quote, priceVersion: version }, self.id, `Room chosen: ${ids.map(label).join(', ')}`)
      if (result === 'booked') return err(409, 'booked', { message: 'This inquiry was just booked. Move it back to Replied first.' })
      if (!result) return json404()
      const v = await repo.inquiryView(asg[1]); return v ? json({ ...v, inquiry: tagged(v.inquiry, await names(), settings) }) : json404()
    }

    // staff note the guest's Messenger name to remember who it is (staff only, never sent to guests)
    const mn = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/messenger-name$/)
    if (mn && req.method === 'PUT') {
      const lock = await repo.inquiryView(mn[1]); if (lock && !canEditInquiry(self, lock.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
      const { name } = messengerNameBody(await body(req))
      try { return (await repo.setMessengerName(mn[1], name, self.id)) ? json({ ok: true, messengerName: name }) : json404() }
      catch (e) { if ((e as { pgCode?: string }).pgCode === '42703') return err(409, 'needs-migration', { message: 'Run the database step 0008_messenger_name.sql in Supabase first, then try again.' }); throw e }
    }

    // staff change what the guest picked, after talking with them: dates, rooms, adults, extra persons, kids
    const sel = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/selection$/)
    if (sel && req.method === 'PATCH') {
      const b = selectionBody(await body(req))
      const cur = await repo.inquiryView(sel[1]); if (!cur) return json404()
      if (!canEditInquiry(self, cur.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
      if (cur.inquiry.status === 'Booked') return err(409, 'booked', { message: 'This inquiry is booked. Move it back to Replied first, then change the selection.' })
      if (cur.inquiry.selection.some((r) => r.slot != null)) return err(409, 'split', { message: 'This guest booked room by room, so the rooms cannot be changed here. Ask the guest to send a new inquiry, then mark this one Cancelled.' })
      if (Date.parse(b.checkOut) - Date.parse(b.checkIn) > 60 * 86_400_000) return err(400, 'dates', { message: 'That stay is longer than 60 nights.' })
      const { version, settings } = await sellingPrices(repo)
      const quote = new PricingService(settings).quote({ checkIn: b.checkIn, checkOut: b.checkOut, rooms: b.rooms, promoCode: cur.inquiry.promoCode ?? undefined })
      if (!quote.ok) return err(422, 'no-quote', { reason: quote.reason, detail: quote.detail ?? null, message: quote.reason === 'kids-limit' ? 'A room has more kids than it takes. Move a kid to another room or add a room.' : 'That selection cannot be priced. Check the guests per room and the minimum stay.' })
      const booked: BookedMap = {}
      for (const c of await closedNightsFor(repo, b.checkIn, b.checkOut)) (booked[c.roomId] ??= []).push([toDay(c.checkIn), toDay(c.checkOut)])
      const avail = new AvailabilityService(settings.rooms, booked)
      const taken = b.rooms.filter((r) => avail.roomStatus(r.roomId, toDay(b.checkIn), toDay(b.checkOut)).status !== 'available').map((r) => r.roomId)
      if (taken.length) return err(409, 'unavailable', { rooms: taken, message: 'One of those rooms is already taken for these nights.' })
      const real = avail.placeAll(b.rooms.map((r) => r.roomId), toDay(b.checkIn), toDay(b.checkOut)); if (!real) return err(409, 'unavailable', { rooms: b.rooms.map((r) => r.roomId) })
      const placed = b.rooms.map((r, i) => ({ ...r, roomId: real[i] })) // identical rooms book real rooms that are free, never the same one twice
      const pax = b.rooms.reduce((n, r) => n + r.adults + (r.extra ?? 0) + (r.kids?.length ?? 0), 0), extras = repriceExtras(cur.inquiry.quote.extras, pax) // extra services stay; per-person ones follow the new head count
      const result = await repo.updateSelection(sel[1], { checkIn: b.checkIn, checkOut: b.checkOut, rooms: placed, adults: b.rooms.reduce((n, r) => n + r.adults + (r.extra ?? 0), 0), kids: b.rooms.flatMap((r) => r.kids ?? []), quote: extras ? { ...quote, extras } : quote, priceVersion: version }, self.id, b.note || 'Selection changed')
      if (result === 'booked') return err(409, 'booked', { message: 'This inquiry was just booked. Move it back to Replied first.' })
      if (!result) return json404()
      return json(await repo.inquiryView(sel[1]))
    }

    // staff set what one or more nights cost (the saved quote is changed; rooms and dates stay)
    const prc = path.match(/^\/api\/staff\/inquiries\/([0-9a-f-]{36})\/prices$/)
    if (prc && req.method === 'PATCH') {
      const b = pricesBody(await body(req))
      const cur = await repo.inquiryView(prc[1]); if (!cur) return json404()
      if (!canEditInquiry(self, cur.inquiry.bookedBy)) return err(LOCKED.status, LOCKED.code, { message: LOCKED.message })
      if (cur.inquiry.status === 'Booked') return err(409, 'booked', { message: 'This inquiry is booked. Move it back to Replied first, then change the prices.' })
      const q = cur.inquiry.quote
      if (b.lines.some((l) => l.index >= q.lines.length)) return err(400, 'index', { message: 'That night is not in this quote any more. Reload the inquiry.' })
      const lines = q.lines.map((l, n) => { const c = b.lines.find((x) => x.index === n); return c ? { ...l, amount: c.amount, ...(l.extraAmount != null ? { extraAmount: Math.min(l.extraAmount, c.amount) } : {}) } : l })
      const subtotal = lines.reduce((a, l) => a + l.amount, 0), discount = Math.min(q.discount, subtotal)
      const quote = { ...q, lines, subtotal, discount, total: subtotal - discount + q.chargesTotal, edited: true }
      const result = await repo.updateSelection(prc[1], { checkIn: cur.inquiry.checkIn, checkOut: cur.inquiry.checkOut, rooms: cur.inquiry.selection, adults: cur.inquiry.adults, kids: cur.inquiry.kids, quote, priceVersion: q.settingsVersion }, self.id, b.note || 'Nightly prices changed by hand')
      if (result === 'booked') return err(409, 'booked', { message: 'This inquiry was just booked. Move it back to Replied first.' })
      if (!result) return json404()
      await repo.audit(self.id, 'inquiry.prices', cur.inquiry.refCode, { before: q.total, after: quote.total })
      return json(await repo.inquiryView(prc[1]))
    }

    // ---------- people (super admins only) ----------
    if (path.startsWith('/api/admin/')) {
      // who may reach what under /api/admin was decided above (needFor); anything unlisted is owners only
      if (path === '/api/admin/people' && req.method === 'GET') return json({ people: (await repo.listProfiles()).sort((a, b) => a.createdAt - b.createdAt).map((p) => person(p, now())) })

      if (path === '/api/admin/people' && req.method === 'POST') {
        const b = personCreateBody(await body(req))
        if (b.kind === 'google') {
          let base = b.email.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 28); if (base.length < 3) base = (base + 'super').slice(0, 28)
          let uname = base; for (let i = 2; await repo.profileByUsername(uname); i++) uname = `${base}${i}`
          try {
            const p = await repo.createProfile({ username: uname, displayName: b.displayName, email: b.email, role: 'super', authUserId: null, mustChangePassword: false })
            await repo.audit(self.id, 'people.add-super', p.email)
            return json({ person: person(p, now()) }, 201)
          } catch (e) { if (e instanceof ProfileTaken) return err(409, 'email-taken', { message: 'That email is already registered.' }); throw e }
        }
        const bad = passwordProblem(b.password, b.username)
        if (bad) return err(400, 'weak-password', { message: bad })
        if (await repo.profileByUsername(b.username)) return err(409, 'username-taken', { message: 'That username is already used.' })
        const mail = b.email ?? placeholderEmail()
        if (b.email && await repo.profileByEmail(b.email)) return err(409, 'email-taken', { message: 'That email is already registered.' })
        let authId: string
        try { authId = await identity.createUser(mail, b.password) } catch (e) {
          if ((e as { status?: number }).status === 422) return err(409, 'email-taken', { message: 'That email already has a sign-in account. Use a different email.' })
          throw e
        }
        try {
          const p = await repo.createProfile({ username: b.username, displayName: b.displayName, email: mail, role: b.kind, job: b.job, provider: 'password', authUserId: authId, mustChangePassword: true })
          await repo.audit(self.id, b.kind === 'super' ? 'people.add-super' : 'people.add-admin', p.username, { job: b.job })
          return json({ person: person(p, now()) }, 201)
        } catch (e) {
          if (b.job && (e as { pgCode?: string }).pgCode && /job/.test((e as Error).message)) { await identity.deleteUser(authId).catch(() => undefined); return err(409, 'needs-migration', { message: 'Run the database step 0013_staff_jobs.sql in Supabase first, then try again.' }) }
          await identity.deleteUser(authId).catch(() => undefined) // do not leave a sign-in account with no profile
          if (e instanceof ProfileTaken) return err(409, `${e.field}-taken`, { message: 'That username or email is already used.' })
          throw e
        }
      }

      const target = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})$/)
      if (target && req.method === 'PATCH') {
        const p = await repo.profileById(target[1]); if (!p) return json404()
        const b = personPatchBody(await body(req))
        if (b.active === false) {
          if (p.id === self.id) return err(400, 'cannot-disable-self', { message: 'You cannot turn off your own account.' })
          if (p.role === 'super' && p.active && (await repo.listProfiles()).filter((x) => x.role === 'super' && x.active).length <= 1) return err(400, 'last-super', { message: 'There must be at least one active super admin.' })
        }
        if (p.provider === 'google' && (b.username || b.newPassword)) return err(400, 'bad-request', { message: 'This account signs in with Google: there is no username or password to set.' })
        const patch: Parameters<typeof repo.updateProfile>[1] = {}
        if (b.job) { if (p.role === 'super') return err(400, 'bad-request', { message: 'Owners can do everything, so they have no job.' }); patch.job = b.job }
        if (b.displayName) patch.displayName = b.displayName
        if (b.username) patch.username = b.username
        if (b.active !== undefined) patch.active = b.active
        if (b.email === '') {
          if (p.provider === 'google') return err(400, 'bad-request', { message: 'A Google account needs the email it signs in with.' })
          if (hasEmail(p.email)) { const mail = placeholderEmail(); if (p.authUserId) await identity.setEmail(p.authUserId, mail); patch.email = mail }
        } else if (b.email && b.email !== p.email) {
          if (p.provider === 'password' && p.authUserId) await identity.setEmail(p.authUserId, b.email)
          patch.email = b.email
          if (p.provider === 'google') patch.authUserId = null // a different Google account is a different identity
        }
        if (b.unlock) { patch.failedAttempts = 0; patch.lockedUntil = null }   // lets them try again now, without waiting out the lock
        if (b.newPassword !== undefined) {
          const bad = passwordProblem(b.newPassword, b.username ?? p.username)
          if (bad) return err(400, 'weak-password', { message: bad })
          if (!p.authUserId) return err(400, 'bad-request', { message: 'This account has no password to reset.' })
          await identity.setPassword(p.authUserId, b.newPassword)
          patch.mustChangePassword = true; patch.failedAttempts = 0; patch.lockedUntil = null
        }
        try {
          const next = await repo.updateProfile(p.id, patch)
          if (b.active === false || b.newPassword !== undefined) await repo.deleteSessionsFor(p.id)
          await repo.audit(self.id, b.unlock ? 'people.unlock' : 'people.edit', p.username, { ...b, newPassword: b.newPassword ? '(set)' : undefined })
          return json({ person: person(next!, now()) })
        } catch (e) { if (e instanceof ProfileTaken) return err(409, `${e.field}-taken`, { message: 'That username or email is already used.' }); if (b.job && /job/.test((e as Error).message ?? '')) return err(409, 'needs-migration', { message: 'Run the database step 0013_staff_jobs.sql in Supabase first, then try again.' }); throw e }
      }
      // what each job may do: the owners' checklist
      if (path === '/api/admin/roles' && req.method === 'GET') {
        const saved = readRoleSettings(await repo.setting('role_perms', {}))
        return json({ grants: Object.fromEntries(JOBS.map((j) => [j, { ...DEFAULT_GRANTS[j], ...(saved[j] ?? {}) }])), defaults: DEFAULT_GRANTS, names: JOB_NAME, areas: AREA_NAME })
      }
      if (path === '/api/admin/roles' && req.method === 'PUT') {
        const next = rolesBody(await body(req)), diff = differences(next)
        await repo.putSetting('role_perms', diff, self.id)
        await repo.audit(self.id, 'roles.edit', 'What each job may do', diff)
        return json({ ok: true, grants: next })
      }
      // ---------- the guest site: contact, hotel details, rooms, pictures, maintenance ----------
      if (path === '/api/admin/site' && req.method === 'PUT') {
        const b = siteBody(await body(req))
        await repo.putSetting('site', b.hotel, self.id)
        await repo.putSetting('contact', b.contact, self.id)
        await repo.audit(self.id, 'site.edit', 'Hotel details, contact and map')
        return json({ ok: true })
      }
      // the "Developed by" credit: anyone may read it here, a super admin changes it only with the credit password
      if (path === '/api/admin/credit' && req.method === 'GET') return json(readCredit(await repo.setting('credit', null)))
      if (path === '/api/admin/credit' && req.method === 'PUT') {
        if (self.role !== 'super') return err(403, 'super-only')
        const b = creditBody(await body(req))
        const lock = await repo.setting<{ fails: number; until: number }>('credit_lock', { fails: 0, until: 0 })
        if (lock.until > now()) return err(429, 'locked', { message: `Too many wrong passwords. Try again in ${Math.ceil((lock.until - now()) / 60_000)} minutes.` })
        if (!deps.allow('credit-pass')) return err(429, 'slow-down', { message: 'Too many tries. Try again in a minute.' })
        if (!(await creditPasswordOk(repo, b.password))) {
          const fails = lock.fails + 1, locked = fails >= CREDIT_LOCK.tries
          await repo.putSetting('credit_lock', { fails: locked ? 0 : fails, until: locked ? now() + CREDIT_LOCK.ms : 0 }, self.id)
          await repo.audit(self.id, 'credit.wrong-password', 'Developer credit')
          return err(403, 'wrong-password', { message: locked ? 'Wrong password. Editing is locked for 15 minutes.' : `Wrong password. ${CREDIT_LOCK.tries - fails} tries left.` })
        }
        const old = await repo.setting<CreditSaved | null>('credit', null)
        const next: CreditSaved = { label: b.label, url: b.url }
        if (b.newPassword) { next.salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); next.hash = await hashCredit(b.newPassword, next.salt) }
        else if (old?.salt && old.hash) { next.salt = old.salt; next.hash = old.hash }
        await repo.putSetting('credit', next, self.id)
        await repo.putSetting('credit_lock', { fails: 0, until: 0 }, self.id)
        await repo.audit(self.id, 'credit.edit', 'Developer credit', { passwordChanged: !!b.newPassword })
        return json({ ok: true, ...readCredit(next) })
      }
      // how each guest page shows in Google: a title and a description, or nothing to keep the automatic ones
      if (path === '/api/admin/search-listing' && req.method === 'GET') {
        const d = await loadSeo(repo, new URL(req.url).origin)
        return json({ listing: d.listing, auto: Object.fromEntries(SEO_PATHS.map((p) => [p, autoListing(p, d)])), limits: LISTING_LIMITS, host: new URL(req.url).host })
      }
      if (path === '/api/admin/search-listing' && req.method === 'PUT') {
        const listing = readListing(listingBody(await body(req))); await repo.putSetting('search_listing', listing, self.id)
        await repo.audit(self.id, 'seo.edit', 'Google title and description', { pages: Object.keys(listing) })
        return json({ ok: true, listing })
      }
      // room by room booking (split stays): on or off, and the shortest stay in one room
      if (path === '/api/admin/split' && req.method === 'GET') return json({ split: readSplit(await repo.setting('split_stay', SPLIT_DEFAULT)), ready: await repo.splitReady() })
      if (path === '/api/admin/split' && req.method === 'PUT') {
        const b = splitBody(await body(req))
        if (b.on && !(await repo.splitReady())) return err(409, 'needs-migration', { message: 'Run the database step 0011_split_stays.sql in Supabase first, then turn this on.' })
        await repo.putSetting('split_stay', b, self.id)
        await repo.audit(self.id, 'split.edit', 'Room by room booking', { on: b.on, minNights: b.minNights })
        return json({ ok: true, split: b })
      }
      // the owners' books: money in, money out and the starting capital, plus the room calendar, for Reports
      if (path === '/api/admin/finance' && req.method === 'GET') {
        const all = await repo.settingsOf(['payments', 'expenses', 'capital'])
        return json({ payments: readPayments(all.payments ?? {}), expenses: readExpenseBook(all.expenses ?? {}), capital: readCapital(all.capital), sales: salesByMonth((await bookingRows(repo, todayIso(now()))).rows) })
      }
      if (path === '/api/admin/capital' && req.method === 'PUT') {
        const b = capitalBody(await body(req)); await repo.putSetting('capital', b, self.id)
        await repo.audit(self.id, 'capital.set', String(b.cents / 100), {}); return json({ capital: b })
      }
      // every booking from every source with its price and money: the owners' books
      const bookingKnown = async (key: string) => (isStayKey(key) ? (await bookingRows(repo, todayIso(now()))).rows.some((r) => r.id === key) : !!(await repo.inquiryView(key)))
      if (path === '/api/admin/bookings' && req.method === 'GET') {
        const { rows } = await bookingRows(repo, todayIso(now()))
        const cancelled: { from: string; to: string; cents: number }[] = []
        for (let before: number | undefined; ;) {
          const page = await repo.listInquiries({ status: 'Cancelled', limit: 500, before })
          for (const i of page) cancelled.push({ from: i.checkIn, to: i.checkOut, cents: (i.total + (i.quote.extras?.total ?? 0)) * 100 })
          if (page.length < 500) break
          before = page[page.length - 1].createdAt
        }
        const [moves, edits] = await Promise.all([repo.setting<unknown[]>('stay_moves', []), repo.setting<{ kind: string; to?: string }[]>('board_edits', [])])
        return json({ rows, book: readPayments(await repo.setting('payments', {})), rooms: (await repo.roomNames()), cancelled, moved: moves.length, redated: edits.filter((e) => e.kind === 'edit' && e.to).length })
      }
      if (path === '/api/admin/bookings/price' && req.method === 'PUT') {
        const b = bookingPriceBody(await body(req))
        if (!isStayKey(b.key)) return err(422, 'inquiry-price', { message: 'A site booking is priced by its quote. Change the price on the inquiry.' })
        if (!(await bookingKnown(b.key))) return json404()
        const ledger = readLedger(await repo.setting('ledger', {})), keep = ledger[b.key]
        if (Object.keys(ledger).length >= LEDGER_CAP && !keep) return err(400, 'too-many', { message: 'The price list is full.' })
        ledger[b.key] = { ...(keep?.manual ? { manual: keep.manual } : {}), ...(keep?.hidden ? { hidden: true } : {}), cents: b.cents, by: self.displayName ?? self.username ?? 'staff', at: now() }
        await repo.putSetting('ledger', ledger, self.id); await repo.audit(self.id, 'booking.price', b.key, { cents: b.cents })
        return json({ ok: true })
      }
      if (path === '/api/admin/bookings/hide' && req.method === 'PUT') {
        const b = hideBody(await body(req))
        if (!isStayKey(b.key)) return err(422, 'inquiry-hide', { message: 'A site booking is a real inquiry. Change its status on the Inquiries tab instead.' })
        if (b.hidden && readPayments(await repo.setting('payments', {})).items.some((p) => p.inquiryId === b.key)) return err(409, 'has-payments', { message: 'This booking has payments recorded. Remove them first, then hide it.' })
        const ledger = readLedger(await repo.setting('ledger', {})), keep = ledger[b.key]
        if (!keep && !b.hidden) return json({ ok: true })
        ledger[b.key] = { ...(keep ?? { cents: null }), by: self.displayName ?? self.username ?? 'staff', at: now(), ...(b.hidden ? { hidden: true } : { hidden: undefined }) }
        if (!b.hidden) delete ledger[b.key].hidden
        if (!ledger[b.key].manual && ledger[b.key].cents == null && !ledger[b.key].hidden) delete ledger[b.key]
        await repo.putSetting('ledger', ledger, self.id); await repo.audit(self.id, b.hidden ? 'booking.hide' : 'booking.restore', b.key, {})
        return json({ ok: true })
      }
      if (path === '/api/admin/bookings/manual' && req.method === 'POST') {
        const b = manualBookingBody(await body(req)), ledger = readLedger(await repo.setting('ledger', {}))
        if (!(await repo.roomNames()).some((r) => r.id === b.roomId)) return err(422, 'no-such-room', { message: 'Pick one of the rooms.' })
        if (Object.keys(ledger).length >= LEDGER_CAP) return err(400, 'too-many', { message: 'The price list is full.' })
        const key = `stay-${[...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('')}`
        ledger[key] = { cents: b.cents, by: self.displayName ?? self.username ?? 'staff', at: now(), manual: { guest: b.guest, roomId: b.roomId, from: b.from, to: b.to, note: b.note } }
        await repo.putSetting('ledger', ledger, self.id); await repo.audit(self.id, 'booking.manual', key, {})
        return json({ id: key }, 201)
      }
      if (path === '/api/admin/bookings/payments' && req.method === 'POST') {
        const b = bookingPaymentBody(await body(req)); if (!(await bookingKnown(b.key))) return json404()
        const book = readPayments(await repo.setting('payments', {}))
        if (book.items.length >= PAY_LIMITS.items) return err(400, 'too-many', { message: 'The payment list is full.' })
        const item = { id: `pay-${randomToken(8)}`, inquiryId: b.key, ref: b.key.startsWith('stay-') ? '' : (await repo.inquiryView(b.key))?.inquiry.refCode ?? '', date: b.date, cents: b.cents, method: b.method, note: b.note, by: self.displayName ?? self.username ?? 'staff', at: now() }
        if (!book.methods.some((m) => m.toLowerCase() === b.method.toLowerCase())) book.methods.push(b.method)
        book.items.push(item); await repo.putSetting('payments', book, self.id); await repo.audit(self.id, 'payment.add', `${b.key} ${b.method} ${b.cents / 100}`, {})
        return json(book, 201)
      }
      const delPay = path.match(/^\/api\/admin\/bookings\/payments\/(pay-[A-Za-z0-9_-]{4,40})$/)
      if (delPay && req.method === 'DELETE') {
        const book = readPayments(await repo.setting('payments', {})), k = book.items.findIndex((p) => p.id === delPay[1]); if (k < 0) return json404()
        const [gone] = book.items.splice(k, 1); await repo.putSetting('payments', book, self.id); await repo.audit(self.id, 'payment.remove', `${gone.inquiryId} ${gone.method} ${gone.cents / 100}`, {})
        return json(book)
      }
      // a super admin checks a booking's money: who verified it and when
      if (path === '/api/admin/payments/verify' && req.method === 'PUT') {
        const b = moneyCheckBody(await body(req))
        if (!(await bookingKnown(b.inquiryId))) return json404()
        const book = readPayments(await repo.setting('payments', {}))
        // nobody checks their own entries: the person who recorded money cannot be the one who verifies it (owners are exempt, and are logged)
        const myName = (self.displayName ?? self.username ?? '').toLowerCase()
        if (b.on && self.role !== 'super' && book.items.some((x) => x.inquiryId === b.inquiryId && x.by.toLowerCase() === myName)) return err(409, 'own-entry', { message: 'You recorded some of this money yourself. Someone else has to verify it.' })
        if (b.on) book.verified[b.inquiryId] = { by: self.displayName ?? self.username ?? 'staff', at: now() }; else delete book.verified[b.inquiryId]
        await repo.putSetting('payments', book, self.id); await repo.audit(self.id, b.on ? 'payment.verify' : 'payment.unverify', b.inquiryId, {})
        return json(book)
      }
      // every payment, and the end-of-day cash count (super admins only)
      if (path === '/api/admin/payments' && req.method === 'GET') return json(readPayments(await repo.setting('payments', {})))
      if (path === '/api/admin/zreadings' && req.method === 'POST') {
        const b = zReadingBody(await body(req)), book = readPayments(await repo.setting('payments', {}))
        const collected = collectedOn(book.items, b.date), expected = expectedDrawer(b.float, collected)
        const z = { id: `z-${randomToken(8)}`, date: b.date, by: self.displayName ?? self.username ?? 'staff', at: now(), float: b.float, counted: b.counted, expected, diff: b.counted - expected, note: b.note, collected }
        book.z.unshift(z); book.z.length = Math.min(book.z.length, PAY_LIMITS.z)
        await repo.putSetting('payments', book, self.id)
        await repo.audit(self.id, 'payments.z-reading', b.date, { diff: z.diff })
        return json({ ...book, z: book.z, reading: z }, 201)
      }
      // operating expenses (super admins only; everything under /api/admin is)
      if (path === '/api/admin/expenses' && req.method === 'GET') return json(readExpenseBook(await repo.setting('expenses', {})))
      if (path === '/api/admin/expenses' && req.method === 'POST') {
        const b = expenseBody(await body(req)), book = readExpenseBook(await repo.setting('expenses', {}))
        if (book.items.length >= EXPENSE_LIMITS.items) return err(400, 'too-many', { message: 'The ledger is full. Download it and clear old entries first.' })
        const item = { id: `ex-${randomToken(8)}`, ...b, by: self.displayName ?? self.username ?? 'staff', at: now() }
        if (!book.categories.some((c) => c.toLowerCase() === b.category.toLowerCase())) book.categories.push(b.category)
        if (b.method && !book.methods.some((m) => m.toLowerCase() === b.method.toLowerCase())) book.methods.push(b.method)
        book.items.push(item)
        await repo.putSetting('expenses', book, self.id)
        await repo.audit(self.id, 'expenses.add', `${b.category} ${b.cents / 100}`, {})
        return json({ item, ...book }, 201)
      }
      if (path === '/api/admin/expenses/lists' && req.method === 'PUT') {
        const b = expenseListsBody(await body(req)), book = readExpenseBook(await repo.setting('expenses', {}))
        await repo.putSetting('expenses', { ...book, ...b }, self.id)
        return json({ ok: true, ...b })
      }
      const ex = path.match(/^\/api\/admin\/expenses\/(ex-[A-Za-z0-9_-]{4,40})$/)
      if (ex && (req.method === 'PUT' || req.method === 'DELETE')) {
        const book = readExpenseBook(await repo.setting('expenses', {})), k = book.items.findIndex((x) => x.id === ex[1])
        if (k < 0) return json404()
        if (req.method === 'DELETE') {
          const [gone] = book.items.splice(k, 1)
          await repo.putSetting('expenses', book, self.id)
          await repo.audit(self.id, 'expenses.delete', `${gone.category} ${gone.cents / 100}`, {})
          return json({ ok: true })
        }
        const b = expenseBody(await body(req))
        if (!book.categories.some((c) => c.toLowerCase() === b.category.toLowerCase())) book.categories.push(b.category)
        if (b.method && !book.methods.some((m) => m.toLowerCase() === b.method.toLowerCase())) book.methods.push(b.method)
        book.items[k] = { ...book.items[k], ...b }
        await repo.putSetting('expenses', book, self.id)
        await repo.audit(self.id, 'expenses.edit', `${b.category} ${b.cents / 100}`, {})
        return json({ item: book.items[k], ...book })
      }
      // the wording of the quotation and the forms (super admins only)
      if (path === '/api/admin/formats' && req.method === 'GET') { if (self.role !== 'super') return err(403, 'super-only'); return json(readFormats(await repo.setting('formats', {}))) }
      if (path === '/api/admin/formats' && req.method === 'PUT') {
        if (self.role !== 'super') return err(403, 'super-only')
        const b = formatsBody(await body(req))
        await repo.putSetting('formats', b, self.id)
        await repo.audit(self.id, 'formats.edit', 'Message and form formats', {})
        return json({ ok: true, formats: b })
      }
      if (path === '/api/admin/services' && req.method === 'GET') return json(await repo.setting<Catalog>('services', DEFAULT_CATALOG))
      if (path === '/api/admin/services' && req.method === 'PUT') {
        const b = servicesBody(await body(req))
        await repo.putSetting('services', b, self.id)
        await repo.audit(self.id, 'services.edit', 'Extra services', { services: b.services.length })
        return json({ ok: true })
      }
      if (path === '/api/admin/reviews' && req.method === 'GET') return json({ reviews: readReviews(await repo.setting('reviews', [])) })
      if (path === '/api/admin/reviews' && req.method === 'PUT') {
        const r = reviewsBody(await body(req))
        await repo.putSetting('reviews', r, self.id)
        await repo.audit(self.id, 'reviews.edit', 'Reviews', { reviews: r.length })
        return json({ ok: true })
      }
      if (path === '/api/admin/bundles' && req.method === 'GET') return json({ bundles: readBundles(await repo.setting('bundles', [])) })
      if (path === '/api/admin/bundles' && req.method === 'PUT') {
        const b = bundlesBody(await body(req))
        await repo.putSetting('bundles', b, self.id)
        await repo.audit(self.id, 'bundles.edit', 'Packages', { packages: b.length })
        return json({ ok: true })
      }
      if (path === '/api/admin/rooms' && req.method === 'PUT') {
        const b = roomContentBody(await body(req))
        const known = (await repo.rooms()).map((r) => r.id)
        if (b.some((r) => !known.includes(r.id))) return err(400, 'bad-request', { message: 'One of those rooms does not exist.' })
        await repo.putSetting('room_content', b, self.id)
        await repo.audit(self.id, 'rooms.edit', 'Room details and photos')
        return json({ ok: true })
      }
      if (path === '/api/admin/rooms' && req.method === 'POST') {
        const b = newRoomBody(await body(req))
        const existing = (await repo.roomNames()).map((r) => r.id)
        const base = b.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34) || 'room'
        const first = base.length < 2 ? `${base}-room` : base
        let id = roomIdFor(repo.hotelId, first)   // another hotel's rooms start with its own id, so room ids never clash between hotels
        for (let n = 2; existing.includes(id); n++) id = roomIdFor(repo.hotelId, `${first}-${n}`)
        // Hidden first: guests see nothing of the room until staff switch it to Shown. Order matters, so a failure part-way leaves nothing guest-visible.
        const content = await repo.setting<Record<string, unknown>[]>('room_content', [])
        await repo.putSetting('room_content', [...content, { id, name: b.name, tagline: '', floor: '', floorNote: '', description: '', bed: '', size: '', visible: false, amenities: [], photos: [] }], self.id)
        await repo.addRoom({ id, name: b.name, capacity: b.capacity, maxExtra: b.maxExtra })
        const entry = { id, capacity: b.capacity, maxExtra: b.maxExtra, extraFee: b.extraFee, rates: Object.fromEntries(Array.from({ length: b.capacity }, (_, i) => [i + 1, b.rate])) as Record<number, number> }
        const draft = await repo.priceDraft()
        const live = await repo.livePrices()
        await repo.publishPrices({ ...live.settings, rooms: [...live.settings.rooms, entry] }, `Added room: ${b.name}`, self.id) // goes live now; other unpublished price edits stay in the draft
        if (draft) await repo.saveDraft({ ...draft, rooms: draft.rooms.some((r) => r.id === id) ? draft.rooms : [...draft.rooms, entry] }, self.id)
        if (b.sheetName && b.sheetName !== b.name) { const cfg = await repo.setting<Partial<SheetConfig>>('sheet', {}); await repo.putSetting('sheet', { ...DEFAULT_SHEET, ...cfg, names: { ...(cfg.names ?? {}), [id]: b.sheetName } }, self.id) }
        const inPackages = await addRoomToPackages(repo, id, self.id)
        await repo.audit(self.id, 'rooms.add', b.name, { id, packages: inPackages })
        return json({ id }, 201)
      }

      // copy a room: its details, photos, prices (and season prices) start the same, hidden from guests, with no spreadsheet name yet
      const dup = path.match(/^\/api\/admin\/rooms\/([a-z0-9-]{2,40})\/duplicate$/)
      if (dup && req.method === 'POST') {
        const from = dup[1]
        // asUnit: the copy joins the original's group of identical rooms instead of becoming a room of its own
        const opts = await req.json().then((j) => j as { asUnit?: unknown; sheetNames?: unknown }).catch(() => ({} as { asUnit?: unknown; sheetNames?: unknown }))
        const asUnit = opts?.asUnit === true
        // sheetNames: several identical rooms in one go, each named after its row in the spreadsheet (B2, B3...)
        const labels: (string | null)[] = Array.isArray(opts?.sheetNames) && opts.sheetNames.length
          ? [...new Set((opts.sheetNames as unknown[]).map((x) => String(x ?? '').trim().slice(0, 80)).filter(Boolean))].slice(0, 30) : [null]
        if (!labels.length) return err(400, 'bad-request', { message: 'Type at least one room name.' })
        const made: { id: string; room: unknown }[] = []
        for (const label of labels) {
          const all = await repo.roomNames(), src = all.find((r) => r.id === from)
          if (!src) return json404()
          // an identical room is not copied itself: copy the main room, so there is only ever one original per group
          if ((await repo.livePrices()).settings.rooms.some((r) => r.units?.includes(from))) return err(409, 'is-unit', { message: 'This room is one of another room\'s identical rooms. Copy the main room instead.' })
          const name = (label ? `${src.name} ${label}` : `${src.name} copy`).slice(0, 80)
          const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34) || 'room'
          let id = roomIdFor(repo.hotelId, base)
          for (let n = 2; all.some((r) => r.id === id); n++) id = roomIdFor(repo.hotelId, `${base}-${n}`)
          const content = await repo.setting<Record<string, unknown>[]>('room_content', [])
          const mine = content.find((c) => c.id === from)
          const copy = { tagline: '', floor: '', floorNote: '', description: '', bed: '', size: '', amenities: [] as string[], photos: [] as string[], ...(mine ?? {}), id, name, visible: false }
          await repo.putSetting('room_content', [...content, copy], self.id)
          const pub = (await repo.rooms()).find((r) => r.id === from)
          await repo.addRoom({ id, name, capacity: pub?.capacity ?? 2, maxExtra: pub?.maxExtra ?? 0 })
          const live = await repo.livePrices(), draft = await repo.priceDraft()
          // the room the copy takes its prices from: the room itself, or the listing it is an identical room of
          const leadOf = (s: typeof live.settings) => s.rooms.find((x) => x.id === from) ?? s.rooms.find((x) => x.units?.includes(from))
          const withCopy = (s: typeof live.settings): typeof live.settings => {
            const r = leadOf(s)
            if (!r) return s
            if (asUnit) return withUnits(s, r.id, [...(r.units ?? []), id]) // one more identical room: no price of its own
            const { units: _u, ...plain } = r // a separate copy starts on its own, not in the original's group
            return {
              ...s, rooms: [...s.rooms.filter((x) => x.id !== id), { ...plain, id, rates: { ...r.rates } }],
              seasons: s.seasons.map((x) => ({ ...x, ...(x.rates?.[r.id] ? { rates: { ...x.rates, [id]: { ...x.rates[r.id] } } } : {}), ...(x.extraFee?.[r.id] != null ? { extraFee: { ...x.extraFee, [id]: x.extraFee[r.id] } } : {}) })),
            }
          }
          if (leadOf(live.settings)) await repo.publishPrices(withCopy(live.settings), asUnit ? `Added identical room: ${name}` : `Copied room: ${src.name}`, self.id)
          if (draft) await repo.saveDraft(withCopy(draft), self.id)
          const inPackages = asUnit ? 0 : await addRoomToPackages(repo, id, self.id)
          await repo.audit(self.id, 'rooms.duplicate', name, { id, from, asUnit, packages: inPackages })
          if (label) { const cfg = await repo.setting<Partial<SheetConfig>>('sheet', {}); await repo.putSetting('sheet', { ...DEFAULT_SHEET, ...cfg, names: { ...(cfg.names ?? {}), [id]: label } }, self.id) }
          made.push({ id, room: copy })
        }
        return json({ id: made[0].id, room: made[0].room, ids: made.map((m) => m.id), rooms: made.map((m) => m.room) }, 201)
      }

      // identical rooms: one listing stands for several real rooms (B1, B2, B3...) that are set up the same way
      const grp = path.match(/^\/api\/admin\/rooms\/([a-z0-9-]{2,40})\/units$/)
      if (grp && req.method === 'PUT') {
        const lead = grp[1], units = unitsBody(await body(req))
        const all = await repo.roomNames()
        if (!all.some((r) => r.id === lead)) return json404()
        const live = await repo.livePrices(), draft = await repo.priceDraft()
        const listing = live.settings.rooms.find((r) => r.id === lead)
        if (!listing) return err(409, 'is-unit', { message: 'This room is already one of another room\'s identical rooms. Open that room to change the group.' })
        const taken = new Set(live.settings.rooms.filter((r) => r.id !== lead).flatMap((r) => r.units ?? []))
        for (const u of units) {
          if (u === lead || !all.some((r) => r.id === u)) return err(400, 'bad-request', { message: 'One of those rooms does not exist.' })
          if (taken.has(u)) return err(409, 'taken', { message: 'One of those rooms already belongs to another group.' })
          if (live.settings.rooms.find((r) => r.id === u)?.units?.length) return err(409, 'has-units', { message: 'One of those rooms has identical rooms of its own. Ungroup it first.' })
        }
        const names = Object.fromEntries(all.map((r) => [r.id, r.name]))
        await repo.publishPrices(withUnits(live.settings, lead, units), `Identical rooms for ${names[lead]}: ${units.map((u) => names[u]).join(', ') || 'none'}`, self.id)
        if (draft) await repo.saveDraft(withUnits(draft.rooms.some((r) => r.id === lead) ? draft : { ...draft, rooms: [...draft.rooms, listing] }, lead, units), self.id)
        // rooms that join are hidden from guests: guests see the listing only
        const content = await repo.setting<Record<string, unknown>[]>('room_content', [])
        await repo.putSetting('room_content', content.map((c) => (units.includes(String(c.id)) ? { ...c, visible: false } : c)), self.id)
        await repo.audit(self.id, 'rooms.units', names[lead], { id: lead, units })
        return json({ ok: true })
      }

      const del = path.match(/^\/api\/admin\/rooms\/([a-z0-9-]{2,40})$/)
      if (del && req.method === 'DELETE') {
        const id = del[1]
        const all = await repo.roomNames(), room = all.find((r) => r.id === id)
        if (!room) return json404()
        const listingOf = (await repo.livePrices()).settings.rooms
        if (listingOf.find((r) => r.id === id)?.units?.length) return err(409, 'has-units', { message: 'This room stands for identical rooms. Remove them from its group first.' })
        if (all.length <= 1) return err(409, 'last-room', { message: 'This is the only room. Add another room before deleting it.' })
        // optional: move the open inquiries to another room first, so the room can go
        const moveTo = await req.json().then((b: unknown) => (b && typeof b === 'object' ? (b as { moveTo?: unknown }).moveTo : undefined)).catch(() => undefined)
        let open = await repo.roomInUse(id, todayIso(now()))
        if (open > 0 && typeof moveTo === 'string') {
          const target = all.find((r) => r.id === moveTo)
          if (!target || target.id === id) return err(400, 'bad-target', { message: 'Choose another room to move them to.' })
          try { await repo.moveOpenInquiries(id, target.id, todayIso(now())) } catch { return err(409, 'move-failed', { message: `The inquiries could not be moved to ${target.name}, probably because its dates are already taken there. Choose another room, or move them one by one.` }) }
          await repo.audit(self.id, 'rooms.move-inquiries', room.name, { from: id, to: target.id, count: open })
          open = await repo.roomInUse(id, todayIso(now()))
        }
        if (open > 0) return err(409, 'in-use', { open, message: `${open} open inquiry${open === 1 ? '' : ' inquiries'} (new, replied, positive or booked, with dates still ahead) include this room. Move ${open === 1 ? 'it' : 'them'} to Lost or Cancelled, or change the room in ${open === 1 ? 'it' : 'them'}, then delete the room.` })
        // Safe order: guests stop seeing the room first, the room row goes last. Every step can be repeated if one fails.
        const content = await repo.setting<Record<string, unknown>[]>('room_content', [])
        const mine = content.find((c) => c.id === id)
        await repo.putSetting('room_content', [...content.filter((c) => c.id !== id), { ...(mine ?? { id, name: room.name, tagline: '', floor: '', floorNote: '', description: '', bed: '', size: '', amenities: [], photos: [] }), visible: false }], self.id)
        const live = await repo.livePrices(), draft = await repo.priceDraft()
        const unitOf = (s: Settings) => s.rooms.find((r) => r.units?.includes(id))
        const dropUnit = (s: Settings): Settings => { const l = unitOf(s); if (!l) return withoutRoom(s, id); const rest = (l.units ?? []).filter((u) => u !== id); return { ...s, rooms: s.rooms.map((r) => (r.id === l.id ? (({ units: _u, ...x }) => ({ ...x, ...(rest.length ? { units: rest } : {}) }))(r) : r)) } }
        if (live.settings.rooms.some((r) => r.id === id) || unitOf(live.settings)) await repo.publishPrices(dropUnit(live.settings), `Deleted room: ${room.name}`, self.id)
        if (draft) await repo.saveDraft(dropUnit(draft), self.id)
        const cfg = await repo.setting<Partial<SheetConfig>>('sheet', {})
        if (cfg.names && id in cfg.names) { const { [id]: _gone, ...rest } = cfg.names; await repo.putSetting('sheet', { ...DEFAULT_SHEET, ...cfg, names: rest }, self.id) }
        // the second spreadsheet's texts that pointed at this room become unmatched again instead of pointing at a room that is gone
        const gridCfg = await repo.setting<Partial<GridConfig>>('grid', {})
        if (gridCfg.aliases && Object.values(gridCfg.aliases).some((v) => v.split(',').includes(id))) await repo.putSetting('grid', { ...DEFAULT_GRID, ...gridCfg, aliases: Object.fromEntries(Object.entries(gridCfg.aliases).flatMap(([t, v]) => { const rest = v.split(',').filter((x) => x && x !== id); return v && !rest.length ? [] : [[t, v ? rest.join(',') : '']] })) }, self.id)
        await repo.putSetting('room_content', (await repo.setting<Record<string, unknown>[]>('room_content', [])).filter((c) => c.id !== id), self.id)
        const meta = await repo.setting<Record<string, unknown>>('room_meta', {})
        if (id in meta) { const { [id]: _m, ...rest } = meta; await repo.putSetting('room_meta', rest, self.id) }
        const permanent = await repo.deleteRoom(id)
        await repo.audit(self.id, 'rooms.delete', room.name, { id, permanent })
        return json({ ok: true, permanent })
      }

      // ---------- staff-only room labels and categories (never sent to guests) ----------
      if (path === '/api/admin/room-meta' && req.method === 'GET') return json({ meta: await repo.setting<Record<string, { label: string; category: string }>>('room_meta', {}) })
      const rmeta = path.match(/^\/api\/admin\/room-meta\/([a-z0-9-]{2,40})$/)
      if (rmeta && req.method === 'PUT') {
        const id = rmeta[1], b = roomMetaBody(await body(req))
        const room = (await repo.roomNames()).find((r) => r.id === id)
        if (!room) return json404()
        const meta = await repo.setting<Record<string, { label: string; category: string; off?: boolean }>>('room_meta', {})
        const { [id]: old, ...others } = meta
        const next = { ...b, off: b.off ?? old?.off } // saving a label or category never switches a room back on
        await repo.putSetting('room_meta', next.label || next.category || next.off ? { ...others, [id]: { label: next.label, category: next.category, ...(next.off ? { off: true } : {}) } } : others, self.id)
        await repo.audit(self.id, 'rooms.meta', room.name, { id, ...b })
        return json({ ok: true })
      }

      // ---------- closed dates: switch a stretch of the calendar off for guests ----------
      if (path === '/api/admin/closures' && req.method === 'GET') return json({ closures: await repo.setting<Closure[]>('closures', []) })
      if (path === '/api/admin/closures' && req.method === 'PUT') {
        const list = closuresBody(await body(req))
        await repo.putSetting('closures', list, self.id)
        await repo.audit(self.id, 'closures.edit', 'Closed dates', { on: list.filter((c) => c.on).map((c) => `${c.from}..${c.to}`) })
        return json({ ok: true })
      }

      // how full the free database is (owners only: not on any job's list)
      if (path === '/api/admin/db-usage' && req.method === 'GET') return json(await readDbUsage(repo, todayIso(now())))

      // hotels: owners add and change them. Net rate markup, contacts and notes never reach guests.
      // the master switch for everything to do with several hotels; off keeps the site exactly as a one-hotel site
      if (path === '/api/admin/multi-hotel' && req.method === 'GET') return json(await repo.setting('multi_hotel', { on: false }))
      if (path === '/api/admin/multi-hotel' && req.method === 'PUT') {
        const b = await body(req) as { on?: unknown }; const on = b?.on === true
        await repo.putSetting('multi_hotel', { on }, self.id); await repo.audit(self.id, on ? 'hotels.on' : 'hotels.off', 'multi_hotel', { after: { on } })
        return json({ on })
      }
      if (path === '/api/admin/hotels' && req.method === 'GET') return json({ hotels: await repo.hotels() })
      if (path === '/api/admin/hotels' && req.method === 'POST') {
        const b = hotelBody(await body(req)), id = hotelSlug(b.name)
        if (id.length < 2) return err(400, 'bad-request', { field: 'name', message: 'Use letters or numbers in the name.' })
        if ((await repo.hotels()).some((h) => h.id === id)) return err(409, 'hotel-exists', { message: 'A hotel with this name already exists.' })
        await repo.saveHotel({ ...defaultHotel(), ...b, id }, self.id)
        await repo.audit(self.id, 'hotel.add', id, { name: b.name })
        return json({ hotel: (await repo.hotels()).find((h) => h.id === id) }, 201)
      }
      const hot = path.match(/^\/api\/admin\/hotels\/([a-z0-9][a-z0-9-]{0,38})$/)
      if (hot && req.method === 'PUT') {
        const b = hotelBody(await body(req)), was = (await repo.hotels()).find((h) => h.id === hot[1])
        if (!was) return json404()
        if (was.id === DEFAULT_HOTEL && !b.active) return err(409, 'hotel-first', { message: 'The first hotel cannot be switched off.' })
        await repo.saveHotel({ ...was, ...b, id: was.id }, self.id)
        await repo.audit(self.id, 'hotel.save', was.id, { name: b.name, mode: b.mode, active: b.active })
        return json({ hotel: (await repo.hotels()).find((h) => h.id === was.id) })
      }

      // double-check one stretch of dates: what guests are told for every room, and why
      if (path === '/api/admin/availability-check' && req.method === 'GET') {
        const q = url.searchParams, f = q.get('from') ?? '', t = q.get('to') ?? ''
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t) || t <= f || toDay(t) - toDay(f) > 120) throw new BadRequest('to', 'choose a check-in and a later check-out, up to 120 days')
        return json(await checkAvailability(repo, f, t, now(), q.get('room') || undefined))
      }

      // ---------- the staff spreadsheet that closes nights ----------
      if (path === '/api/admin/sheet' && req.method === 'GET') {
        return json({ config: { ...DEFAULT_SHEET, ...(await repo.setting<Partial<SheetConfig>>('sheet', {})) }, status: await repo.setting<SheetStatus | null>('sheet_status', null) })
      }
      if (path === '/api/admin/sheet' && req.method === 'PUT') {
        const b = sheetBody(await body(req))
        const known = (await repo.roomNames()).map((r) => r.id)
        if (Object.keys(b.names).some((k) => !known.includes(k))) return err(400, 'bad-request', { message: 'One of those rooms does not exist.' })
        await repo.putSetting('sheet', b, self.id)
        await repo.audit(self.id, 'sheet.edit', 'Availability sheet connection')
        return json({ ok: true })
      }
      { const r = await masterRoutes(deps, now, req, path, self); if (r) return r }
      { const r = await roomCheckRoutes(deps, now, req, path, self); if (r) return r }
      if (path === '/api/admin/sheet/sync' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:sheet`)) return err(429, 'slow-down')
        const status = await syncSheet(repo, deps.fetcher ?? fetch, now(), todayIso(now()))
        return json({ status })
      }
      if (path === '/api/admin/sheet/colors' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:sheet`)) return err(429, 'slow-down')
        const r = await scanColors({ ...DEFAULT_SHEET, ...(await repo.setting<Partial<SheetConfig>>('sheet', {})) }, deps.fetcher ?? fetch)
        return 'error' in r ? err(409, 'sheet-colors', { message: r.error }) : json(r)
      }
      if (path === '/api/admin/images' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:image`)) return err(429, 'slow-down')
        const b = imageBody(await body(req))
        const id = crypto.randomUUID()
        await repo.putImage({ id, ...b }, self.id)
        return json({ url: `/api/img/${id}` }, 201)
      }
      // backup copy in a private spreadsheet: status, and "Back up now"
      if (path === '/api/admin/backup' && req.method === 'GET') return json({ configured: !!deps.backup, status: await repo.setting<BackupStatus | null>('backup_status', null) })
      if (path === '/api/admin/backup/run' && req.method === 'POST') {
        if (!deps.backup) return err(409, 'not-configured', { message: 'The backup sheet is not connected yet. Follow docs/BACKUP.md, then try again.' })
        const last = await repo.setting<BackupStatus | null>('backup_status', null)
        if (last && now() - last.at < 20_000) return err(429, 'slow-down', { message: 'A backup just ran. Wait a moment.' })
        const status = await runBackup(repo, deps.backup, now(), deps.fetcher)
        await repo.audit(self.id, 'backup.run', status.ok ? 'ok' : 'failed', { tabs: status.tabs.length })
        return json({ configured: true, status })
      }
      // booked rooms in Google Calendar: status, and "Update now"
      if (path === '/api/admin/calendar' && req.method === 'GET') return json({ configured: !!deps.calendar, status: await repo.setting<CalendarStatus | null>('calendar_status', null) })
      if (path === '/api/admin/calendar/run' && req.method === 'POST') {
        if (!deps.calendar) return err(409, 'not-configured', { message: 'Google Calendar is not connected yet. Follow docs/CALENDAR.md, then try again.' })
        const last = await repo.setting<CalendarStatus | null>('calendar_status', null)
        if (last && now() - last.at < 15_000) return err(429, 'slow-down', { message: 'The calendar was just updated. Wait a moment.' })
        const status = await syncCalendar(repo, deps.calendar, now(), todayIso(now()), deps.fetcher, true, undefined, { interactive: true, full: new URL(req.url).searchParams.get('full') === '1' })
        await repo.audit(self.id, 'calendar.run', status?.ok ? 'ok' : 'failed', { events: status?.events ?? 0 })
        return json({ configured: true, status })
      }
      // the staff board: a spreadsheet the site writes with every booking from the site, both sheets and the calendar
      if (path === '/api/admin/board' && req.method === 'GET') return json({ edit: { on: !!(await repo.setting<{ key?: string }>('board_edit', {})).key, key: self.role === 'super' ? (await repo.setting<{ key?: string }>('board_edit', {})).key ?? null : null }, config: { ...DEFAULT_BOARD, ...(await repo.setting<Partial<BoardConfig>>('board', {})) }, status: await repo.setting<BoardStatus | null>('board_status', null), seen: await repo.setting<unknown>('board_edit_seen', null) })
      if (path === '/api/admin/board' && req.method === 'PUT') {
        if (self.role !== 'super') return err(403, 'super-only')
        const b = boardBody(await body(req))
        await repo.putSetting('board', b, self.id)
        await repo.putSetting('board_status', { at: 0, ok: false, stays: 0, months: 0, rebuilt: 0, pending: 0, error: null, hash: null } satisfies BoardStatus, self.id) // "never run" (the settings table cannot hold an empty value)
        await repo.audit(self.id, 'board.edit', 'Staff board connection')
        return json({ ok: true })
      }
      if (path === '/api/admin/board/edit-key' && req.method === 'POST') {
        if (self.role !== 'super') return err(403, 'super-only')
        const o = (await body(req)) as { on?: unknown }
        const key = o.on === false ? '' : randomToken(24)
        await repo.putSetting('board_edit', key ? { key } : {}, self.id)
        await repo.audit(self.id, 'board.edit-key', key ? 'new key' : 'switched off')
        return json({ on: !!key, key: key || null })
      }
      if (path === '/api/admin/board/sync' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:board`)) return err(429, 'slow-down')
        const status = await syncBoard(repo, deps.fetcher ?? fetch, now(), todayIso(now()), true)
        await repo.audit(self.id, 'board.run', status?.ok ? 'ok' : 'failed', { stays: status?.stays ?? 0 })
        return json({ status })
      }
      // the second spreadsheet (month grid): read only, compared with the site and the first sheet
      if (path === '/api/admin/grid' && req.method === 'GET') return json({ config: { ...DEFAULT_GRID, ...(await repo.setting<Partial<GridConfig>>('grid', {})) }, status: await repo.setting<GridStatus | null>('grid_status', null) })
      if (path === '/api/admin/grid' && req.method === 'PUT') {
        if (self.role !== 'super') return err(403, 'super-only')
        const b = gridBody(await body(req))
        const known = (await repo.roomNames()).map((r) => r.id)
        if (Object.values(b.aliases).some((v) => v && v.split(',').some((id) => !known.includes(id)))) return err(400, 'bad-request', { message: 'One of those rooms does not exist.' })
        await repo.putSetting('grid', b, self.id)
        await repo.audit(self.id, 'grid.edit', 'Second spreadsheet connection')
        return json({ ok: true })
      }
      if (path === '/api/admin/grid/sync' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:grid`)) return err(429, 'slow-down')
        const status = await syncGrid(repo, deps.fetcher ?? fetch, now(), todayIso(now()), true)
        const report = await refreshConflicts(repo, now(), todayIso(now()), true)
        return json({ status, report })
      }
      // room collisions and differences between the site, the first sheet and the second spreadsheet (every staff member sees these)
      if (path === '/api/admin/conflicts' && req.method === 'GET') return json({ report: await repo.setting<ConflictReport | null>('conflicts', null) })
      if (path === '/api/admin/conflicts/check' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:conflicts`)) return err(429, 'slow-down')
        return json({ report: await refreshConflicts(repo, now(), todayIso(now()), true) })
      }
      // moving a stay to another room: kept on the site and laid over the sheets (they are never written to)
      if (path === '/api/admin/moves' && req.method === 'GET') return json({ moves: await repo.setting<StayMove[]>('stay_moves', []), edits: await repo.setting<BoardEdit[]>('board_edits', []), log: await repo.setting<MoveLogEntry[]>('stay_moves_log', []) })
      if (path === '/api/admin/board-edits/undo' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:moves`)) return err(429, 'slow-down')
        const o = (await body(req)) as { id?: unknown }
        if (typeof o.id !== 'string' || o.id.length > 60) return err(400, 'bad-request', { message: 'Choose a change.' })
        const r = await undoBoardEdit(repo, now(), todayIso(now()), o.id, self.displayName, self.id)
        if (!r.ok) return reply(r)
        return json({ ok: true, moves: await repo.setting<StayMove[]>('stay_moves', []), edits: await repo.setting<BoardEdit[]>('board_edits', []), log: await repo.setting<MoveLogEntry[]>('stay_moves_log', []), report: r.report ?? null })
      }
      if (path === '/api/admin/moves' && req.method === 'POST') {
        if (!deps.allow(`${self.id}:moves`)) return err(429, 'slow-down')
        const b = moveBody(await body(req))
        return moveStayNow(b.id, b.toRoom, self.displayName, self.id)
      }
      // booked rooms written into the staff spreadsheet (switch, status, "Write now")
      if (path === '/api/admin/sheet-write' && req.method === 'GET') return json({ on: (await repo.setting<SheetWriteSettings>('sheet_write', { on: false })).on === true, status: await repo.setting<SheetWriteStatus | null>('sheet_write_status', null) })
      if (path === '/api/admin/sheet-write' && req.method === 'PUT') {
        const b = sheetWriteBody(await body(req))
        await repo.putSetting('sheet_write', b, self.id)
        await repo.audit(self.id, b.on ? 'sheetwrite.on' : 'sheetwrite.off', 'Bookings written to the spreadsheet')
        return json({ ok: true, on: b.on })
      }
      if (path === '/api/admin/sheet-write/run' && req.method === 'POST') {
        const last = await repo.setting<SheetWriteStatus | null>('sheet_write_status', null)
        if (last && now() - last.at < 15_000) return err(429, 'slow-down', { message: 'The sheet was just updated. Wait a moment.' })
        const status = await syncSheetWrites(repo, deps.fetcher ?? fetch, now(), todayIso(now()), true)
        await repo.audit(self.id, 'sheetwrite.run', status?.ok ? 'ok' : 'failed', { written: status?.written ?? 0 })
        return json({ on: (await repo.setting<SheetWriteSettings>('sheet_write', { on: false })).on === true, status })
      }
      if (path === '/api/admin/maintenance' && req.method === 'GET') return json(await repo.setting('maintenance', { on: false, message: '' }))
      if (path === '/api/admin/maintenance' && req.method === 'PUT') {
        const b = maintenanceBody(await body(req))
        await repo.putSetting('maintenance', b, self.id)
        await repo.audit(self.id, b.on ? 'maintenance.on' : 'maintenance.off', 'Guest site')
        return json({ ok: true })
      }
      if (path === '/api/admin/reports' && req.method === 'GET') {
        const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 30))
        const t = now(), DAY = 86_400_000
        const labels = Array.from({ length: days }, (_, i) => new Date(t - (days - 1 - i) * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }))
        const since = Date.parse(labels[0] + 'T00:00:00+08:00')
        const visits = await repo.visitsSince(labels[0])
        const all = (await repo.listInquiries({ limit: 500 })).filter((q) => q.createdAt >= since)
        const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        const perDay = labels.map((d) => { const qs = all.filter((q) => dayOf(q.createdAt) === d), bk = qs.filter((q) => q.status === 'Booked'); return { day: d, visits: visits.find((v) => v.day === d)?.hits ?? 0, inquiries: qs.length, booked: bk.length, bookedValue: bk.reduce((n, q) => n + q.total, 0) } })
        const names = new Map((await repo.rooms()).map((r) => [r.id, r.name]))
        const nightsOf = (q: { checkIn: string; checkOut: string }) => Math.round((Date.parse(q.checkOut) - Date.parse(q.checkIn)) / DAY)
        const byRoom: Record<string, { inquiries: number; booked: number }> = {}
        for (const q of all) for (const r of q.rooms) { const x = (byRoom[r.roomId] ??= { inquiries: 0, booked: 0 }); x.inquiries++; if (q.status === 'Booked') x.booked++ }
        const byStatus: Record<string, number> = {}; for (const q of all) byStatus[q.status] = (byStatus[q.status] ?? 0) + 1
        const byMonth: Record<string, number> = {}; for (const q of all) { const m = q.checkIn.slice(0, 7); byMonth[m] = (byMonth[m] ?? 0) + 1 }
        const totalVisits = perDay.reduce((n, d) => n + d.visits, 0)
        const booked = all.filter((q) => q.status === 'Booked')
        return json({
          days, perDay,
          totals: {
            visits: totalVisits, inquiries: all.length, conversion: totalVisits ? all.length / totalVisits : 0, booked: booked.length,
            bookedValue: booked.reduce((n, q) => n + q.total, 0), avgQuote: all.length ? Math.round(all.reduce((n, q) => n + q.total, 0) / all.length) : 0,
            avgNights: all.length ? +(all.reduce((n, q) => n + nightsOf(q), 0) / all.length).toFixed(1) : 0,
            waiting: all.filter((q) => q.status === 'New' && t - q.createdAt > 2 * 3_600_000).length,
          },
          byStatus, byRoom: Object.entries(byRoom).map(([id, v]) => ({ id, name: names.get(id) ?? id, ...v })).sort((a, b) => b.inquiries - a.inquiries),
          byMonth: Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([month, inquiries]) => ({ month, inquiries })),
          note: all.length >= 500 ? 'Showing the latest 500 inquiries.' : null,
        })
      }
      // what guests did on the site: searched dates, rooms looked at and chosen, how far they went (anonymous). Admin searches are labelled and kept apart.
      if (path === '/api/admin/activity' && req.method === 'GET') {
        if (self.role !== 'super') return err(403, 'super-only')   // guest behaviour is for the owners
        try {
          const q = new URL(req.url).searchParams, today = q.get('days') === '0'   // 0 means today, from midnight Philippine time
          const days = today ? 0 : Math.min(ACTIVITY_DAYS, Math.max(1, Number(q.get('days')) || 30))
          const staffMode = q.get('staff') === 'only' ? 'only' : q.get('staff') === 'all' ? 'all' : 'exclude'
          const rows = await repo.activitySince(today ? Date.parse(`${todayIso(now())}T00:00:00+08:00`) : now() - days * 86_400_000, 20_000)
          const report = activityReport(rows, { staff: staffMode, onlyNotSent: q.get('notsent') === '1', journeys: 100 })
          const names = Object.fromEntries((await repo.rooms()).map((r) => [r.id, r.name]))
          return json({ days, report, rooms: names, capped: rows.length >= 20_000 })
        } catch (e) {
          // say what went wrong (a database answer or a code error), never keys or addresses
          const x = e as { status?: number; pgCode?: string; message?: string; name?: string }
          return err(503, 'activity-unavailable', { status: x.status ?? null, code: x.pgCode ?? null, message: `${x.name ?? 'Error'}: ${String(x.message ?? '').replace(/https?:\/\/\S+/g, '[address]').slice(0, 220)}${x.status ? ` (database status ${x.status}${x.pgCode ? `, ${x.pgCode}` : ''})` : ''}` })
        }
      }
      // every inquiry's dates, to see which dates guests ask for and how early (no names or messages leave here)
      if (path === '/api/admin/demand' && req.method === 'GET') {
        const MAX = 3000, rows: { refCode: string; createdAt: number; checkIn: string; checkOut: string; adults: number; kids: number; status: string }[] = []
        let before: number | undefined
        while (rows.length < MAX) {
          const page = await repo.listInquiries({ limit: 500, before }); if (!page.length) break
          for (const q of page) rows.push({ refCode: q.refCode, createdAt: q.createdAt, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults, kids: q.kids.length, status: q.status })
          if (page.length < 500) break
          before = page[page.length - 1].createdAt
        }
        return json({ inquiries: rows, note: rows.length >= MAX ? `Showing the latest ${MAX} inquiries.` : null })
      }
      if (path === '/api/admin/security' && req.method === 'GET') {   // the owners' Security page
        const days = Math.min(SECURITY_DAYS, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 7)), t = now()
        return json({ days, report: securityReport(await repo.securitySince(t - days * 86_400_000).catch(() => []), t, days) })
      }
      if (path === '/api/admin/log' && req.method === 'GET') return json({ log: await repo.listAudit(Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100))) })

      // ---------- prices: a draft, then publish as a new version ----------
      if (path === '/api/admin/prices' && req.method === 'GET') {
        const live = await repo.livePrices()
        return json({ published: live.settings, draft: (await repo.priceDraft()) ?? live.settings, versions: await repo.priceVersions() })
      }
      if (path === '/api/admin/prices/draft' && req.method === 'PUT') {
        const { settings } = settingsBody(await body(req), (await repo.rooms()).map((r) => r.id))
        await repo.saveDraft(settings, self.id)
        return json({ ok: true })
      }
      if (path === '/api/admin/prices/publish' && req.method === 'POST') {
        const { settings, note } = settingsBody(await body(req), (await repo.rooms()).map((r) => r.id))
        const version = await repo.publishPrices(settings, note || 'Prices updated', self.id)
        await repo.audit(self.id, 'prices.publish', `Version ${version}`, { note })
        return json({ version })
      }
      if (path === '/api/admin/prices/restore' && req.method === 'POST') {
        const o = (await body(req)) as { version?: unknown; note?: unknown }
        const v = Number(o?.version); if (!Number.isInteger(v) || v < 1) return err(400, 'bad-request', { message: 'Pick a version to restore.' })
        const old = await repo.priceVersion(v); if (!old) return json404()
        const version = await repo.publishPrices(old, `Restored version ${v}`, self.id)
        await repo.audit(self.id, 'prices.restore', `Version ${v}`, { newVersion: version })
        return json({ version })
      }

      if (target && req.method === 'DELETE') return err(405, 'method', { message: 'Accounts are turned off, not deleted, so past actions keep their name.' })
    }

    return err(404, 'not-found')
  }
}
