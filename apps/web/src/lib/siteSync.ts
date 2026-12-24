// Live mode, super admin screens: the dashboard edits the same app state the guest pages read, and this file
// quietly saves each change to the server a moment after it is made. Nothing is saved until something changes.
import { app, LIVE, type Hotel } from '../state'
import { staffApi, type SitePayload } from './staffApi'
import { toast } from '../ui'
import { loadSheetNames } from './sheetNames'
import type { RoomInfo, Settings } from '@atelevi/domain/types'

const MESSENGER = /^[A-Za-z0-9.\-_]{3,80}$/
export const hotelPayload = (h: Hotel): SitePayload => ({
  hotel: { name: h.name, tagline: h.tagline, address: h.address, bannerOn: h.bannerOn, bannerText: h.bannerText, logo: h.logo, heroImage: h.heroImage, blocks: h.blocks, highlights: h.highlights, explore: h.explore },
  contact: { messenger: MESSENGER.test(h.messengerPage) ? h.messengerPage : '', whatsapp: h.whatsapp.replace(/\D/g, ''), map: h.map },
})

let started = false
const last = { site: '', rooms: '', draft: '', maint: '' }
const timers: Record<string, ReturnType<typeof setTimeout>> = {}
const later = (k: string, fn: () => Promise<void>) => { clearTimeout(timers[k]); timers[k] = setTimeout(() => { void fn() }, 700) }
const fail = (what: string) => toast(`We could not save ${what}. Check your connection, then change it again.`)

/** Pull what is saved on the server into the dashboard, so edits start from the real thing. */
export async function loadAdminData() {
  const [prices, maint] = await Promise.all([staffApi.prices().catch(() => null), staffApi.maintenance().catch(() => null)])
  app.set((st) => ({
    ...st,
    ...(prices ? { published: prices.published, draft: prices.draft, versions: prices.versions.map((v) => ({ version: v.version, at: v.at, by: v.by ?? 'Super admin', note: v.note ?? '', settings: prices.published })).reverse() } : {}),
    ...(maint ? { maintenance: { on: maint.on, message: maint.message || st.maintenance.message, eta: maint.returnDate ?? '' } } : {}),
  }))
  const st = app.get()
  last.site = JSON.stringify(hotelPayload(st.hotel)); last.rooms = JSON.stringify(st.rooms); last.draft = JSON.stringify(st.draft); last.maint = JSON.stringify(st.maintenance)
}

export function startSiteSync() {
  if (started) return
  started = true
  app.subscribe(() => {
    const st = app.get()
    const site = JSON.stringify(hotelPayload(st.hotel)), rooms = JSON.stringify(st.rooms), draft = JSON.stringify(st.draft), maint = JSON.stringify(st.maintenance)
    if (last.site && site !== last.site) later('site', async () => { const now = JSON.stringify(hotelPayload(app.get().hotel)); try { await staffApi.saveSite(JSON.parse(now)); last.site = now } catch { fail('the hotel details') } })
    if (last.rooms && rooms !== last.rooms) later('rooms', async () => { const now = app.get().rooms; try { await staffApi.saveRooms(now); last.rooms = JSON.stringify(now) } catch { fail('the room details') } })
    if (last.maint && maint !== last.maint) later('maint', async () => { const m = app.get().maintenance; try { await staffApi.setMaintenance({ on: m.on, message: m.message, returnDate: m.eta || undefined }); last.maint = JSON.stringify(m) } catch { fail('the maintenance setting') } })
    if (last.draft && draft !== last.draft && draft !== JSON.stringify(st.published)) later('draft', async () => { const d = app.get().draft; try { await staffApi.saveDraft(d); last.draft = JSON.stringify(d) } catch { fail('your price changes') } })
  })
}

export async function publishLive(note: string): Promise<boolean> {
  try {
    const { version } = await staffApi.publishPrices(app.get().draft, note)
    await refreshPrices(version); return true
  } catch { toast('We could not publish. Nothing changed, so try again.'); return false }
}
export async function restoreLive(version: number): Promise<boolean> {
  try { const r = await staffApi.restorePrices(version); await refreshPrices(r.version); return true } catch { toast('We could not restore that version. Nothing changed.'); return false }
}
async function refreshPrices(_version: number) {
  const p = await staffApi.prices()
  app.set((st) => ({ ...st, published: p.published, draft: p.draft, versions: p.versions.map((v) => ({ version: v.version, at: v.at, by: v.by ?? 'Super admin', note: v.note ?? '', settings: p.published })).reverse() }))
  last.draft = JSON.stringify(p.draft)
}

/** Send a picture the browser has shrunk to the server and get back its short address. */
export async function uploadPicture(dataUrl: string): Promise<string> {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl)
  if (!m) throw new Error('not a picture')
  return (await staffApi.uploadImage(m[1], m[2])).url
}

export interface NewRoom { name: string; capacity: number; maxExtra: number; extraFee: number; rate: number; sheetName: string }
/** Adds a room. It starts hidden from guests, with one flat nightly price for any number of guests that staff can refine in Pricing. */
export async function addRoom(n: NewRoom): Promise<string> {
  let id: string
  const entry = (rid: string) => ({ id: rid, capacity: n.capacity, maxExtra: n.maxExtra, extraFee: n.maxExtra ? n.extraFee : 0, rates: Object.fromEntries(Array.from({ length: n.capacity }, (_, i) => [i + 1, n.rate])) as Record<number, number> })
  const info = (rid: string): RoomInfo => ({ id: rid, name: n.name, tagline: '', floor: '', floorNote: '', description: '', bed: '', size: '', amenities: [], photos: [], visible: false })
  if (LIVE) {
    id = (await staffApi.addRoom(n)).id
    app.set((st) => ({ ...st, rooms: [...st.rooms, info(id)] }))
    await refreshPrices(0)
  } else {
    const base = n.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'room'
    id = base; for (let i = 2; app.get().rooms.some((r) => r.id === id); i++) id = `${base}-${i}`
    app.set((st) => ({ ...st, rooms: [...st.rooms, info(id)], published: { ...st.published, rooms: [...st.published.rooms, entry(id)] }, draft: { ...st.draft, rooms: [...st.draft.rooms, entry(id)] } }))
  }
  return id
}

/** Says which other rooms are identical to this one. Guests see one room; it is free while any of them is free. */
export async function setUnits(lead: string, units: string[]): Promise<void> {
  if (LIVE) {
    await staffApi.setUnits(lead, units)
    app.set((st) => ({ ...st, rooms: st.rooms.map((r) => (units.includes(r.id) ? { ...r, visible: false } : r)) }))
    await refreshPrices(0)
    return
  }
  const apply = (s: Settings): Settings => {
    const l = s.rooms.find((r) => r.id === lead); if (!l) return s
    const was = l.units ?? [], left = was.filter((u) => !units.includes(u))
    const { units: _u, ...base } = l
    const rooms = s.rooms.filter((r) => !units.includes(r.id)).map((r) => (r.id === lead ? { ...base, ...(units.length ? { units } : {}), rates: { ...l.rates } } : r))
    for (const u of left) rooms.push({ ...base, id: u, rates: { ...l.rates } })
    return { ...s, rooms }
  }
  app.set((st) => ({ ...st, rooms: st.rooms.map((r) => (units.includes(r.id) ? { ...r, visible: false } : r)), published: apply(st.published), draft: apply(st.draft) }))
}

/** Copies a room: details, photos and prices start the same. The copy is hidden from guests until staff switch it to Shown. */
export async function duplicateRoom(from: string, asUnit = false): Promise<string> {
  const src = app.get().rooms.find((r) => r.id === from)!
  if (LIVE) {
    const { id, room } = await staffApi.duplicateRoom(from, asUnit)
    app.set((st) => ({ ...st, rooms: [...st.rooms, room] }))
    await refreshPrices(0)
    return id
  }
  const base = `${src.name} copy`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  let id = base; for (let i = 2; app.get().rooms.some((r) => r.id === id); i++) id = `${base}-${i}`
  const copyIn = (s: Settings): Settings => {
    const r = s.rooms.find((x) => x.id === from) ?? s.rooms.find((x) => x.units?.includes(from)); if (!r) return s
    if (asUnit) return { ...s, rooms: s.rooms.map((x) => (x.id === r.id ? { ...x, units: [...(x.units ?? []), id] } : x)) }
    const { units: _u, ...plain } = r
    return { ...s, rooms: [...s.rooms, { ...plain, id, rates: { ...r.rates } }] }
  }
  app.set((st) => ({ ...st, rooms: [...st.rooms, { ...src, id, name: `${src.name} copy`, visible: false, photos: [...src.photos], amenities: [...src.amenities] }], published: copyIn(st.published), draft: copyIn(st.draft) }))
  return id
}

/** Adds several identical rooms in one go, each named after its row in the spreadsheet (B2, B3...). */
export async function addIdenticalRooms(lead: string, labels: string[]): Promise<number> {
  if (LIVE) {
    const { rooms } = await staffApi.duplicateRoom(lead, true, labels)
    app.set((st) => ({ ...st, rooms: [...st.rooms, ...rooms] }))
    await refreshPrices(0)
    await loadSheetNames()
    return rooms.length
  }
  const base = app.get().rooms.find((r) => r.id === lead)!
  for (const label of labels) {
    const id = await duplicateRoom(lead, true)
    app.set((st) => ({ ...st, rooms: st.rooms.map((r) => (r.id === id ? { ...r, name: `${base.name} ${label}` } : r)) }))
  }
  return labels.length
}

/** Deletes a room for good (its old inquiries keep their record). The server refuses while open inquiries still include it. */
/** Deletes a room. `moveTo`: another room that takes over the open inquiries which still include this one. */
export async function deleteRoom(id: string, moveTo?: string): Promise<boolean> {
  let permanent = true
  if (LIVE) {
    permanent = (await staffApi.deleteRoom(id, moveTo)).permanent !== false
    await refreshPrices(0) // prices and the draft come back from the server without the room, so autosave never sends a stale draft
  } else {
    const strip = (s: Settings): Settings => ({ ...s, rooms: s.rooms.filter((r) => r.id !== id), seasons: s.seasons.map((x) => { const rates = { ...(x.rates ?? {}) }, extraFee = { ...(x.extraFee ?? {}) }; delete rates[id]; delete extraFee[id]; return { ...x, ...(x.rates ? { rates } : {}), ...(x.extraFee ? { extraFee } : {}) } }), promos: s.promos.map((p) => (p.rooms?.includes(id) ? { ...p, rooms: p.rooms.filter((r) => r !== id), ...(p.rooms.length === 1 ? { active: false } : {}) } : p)) })
    app.set((st) => ({ ...st, published: strip(st.published), draft: strip(st.draft) }))
  }
  app.set((st) => ({ ...st, rooms: st.rooms.filter((r) => r.id !== id) }))
  return permanent
}
