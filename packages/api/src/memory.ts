import type { SecurityEvent } from '@atelevi/domain/security'
import type { ActivityRow } from '@atelevi/domain/activity'
import { toDay } from '@atelevi/domain/dates'
import { DEFAULT_HOTEL, blankSettings, defaultHotel, type Hotel } from '@atelevi/domain/hotels'
import type { InquiryStatus, QuoteOk, RoomSelection, Settings } from '@atelevi/domain/types'
import { GLOBAL_KEYS, ProfileTaken, RefCodeTaken, RoomAlreadyBooked, type Challenge, type ClosedNight, type InquiryEvent, type InquiryQuery, type InquiryView, type NewInquiry, type NewProfile, type Profile, type ProfilePatch, type PublicRoom, type Repository, type StaffSession, type StoredInquiry } from './repository'

export class MemoryRepository implements Repository {
  inquiries: StoredInquiry[] = []
  blocks: ClosedNight[] = []
  auditLog: { actorId: string | null; action: string; target: string; detail?: unknown }[] = []
  settings: Record<string, unknown> = {}
  visits: Record<string, number> = {}
  activity: ActivityRow[] = []
  profiles: Profile[] = []
  challenges: Challenge[] = []
  sessions: (StaffSession & { ip: string; userAgent: string })[] = []
  events: (InquiryEvent & { inquiryId: string })[] = []
  // ---- hotels: the first hotel is this object itself; every other hotel is a child that has its own rooms, prices, settings and inquiries and shares staff, sessions and the log
  hotelId = DEFAULT_HOTEL
  hotelList: Hotel[] = [defaultHotel()]
  private root: MemoryRepository = this
  private children = new Map<string, MemoryRepository>()
  forHotel(id: string): Repository {
    const root = this.root
    if (id === root.hotelId) return root
    let c = root.children.get(id)
    if (!c) {
      c = Object.create(root) as MemoryRepository
      Object.assign(c, { hotelId: id, inquiries: [], blocks: [], activity: [], settings: {}, roomList: [], versions: [], draft: null, prices: { version: 1, settings: blankSettings(1) } })
      c.versions.push({ version: 1, at: 0, by: null, note: 'Start', settings: blankSettings(1) })
      root.children.set(id, c)
    }
    return c
  }
  async hotels() { return this.root.hotelList.map((h) => ({ ...h })) }
  async saveHotel(h: Hotel, _actorId: string | null) {
    const list = this.root.hotelList, i = list.findIndex((x) => x.id === h.id)
    if (i >= 0) list[i] = { ...h }; else { list.push({ ...h }); this.forHotel(h.id) }
  }
  constructor(public prices: { version: number; settings: Settings }, public roomList: PublicRoom[]) { this.versions.push({ version: prices.version, at: 0, by: null, note: 'Start', settings: prices.settings }) }

  async livePrices() { return this.prices }
  async rooms() { return this.roomList }
  async roomNames() { return this.roomList.map((r) => ({ id: r.id, name: r.name })) }
  async replaceSheetBlocks(blocks: { roomId: string; checkIn: string; checkOut: string }[]) {
    this.blocks = [...this.blocks.filter((b) => (b as { source?: string }).source !== 'sheet'), ...blocks.map((b) => ({ ...b, source: 'sheet' }))]
    return blocks.length
  }
  async dbUsage() { return { bytes: 12 * 1024 * 1024, tables: [{ name: 'inquiries', bytes: 8 * 1024 * 1024, rows: 1200 }, { name: 'audit_log', bytes: 3 * 1024 * 1024, rows: 9000 }] } }
  async splitReady() { return true }
  async interest(from: string, to: string, sinceMs: number) {
    const out: Record<string, number> = {}
    for (const i of this.inquiries) {
      if (!['New', 'Replied', 'Quoted', 'Positive inquiry'].includes(i.status) || i.createdAt < sinceMs || !(i.checkIn < to && from < i.checkOut)) continue
      for (const id of new Set(i.rooms.map((r) => r.roomId))) out[id] = (out[id] ?? 0) + 1
    }
    return out
  }
  async roomInUse(id: string, today: string) {
    return this.inquiries.filter((i) => ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked'].includes(i.status) && i.checkOut >= today && i.rooms.some((r) => r.roomId === id)).length
  }
  async moveOpenInquiries(from: string, to: string, today: string) {
    const hit = this.inquiries.filter((i) => ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked'].includes(i.status) && i.checkOut >= today && i.rooms.some((r) => r.roomId === from))
    for (const i of hit) for (const r of i.rooms) if (r.roomId === from) r.roomId = to
    return hit.length
  }
  async deleteRoom(id: string) { this.roomList = this.roomList.filter((r) => r.id !== id); return true }
  async addRoom(r: { id: string; name: string; capacity: number; maxExtra: number }) { this.roomList.push({ id: r.id, name: r.name, floorNote: null, description: null, capacity: r.capacity, maxExtra: r.maxExtra }) }
  async closedNights(from: string, to: string) { return this.blocks.filter((b) => b.checkIn < to && from < b.checkOut) }
  /** Settings every hotel shares (the same ones SupabaseRepository keeps global). */
  private bag(key: string) { return GLOBAL_KEYS.has(key) ? this.root.settings : this.settings }
  async settingsOf(keys: string[]) { return Object.fromEntries(keys.filter((k) => k in this.bag(k)).map((k) => [k, this.bag(k)[k]])) }
  async setting<T>(key: string, fallback: T) { const b = this.bag(key); return (key in b ? b[key] : fallback) as T }
  async inquiryByKey(k: string) { return this.inquiries.find((i) => i.idempotencyKey === k) ?? null }
  async createInquiry(input: NewInquiry) {
    if (this.inquiries.some((i) => i.refCode === input.refCode)) throw new RefCodeTaken()
    const row: StoredInquiry = { ...input, id: crypto.randomUUID(), status: 'New', createdAt: Date.now() }
    this.inquiries.push(row)
    return row
  }
  async setStatus(id: string, status: InquiryStatus, actorId: string, note?: string) {
    const row = this.inquiries.find((i) => i.id === id)
    if (!row) return null
    if (status === 'Booked') {
      const span = (r: { from?: string; to?: string }) => ({ checkIn: r.from ?? row.checkIn, checkOut: r.to ?? row.checkOut })
      const clash = row.rooms.some((r) => { const x = span(r); return this.blocks.some((b) => b.roomId === r.roomId && toDay(b.checkIn) < toDay(x.checkOut) && toDay(x.checkIn) < toDay(b.checkOut)) })
      if (clash) throw new RoomAlreadyBooked()
      for (const r of row.rooms) this.blocks.push({ roomId: r.roomId, ...span(r) })
    } else if (row.status === 'Booked') {
      const mine = row.rooms.map((r) => ({ roomId: r.roomId, checkIn: r.from ?? row.checkIn, checkOut: r.to ?? row.checkOut }))
      this.blocks = this.blocks.filter((b) => !mine.some((m) => m.roomId === b.roomId && m.checkIn === b.checkIn && m.checkOut === b.checkOut))
    }
    this.events.push({ inquiryId: id, from: row.status, to: status, note: note ?? null, at: Date.now(), by: this.profiles.find((p) => p.id === actorId)?.displayName ?? null })
    row.status = status
    this.auditLog.push({ actorId, action: 'inquiry.status', target: id, detail: { status, note } })
    return row
  }
  async audit(actorId: string | null, action: string, target: string, detail?: unknown) { this.auditLog.push({ actorId, action, target, detail }) }
  async count(day: string, path: string) { const k = day + path; this.visits[k] = (this.visits[k] ?? 0) + 1 }

  // ---- staff
  async profileById(id: string) { return this.profiles.find((p) => p.id === id) ?? null }
  async profileByUsername(u: string) { return this.profiles.find((p) => p.username === u) ?? null }
  async profileByEmail(e: string) { return this.profiles.find((p) => p.email === e.toLowerCase()) ?? null }
  async listProfiles() { return [...this.profiles] }
  private clash(email: string | undefined, username: string | undefined, self?: string) {
    if (username && this.profiles.some((p) => p.username === username && p.id !== self)) throw new ProfileTaken('username')
    if (email && this.profiles.some((p) => p.email === email.toLowerCase() && p.id !== self)) throw new ProfileTaken('email')
  }
  async createProfile(n: NewProfile) {
    this.clash(n.email, n.username)
    const p: Profile = { id: crypto.randomUUID(), username: n.username, displayName: n.displayName, email: n.email.toLowerCase(), role: n.role, job: n.role === 'super' ? null : n.job ?? null, provider: n.provider ?? (n.role === 'super' ? 'google' : 'password'), active: true, mustChangePassword: n.mustChangePassword, authUserId: n.authUserId, failedAttempts: 0, lockedUntil: null, lastSignIn: null, createdAt: Date.now() }
    this.profiles.push(p); return p
  }
  async updateProfile(id: string, patch: ProfilePatch) {
    const p = this.profiles.find((x) => x.id === id); if (!p) return null
    this.clash(patch.email, patch.username, id)
    Object.assign(p, patch, patch.email ? { email: patch.email.toLowerCase() } : {}); return p
  }
  async createChallenge(c: Challenge) { this.challenges.push({ ...c }) }
  async challengeById(id: string) { return this.challenges.find((c) => c.id === id) ?? null }
  async saveChallenge(id: string, patch: Partial<Challenge>) { const c = this.challenges.find((x) => x.id === id); if (c) Object.assign(c, patch) }
  async deleteChallenge(id: string) { const i = this.challenges.findIndex((c) => c.id === id); if (i >= 0) this.challenges.splice(i, 1) }
  async createSession(s: StaffSession, ip: string, userAgent: string) { this.sessions.push({ ...s, ip, userAgent }) }
  async sessionByHash(h: string) { return this.sessions.find((s) => s.tokenHash === h) ?? null }
  async touchSession(h: string, lastSeen: number) { const s = this.sessions.find((x) => x.tokenHash === h); if (s) s.lastSeen = lastSeen }
  async deleteSession(h: string) { const i = this.sessions.findIndex((s) => s.tokenHash === h); if (i >= 0) this.sessions.splice(i, 1) }
  async deleteSessionsFor(profileId: string, except?: string) { for (let i = this.sessions.length - 1; i >= 0; i--) if (this.sessions[i].profileId === profileId && this.sessions[i].tokenHash !== except) this.sessions.splice(i, 1) }

  // ---- content
  images: Record<string, { mime: string; data: string }> = {}
  draft: Settings | null = null
  versions: { version: number; at: number; by: string | null; note: string | null; settings: Settings }[] = []
  async putSetting(key: string, value: unknown, _actorId: string | null) { this.bag(key)[key] = value }
  async putImage(img: { id: string; mime: string; data: string }) { this.images[img.id] = { mime: img.mime, data: img.data } }
  async getImage(id: string) { return this.images[id] ?? null }
  async priceDraft() { return this.draft }
  async saveDraft(settings: Settings, _actorId?: string) { this.draft = settings }
  async publishPrices(settings: Settings, note: string, actorId: string) {
    const version = Math.max(this.prices.version, ...this.versions.map((v) => v.version)) + 1
    const live = { ...settings, version }
    this.versions.push({ version, at: Date.now(), by: this.profiles.find((p) => p.id === actorId)?.displayName ?? null, note, settings: live })
    this.prices = { version, settings: live }; this.draft = null
    return version
  }
  async priceVersions() { return this.versions.map(({ settings: _s, ...v }) => v).reverse() }
  async priceVersion(version: number) { return this.versions.find((v) => v.version === version)?.settings ?? (version === this.prices.version ? this.prices.settings : null) }
  async updateSelection(id: string, input: { checkIn: string; checkOut: string; rooms: RoomSelection[]; adults: number; kids: number[]; quote: QuoteOk; priceVersion: number }, actorId: string, note: string) {
    const i = this.inquiries.find((x) => x.id === id); if (!i) return null
    if (i.status === 'Booked') return 'booked' as const
    Object.assign(i, { checkIn: input.checkIn, checkOut: input.checkOut, rooms: input.rooms, adults: input.adults, kids: input.kids, quote: input.quote, priceVersion: input.priceVersion })
    this.events.push({ inquiryId: id, from: i.status, to: i.status, note, at: Date.now(), by: this.profiles.find((p) => p.id === actorId)?.displayName ?? null })
    this.auditLog.push({ actorId, action: 'inquiry.selection', target: id, detail: { note } } as never)
    return 'ok' as const
  }
  async addActivity(rows: ActivityRow[]) { this.activity.push(...rows.map((r) => ({ ...r }))) }
  async activitySince(fromMs: number, limit: number) { return this.activity.filter((r) => r.at >= fromMs).sort((a, b) => b.at - a.at).slice(0, limit) }
  async pruneActivity(beforeMs: number) { this.activity = this.activity.filter((r) => r.at >= beforeMs) }
  security: SecurityEvent[] = []
  async addSecurity(rows: SecurityEvent[]) { this.security.push(...rows) }
  async securitySince(fromMs: number) { return this.security.filter((e) => e.at >= fromMs) }
  async pruneSecurity(beforeMs: number) { this.security = this.security.filter((e) => e.at >= beforeMs) }
  async visitsSince(fromDay: string) { const by: Record<string, number> = {}; for (const [k, n] of Object.entries(this.visits)) { const d = k.slice(0, 10); if (d >= fromDay) by[d] = (by[d] ?? 0) + n } return Object.entries(by).map(([day, hits]) => ({ day, hits })) }
  async listAudit(limit: number) { return this.auditLog.slice(-limit).reverse().map((a, i) => ({ id: i, at: Date.now(), by: this.profiles.find((p) => p.id === a.actorId)?.displayName ?? null, action: a.action, target: a.target, detail: a.detail ?? null })) }

  private view(i: StoredInquiry): InquiryView {
    return { id: i.id, refCode: i.refCode, status: i.status, checkIn: i.checkIn, checkOut: i.checkOut, adults: i.adults, kids: i.kids, rooms: i.rooms.map((r) => ({ roomId: r.roomId, ...(r.slot != null ? { from: r.from, to: r.to } : {}), adults: r.adults })), selection: i.rooms, total: i.quote.total, request: i.request ?? null, createdAt: i.createdAt, promoCode: i.promoCode ?? null, quote: i.quote, messengerName: i.messengerName ?? null, contact: i.contact ?? null, bookedBy: i.bookedBy ?? null, hotelId: this.hotelId }
  }
  async setMessengerName(id: string, name: string | null, actorId: string) {
    const i = this.inquiries.find((x) => x.id === id); if (!i) return false
    i.messengerName = name
    this.auditLog.push({ actorId, action: 'inquiry.messenger-name', target: id, detail: { name } } as never)
    return true
  }
  async setBookedBy(id: string, profileId: string | null, actorId: string) {
    const i = this.inquiries.find((x) => x.id === id); if (!i) return false
    i.bookedBy = profileId
    this.auditLog.push({ actorId, action: 'inquiry.booked-by', target: id, detail: { profileId } } as never)
    return true
  }
  async listInquiries(q: InquiryQuery): Promise<InquiryView[]> {
    if (q.allHotels) {
      const root = this.root, repos: MemoryRepository[] = [root, ...root.children.values()]
      const all = (await Promise.all(repos.map((r) => r.listInquiries({ ...q, allHotels: false })))).flat()
      return all.sort((a, b) => b.createdAt - a.createdAt).slice(0, q.limit)
    }
    const s = q.search?.trim().toUpperCase()
    return this.inquiries
      .filter((i) => (!q.status || i.status === q.status) && (!s || i.refCode.includes(s) || (i.messengerName ?? '').toUpperCase().includes(s)) && (!q.before || i.createdAt < q.before))
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, q.limit).map((i) => this.view(i))
  }
  async inquiryView(id: string) {
    const i = this.inquiries.find((x) => x.id === id); if (!i) return null
    return { inquiry: this.view(i), events: this.events.filter((e) => e.inquiryId === id).map(({ inquiryId: _x, ...e }) => e) }
  }
}
