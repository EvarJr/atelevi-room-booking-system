// Sample data for the prototype. Nothing here is real guest data. Prices are examples the owners will replace.
import { fromDay, toDay } from '@atelevi/domain/dates'
import { PricingService } from '@atelevi/domain/pricing'
import type { Admin, AuditEntry, BookedMap, Inquiry, InquiryStatus, PriceRoom, PriceVersion, RoomInfo, RoomSelection, Settings } from '@atelevi/domain/types'

const range = (a: string, b: string): [number, number] => [toDay(a), toDay(b)]

const rate = (start: number, step: number, n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, start + i * step]))

const priceRooms: PriceRoom[] = [
  { id: 'single', capacity: 1, maxExtra: 0, extraFee: 400, rates: { 1: 1500 } },
  { id: 'twin', capacity: 2, maxExtra: 1, extraFee: 400, rates: { 1: 1500, 2: 1800 } },
  { id: 'family', capacity: 4, maxExtra: 2, extraFee: 400, rates: { 1: 2400, 2: 2800, 3: 3200, 4: 3600 } },
  { id: 'barkada', capacity: 8, maxExtra: 0, extraFee: 400, rates: rate(3000, 300, 8) },
  { id: 'access', capacity: 2, maxExtra: 1, extraFee: 400, rates: { 1: 1800, 2: 2100 } },
]

export const seedSettings = (): Settings => ({
  version: 3,
  rooms: JSON.parse(JSON.stringify(priceRooms)),
  seasons: [
    { id: 'peak', name: 'Peak season', start: '2026-12-20', end: '2027-01-05', priority: 2, percent: 20 },
    { id: 'holy', name: 'Holy Week', start: '2027-03-24', end: '2027-03-29', priority: 1, percent: 15 },
  ],
  kidRules: [
    { from: 0, to: 5, type: 'free' },
    { from: 6, to: 11, type: 'fixed', value: 300 },
    { from: 12, to: 17, type: 'percent', value: 50 },
  ],
  stayRules: [
    { scope: 'all', from: '2026-12-20', to: '2027-01-05', nights: 2 },
    { scope: 'barkada', nights: 2 },
  ],
  promos: [
    { id: 'early', name: '10% off Nov to Mar', type: 'percent', value: 10, start: '2026-11-01', end: '2027-03-31', active: true },
    { id: 'fb200', name: 'Facebook fan ₱200 off', code: 'FBFAN', type: 'fixed', value: 200, start: '2026-11-01', end: '2027-06-30', minNights: 2, active: true },
  ],
  // Sample charges. The super admin edits this list. VAT is already inside the rates, so totals are unchanged.
  charges: [
    { id: 'vat', name: 'VAT', type: 'percent', value: 12, mode: 'included' },
    { id: 'service', name: 'Service charge', type: 'percent', value: 10, mode: 'added', active: false },
  ],
})

const IMG = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1100&q=85`

export const seedRooms = (): RoomInfo[] => [
  { id: 'single', name: 'Standard Single', tagline: 'One bed · Quiet side of the house', floor: 'Ground floor', floorNote: 'Ground floor, 3 steps from the lobby', bed: '1 single bed', size: '14 sqm', visible: true,
    description: 'A simple, cool room for a solo traveller. Air-conditioned, with a private bathroom, a work table and a window that opens to the garden.',
    amenities: ['Air-conditioning', 'Private bathroom', 'Wi-Fi', 'Hot shower', 'Work table'], photos: [IMG('photo-1631049307264-da0ec9d70304')] },
  { id: 'twin', name: 'Twin Room', tagline: 'Two single beds · Garden view', floor: 'Ground floor', floorNote: 'Ground floor, no stairs', bed: '2 single beds', size: '20 sqm', visible: true,
    description: 'Two comfortable single beds, a garden view and a bathroom with hot shower. One extra person can be added with a folding bed.',
    amenities: ['Air-conditioning', 'Private bathroom', 'Wi-Fi', 'Hot shower', 'Garden view', 'Extra bed on request'], photos: [IMG('photo-1618773928121-c32242e63f39')] },
  { id: 'family', name: 'Family Room', tagline: 'Queen bed + bunk bed · Balcony', floor: 'Upper floor', floorNote: 'Upper floor, stairs only', bed: '1 queen + 1 bunk', size: '32 sqm', visible: true,
    description: 'Room for the whole family: a queen bed, a bunk bed and a small balcony. Up to two extra persons can be added.',
    amenities: ['Air-conditioning', 'Private bathroom', 'Wi-Fi', 'Balcony', 'Mini fridge', 'Extra bed on request'], photos: [IMG('photo-1590490360182-c33d57733427')] },
  { id: 'barkada', name: 'Barkada Room', tagline: 'Four bunk beds · Courtyard view', floor: 'Lower floor', floorNote: 'Lower floor, easy access', bed: '4 bunk beds', size: '40 sqm', visible: true,
    description: 'Made for groups of friends. Four bunk beds, a big shared table and a courtyard just outside the door. Sleeps up to 8.',
    amenities: ['Air-conditioning', '2 bathrooms', 'Wi-Fi', 'Courtyard', 'Shared table'], photos: [IMG('photo-1566665797739-1674de7a421a')] },
  { id: 'access', name: 'Lower-floor Accessible Room', tagline: 'Queen bed · Wider entry', floor: 'Lower floor', floorNote: 'Lower floor, step-free access', bed: '1 queen bed', size: '24 sqm', visible: true,
    description: 'A step-free room with a wider entry, a roll-in shower and grab rails. A good choice for guests who prefer not to use stairs.',
    amenities: ['Air-conditioning', 'Step-free entry', 'Roll-in shower', 'Grab rails', 'Wi-Fi'], photos: [IMG('photo-1631049307264-da0ec9d70304')] },
]

// What the staff sheet shows as booked (orange and yellow cells), as night ranges [start, end).
export const seedBooked = (): BookedMap => ({
  single: [range('2026-12-21', '2026-12-23'), range('2027-01-02', '2027-01-04')],
  twin: [range('2026-12-19', '2026-12-22'), range('2026-12-30', '2027-01-02')],
  family: [range('2026-12-24', '2026-12-28'), range('2027-01-09', '2027-01-12')],
  barkada: [range('2026-12-31', '2027-01-03'), range('2027-01-15', '2027-01-18')],
  access: [range('2026-12-18', '2026-12-20'), range('2026-12-26', '2026-12-29')],
})

export const seedAdmins = (): Admin[] => [
  { id: 'a1', name: 'Mara Santos', username: 'mara', role: 'super', active: true, lastSignIn: Date.now() - 3600e3 },
  { id: 'a2', name: 'Paolo Reyes', username: 'paolo', role: 'super', active: true, lastSignIn: Date.now() - 86400e3 * 2 },
  { id: 'a3', name: 'Joy Dela Cruz', username: 'joy', role: 'admin', active: true, lastSignIn: Date.now() - 5400e3 },
  { id: 'a4', name: 'Ben Ramos', username: 'ben', role: 'admin', active: true, lastSignIn: Date.now() - 86400e3 },
  { id: 'a5', name: 'Liza Cruz', username: 'liza', role: 'admin', active: false, lastSignIn: null },
]

export const seedVersions = (s: Settings): PriceVersion[] => {
  const v1 = JSON.parse(JSON.stringify(s)) as Settings; v1.version = 1; v1.rooms[2].rates = { 1: 2200, 2: 2600, 3: 3000, 4: 3400 }
  const v2 = JSON.parse(JSON.stringify(s)) as Settings; v2.version = 2
  return [
    { version: 1, at: Date.now() - 86400e3 * 30, by: 'Mara Santos', note: 'First published prices', settings: v1 },
    { version: 2, at: Date.now() - 86400e3 * 9, by: 'Paolo Reyes', note: 'Added Holy Week season', settings: v2 },
    { version: 3, at: Date.now() - 86400e3 * 3, by: 'Mara Santos', note: 'Family Room rates raised by ₱200, added minimum stay for the peak season', settings: s },
  ]
}

let seq = 0
const mk = (code: string, ago: number, checkIn: string, checkOut: string, rooms: RoomSelection[], status: InquiryStatus, request: string, firstName: string, s: Settings, promoCode?: string): Inquiry => {
  const quote = new PricingService(s).quote({ checkIn, checkOut, rooms, promoCode })
  if (!quote.ok) throw new Error('seed inquiry invalid: ' + code + ' ' + quote.reason)
  const kids = rooms.flatMap((r) => r.kids || [])
  const adults = rooms.reduce((n, r) => n + r.adults + (r.extra || 0), 0)
  const createdAt = Date.now() - ago * 60000
  const history = [{ at: createdAt, by: 'Guest', text: 'Inquiry sent from the booking page' }]
  if (status !== 'New') history.push({ at: createdAt + 20 * 60000, by: 'Joy Dela Cruz', text: `Status changed to ${status}` })
  seq++
  return { code, createdAt, checkIn, checkOut, rooms, adults, kids, promoCode, quote, priceVersion: s.version, status, request, firstName, internalNote: '', history }
}

export const seedInquiries = (s: Settings): Inquiry[] => [
  mk('BQ-4F7K', 12, '2026-12-18', '2026-12-21', [{ roomId: 'family', adults: 2, kids: [8] }, { roomId: 'twin', adults: 2 }], 'New', 'Arriving by ferry around 3 PM. Can we have a room near each other?', 'Ana', s),
  mk('BQ-2H9C', 55, '2026-12-19', '2026-12-22', [{ roomId: 'twin', adults: 2 }], 'New', '', 'Rico', s),
  mk('BQ-8A2M', 190, '2026-12-22', '2026-12-26', [{ roomId: 'family', adults: 4 }], 'Replied', 'Is breakfast included?', 'Carla', s),
  mk('BQ-1P6D', 330, '2026-12-01', '2026-12-04', [{ roomId: 'twin', adults: 2, extra: 1 }], 'Positive inquiry', 'Honeymoon, please a quiet room.', 'Mika', s),
  mk('BQ-9T3R', 1500, '2027-01-03', '2027-01-06', [{ roomId: 'barkada', adults: 8 }], 'Booked', 'Birthday trip for 8 friends.', 'Dan', s),
  mk('BQ-5K1W', 2900, '2026-12-02', '2026-12-04', [{ roomId: 'single', adults: 1 }], 'Lost', '', 'Ken', s),
  mk('BQ-7Y4N', 4300, '2026-12-10', '2026-12-13', [{ roomId: 'access', adults: 2 }], 'Booked', 'We need a step-free room.', 'Lola', s, 'FBFAN'),
]

export const seedAudit = (): AuditEntry[] => {
  const t = (m: number) => Date.now() - m * 60000
  return [
    { id: 1, at: t(60), actor: 'mara', role: 'Super admin', action: 'Sign in', target: 'Super admin site' },
    { id: 2, at: t(75), actor: 'joy', role: 'Admin', action: 'Inquiry status', target: 'BQ-8A2M', before: 'New', after: 'Replied' },
    { id: 3, at: t(4320), actor: 'mara', role: 'Super admin', action: 'Prices published', target: 'Version 3', before: 'Version 2', after: 'Version 3' },
    { id: 4, at: t(4400), actor: 'mara', role: 'Super admin', action: 'Room edited', target: 'Family Room', before: 'Extra fee ₱300', after: 'Extra fee ₱400' },
    { id: 5, at: t(7200), actor: 'unknown', role: 'Guest', action: 'Failed sign in', target: 'Admin login' },
    { id: 6, at: t(12960), actor: 'paolo', role: 'Super admin', action: 'Admin added', target: 'ben (Admin)' },
  ]
}

export const visitSeries = [41, 56, 48, 72, 65, 90, 84, 77, 102, 95, 88, 121, 110, 134]
export const inquirySeries = [3, 4, 3, 6, 5, 8, 7, 6, 9, 8, 7, 11, 9, 12]
export const dayLabels = () => Array.from({ length: 14 }, (_, i) => fromDay(toDay(new Date().toISOString().slice(0, 10)) - 13 + i))
export { seq }
