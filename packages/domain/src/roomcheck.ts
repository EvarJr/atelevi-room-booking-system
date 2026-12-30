// Room check: the front desk looks at each room and says what is really there (the manual record), and the system says what its records hold.
// When the two agree, that is the final record, proofed by a person. When they do not, staff must correct the manual record or the system record.

export const ROOM_STATUSES = ['occupied', 'vacant', 'closed'] as const
export type RoomStatus = (typeof ROOM_STATUSES)[number]
export const isRoomStatus = (v: unknown): v is RoomStatus => typeof v === 'string' && (ROOM_STATUSES as readonly string[]).includes(v)
export const STATUS_NAME: Record<RoomStatus, string> = { occupied: 'Occupied', vacant: 'Vacant', closed: 'Closed' }

/** What one room holds on one night. Guest, pax and dates only mean something when it is occupied. */
export interface RoomMark { status: RoomStatus; guest: string; pax: number | null; checkIn: string; checkOut: string }
export const EMPTY_MARK: RoomMark = { status: 'vacant', guest: '', pax: null, checkIn: '', checkOut: '' }

/** The manual record for a room on a day: what the front desk wrote, who and when. */
export interface ManualCheck { mark: RoomMark; by: string; at: number; note: string }
/** The final record: the agreed, proofed record. Frozen when the manual and the system agreed. */
export interface FinalCheck { mark: RoomMark; by: string; at: number; how: 'agreed' | 'fixed' }
export interface RoomCheckRecord { manual: ManualCheck; final: FinalCheck | null }

/** Lower case, letters and digits only, words in order: "Juan  Dela-Cruz" and "juan dela cruz" are the same name. */
export const nameWords = (s: string): string[] => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)

/** Same guest when every word of the shorter name is in the longer one ("JUAN" and "Juan Dela Cruz" agree; "Juan" and "Maria" do not). Two blank names agree. */
export function sameGuest(a: string, b: string): boolean {
  const x = nameWords(a), y = nameWords(b)
  if (!x.length || !y.length) return x.length === y.length
  const [s, l] = x.length <= y.length ? [x, y] : [y, x]
  return s.every((w) => l.includes(w))
}

/** The number at the start of the system's pax text: "4 PAX, 1 kid (age 7)" is 4. */
export const paxOf = (text: string): number | null => { const m = /^\s*(\d{1,3})\b/.exec(text); return m ? Number(m[1]) : null }

export type Field = 'status' | 'guest' | 'pax' | 'checkIn' | 'checkOut'
export const FIELD_NAME: Record<Field, string> = { status: 'Status', guest: 'Guest', pax: 'Number of guests', checkIn: 'Check-in', checkOut: 'Check-out' }

/** What differs between the system's record and the manual one. A detail the system does not know (blank) is not a difference; a vacant or closed room has no details. */
export function differences(system: RoomMark, manual: RoomMark): Field[] {
  if (system.status !== manual.status) return ['status']
  if (manual.status !== 'occupied') return []
  const out: Field[] = []
  if (system.guest.trim() && !sameGuest(system.guest, manual.guest)) out.push('guest')
  if (system.pax !== null && manual.pax !== null && system.pax !== manual.pax) out.push('pax')
  if (system.checkIn && manual.checkIn && system.checkIn !== manual.checkIn) out.push('checkIn')
  if (system.checkOut && manual.checkOut && system.checkOut !== manual.checkOut) out.push('checkOut')
  return out
}

/** unchecked: nobody has written the manual record. agreed: the two match. mismatch: they differ, staff must fix one. changed: it was proofed, then the system record changed. */
export type CheckState = 'unchecked' | 'agreed' | 'mismatch' | 'changed'
export function checkState(system: RoomMark, rec: RoomCheckRecord | null): CheckState {
  if (!rec) return 'unchecked'
  if (differences(system, rec.manual.mark).length) return rec.final ? 'changed' : 'mismatch'
  return 'agreed'
}
export const needsAttention = (s: CheckState): boolean => s === 'mismatch' || s === 'changed'

/** The mark to keep as final when the two agree: the manual one, with details the system knows filled in where the front desk left them blank. */
export function agreedMark(system: RoomMark, manual: RoomMark): RoomMark {
  if (manual.status !== 'occupied') return { ...EMPTY_MARK, status: manual.status }
  return { status: 'occupied', guest: manual.guest.trim() || system.guest, pax: manual.pax ?? system.pax, checkIn: manual.checkIn || system.checkIn, checkOut: manual.checkOut || system.checkOut }
}

/** One short line for a mark: "Occupied · JUAN · 2 guests · out Jan 3". */
export function markText(m: RoomMark): string {
  if (m.status !== 'occupied') return STATUS_NAME[m.status]
  return [STATUS_NAME.occupied, m.guest.trim(), m.pax !== null ? `${m.pax} guest${m.pax === 1 ? '' : 's'}` : '', m.checkOut ? `out ${m.checkOut}` : ''].filter(Boolean).join(' · ')
}

/** A manual mark from what was typed: tidy, and details removed unless the room is occupied. Throws nothing; returns null when it is not a usable mark. */
export function cleanMark(v: unknown): RoomMark | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (!isRoomStatus(o.status)) return null
  if (o.status !== 'occupied') return { ...EMPTY_MARK, status: o.status }
  const day = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '')
  const pax = typeof o.pax === 'number' && Number.isInteger(o.pax) && o.pax >= 1 && o.pax <= 99 ? o.pax : null
  return { status: 'occupied', guest: typeof o.guest === 'string' ? o.guest.replace(/\s+/g, ' ').trim().slice(0, 80) : '', pax, checkIn: day(o.checkIn), checkOut: day(o.checkOut) }
}
