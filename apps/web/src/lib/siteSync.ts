// Live mode, super admin screens: the dashboard edits the same app state the guest pages read, and this file
// quietly saves each change to the server a moment after it is made. Nothing is saved until something changes.
import { app, type Hotel } from '../state'
import { staffApi, type SitePayload } from './staffApi'
import { toast } from '../ui'
import type { Settings } from '@atelevi/domain/types'

const MESSENGER = /^[A-Za-z0-9.\-_]{3,80}$/
export const hotelPayload = (h: Hotel): SitePayload => ({
  hotel: { name: h.name, tagline: h.tagline, address: h.address, bannerOn: h.bannerOn, bannerText: h.bannerText, logo: h.logo, heroImage: h.heroImage, blocks: h.blocks },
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
