import { sourceLabel } from './source'
// What guests do on the site, kept anonymously: the dates and number of guests they searched, which rooms they opened and chose,
// and how far they went. A visitor is a random code kept in the browser: no name, phone number, email or message is ever recorded.

export const ACTIVITY_KINDS = ['page', 'search', 'no_rooms', 'price', 'send_try', 'send_fail', 'room_view', 'room_pick', 'sent'] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]
/** Why pressing Send did not send an inquiry, in words for the team. */
export const SEND_PROBLEMS = {
  form: 'The phone number, Messenger name or email in the form was missing or had a mistake',
  'check-failed': 'The security check could not load',
  'check-slow': 'The security check took too long',
  'bot-check': 'The security check did not pass',
  network: 'The guest’s connection could not reach the server',
  'price-changed': 'The price changed while they were on the page',
  'extras-changed': 'An extra service was no longer available',
  'room-unavailable': 'The room was taken before they sent',
  'slow-down': 'Too many tries in a minute',
  maintenance: 'The site was in maintenance',
  invalid: 'The inquiry was refused (dates or rooms needed a second look)',
} as const
export type SendProblem = keyof typeof SEND_PROBLEMS
export const SEND_PROBLEM_KEYS = Object.keys(SEND_PROBLEMS) as SendProblem[]
/** The guest pages, in the order a guest usually goes through them. `furthest` of a visitor is the highest one reached. */
export const PAGE_STEPS = ['home', 'explore', 'rooms', 'services', 'packages', 'results', 'review', 'sent'] as const
export type PageKey = (typeof PAGE_STEPS)[number]
export const PAGE_LABEL: Record<PageKey, string> = { home: 'Home', explore: 'Explore', rooms: 'Rooms', services: 'Transfers and activities', packages: 'Packages', results: 'Available rooms', review: 'Review and send', sent: 'Inquiry sent' }
/** The path of each guest page, so the site can say which page a guest is on. Anything else is not recorded. */
export const PAGE_OF_PATH: Record<string, PageKey> = { '/': 'home', '/explore': 'explore', '/rooms': 'rooms', '/transfers': 'services', '/activities': 'services', '/request': 'services', '/packages': 'packages', '/package': 'packages', '/results': 'results', '/review': 'review', '/sent': 'sent' }
/** How long anonymous activity is kept. */
export const ACTIVITY_DAYS = 90
export const ACTIVITY_MAX_BATCH = 25
/** The most rows the "where guests came from" table shows. */
const SOURCE_ROWS = 12
/** The most one visitor can add in a day (so a script cannot fill the database). */
export const ACTIVITY_DAY_CAP = 400

/** One thing a guest did, as sent by the site. */
export interface ActivityIn {
  kind: ActivityKind
  at?: number                 // when it happened on the guest's device; the server uses its own clock when this is missing or far off
  page?: PageKey
  roomId?: string
  checkIn?: string; checkOut?: string; adults?: number; kids?: number; rooms?: number
  /** pesos: for a 'price' event, the cheapest room's total on the results page (page 'results') or the guest's total on the review page (page 'review') */
  total?: number
  /** for 'send_fail': why Send did not go through */ reason?: SendProblem
}
/** One kept row. `staff` marks a search made by signed-in staff checking rooms for a guest. `src` is where the guest came from (see source.ts). */
export interface ActivityRow extends ActivityIn { at: number; visitor: string; staff: boolean; src?: string }

const DAY = 86_400_000
const dayOf = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10)
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)

export interface Journey { visitor: string; label: string; staff: boolean; first: number; last: number; furthest: PageKey; sent: boolean; pages: PageKey[]; searches: { checkIn: string; checkOut: string; adults: number; kids: number; rooms: number; none?: boolean }[]; viewed: string[]; picked: string[]; /** the last page they were on */ leftAt: PageKey; /** the prices they saw: cheapest room on the results page, their total on the review page */ price: { from?: number; total?: number }; /** times they pressed Send */ tries: number; /** the reasons Send did not go through, each once */ problems: SendProblem[]; /** where they came from, as first seen */ src: string }
export interface ActivityReport {
  visitors: number; searchers: number; sentCount: number
  /** guests who searched dates and never sent an inquiry */ notSent: number
  /** how many visitors reached each page or went further */ funnel: { page: PageKey; label: string; n: number }[]
  /** searched check-in dates, most searched first */ topDates: { date: string; n: number }[]
  /** where guests who searched and did not send stopped (the last page they were on) */ stoppedAt: { page: PageKey; label: string; n: number }[]
  /** the middle total guests who did not send saw on the review page, and how many saw one */ reviewTotal: { median: number; n: number }
  /** guests who pressed Send; how many of them never got an inquiry through; and why Send failed (guests per reason) */
  sendTrouble: { pressed: number; stuck: number; reasons: { reason: SendProblem; label: string; n: number }[] }
  /** dates guests searched when no room was free, most searched first */ noRooms: { checkIn: string; checkOut: string; n: number }[]
  byMonth: { month: string; n: number }[]
  lead: { median: number; average: number; buckets: { label: string; n: number }[] }
  pax: { label: string; n: number }[]
  nights: { label: string; n: number }[]
  rooms: { roomId: string; viewed: number; picked: number }[]
  /** where guests came from: visitors, how many searched dates, and how many sent an inquiry (most visitors first; the least common are joined as "other") */
  sources: { src: string; label: string; visitors: number; searched: number; sent: number }[]
  /** the hours of the day guests are on the site (Manila time): visitors, searches and inquiries in each hour, added up over the period */
  byHour: { hour: number; visitors: number; searched: number; sent: number }[]
  journeys: Journey[]
}

const LEADS: { label: string; max: number }[] = [
  { label: 'Same day or before', max: 0 }, { label: '1–7 days', max: 7 }, { label: '8–14 days', max: 14 }, { label: '15–30 days', max: 30 },
  { label: '1–2 months', max: 60 }, { label: '2–3 months', max: 90 }, { label: '3–6 months', max: 180 }, { label: 'More than 6 months', max: Infinity },
]

/** Turn the kept rows into the report. `onlyNotSent` limits the date and room charts to guests who did not send an inquiry. */
export function activityReport(rows: ActivityRow[], opts: { staff: 'exclude' | 'only' | 'all'; onlyNotSent: boolean; journeys?: number }): ActivityReport {
  const use = rows.filter((r) => (opts.staff === 'all' ? true : opts.staff === 'only' ? r.staff : !r.staff)).sort((a, b) => a.at - b.at)
  const by = new Map<string, ActivityRow[]>()
  for (const r of use) { const l = by.get(r.visitor); if (l) l.push(r); else by.set(r.visitor, [r]) }
  const js: Journey[] = []
  let n = 0
  for (const [visitor, list] of by) {
    n++
    const pages: PageKey[] = []; let furthest = 0
    const j: Journey = { visitor, label: `Guest ${String(n).padStart(3, '0')}`, staff: list.some((r) => r.staff), first: list[0].at, last: list[list.length - 1].at, furthest: 'home', sent: false, pages, searches: [], viewed: [], picked: [], leftAt: 'home', price: {}, tries: 0, problems: [], src: list.find((r) => r.src)?.src ?? '' }
    for (const r of list) {
      if (r.kind === 'page' && r.page) { if (pages[pages.length - 1] !== r.page) pages.push(r.page); furthest = Math.max(furthest, PAGE_STEPS.indexOf(r.page)) }
      else if (r.kind === 'search' && r.checkIn && r.checkOut) { const s = { checkIn: r.checkIn, checkOut: r.checkOut, adults: r.adults ?? 1, kids: r.kids ?? 0, rooms: r.rooms ?? 1 }; if (!j.searches.some((x) => JSON.stringify(x) === JSON.stringify(s))) j.searches.push(s); furthest = Math.max(furthest, PAGE_STEPS.indexOf('results')) }
      else if (r.kind === 'no_rooms' && r.checkIn && r.checkOut) {   // the dates showed no free room: mark that search (adding it when the search itself was not seen)
        const key = (x: { checkIn: string; checkOut: string; adults: number; kids: number; rooms: number }) => JSON.stringify([x.checkIn, x.checkOut, x.adults, x.kids, x.rooms])
        const s = { checkIn: r.checkIn, checkOut: r.checkOut, adults: r.adults ?? 1, kids: r.kids ?? 0, rooms: r.rooms ?? 1 }
        const had = j.searches.find((x) => key(x) === key(s)); if (had) had.none = true; else j.searches.push({ ...s, none: true })
      }
      else if (r.kind === 'price' && r.total != null) { if (r.page === 'results') j.price.from = r.total; else if (r.page === 'review') j.price.total = r.total }
      else if (r.kind === 'send_try') j.tries++
      else if (r.kind === 'send_fail' && r.reason && !j.problems.includes(r.reason)) j.problems.push(r.reason)
      else if (r.kind === 'room_view' && r.roomId && !j.viewed.includes(r.roomId)) j.viewed.push(r.roomId)
      else if (r.kind === 'room_pick' && r.roomId && !j.picked.includes(r.roomId)) j.picked.push(r.roomId)
      else if (r.kind === 'sent') { j.sent = true; furthest = PAGE_STEPS.length - 1 }
    }
    j.furthest = PAGE_STEPS[furthest]; j.leftAt = pages[pages.length - 1] ?? 'home'
    js.push(j)
  }
  const searchers = js.filter((j) => j.searches.length)
  const counted = opts.onlyNotSent ? js.filter((j) => !j.sent) : js
  // the dates a guest searched: each distinct stay once per guest, so one guest trying again and again does not count as many
  const stays = counted.flatMap((j) => j.searches.map((s) => ({ ...s, seen: j.last })))
  const leadFor = (j: Journey, s: { checkIn: string }) => between(dayOf(j.first), s.checkIn)
  const leads = counted.flatMap((j) => j.searches.map((s) => leadFor(j, s))).sort((a, b) => a - b), m = leads.length
  const tally = (xs: string[]) => { const t = new Map<string, number>(); for (const x of xs) t.set(x, (t.get(x) ?? 0) + 1); return t }
  const buckets = LEADS.map((b) => ({ label: b.label, n: 0 })); for (const d of leads) buckets[LEADS.findIndex((b) => d <= b.max)].n++
  const pax = tally(stays.map((s) => { const g = s.adults + s.kids; return g >= 8 ? '8 or more guests' : g === 1 ? '1 guest' : `${g} guests` }))
  const nightN = tally(stays.map((s) => { const k = Math.max(1, between(s.checkIn, s.checkOut)); return k >= 7 ? '7+ nights' : k === 1 ? '1 night' : `${k} nights` }))
  const order = (labels: string[], t: Map<string, number>) => labels.map((label) => ({ label, n: t.get(label) ?? 0 })).filter((x) => x.n > 0)
  const roomT = new Map<string, { viewed: number; picked: number }>()
  for (const j of counted) { for (const id of j.viewed) { const e = roomT.get(id) ?? { viewed: 0, picked: 0 }; e.viewed++; roomT.set(id, e) } for (const id of j.picked) { const e = roomT.get(id) ?? { viewed: 0, picked: 0 }; e.picked++; roomT.set(id, e) } }
  const noneT = new Map<string, { checkIn: string; checkOut: string; n: number }>()   // each stay once per guest
  for (const j of counted) for (const x of j.searches) if (x.none) { const k = `${x.checkIn}|${x.checkOut}`; const e = noneT.get(k) ?? { checkIn: x.checkIn, checkOut: x.checkOut, n: 0 }; e.n++; noneT.set(k, e) }
  const srcT = new Map<string, { visitors: number; searched: number; sent: number }>()
  for (const j of js) { const k = j.src || 'unknown'; const e = srcT.get(k) ?? { visitors: 0, searched: 0, sent: 0 }; e.visitors++; if (j.searches.length) e.searched++; if (j.sent) e.sent++; srcT.set(k, e) }
  const srcRows = [...srcT].map(([src, v]) => ({ src, label: src === 'unknown' ? 'Not known (before source tracking)' : sourceLabel(src), ...v })).sort((a, b) => b.visitors - a.visitors || (a.src < b.src ? -1 : 1))
  const sources = srcRows.length > SOURCE_ROWS ? [...srcRows.slice(0, SOURCE_ROWS - 1), srcRows.slice(SOURCE_ROWS - 1).reduce((a, r) => ({ ...a, visitors: a.visitors + r.visitors, searched: a.searched + r.searched, sent: a.sent + r.sent }), { src: 'more', label: 'Other links', visitors: 0, searched: 0, sent: 0 })] : srcRows
  const hourOf = (ms: number) => new Date(ms + 8 * 3_600_000).getUTCHours()
  const hourV = Array.from({ length: 24 }, () => ({ v: new Set<string>(), s: new Set<string>(), k: new Set<string>() }))
  for (const r of use) { const h = hourV[hourOf(r.at)]; h.v.add(r.visitor); if (r.kind === 'search') h.s.add(r.visitor); if (r.kind === 'sent') h.k.add(r.visitor) }
  const byHour = hourV.map((h, hour) => ({ hour, visitors: h.v.size, searched: h.s.size, sent: h.k.size }))
  const dateT = tally(stays.map((s) => s.checkIn)), monthT = tally(stays.map((s) => s.checkIn.slice(0, 7)))
  return {
    visitors: js.length, searchers: searchers.length, sentCount: js.filter((j) => j.sent).length,
    notSent: searchers.filter((j) => !j.sent).length,
    funnel: PAGE_STEPS.map((page, i) => ({ page, label: PAGE_LABEL[page], n: js.filter((j) => PAGE_STEPS.indexOf(j.furthest) >= i || (j.pages.includes(page))).length })),
    topDates: [...dateT].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10).map(([date, c]) => ({ date, n: c })),
    stoppedAt: PAGE_STEPS.map((page) => ({ page, label: PAGE_LABEL[page], n: searchers.filter((j) => !j.sent && j.leftAt === page).length })).filter((x) => x.n > 0),
    reviewTotal: (() => { const v = searchers.filter((j) => !j.sent && j.price.total != null).map((j) => j.price.total!).sort((a, b) => a - b), k = v.length; return { median: k ? (k % 2 ? v[(k - 1) / 2] : Math.round((v[k / 2 - 1] + v[k / 2]) / 2)) : 0, n: k } })(),
    sendTrouble: { pressed: js.filter((j) => j.tries > 0).length, stuck: js.filter((j) => (j.tries > 0 || j.problems.length > 0) && !j.sent).length, reasons: SEND_PROBLEM_KEYS.map((reason) => ({ reason, label: SEND_PROBLEMS[reason], n: js.filter((j) => j.problems.includes(reason)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n) },
    noRooms: [...noneT.values()].sort((a, b) => b.n - a.n || (a.checkIn < b.checkIn ? -1 : 1)).slice(0, 10),
    byMonth: [...monthT].sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, c]) => ({ month, n: c })),
    lead: { median: m ? (m % 2 ? leads[(m - 1) / 2] : Math.round((leads[m / 2 - 1] + leads[m / 2]) / 2)) : 0, average: m ? +(leads.reduce((s, d) => s + d, 0) / m).toFixed(1) : 0, buckets },
    pax: order(['1 guest', '2 guests', '3 guests', '4 guests', '5 guests', '6 guests', '7 guests', '8 or more guests'], pax),
    nights: order(['1 night', '2 nights', '3 nights', '4 nights', '5 nights', '6 nights', '7+ nights'], nightN),
    rooms: [...roomT].map(([roomId, v]) => ({ roomId, ...v })).sort((a, b) => b.viewed + b.picked - (a.viewed + a.picked)),
    sources, byHour,
    journeys: js.sort((a, b) => b.last - a.last).slice(0, opts.journeys ?? 200),
  }
}
