// The two pieces of text staff paste into Messenger: the quotation, and the Room booking form.
// Plain text only, so it looks the same in any chat.
import { fmtLong, fmtWeekday } from '@atelevi/domain/dates'
import type { Contact, QuoteOk, RoomSelection } from '@atelevi/domain/types'

const peso = (n: number) => '₱' + Math.round(n).toLocaleString('en-US')
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Group the engine's night-by-night lines into one readable line per room. */
export function groupRoom(q: QuoteOk, roomId: string) {
  const mine = q.lines.filter((l) => l.roomId === roomId)
  const nightly = mine.filter((l) => l.kind === 'room')
  const segs: { amount: number; n: number; season?: string }[] = []
  for (const l of nightly) {
    const last = segs[segs.length - 1]
    if (last && last.amount === l.amount && last.season === l.seasonName) last.n++
    else segs.push({ amount: l.amount, n: 1, season: l.seasonName })
  }
  return { roomTotal: nightly.reduce((a, l) => a + l.amount, 0), kidTotal: mine.filter((l) => l.kind === 'kid').reduce((a, l) => a + l.amount, 0), segs, extra: nightly[0]?.extra ?? 0, adults: nightly[0]?.adults ?? 0 }
}

export interface QuoteSource {
  ref: string; checkIn: string; checkOut: string; adults: number; kids: number[]; selection: RoomSelection[]; quote: QuoteOk
  contact?: Contact | null; request?: string | null
}

const pax = (i: QuoteSource) => `${plural(i.adults, 'adult')}${i.kids.length ? `, ${plural(i.kids.length, 'kid')} (age ${i.kids.join(', ')})` : ''}`

/** The hotel's own Room booking form, filled in with what the guest entered. Blank lines stay blank for the guest to complete. */
export function buildBookingForm(i: QuoteSource): string {
  const c = i.contact
  return [
    'ROOM BOOKING FORM',
    '',
    `LEAD GUEST NAME: ${c?.name ?? ''}`,
    `CP#: ${c?.phone ?? ''}`,
    `EMAIL: ${c?.email ?? ''}`,
    `NO OF PAX: ${i.adults + i.kids.length}${i.kids.length ? ` (${pax(i)})` : ''}`,
    `ARRIVAL DATE: ${fmtLong(i.checkIn)}`,
    `RETURN DATE: ${fmtLong(i.checkOut)}`,
    `NO OF ROOMS: ${i.selection.length}`,
  ].join('\n')
}

/** What staff send the guest to confirm: the rooms, who is in each, what each costs, and the total. */
export function buildQuotation(i: QuoteSource, roomName: (id: string) => string, hotelName: string, withForm: boolean): string {
  const q = i.quote
  const first = i.contact?.name.trim().split(' ')[0]
  const rooms = i.selection.flatMap((r, n) => {
    const g = groupRoom(q, r.roomId)
    const who = [plural(r.adults, 'adult')]
    if (r.extra) who.push(plural(r.extra, 'extra person'))
    if (r.kids?.length) who.push(`${plural(r.kids.length, 'kid')} (age ${r.kids.join(', ')})`)
    const rate = g.segs.map((x) => `${peso(x.amount)} × ${plural(x.n, 'night')}${x.season ? ` (${x.season})` : ''}`).join(', ')
    return [`${n + 1}. ${roomName(r.roomId)} · ${who.join(', ')}`, `   ${rate} = ${peso(g.roomTotal + g.kidTotal)}${g.kidTotal ? ` (kids ${peso(g.kidTotal)} included)` : ''}`]
  })
  return [
    `Hi${first ? ` ${first}` : ''}! Thank you for your inquiry with ${hotelName}. Here is your quotation:`,
    '',
    `Reference: ${i.ref}`,
    `Check-in: ${fmtWeekday(i.checkIn)}, ${fmtLong(i.checkIn).slice(-4)} (after 2:00 PM)`,
    `Check-out: ${fmtWeekday(i.checkOut)}, ${fmtLong(i.checkOut).slice(-4)} (before 11:00 AM)`,
    `Stay: ${plural(q.nights, 'night')}`,
    `Guests: ${pax(i)}`,
    '',
    'Rooms',
    ...rooms,
    ...(q.discount > 0 ? ['', `${q.promoName}: −${peso(q.discount)}`] : []),
    ...q.charges.map((c) => `${c.name}: ${c.mode === 'added' ? '+' : ''}${peso(c.amount)}${c.mode === 'included' ? ' (already included)' : ''}`),
    '',
    `TOTAL: ${peso(q.total)}`,
    ...(i.request ? ['', `Your request: ${i.request}`] : []),
    '',
    ...(withForm ? ['To reserve, please confirm or complete this form:', '', buildBookingForm(i), ''] : []),
    'Please reply here to confirm. Thank you!',
  ].join('\n')
}
