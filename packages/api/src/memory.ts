import { toDay } from '@atelevi/domain/dates'
import type { InquiryStatus, Settings } from '@atelevi/domain/types'
import { ProfileTaken, RefCodeTaken, RoomAlreadyBooked, type Challenge, type ClosedNight, type InquiryEvent, type InquiryQuery, type InquiryView, type NewInquiry, type NewProfile, type Profile, type ProfilePatch, type PublicRoom, type Repository, type StaffSession, type StoredInquiry } from './repository'

export class MemoryRepository implements Repository {
  inquiries: StoredInquiry[] = []
  blocks: ClosedNight[] = []
  auditLog: { actorId: string | null; action: string; target: string; detail?: unknown }[] = []
  settings: Record<string, unknown> = {}
  visits: Record<string, number> = {}
  profiles: Profile[] = []
  challenges: Challenge[] = []
  sessions: (StaffSession & { ip: string; userAgent: string })[] = []
  events: (InquiryEvent & { inquiryId: string })[] = []
  constructor(public prices: { version: number; settings: Settings }, public roomList: PublicRoom[]) {}

  async livePrices() { return this.prices }
  async rooms() { return this.roomList }
  async closedNights(from: string, to: string) { return this.blocks.filter((b) => b.checkIn < to && from < b.checkOut) }
  async setting<T>(key: string, fallback: T) { return (key in this.settings ? this.settings[key] : fallback) as T }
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
      const clash = row.rooms.some((r) => this.blocks.some((b) => b.roomId === r.roomId && toDay(b.checkIn) < toDay(row.checkOut) && toDay(row.checkIn) < toDay(b.checkOut)))
      if (clash) throw new RoomAlreadyBooked()
      for (const r of row.rooms) this.blocks.push({ roomId: r.roomId, checkIn: row.checkIn, checkOut: row.checkOut })
    } else if (row.status === 'Booked') {
      this.blocks = this.blocks.filter((b) => !(row.rooms.some((r) => r.roomId === b.roomId) && b.checkIn === row.checkIn && b.checkOut === row.checkOut))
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
    const p: Profile = { id: crypto.randomUUID(), username: n.username, displayName: n.displayName, email: n.email.toLowerCase(), role: n.role, provider: n.role === 'super' ? 'google' : 'password', active: true, mustChangePassword: n.mustChangePassword, authUserId: n.authUserId, failedAttempts: 0, lockedUntil: null, lastSignIn: null, createdAt: Date.now() }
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
  async deleteChallenge(id: string) { this.challenges = this.challenges.filter((c) => c.id !== id) }
  async createSession(s: StaffSession, ip: string, userAgent: string) { this.sessions.push({ ...s, ip, userAgent }) }
  async sessionByHash(h: string) { return this.sessions.find((s) => s.tokenHash === h) ?? null }
  async touchSession(h: string, lastSeen: number) { const s = this.sessions.find((x) => x.tokenHash === h); if (s) s.lastSeen = lastSeen }
  async deleteSession(h: string) { this.sessions = this.sessions.filter((s) => s.tokenHash !== h) }
  async deleteSessionsFor(profileId: string, except?: string) { this.sessions = this.sessions.filter((s) => s.profileId !== profileId || s.tokenHash === except) }

  private view(i: StoredInquiry): InquiryView {
    return { id: i.id, refCode: i.refCode, status: i.status, checkIn: i.checkIn, checkOut: i.checkOut, adults: i.adults, kids: i.kids, rooms: i.rooms.map((r) => ({ roomId: r.roomId, adults: r.adults })), total: i.quote.total, request: i.request ?? null, createdAt: i.createdAt, promoCode: i.promoCode ?? null, quote: i.quote }
  }
  async listInquiries(q: InquiryQuery) {
    const s = q.search?.trim().toUpperCase()
    return this.inquiries
      .filter((i) => (!q.status || i.status === q.status) && (!s || i.refCode.includes(s)) && (!q.before || i.createdAt < q.before))
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, q.limit).map((i) => this.view(i))
  }
  async inquiryView(id: string) {
    const i = this.inquiries.find((x) => x.id === id); if (!i) return null
    return { inquiry: this.view(i), events: this.events.filter((e) => e.inquiryId === id).map(({ inquiryId: _x, ...e }) => e) }
  }
}
