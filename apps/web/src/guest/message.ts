import { addDays, fmtLong, fmtRange, fmtWeekday } from '@atelevi/domain/dates'
import { describeExtra, extraLineText, extrasTotal } from '@atelevi/domain/services'
import type { Inquiry, RoomInfo } from '@atelevi/domain/types'
import { buildServiceForms } from '../lib/serviceForms'
import { formats } from '../state'
import type { Formats } from '@atelevi/domain/formats'
import { peso } from '../ui'
import { adultsText, extraText, guestsText, kidsText, nightsText, t } from '../i18n'

export const isPlaceholderPage = (page: string) => !page || page === 'YOUR.FACEBOOK.PAGE'
export const whatsappLink = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
export const messengerLink = (page: string, ref?: string) => `https://m.me/${encodeURIComponent(page)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`

/** The text the guest sends in Messenger. Built from the saved inquiry, so it always matches what staff see. It follows the language the guest is using. */
export function buildMessage(q: Inquiry, rooms: RoomInfo[], hotelName: string, fmt: Formats = formats.get()): string {
  // the hotel's own forms for what the guest added: a transfer form (with the activities) or an activity form, filled in from the booking
  const forms = buildServiceForms({ checkIn: q.checkIn, adults: q.adults, kids: q.kids, contact: q.contact, lines: q.quote.extras?.lines ?? [] }, hotelName, fmt)
  const name = (id: string) => rooms.find((r) => r.id === id)?.name ?? id
  const lines = q.rooms.map((r) => {
    const parts = [adultsText(r.adults)]
    if (r.extra) parts.push(extraText(r.extra))
    if (r.kids?.length) parts.push(`${kidsText(r.kids.length)} (${t('age')} ${r.kids.join(', ')})`)
    return `- ${name(r.roomId)}${r.slot != null ? ` (${fmtRange(r.from!, r.to!)})` : ''}: ${parts.join(', ')}`
  })
  const noRoom = q.rooms.length === 0 // a request for services only
  const lastDay = addDays(q.checkOut, -1)
  return [
    noRoom ? t("Hi! I'd like to request services from {hotel}.", { hotel: hotelName }) : t("Hi! I'd like to inquire about {hotel}.", { hotel: hotelName }),
    '',
    ...(q.code ? [t('Reference: {code}', { code: q.code })] : []),
    ...(noRoom
      ? [`${t('Dates:')} ${lastDay > q.checkIn ? `${fmtRange(q.checkIn, lastDay)}, ${fmtLong(lastDay).slice(-4)}` : fmtLong(q.checkIn)}`, t('No room needed.')]
      : [`${t('Dates:')} ${fmtRange(q.checkIn, q.checkOut)}, ${fmtLong(q.checkOut).slice(-4)} (${nightsText(q.quote.nights)})`, t('Rooms:'), ...lines]),
    `${t('Guests:')} ${guestsText(q.adults, q.kids)}`,
    ...(q.contact?.name ? [`${t('Lead guest:')} ${q.contact.name}`] : []),
    ...(q.contact?.phone ? [`CP#: ${q.contact.phone}`] : []),
    ...(q.contact?.email ? [`Email: ${q.contact.email}`] : []),
    ...q.quote.charges.filter((c) => c.mode === 'added').map((c) => `${c.name}: +${peso(c.amount)}`),
    ...(q.quote.extras?.lines.length ? [t('Extra services:'), ...q.quote.extras.lines.map((l) => `- ${extraLineText(l, (n) => n.toLocaleString('en-PH'))}${describeExtra(l, fmtWeekday, (h) => h, false).map((x) => ` | ${x}`).join('')} = ${peso(l.amount)}`)] : []),
    ...(q.quote.extras?.adjustments ?? []).map((a) => `${a.label}: -${peso(-a.amount)}`),
    `${t('Total:')} ${peso(q.quote.total + extrasTotal(q.quote))}${q.quote.promoName ? ` (${t('includes')} ${q.quote.promoName})` : ''}`,
    ...(q.request ? ['', `${t('Request:')} ${q.request}`] : []),
    ...forms.flatMap((f) => ['', f]),
    '',
    noRoom ? t('Please confirm the services. Thank you!') : t('Please confirm availability. Thank you!'),
  ].join('\n')
}
