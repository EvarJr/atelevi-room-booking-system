import { fmtLong, fmtRange } from '@atelevi/domain/dates'
import type { Inquiry, RoomInfo } from '@atelevi/domain/types'
import { peso } from '../ui'

export const isPlaceholderPage = (page: string) => !page || page === 'YOUR.FACEBOOK.PAGE'
export const whatsappLink = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
export const messengerLink = (page: string, ref?: string) => `https://m.me/${encodeURIComponent(page)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`

/** The text the guest sends in Messenger. Built from the saved inquiry, so it always matches what staff see. */
export function buildMessage(q: Inquiry, rooms: RoomInfo[], hotelName: string): string {
  const name = (id: string) => rooms.find((r) => r.id === id)?.name ?? id
  const lines = q.rooms.map((r) => {
    const parts = [`${r.adults} adult${r.adults > 1 ? 's' : ''}`]
    if (r.extra) parts.push(`${r.extra} extra person${r.extra > 1 ? 's' : ''}`)
    if (r.kids?.length) parts.push(`${r.kids.length} kid${r.kids.length > 1 ? 's' : ''} (age ${r.kids.join(', ')})`)
    return `- ${name(r.roomId)}: ${parts.join(', ')}`
  })
  const guests = `${q.adults} adult${q.adults > 1 ? 's' : ''}${q.kids.length ? `, ${q.kids.length} kid${q.kids.length > 1 ? 's' : ''}` : ''}`
  return [
    `Hi! I'd like to inquire about ${hotelName}.`,
    '',
    ...(q.code ? [`Reference: ${q.code}`] : []),
    `Dates: ${fmtRange(q.checkIn, q.checkOut)}, ${fmtLong(q.checkOut).slice(-4)} (${q.quote.nights} night${q.quote.nights > 1 ? 's' : ''})`,
    'Rooms:',
    ...lines,
    `Guests: ${guests}`,
    ...(q.contact?.name ? [`Lead guest: ${q.contact.name}`] : []),
    ...(q.contact?.phone ? [`CP#: ${q.contact.phone}`] : []),
    ...(q.contact?.email ? [`Email: ${q.contact.email}`] : []),
    ...q.quote.charges.filter((c) => c.mode === 'added').map((c) => `${c.name}: +${peso(c.amount)}`),
    `Total: ${peso(q.quote.total)}${q.quote.promoName ? ` (includes ${q.quote.promoName})` : ''}`,
    ...(q.request ? ['', `Request: ${q.request}`] : []),
    '',
    'Please confirm availability. Thank you!',
  ].join('\n')
}
