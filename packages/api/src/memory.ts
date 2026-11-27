import { toDay } from '@atelevi/domain/dates'
import type { InquiryStatus, Settings } from '@atelevi/domain/types'
import { RefCodeTaken, RoomAlreadyBooked, type ClosedNight, type NewInquiry, type PublicRoom, type Repository, type StoredInquiry } from './repository'

export class MemoryRepository implements Repository {
  inquiries: StoredInquiry[] = []
  blocks: ClosedNight[] = []
  auditLog: { actorId: string | null; action: string; target: string; detail?: unknown }[] = []
  settings: Record<string, unknown> = {}
  visits: Record<string, number> = {}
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
    row.status = status
    this.auditLog.push({ actorId, action: 'inquiry.status', target: id, detail: { status, note } })
    return row
  }
  async audit(actorId: string | null, action: string, target: string, detail?: unknown) { this.auditLog.push({ actorId, action, target, detail }) }
  async count(day: string, path: string) { const k = day + path; this.visits[k] = (this.visits[k] ?? 0) + 1 }
}
