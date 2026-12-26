// Live mode: the guest page reads rooms, prices and closed nights from the server instead of sample data.
import { otherHotel } from './lib/hotel'
import { createStore } from './lib/store'
import { addDays, todayIso, toDay } from '@atelevi/domain/dates'
import type { BookedMap, RoomInfo } from '@atelevi/domain/types'
import { getClosed, getContact, getSite, getPrices, getRooms, MaintenanceError, type ApiRoom } from './lib/api'
import { app, LIVE, NAME_KEY, loadBooking, loadServices } from './state'
import { withExploreDefaults } from '@atelevi/domain/explore'
import { seedRooms } from './data/seed'

export type LiveStatus = { phase: 'loading' } | { phase: 'ready' } | { phase: 'maintenance'; message: string | null } | { phase: 'error' }
export const liveStatus = createStore<LiveStatus>({ phase: LIVE ? 'loading' : 'ready' })

/** Server rooms carry the facts that matter (name, capacity). Photos and amenities fall back to the sample details until the staff content screens exist. */
const toRoomInfo = (r: ApiRoom, extra: RoomInfo | undefined): RoomInfo => ({
  tagline: '', floor: '', bed: '', size: '', amenities: [], photos: [], visible: true,
  ...extra,
  id: r.id, name: r.name,
  floorNote: r.floorNote ?? extra?.floorNote ?? '',
  description: r.description ?? extra?.description ?? '',
})

/** The calendar lets a guest pick dates up to 540 days ahead, so booked nights are loaded a little further than that. */
const closedUntil = (today: string) => addDays(today, 560)
const toBooked = (closed: { roomId: string; checkIn: string; checkOut: string }[]) => {
  const booked: BookedMap = {}
  for (const c of closed) (booked[c.roomId] ||= []).push([toDay(c.checkIn), toDay(c.checkOut)])
  return booked
}

/** Reload only the booked nights, so a page that stays open never shows old availability. Quietly ignored if it fails. */
export async function refreshAvailability(): Promise<void> {
  if (!LIVE) return
  try {
    const today = todayIso()
    const booked = toBooked(await getClosed(today, closedUntil(today)))
    app.set((st) => ({ ...st, sheetBooked: booked }))
  } catch { /* the server checks again when the inquiry is sent */ }
}
if (LIVE && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refreshAvailability() })
  setInterval(() => { if (document.visibilityState === 'visible') void refreshAvailability() }, 120_000)
}

export async function loadLive() {
  if (!LIVE) return
  liveStatus.set({ phase: 'loading' })
  try {
    const today = todayIso()
    const [rooms, prices, closed] = await Promise.all([getRooms(), getPrices(), getClosed(today, closedUntil(today))])
    const sample = seedRooms()
    const booked = toBooked(closed)
    app.set((st) => ({
      ...st,
      rooms: rooms.map((r) => toRoomInfo(r, sample.find((s) => s.id === r.id))),
      published: prices.settings, draft: JSON.parse(JSON.stringify(prices.settings)),
      sheetBooked: booked, inquiries: [],
    }))
    liveStatus.set({ phase: 'ready' })
    void loadBooking() // room by room booking toggle
    void loadServices() // the extras section; a failure here must never block booking
    // contact details set by a super admin win over the build settings; a failure here must never block booking
    getContact().then((c) => app.set((st) => ({ ...st, hotel: { ...st.hotel, messengerPage: c.messenger ?? st.hotel.messengerPage, whatsapp: c.whatsapp ?? st.hotel.whatsapp, map: c.map ? { show: true, lat: c.map.lat, lng: c.map.lng } : { ...st.hotel.map, show: false } } }))).catch(() => {})
    // what a super admin wrote about the hotel and its rooms; a failure here must never block booking either
    getSite().then((c) => { try { if (c.hotel?.name && !otherHotel()) localStorage.setItem(NAME_KEY, c.hotel.name) } catch { /* private mode: the default shows next time */ } return c }).then((c) => app.set((st) => ({
      ...st,
      // another hotel is shown under its own name, with its own logo and picture only if its owners filled them in
      hotel: c.hotel ? { ...st.hotel, ...c.hotel, ...(otherHotel() ? { name: otherHotel()!.name, ...(c.hotel.logo ? {} : { logo: '' }) } : {}), explore: withExploreDefaults(c.hotel.explore), blocks: { ...st.hotel.blocks, ...c.hotel.blocks } } : otherHotel() ? { ...st.hotel, name: otherHotel()!.name, logo: '' } : st.hotel,
      // the saved order (set by dragging in Rooms) is the order guests see; rooms never saved yet keep their place after the saved ones
      rooms: st.rooms.map((r) => { const e = c.rooms.find((x) => x.id === r.id); return e ? { ...r, ...e, id: r.id } : r })
        .map((r, i) => ({ r, k: c.rooms.findIndex((x) => x.id === r.id), i })).sort((a, b) => (a.k < 0 ? 1e6 + a.i : a.k) - (b.k < 0 ? 1e6 + b.i : b.k)).map((x) => x.r),
    }))).catch(() => {})
  } catch (e) {
    if (e instanceof MaintenanceError) {
      app.set((st) => ({ ...st, maintenance: { on: true, message: e.info.message ?? st.maintenance.message, eta: e.info.returnDate ?? '' } }))
      liveStatus.set({ phase: 'maintenance', message: e.info.message })
    } else liveStatus.set({ phase: 'error' })
  }
}
