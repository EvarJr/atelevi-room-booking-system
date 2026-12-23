// The wording of the quotation and of the forms the team sends: the room booking form, the transfer forms and the activity form.
// Super admins edit these as templates. A {{token}} is replaced with what the guest entered; a token with nothing to show leaves a blank for the guest to complete.
// Pure functions, shared by the guest site (which puts the forms in the inquiry message), the staff screens and the server (which checks a saved template).

const MAP = { bold: [0x1d400, 0x1d41a, 0x1d7ce], italic: [0x1d434, 0x1d44e, 0] } as const
/** Letters in the Unicode "mathematical" styles, so a chat shows bold or italic without any markup. Anything else stays as it is. */
function styled(s: string, kind: 'bold' | 'italic'): string {
  const [up, low, digit] = MAP[kind]
  return Array.from(s, (ch) => {
    const c = ch.codePointAt(0)!
    if (kind === 'italic' && ch === 'h') return 'ℎ' // the italic h has its own code point
    if (c >= 65 && c <= 90) return String.fromCodePoint(up + c - 65)
    if (c >= 97 && c <= 122) return String.fromCodePoint(low + c - 97)
    if (digit && c >= 48 && c <= 57) return String.fromCodePoint(digit + c - 48)
    return ch
  }).join('')
}
/** Styles the letters but never a {{token}}, so a token inside the selection still works. */
const keepTokens = (s: string, kind: 'bold' | 'italic') => s.split(/(\{\{[^{}]*\}\})/).map((p, i) => (i % 2 ? p : styled(p, kind))).join('')
export const bold = (s: string) => keepTokens(s, 'bold')
export const italic = (s: string) => keepTokens(s, 'italic')

export interface Formats {
  /** The quotation staff send for rooms. */
  quotation: string
  /** The quotation for a tour package. */
  packageQuotation: string
  /** The quotation for transfers and activities asked for without a room. */
  requestQuotation: string
  /** The hotel's Room booking form. */
  bookingForm: string
  /** The three transfer forms. Activities booked with a transfer follow in activityDetails. */
  transferBoth: string; transferArrival: string; transferDeparture: string
  /** The block that lists the activities under a transfer form, and the line it uses for each day. */
  activityDetails: string; activityDay: string
  /** The form for an activity booked without a transfer. */
  activityForm: string
}
export type FormatKey = keyof Formats

const TRANSFER_TOKENS = ['hotel', 'lead_guest', 'phone', 'email', 'airport', 'flight', 'date_time', 'adults', 'foreign_ids', 'kids_4_5', 'kids_below_3', 'return_airport', 'return_flight', 'return_date_time', 'activity_details'] as const
/** The tokens each template may use, with what they stand for. The editor lists them and the server rejects any other. */
export const FORMAT_TOKENS: Record<FormatKey, { token: string; means: string }[]> = {
  quotation: [
    { token: 'rooms', means: 'Each room: nights, prices, offers and added charges' },
    { token: 'extras', means: 'The transfers and activities the guest added, one per line' },
    { token: 'total', means: 'The total, with the extra services' },
    { token: 'down_payment', means: 'The down payment' }, { token: 'dp_percent', means: 'The down payment percent' },
    { token: 'booking_form', means: 'The Room booking form, when staff tick "Include the booking form"' },
  ],
  packageQuotation: [
    { token: 'package_name', means: 'The package name' }, { token: 'stay', means: 'The stay, like 4D3N - February 23-26, 2027' },
    { token: 'room_list', means: 'Each room and its guests, when the package has more than one room' },
    { token: 'prices', means: 'The price per person (adults, then each child), then any promo or added charges' },
    { token: 'total', means: 'The total' }, { token: 'down_payment', means: 'The down payment' }, { token: 'dp_percent', means: 'The down payment percent' },
    { token: 'inclusions', means: 'What the package includes, one per line (the transfers and activities)' },
    { token: 'booking_form', means: 'The Room booking form, when staff tick "Include the booking form"' },
  ],
  requestQuotation: [
    { token: 'extras', means: 'The transfers and activities the guest asked for, one per line' },
    { token: 'total', means: 'The total' }, { token: 'down_payment', means: 'The down payment' }, { token: 'dp_percent', means: 'The down payment percent' },
    { token: 'booking_form', means: 'The Room booking form, when staff tick "Include the booking form"' },
  ],
  bookingForm: [
    { token: 'lead_guest', means: 'Lead guest name' }, { token: 'phone', means: 'Mobile number' }, { token: 'email', means: 'Email' },
    { token: 'pax', means: 'Number of guests' }, { token: 'arrival_date', means: 'Check-in date' }, { token: 'return_date', means: 'Check-out date' }, { token: 'rooms', means: 'Number of rooms' },
  ],
  transferBoth: tokens(TRANSFER_TOKENS), transferArrival: tokens(TRANSFER_TOKENS), transferDeparture: tokens(TRANSFER_TOKENS),
  activityDetails: [{ token: 'days', means: 'One line for each day with an activity' }],
  activityDay: [{ token: 'day', means: 'Day number, counted from check-in' }, { token: 'activity', means: 'The activity and its time' }, { token: 'date', means: 'The date' }],
  activityForm: [
    { token: 'lead_guest', means: 'Lead guest name' }, { token: 'phone', means: 'Mobile number' }, { token: 'email', means: 'Email' }, { token: 'hotel', means: 'Hotel name' },
    { token: 'date_time', means: 'Activity date and time' }, { token: 'persons', means: 'Number of persons' }, { token: 'activity', means: 'The activity and what it includes' },
  ],
}
function tokens(list: readonly string[]) {
  const means: Record<string, string> = {
    hotel: 'Hotel name', lead_guest: 'Lead guest name', phone: 'Mobile number', email: 'Email', airport: 'Airport or jetty (arrival, or the only trip)', flight: 'Flight number (arrival, or the only trip)', date_time: 'Date and time (arrival, or the only trip)',
    adults: 'Number of adults', foreign_ids: 'Number of foreign ID holders', kids_4_5: 'Kids 4 to 5 years old', kids_below_3: 'Kids below 3', return_airport: 'Return airport', return_flight: 'Return flight number', return_date_time: 'Return date and time', activity_details: 'The activity block, left out when there are no activities',
  }
  return list.map((token) => ({ token, means: means[token] }))
}

export const DEFAULT_FORMATS: Formats = {
  quotation: '{{rooms}}\n\n{{extras}}\n\n{{total}} Total\n\nDp {{down_payment}} ({{dp_percent}}%)\n\n{{booking_form}}',
  packageQuotation: '{{package_name}}\n{{stay}}\n{{room_list}}\n\n{{prices}}\n\n{{total}} total\n\nDp {{down_payment}}\n\nPACKAGE INCLUSIONS:\nAccommodation\n{{inclusions}}\n\n{{booking_form}}',
  requestQuotation: '{{extras}}\n\n{{total}} Total\n\nDp {{down_payment}} ({{dp_percent}}%)\n\n{{booking_form}}',
  bookingForm: 'ROOM BOOKING FORM\n\nLEAD GUEST NAME: {{lead_guest}}\nCP#: {{phone}}\nEMAIL: {{email}}\nNO OF PAX: {{pax}}\nARRIVAL DATE: {{arrival_date}}\nRETURN DATE: {{return_date}}\nNO OF ROOMS: {{rooms}}',
  transferBoth: transferBlock('ROUNDTRIP TRANSFER', true, true),
  transferArrival: transferBlock('ARRIVAL TRANSFER', true, false),
  transferDeparture: transferBlock('DEPARTURE TRANSFER', false, true),
  activityDetails: 'ACTIVITY DETAILS:\n\n{{days}}',
  activityDay: 'Day{{day}}(Activity/date): {{activity}}, {{date}}\n',
  activityForm: 'Please fill up for ACTIVITY\n\nName: {{lead_guest}}\nCp#: {{phone}}\nEmail: {{email}}\nHotel: {{hotel}}\nActivity date/time: {{date_time}}\nNo. of person: {{persons}}\nActivity: {{activity}}',
}

/** The layout the hotel uses for transfers: bold headings, italic labels. Arrival, then the return flight, then the activities. */
function transferBlock(title: string, arrival: boolean, departure: boolean): string {
  const b = bold, i = italic
  const guest = [`${i('Lead Guest:')} {{lead_guest}}`, `${i('Cp #:')} {{phone}}`, 'Email: {{email}}']
  const arr = [b('Arrival:'), ...guest, `${i('Hotel:')} {{hotel}}`, `${i('Flight #:')} {{flight}}`, `${i('Airport:')} {{airport}}`, `${i('Arrival date/time:')} {{date_time}}`,
    `${i('Adults:')} {{adults}}`, 'No of Foreign ID: holder: {{foreign_ids}}', `${i('Kids(4-5years old):')} {{kids_4_5}}`, `${i('Kids below 3:')} {{kids_below_3}}`]
  const both = arrival && departure
  const dep = [`${b('Departure:')} (Return Flight)`, `${i('Airport:')} ${both ? '{{return_airport}}' : '{{airport}}'}`, `${i('Flight #:')} ${both ? '{{return_flight}}' : '{{flight}}'}`,
    `${i('Departure Date/Time:')} ${both ? '{{return_date_time}}' : '{{date_time}}'}`, `${i('Hotel')} name: {{hotel}}`]
  return [`${b('Please Fill up this form for ' + title)}`, ...(arrival ? arr : []), ...(both ? [''] : []), ...(departure ? [...(arrival ? [] : guest), ...dep] : []), '', '{{activity_details}}'].join('\n')
}

/** Fill a template. Unknown tokens become blanks; three or more line breaks in a row shrink to one blank line, and the ends are trimmed. */
export function fillTemplate(template: string, values: Record<string, string | number | undefined | null>): string {
  return template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_m, k: string) => { const v = values[k]; return v == null ? '' : String(v) }).replace(/\n{3,}/g, '\n\n').trim()
}

/** The tokens a template uses that it may not. Empty = fine. */
export function unknownTokens(key: FormatKey, template: string): string[] {
  const ok = new Set(FORMAT_TOKENS[key].map((x) => x.token))
  return [...new Set([...template.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]))].filter((t) => !ok.has(t))
}

/** What a saved or sent value becomes: every field a text, the missing ones from the defaults. */
export function readFormats(raw: unknown): Formats {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return Object.fromEntries((Object.keys(DEFAULT_FORMATS) as FormatKey[]).map((k) => [k, typeof o[k] === 'string' && (o[k] as string).trim() ? (o[k] as string) : DEFAULT_FORMATS[k]])) as unknown as Formats
}
export const FORMAT_LIMIT = 3000
