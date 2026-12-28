import { t } from '../i18n'

/** One thing to point at on a page: what it is, and what the guest can do with it. */
export interface PageStop { sel: string; /** another thing that stays bright with it */ also?: string; text: () => string }
export interface ResolvedStop { el: HTMLElement; also: HTMLElement | null; text: string; whole?: HTMLElement }

const BOOKING_FORM: PageStop = { sel: '[data-tour="bookingform"]', text: () => t('Optional details: your name and mobile number help us prepare your booking faster. You can leave this empty.') }
const SEND = (what: string): PageStop => ({ sel: '.tour-send', text: () => t('Send {what} opens Messenger or WhatsApp with your message ready. Nothing is charged.', { what }) })
const PRICE: PageStop = { sel: '.price-panel', text: () => t('The price breakdown and your total. This is the real price from our current rates.') }

/** What each guest page has, top to bottom. A stop whose thing is not on the screen (a menu hidden on a phone, an empty list) is skipped. */
export const PAGE_STOPS: Record<string, PageStop[]> = {
  '/': [
    { sel: '[data-tour="checkin"]', text: () => t('Here you pick your check-in and check-out dates. Tap it and a calendar opens. Try it!') },
    { sel: '[data-tour="guests"]', text: () => t('Here you say how many adults, kids and rooms you need. Add the age of each kid so the price is right.') },
    { sel: '.tour-search', text: () => t('Tap Search rooms to see which rooms are free on your dates, with the price for your whole stay.') },
    { sel: '.desktop-nav', text: () => t('The menu: Rooms, Tour Packages (a room plus a transfer or an activity, at a saving), Transfer & Activities (airport transfers, tours and activities) and Explore.') },
    { sel: '[data-tour="lang"]', text: () => t('Switch between English and Tagalog here.') },
  ],
  '/rooms': [
    { sel: '.results-head', text: () => t('All our rooms. Choose your dates first to see which ones are free.') },
    { sel: '.room-tile', text: () => t('Each room shows who it sleeps and its price. Tap a room to see its photos and what it has.') },
  ],
  '/results': [
    { sel: '.search-panel', text: () => t('Change your dates, guests or rooms here at any time. The list updates by itself.') },
    { sel: '.filter-panel', text: () => t('Filters: show only free rooms, ground or lower floor, or the cheapest first.') },
    { sel: '[data-tour="bestfit"]', text: () => t('Best fit: sets of rooms for the number of rooms you asked for. Try Select these rooms.') },
    { sel: '[data-tour="rooms"]', text: () => t('The rooms. Each card shows the price per night and the total for your stay. Tap Select to add a room, or the photo to see details.') },
    { sel: '[data-tour="selection"]', text: () => t('Your selection: the rooms you chose, who sleeps in each, the price breakdown and the total. Use + and − to move guests between rooms.') },
    { sel: '.tour-review', text: () => t('When you are happy with your rooms, tap Review and send.') },
  ],
  '/review': [
    { sel: '.review-layout .panel', text: () => t('Your stay: the dates, the guests and the rooms. Tap Edit if something is not right.') },
    BOOKING_FORM,
    PRICE,
    SEND(t('inquiry')),
  ],
  '/packages': [
    { sel: '[data-tour="packages"]', text: () => t('Packages: a room plus a transfer or an activity, with the saving already in the price. Tap “Customize your date and pax for this package” on the one you like.') },
  ],
  '/package': [
    { sel: '[data-tour="pkgdates"]', text: () => t('Your dates and guests. Check them before you choose a room.') },
    { sel: '[data-tour="pkgchoice"]', text: () => t('This package lets you choose what is included. Pick one in each group.') },
    { sel: '[data-tour="pkgcombos"]', text: () => t('Suggested rooms for your group. Tap Select these rooms to take them together.') },
    { sel: '[data-tour="pkgrooms"]', text: () => t('The rooms that are free for your whole stay with this package. Tap Select room on the one you want.') },
    { sel: '[data-tour="pkgproceed"]', text: () => t('Your package total. When the rooms are chosen, tap Proceed.') },
  ],
  '/transfers': [
    { sel: '[data-tour="services"]', text: () => t('Airport and jetty transfers. Tap Request this on the one you want, and choose the details.') },
  ],
  '/activities': [
    { sel: '[data-tour="services"]', text: () => t('Tours, boat trips and activities. Tap Request this on the one you want, and choose the details.') },
  ],
  '/request': [
    { sel: '[data-tour="reqwhen"]', text: () => t('When and who: the first and last day, the adults, and the age of each kid.') },
    { sel: '[data-tour="reqchoice"]', text: () => t('This package lets you choose what is included. Pick one in each group.') },
    { sel: '[data-tour="extras"]', text: () => t('The services you can add. Tap one to see its choices and add it to your request.') },
    BOOKING_FORM,
    PRICE,
    SEND(t('request')),
  ],
  '/explore': [],
}

const shown = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getBoundingClientRect().width > 0 && (el as HTMLElement).getBoundingClientRect().height > 0

/** Parts of a page that have a friendlier description than their heading alone. */
const SECTION_HINTS: [string, () => string][] = [
  ['.hero', () => t('The top of the page: what Atelevi offers and where it is.')],
  ['.highlights', () => t('Why guests like staying with us.')],
  ['.home-offers', () => t('Packages and services you can book. Tap one to see what is included and the price.')],
  ['.reviews', () => t('What past guests say about their stay.')],
  ['.how-grid', () => t('How booking works: pick your dates, send your inquiry, and staff confirm by chat. No online payment on this site.')],
  ['.faq', () => t('Answers to common questions. Tap a question to open it.')],
  ['.popular-grid', () => t('Some of our rooms with the starting price per night. Tap one, or See all rooms, to choose your dates.')],
  ['.amenity-grid', () => t('What you get with your stay.')],
  ['.svc-steps', () => t('How requesting a service works.')],
]
const SECTIONS = 'main section, main .band, .explore-hero, .svc-hero, .package-hero'
const headingOf = (el: HTMLElement) => el.querySelector<HTMLElement>('h1, h2')

/** The sections of the page (every part with a heading), so the tour covers the whole page and not only the top. */
function sectionStops(taken: HTMLElement[]): ResolvedStop[] {
  const all = [...document.querySelectorAll<HTMLElement>(SECTIONS)].filter((el) => shown(el) && !el.hidden && !el.closest('[hidden]'))
  const keep = all.filter((el) => !taken.some((x) => x === el || x.contains(el) || el.contains(x)) && !all.some((o) => o !== el && o.contains(el)))
  return keep.map((el) => {
    const h = headingOf(el); const title = h?.textContent?.trim() ?? ''
    const hint = SECTION_HINTS.find(([sel]) => el.matches(sel) || el.querySelector(sel))
    const text = hint ? hint[1]() : title ? t('This part of the page is "{title}". Scroll and read it, or tap anything inside it.', { title }) : ''
    const tall = el.getBoundingClientRect().height > window.innerHeight * 0.7
    return { el: tall && h ? h : el, also: null, text }
  }).filter((x) => x.text)
}

/** The stops of this page that are on the screen right now, top to bottom. */
export function pageStops(path: string): ResolvedStop[] {
  const out: ResolvedStop[] = []
  for (const s of PAGE_STOPS[path] ?? []) {
    const el = document.querySelector(s.sel)
    if (shown(el)) out.push({ el, also: s.also ? document.querySelector<HTMLElement>(s.also) : null, text: s.text() })
  }
  const top = (x: ResolvedStop) => x.el.getBoundingClientRect().top + window.scrollY
  // the named stops come first, in the order written; the other sections follow, top to bottom
  out.push(...sectionStops(out.map((x) => x.el)).sort((a, b) => top(a) - top(b)))
  // the same part can be reached twice (a stop inside a stop): keep the first
  const uniq = out.filter((x, i) => out.findIndex((y) => y.el === x.el) === i)
  return uniq
}
