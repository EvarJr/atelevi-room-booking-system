import { useEffect, useRef, useState } from 'react'
import { ChevronDown, X, Check, Car, Compass, Sparkles, ChevronLeft, ChevronRight, ShieldCheck, CalendarDays, Users, UserRound, Pencil } from 'lucide-react'
import { fromDay, fmtShort, fmtWeekday, toDay } from '@atelevi/domain/dates'
import { fromPrice, ageTotal, bandLabel, bandText, capParts, paxFits, pricedBands, sizeText, transferFees, describeExtra, isPackage, optionTotal, suggestedCounts, suggestedQty, type ExtraLine, type ExtraPick, type Service, type ServiceOption } from '@atelevi/domain/services'
import { bundleServiceIds } from '@atelevi/domain/bundles'
import { services, bundleOf, extrasOf, partyPax, packageIncluded } from '../state'
import { search, patchSearch } from '../state'
import type { RoomSelection } from '@atelevi/domain/types'
import { Button, Modal, Photo, peso, toast } from '../ui'
import { guestsText, nightsText, t } from '../i18n'

export const KIND_ICON = { transfer: Car, activity: Compass, other: Sparkles } as const
/** "for 2 to 10 people" in the guest's language, or '' when the option has no limit. */
export const limitText = (o: Pick<ServiceOption, 'minPax' | 'maxPax'>): string =>
  o.minPax && o.maxPax ? (o.minPax === o.maxPax ? t('for {n} people', { n: o.minPax }) : t('for {from} to {to} people', { from: o.minPax, to: o.maxPax })) : o.maxPax ? t('for up to {n} people', { n: o.maxPax }) : o.minPax ? t('for at least {n} people', { n: o.minPax }) : ''
export const priceText = (o: ServiceOption, pax?: number) => o.basis === 'flat' && o.caps?.length ? (() => { const parts = pax ? capParts(o, pax)! : undefined, low = [...o.caps].sort((a, b) => a.upTo - b.upTo)[0]; return parts ? (parts.length === 1 && parts[0].n <= parts[0].upTo ? t('{price} for up to {n} people', { price: peso(parts[0].price), n: parts[0].upTo }) : t('{price} for your group of {n}', { price: peso(parts.reduce((n, x) => n + x.price, 0)), n: pax! })) : t('From {price} for up to {n} people', { price: peso(low.price), n: low.upTo }) })() : o.basis === 'age' ? t('By age') : o.basis === 'person' ? t('{price} per person', { price: peso(o.price) }) : o.basis === 'unit' ? t('{price} per {unit}', { price: peso(o.price), unit: o.unitLabel || t('unit') }) : t('{price} for the group', { price: peso(o.price) })
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }

interface Draft {
  optionId: string; ups: Record<string, number>; ways: 1 | 2; upWays: Record<string, 1 | 2>; qty: number; persons: number; date: string; time: string; detail: string
  airport: string; flight: string; date2: string; time2: string; airport2: string; flight2: string
  adults: number; kids45: number; kids3: number; foreignIds: number
  counts: Record<string, number>
}

const SEEN_KEY = 'atelevi.offerSeen'   // the "add to your stay?" pop-up is shown once per visit
const HIDE_KEY = 'atelevi.hiddenExtras'
const readHidden = (): string[] => { try { const v = JSON.parse(sessionStorage.getItem(HIDE_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
const saveHidden = (l: string[]) => { try { sessionStorage.setItem(HIDE_KEY, JSON.stringify(l)) } catch { /* private mode: it is only a convenience */ } }
/** The lowest price a guest would pay for one of this service's options, to show as "From". */
export { fromPrice }

/** "Suggested for your stay": one bubble per service the super admin offers, in a row that slides sideways. A guest can hide a bubble
 *  with the x, or open it to read everything about the service full screen and add it. Prices are fixed; staff confirm availability in the chat. */
export function ExtrasPanel({ selection }: { selection: RoomSelection[] }) {
  const cat = services.use(), s = search.use()
  const [open, setOpen] = useState<string | null>(null), [hidden, setHidden] = useState<string[]>(readHidden)
  const row = useRef<HTMLDivElement>(null)
  const [offer, setOffer] = useState(false)
  // the first time a guest reaches the review page in a visit, the other services pop up once, like an offer (not when they came to book services only)
  useEffect(() => {
    if (s.noRoom || !cat.services.length || s.extras.length) return
    let seen = false; try { seen = sessionStorage.getItem(SEEN_KEY) === '1' } catch { /* private mode: show it */ }
    if (seen) return
    const timer = setTimeout(() => { setOffer(true); try { sessionStorage.setItem(SEEN_KEY, '1') } catch { /* only a convenience */ } }, 900)
    return () => clearTimeout(timer)
  }, [s.noRoom, cat.services.length])   // eslint-disable-line react-hooks/exhaustive-deps
  // "Request this" on a service card lands here with that service's choices already open
  useEffect(() => { if (s.openService && cat.services.some((x) => x.id === s.openService)) { setOpen(s.openService); patchSearch({ openService: '' }) } }, [s.openService, cat.services])
  if (!cat.services.length) return null
  const pax = partyPax(s, selection), priced = extrasOf(s, selection), included = packageIncluded(s, selection)
  const isIn = (l: ExtraLine) => included.has(`${l.serviceId}/${l.optionId}`)
  const own = priced?.lines.filter((l) => !isIn(l)) ?? []
  const dates = Array.from({ length: toDay(s.checkOut) - toDay(s.checkIn) + (s.noRoom ? 0 : 1) }, (_, i) => fromDay(toDay(s.checkIn) + i))
  const remove = (l: ExtraLine) => patchSearch({ extras: s.extras.filter((p) => !(p.serviceId === l.serviceId && p.optionId === l.optionId && (p.date ?? undefined) === l.date)) })
  const add = (picks: ExtraPick | ExtraPick[]) => {
    const list = Array.isArray(picks) ? picks : [picks], key = (x: ExtraPick) => `${x.serviceId}/${x.optionId}/${x.date ?? ''}`
    patchSearch({ extras: [...s.extras.filter((x) => !list.some((p) => key(x) === key(p))), ...list] }) // the same option on the same day is replaced, never doubled
    setOpen(null); toast(s.noRoom ? t('Added to your request. It is now in your price.') : t('Added to your stay. It is now in your price breakdown.'))
    setTimeout(() => { const el = document.querySelector<HTMLElement>('.price-panel'); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('price-flash'); void el.offsetWidth; el.classList.add('price-flash') }, 250)
  }
  const hide = (id: string) => { const next = [...hidden, id]; setHidden(next); saveHidden(next) }
  const showAll = () => { setHidden([]); saveHidden([]) }
  // the services a package is made of are already in it: they are not offered again as extras
  const inPackage = bundleOf(s) ? bundleServiceIds(bundleOf(s)!) : new Set<string>(), offered = cat.services.filter((sv) => !inPackage.has(sv.id))
  const shown = offered.filter((sv) => !hidden.includes(sv.id)), hiddenCount = offered.length - shown.length
  if (bundleOf(s) && !offered.length && !own.length) return null // everything is already in the package
  const slide = (dir: -1 | 1) => row.current?.scrollBy({ left: dir * Math.max(240, row.current.clientWidth * 0.8), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  const current = cat.services.find((x) => x.id === open)
  return (
    <section className="panel extras-panel" data-tour="extras" aria-labelledby="extras-h">
      <div className="extras-head">
        <h2 id="extras-h">{s.noRoom ? t('Choose your services') : t('Suggested for your stay')}</h2>
        {hiddenCount > 0 && <button type="button" className="link-btn" onClick={showAll}>{t('Show {n} hidden', { n: hiddenCount })}</button>}
      </div>
      <p className="muted-note">{t('Optional. Prices are fixed. We confirm availability with you in the chat.')}</p>
      {own.length > 0 && (
        <ul className="extra-added">
          {own.map((l) => (
            <li key={`${l.serviceId}/${l.optionId}/${l.date ?? ''}`}>
              <Check size={15} />
              <span><b>{l.service}: {l.option}</b>{describeExtra(l, fmtShort, clock).map((x) => <small key={x}>{x}</small>)}</span>
              <strong>{peso(l.amount)}</strong>
              <button type="button" className="icon-btn" aria-label={t('Remove {name}', { name: l.option })} onClick={() => remove(l)}><X size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <div className="bubbles">
          {shown.length > 1 && <button type="button" className="bubbles__nav bubbles__nav--prev" aria-label={t('Previous')} onClick={() => slide(-1)}><ChevronLeft size={20} /></button>}
          <div className="bubbles__row" ref={row} tabIndex={0} role="list" aria-label={t('Suggested for your stay')}>
            {shown.map((sv) => {
              const Icon = KIND_ICON[sv.kind], from = fromPrice(sv), n = priced?.lines.filter((l) => l.serviceId === sv.id).length ?? 0
              return (
                <article className="bubble" role="listitem" key={sv.id}>
                  <button type="button" className="bubble__open" onClick={() => setOpen(sv.id)} aria-label={t('See details of {name}', { name: sv.name })}>
                    {sv.photo ? <span className={`bubble__frame ${frameKind(sv)}`} style={frameStyle(sv)}><Photo src={sv.photo} alt="" focus={sv.photoFocus} className="bubble__photo" /></span> : <span className="bubble__photo bubble__photo--icon"><Icon size={34} /></span>}
                    <span className="bubble__body">
                      <b>{sv.name}</b>
                      {sv.tagline && <small>{sv.tagline}</small>}
                      <span className="bubble__foot">{from > 0 ? <em>{t('From {price}', { price: peso(from) })}</em> : <em />}{n > 0 ? <span className="bubble__added"><Check size={13} /> {t('Added')}</span> : <span className="bubble__more">{t('See details')}</span>}</span>
                    </span>
                  </button>
                  <button type="button" className="bubble__x" aria-label={t('Hide {name}', { name: sv.name })} onClick={() => hide(sv.id)}><X size={15} /></button>
                </article>
              )
            })}
          </div>
          {shown.length > 1 && <button type="button" className="bubbles__nav bubbles__nav--next" aria-label={t('Next')} onClick={() => slide(1)}><ChevronRight size={20} /></button>}
        </div>
      )}
      {own.length > 0 && <p className="extras-sum">{t('Extras so far')}: <strong>{peso(own.reduce((n, l) => n + l.amount, 0))}</strong> · {nightsText(toDay(s.checkOut) - toDay(s.checkIn))}</p>}
      {current && <ServiceSheet service={current} pax={pax} dates={dates} onAdd={add} onClose={() => setOpen(null)} />}
      {offer && !current && <OfferPopup services={shown.slice(0, 3)} onOpen={(id) => { setOffer(false); setOpen(id) }} onClose={() => setOffer(false)} />}
    </section>
  )
}

/** The other services, as a pop-up the first time a guest reaches the review page. Optional, prices are fixed, nothing is charged. */
function OfferPopup({ services: list, onOpen, onClose }: { services: Service[]; onOpen: (id: string) => void; onClose: () => void }) {
  if (!list.length) return null
  return (
    <Modal title={t('Add to your stay?')} onClose={onClose}>
      <p className="muted-note">{t('Optional. Prices are fixed. We confirm availability with you in the chat.')}</p>
      <div className="offer-pop">
        {list.map((sv) => {
          const Icon = KIND_ICON[sv.kind], from = fromPrice(sv)
          return (
            <button type="button" className="offer-pop__card" key={sv.id} onClick={() => onOpen(sv.id)}>
              <span className="offer-pop__media">{sv.photo ? <Photo src={sv.photo} alt="" focus={sv.photoFocus} /> : <Icon size={34} aria-hidden="true" />}</span>
              <b>{sv.name}</b>
              {sv.tagline && <small>{sv.tagline}</small>}
              <span className="offer-pop__foot">{from > 0 ? <em>{t('From {price}', { price: peso(from) })}</em> : <em />}<span>{t('See details')}</span></span>
            </button>
          )
        })}
      </div>
      <div className="offer-pop__actions"><Button variant="ghost" onClick={onClose}>{t('Maybe later')}</Button></div>
    </Modal>
  )
}

/** Everything about one service, full screen, with the form to add it at the bottom. */
/** How a service picture is framed: as a chosen shape, as the whole picture, or (older setting) cropped to the standard frame. */
const shaped = (sv: Service) => !!sv.photoRatio && sv.photoRatio !== 'whole'
const frameKind = (sv: Service) => (shaped(sv) ? 'is-shaped' : sv.photoRatio === 'whole' || !sv.photoFocus ? 'is-whole' : '')
const frameStyle = (sv: Service) => (shaped(sv) ? { aspectRatio: sv.photoRatio } : undefined)
const NONE = '\u0000' // every category closed

function ServiceSheet({ service: sv, pax, dates, onAdd, onClose }: { service: Service; pax: number; dates: string[]; onAdd: (p: ExtraPick | ExtraPick[]) => void; onClose: () => void }) {
  const Icon = KIND_ICON[sv.kind], close = useRef<HTMLButtonElement>(null)
  // the parent hands a fresh onClose on every render, so it is read through a ref: the effect must run once, or every keystroke in a field would send focus back to the close button
  const closeRef = useRef(onClose); closeRef.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'; close.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', k)
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = overflow; prev?.focus?.() }
  }, [])
  const fees = sv.kind === 'transfer' && sv.fees ? [sv.fees.lateFee > 0 && sv.fees.lateAfter && `${t('Late arrival')} ${sv.fees.lateAfter} +${peso(sv.fees.lateFee)}`, sv.fees.foreignIdFee > 0 && `${t('Foreign ID')} +${peso(sv.fees.foreignIdFee)} ${t('per head')}`].filter(Boolean) : []
  return (
    <div className="svc-sheet" role="dialog" aria-modal="true" aria-label={sv.name}>
      <div className="svc-sheet__bar"><b>{sv.name}</b><button ref={close} type="button" className="svc-sheet__close" aria-label={t('Close')} onClick={onClose}><X size={20} /></button></div>
      <div className="svc-sheet__scroll">
        <div className="svc-sheet__inner">
          <div className="svc-grid">
            <aside className="svc-aside">
              {sv.photo ? <div className={`svc-sheet__frame ${frameKind(sv)}`} style={frameStyle(sv)}><Photo src={sv.photo} alt={sv.name} focus={sv.photoFocus} className="svc-sheet__photo" /></div> : <div className="svc-sheet__photo svc-sheet__photo--icon"><Icon size={48} /></div>}
              <h2>{sv.name}</h2>
              {sv.tagline && <p className="svc-sheet__tag">{sv.tagline}</p>}
              {sv.description && <p className="svc-sheet__desc">{sv.description}</p>}
              {(sv.airports.length > 0 || fees.length > 0) && (
                <dl className="svc-facts">
                  {sv.airports.length > 0 && <><dt>{t('Airports and jetties')}</dt><dd>{sv.airports.join(', ')}</dd></>}
                  {fees.length > 0 && <><dt>{t('Extra charges')}</dt><dd>{fees.join(' · ')}</dd></>}
                </dl>
              )}
              <p className="svc-fact svc-fact--soft"><ShieldCheck size={16} aria-hidden="true" /> {t('Prices are fixed. We confirm availability with you in the chat before anything is final.')}</p>
            </aside>
            <section className="svc-main" aria-label={t('Add it to your stay')}>
              <ExtraForm service={sv} pax={pax} dates={dates} onAdd={onAdd} />
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}

/** What the guest already told us on this page, shown once so the form never asks it again. Contact details can be fixed right here. */
function BookingSummary({ dates, needContact }: { dates: string[]; needContact: boolean }) {
  const c = search.use(), who = guestsText(c.adults, c.kids)
  // contact details are optional here, only for a faster reply: the full details are asked for in the chat. The fields stay open while the guest types; Done closes them
  const [open, setOpen] = useState(false), hasContact = !!(c.contactName.trim() || c.contactPhone.trim())
  return (
    <div className="from-booking">
      <p className="from-booking__title"><Check size={14} aria-hidden="true" /> {c.noRoom ? t('From your request. No need to type these again.') : t('From your booking. No need to type these again.')}</p>
      <ul className="from-booking__chips">
        <li><CalendarDays size={15} aria-hidden="true" />{fmtShort(dates[0])} – {fmtShort(dates[dates.length - 1])}</li>
        <li><Users size={15} aria-hidden="true" />{who}</li>
        {needContact && !open && hasContact && <li><UserRound size={15} aria-hidden="true" />{c.contactName}{c.contactPhone ? ` · ${c.contactPhone}` : ''}</li>}
      </ul>
      {needContact && !open && <p className="from-booking__note">{t('Your full details are only asked for in the chat. You can add your name and number here for a faster reply.')}</p>}
      {needContact && !open && <button type="button" className="link-btn" onClick={() => setOpen(true)}><Pencil size={13} aria-hidden="true" /> {hasContact ? t('Change contact') : t('Add contact details (optional)')}</button>}
      {needContact && open && (
        <div className="extra-fields from-booking__fields">
          <label className="input-label">{t('Lead guest name')} <span className="opt">({t('optional')})</span><input value={c.contactName} autoComplete="name" onChange={(e) => patchSearch({ contactName: e.target.value.slice(0, 80) })} /></label>
          <label className="input-label">{t('CP# (mobile number)')} <span className="opt">({t('optional')})</span><input type="tel" inputMode="tel" autoComplete="tel" value={c.contactPhone} onChange={(e) => patchSearch({ contactPhone: e.target.value.slice(0, 30) })} /></label>
          <label className="input-label extra-wide">Email <span className="opt">({t('optional')})</span><input type="email" inputMode="email" autoComplete="email" value={c.contactEmail} onChange={(e) => patchSearch({ contactEmail: e.target.value.slice(0, 120) })} /></label>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('Done')}</Button>
        </div>
      )}
    </div>
  )
}

function ExtraForm({ service: sv, pax, dates, onAdd }: { service: Service; pax: number; dates: string[]; onAdd: (p: ExtraPick | ExtraPick[]) => void }) {
  const q = search.get()
  const [d, setD] = useState<Draft>({
    optionId: '', ups: {}, ways: 2, upWays: {}, qty: 1, persons: pax, date: dates[0], time: '', detail: '', airport: '', flight: '', date2: dates[dates.length - 1], time2: '', airport2: '', flight2: '',
    adults: q.adults, kids45: q.kids.filter((a) => a >= 4 && a <= 5).length, kids3: q.kids.filter((a) => a <= 3).length, foreignIds: 0, counts: {},
  })
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))
  // upgrades add to the chosen trip and never replace it; a service that has only upgrades lists them as ordinary options
  const standalone = !sv.options.some((x) => !x.upgrade)
  const o = sv.options.find((x) => x.id === d.optionId && (standalone || !x.upgrade))
  const upgrades = standalone ? [] : sv.options.filter((x) => x.upgrade), chosenUps = upgrades.filter((x) => d.ups[x.id] !== undefined)
  const groupOf = (x: ServiceOption) => x.category?.trim() ?? ''
  const upGroups = [...new Set(upgrades.map(groupOf).filter(Boolean))]
  const singles = sv.options.filter((x) => !isPackage(x) && (standalone || !x.upgrade)), packs = sv.options.filter((x) => isPackage(x) && (standalone || !x.upgrade))
  // headings set by the super admin, in the order they first appear; options without one come last. No headings set = one plain list.
  const cats = singles.some((x) => x.category?.trim()) ? [...new Set(singles.map((x) => x.category?.trim() ?? ''))].sort((a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0)).map((name) => ({ name, items: singles.filter((x) => (x.category?.trim() ?? '') === name) })) : []
  // the categories are a dropdown, so a long list of variants takes one line; it opens on the category of what is selected
  const [catSel, setCatSel] = useState<string | null>(null) // null = the default one is open; NONE = all closed
  const opened = useRef<string | null>(null)
  // a guest who opens a group of options: bring the group to the middle of the screen, or if it is taller than the screen, its first option to the top, so they never have to hunt for it
  useEffect(() => {
    const id = opened.current; if (!id) return
    opened.current = null
    const el = document.getElementById(id); if (!el) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const tall = el.getBoundingClientRect().height > window.innerHeight * 0.7
    el.style.scrollMarginTop = '96px'
    el.scrollIntoView({ block: tall ? 'start' : 'center', behavior: calm ? 'auto' : 'smooth' })
  }, [catSel])
  const shownCat = catSel ?? cats.find((c) => c.items.some((x) => x.id === d.optionId))?.name ?? cats[0]?.name ?? ''
  const transfer = sv.kind === 'transfer', both = transfer && o?.leg === 'both'
  const airportIn = (x: ServiceOption) => sv.airports.length === 1 ? sv.airports[0] : sv.airports.find((a) => { const w = a.toLowerCase().split(/[\s,-]+/)[0]; return w.length > 2 && x.name.toLowerCase().includes(w) }) ?? ''
  const pickOption = (x: ServiceOption) => set({ airport: transfer ? airportIn(x) : '', airport2: transfer ? airportIn(x) : '', counts: x.basis === 'age' ? suggestedCounts(x.ages, q.adults, q.kids) : {}, ways: x.wayDefault ?? 2, optionId: x.id, qty: suggestedQty(x, pax), date: transfer && x.leg === 'departure' ? dates[dates.length - 1] : dates[0] })
  useEffect(() => { if (sv.options.length === 1 && !d.optionId) pickOption(sv.options[0]) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const people = o?.basis === 'age' ? Object.values(d.counts).reduce((n, v) => n + v, 0) : 0
  const joining = !o || o.basis === 'unit' ? 0 : o.basis === 'age' ? people : o.basis === 'person' ? d.persons : pax
  const need = !o ? t('Choose one option first.') : o.basis !== 'unit' && joining > 0 && !paxFits(o, joining) ? t('This option is {limit}.', { limit: limitText(o) }) : o.basis === 'age' && (people < 1 || people > pax) ? (people < 1 ? t('Choose how many people.') : t('That is more people than your booking has.')) : sv.askDate && !d.date ? t('Choose a date.') : ''
  const base = o ? (o.basis === 'age' ? ageTotal(pricedBands(o, people, d.counts), d.counts) * (o.perWay ? d.ways : 1) : optionTotal(o, o.basis === 'person' ? d.persons : pax, d.qty, d.ways)) : 0
  const fees = o ? transferFees(sv, o, { time: d.time, foreignIds: d.foreignIds }) : []
  /** An upgrade priced per way starts with the same trip as what was chosen above: a round trip takes it both ways, a one way arrival or departure takes it one way
   *  (and a per-way service follows its own one way / both ways switch). The guest can change it. Otherwise the super admin's own start applies. */
  const upWay = (x: ServiceOption): 1 | 2 => d.upWays[x.id] ?? (o?.leg === 'both' ? 2 : o?.leg ? 1 : o?.perWay ? d.ways : x.wayDefault ?? 2)
  const upTotal = chosenUps.reduce((n, x) => n + optionTotal(x, x.basis === 'person' ? d.persons : pax, d.ups[x.id], upWay(x)), 0)
  const total = base + fees.reduce((n, f) => n + f.amount, 0) + upTotal
  const row = (x: ServiceOption) => (
    <label className={`extra-opt ${d.optionId === x.id ? 'is-on' : ''} `} key={x.id}>
      <input type="radio" name={`opt-${sv.id}`} checked={d.optionId === x.id} onChange={() => pickOption(x)} />
      <span className="extra-opt__text"><b>{x.name}</b>{x.note && <small>{x.note}</small>}{limitText(x) && x.basis !== 'unit' && <small>{limitText(x)}</small>}{isPackage(x) && <small className="extra-opt__inc">{t('Includes')}: {x.includes.join(', ')}</small>}{x.basis === 'age' && x.headRates?.length ? <>{[...x.headRates].sort((a, b) => a.from - b.from).map((r, k) => <small key={k} className="extra-opt__size">{sizeText(r)}: {peso(r.price)} {t('each')}</small>)}{x.ages.filter((a) => a.rule).map((a) => <small key={a.id}>{bandLabel(a)}: {t('free')}</small>)}</> : null}{x.basis === 'age' && !x.headRates?.length && <small>{x.ages.map((a) => `${bandLabel(a)}: ${a.price ? peso(a.price) : t('free')}`).join(' · ')}</small>}{x.basis === 'flat' && (x.caps?.length ?? 0) > 1 && <small>{[...x.caps!].sort((a, b) => a.upTo - b.upTo).map((c) => `${t('Up to {n} people', { n: c.upTo })}: ${peso(c.price)}`).join(' · ')}</small>}{x.basis === 'flat' && capParts(x, pax)!.length > 1 && <small>{t('Your group of {n} is more than the biggest size covers, so it is split: {parts}.', { n: pax, parts: capParts(x, pax)!.map((p) => `${p.n} ${t('people')} ${peso(p.price)}`).join(' + ') })}</small>}{x.basis === 'age' && !x.headRates?.length && (x.sizes ?? []).map((z, k) => <small key={k} className="extra-opt__size">{sizeText(z)}: {x.ages.map((a) => `${a.label} ${(z.prices[a.id] ?? a.price) ? peso(z.prices[a.id] ?? a.price) : t('free')}`).join(' · ')}</small>)}</span>
      <span className="extra-opt__price">{priceText(x, pax)}{x.perWay ? ` ${t('per way')}` : ''}</span>
    </label>
  )
  const dateSel = (value: string, on: (v: string) => void, label = t('Date')) => <label className="input-label">{label}<select value={value} onChange={(e) => on(e.target.value)}>{dates.map((x) => <option key={x} value={x}>{fmtWeekday(x)}{x === dates[0] ? ` · ${t('check-in')}` : x === dates[dates.length - 1] ? ` · ${t('check-out')}` : ''}</option>)}</select></label>
  const airportField = (value: string, on: (v: string) => void) => sv.airports.length
    ? <label className="input-label">{t('Airport')}<select value={value} onChange={(e) => on(e.target.value)}><option value="">{t('Choose…')}</option>{sv.airports.map((a) => <option key={a}>{a}</option>)}</select></label>
    : <label className="input-label">{t('Airport')}<input value={value} maxLength={40} onChange={(e) => on(e.target.value)} /></label>
  const num = (label: string, key: 'adults' | 'kids45' | 'kids3' | 'foreignIds') => <label className="input-label">{label}<input type="number" inputMode="numeric" min={0} max={50} value={d[key]} onChange={(e) => set({ [key]: Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))) } as Partial<Draft>)} /></label>
  const stepper = (label: string, value: number, min: number, max: number, on: (n: number) => void) => (
    <label className="input-label">{label}
      <span className="stepper-inline"><button type="button" aria-label={t('Fewer')} disabled={value <= min} onClick={() => on(value - 1)}>−</button><b aria-live="polite">{value}</b><button type="button" aria-label={t('More')} disabled={value >= max} onClick={() => on(value + 1)}>+</button></span>
    </label>
  )
  const ageSteppers = o?.basis === 'age' ? pricedBands(o, people, d.counts).map((a) => <div className="extra-age" key={a.id}>{stepper(bandLabel(a), d.counts[a.id] ?? 0, 0, 50, (n) => set({ counts: { ...d.counts, [a.id]: n } }))}<small>{a.price ? t('{price} each', { price: peso(a.price) }) : t('free')}</small></div>) : null
  // an upgrade in a pick-one group works like a radio (taking it drops the others in its group); one with no group is a checkbox that stands alone
  const toggleUp = (x: ServiceOption) => setD((v) => {
    const ups = { ...v.ups }
    if (ups[x.id] !== undefined) delete ups[x.id]
    else { if (groupOf(x)) for (const y of upgrades) if (groupOf(y) === groupOf(x)) delete ups[y.id]; ups[x.id] = suggestedQty(x, pax) }
    const upWays = { ...v.upWays }; delete upWays[x.id]   // it starts from the trip chosen above (upWay), until the guest changes it
    return { ...v, ups, upWays }
  })
  // priced per way: one button flips between one way and both ways (both to start with unless the super admin set it otherwise)
  const waysPick = (label: string, value: 1 | 2, on: (w: 1 | 2) => void) => (
    <button type="button" role="switch" aria-checked={value === 2} aria-label={`${label}: ${value === 2 ? t('Both ways') : t('One way')}`} className={`ways-toggle ${value === 2 ? 'on' : ''}`} onClick={() => on(value === 2 ? 1 : 2)}>
      <i aria-hidden="true" /><span>{value === 2 ? t('Both ways') : t('One way')}</span>
    </button>
  )
  const upRow = (x: ServiceOption) => (
    <label className={`extra-opt ${d.ups[x.id] !== undefined ? 'is-on' : ''}`} key={x.id}>
      <input type={groupOf(x) ? 'radio' : 'checkbox'} name={groupOf(x) ? `up-${sv.id}-${groupOf(x)}` : undefined} checked={d.ups[x.id] !== undefined} onChange={() => toggleUp(x)} onClick={() => { if (groupOf(x) && d.ups[x.id] !== undefined) toggleUp(x) }} />
      <span className="extra-opt__text"><b>{x.name}</b>{x.note && <small>{x.note}</small>}{limitText(x) && x.basis !== 'unit' && <small>{limitText(x)}</small>}</span>
      <span className="extra-opt__price">+ {priceText(x, pax)}{x.perWay ? ` ${t('per way')}` : ''}</span>
    </label>
  )
  const build = (): ExtraPick[] => { const m = buildOne(o!, d.optionId, d.qty, d.ways); return [m, ...chosenUps.map((x) => buildOne(x, x.id, d.ups[x.id], upWay(x)))] }
  const buildOne = (o: ServiceOption, optionId: string, qty: number, ways: 1 | 2 = 2): ExtraPick => ({
    serviceId: sv.id, optionId, ...(o.perWay ? { ways } : {}),
    ...(o.basis === 'unit' ? { qty } : {}), ...(o.basis === 'person' && sv.kind === 'activity' && d.persons !== pax ? { persons: d.persons } : {}),
    ...(sv.askDate ? { date: d.date } : {}), ...(sv.askTime && d.time ? { time: d.time } : {}),
    ...(o.basis === 'age' ? { counts: Object.fromEntries(Object.entries(d.counts).filter(([, n]) => n > 0)) } : {}),
    ...(transfer ? { airport: d.airport, ...(d.flight.trim() ? { flight: d.flight.trim() } : {}), ...(o.basis === 'age' ? {} : { adults: d.adults, kids45: d.kids45, kids3: d.kids3 }), foreignIds: d.foreignIds,
      ...(both ? { date2: d.date2, ...(d.time2 ? { time2: d.time2 } : {}), airport2: d.airport2, ...(d.flight2.trim() ? { flight2: d.flight2.trim() } : {}) } : {}) } : {}),
    ...(!transfer && sv.detailLabel && d.detail.trim() ? { detail: d.detail.trim() } : {}),
  })
  const c = search.use()
  return (
    <div className="extra-form">
      <BookingSummary dates={dates} needContact={transfer || sv.kind === 'activity'} />
      <h3 className="extra-h">{t('What is offered')}</h3>
      {singles.length > 0 && (cats.length > 0
        ? cats.length === 1
          ? <div className="extra-group" role="radiogroup" aria-label={`${sv.name} ${cats[0].name}`}><h4>{cats[0].name || t('Other options')}</h4>{cats[0].items.map(row)}</div>
          : <div className="extra-cats">{cats.map((c, i) => { const isOpen = c.name === shownCat, hasSel = !!o && c.items.includes(o); return (
              <section className={`extra-cat ${isOpen ? 'is-open' : ''}`} key={c.name}>
                <button type="button" className="extra-cat__head" aria-expanded={isOpen} aria-controls={`cat-${sv.id}-${i}`} onClick={() => { opened.current = isOpen ? null : `cat-${sv.id}-${i}`; setCatSel(isOpen ? NONE : c.name) }}>
                  <b>{c.name || t('Other options')}</b><small>{hasSel ? `${t('Selected')}: ${o!.name}` : `${c.items.length} ${c.items.length === 1 ? t('option') : t('options')}`}</small><ChevronDown size={18} aria-hidden="true" />
                </button>
                {isOpen && <div id={`cat-${sv.id}-${i}`} className="extra-group" role="radiogroup" aria-label={`${sv.name} ${c.name}`}>{c.items.map(row)}</div>}
              </section>) })}</div>
        : <div className="extra-group" role="radiogroup" aria-label={sv.name}>{packs.length > 0 && <h4>{t('Single options')}</h4>}{singles.map(row)}</div>)}
      {upgrades.length > 0 && <div className="extra-group" aria-label={`${sv.name} ${t('Upgrade service')}`}><h4>{t('Upgrade service')} <span className="opt">({t('optional, added to your trip')})</span></h4>
        {upgrades.filter((x) => !groupOf(x)).map(upRow)}
        {upGroups.map((g) => <div key={g} role="radiogroup" aria-label={g}><h5 className="extra-subgroup">{g} <span className="opt">({t('choose one')})</span></h5>{upgrades.filter((x) => groupOf(x) === g).map(upRow)}</div>)}
        {chosenUps.filter((x) => x.basis === 'unit' || x.perWay).map((x) => <div className="extra-fields" key={x.id}>{x.basis === 'unit' && stepper(`${x.name}: ${t('How many {unit}s', { unit: x.unitLabel || t('unit') })}`, d.ups[x.id], 1, x.maxQty, (n) => set({ ups: { ...d.ups, [x.id]: n } }))}{x.perWay && waysPick(`${x.name}: ${t('Trip')}`, upWay(x), (w) => set({ upWays: { ...d.upWays, [x.id]: w } }))}</div>)}</div>}
      {packs.length > 0 && <div className="extra-group" role="radiogroup" aria-label={`${sv.name} ${t('packages')}`}><h4>{t('Packages')}</h4>{packs.map(row)}</div>}
      {sv.kind === 'transfer' && sv.fees && (sv.fees.lateFee > 0 || sv.fees.foreignIdFee > 0) && <p className="muted-note extra-fees">{t('Extra charges')}: {[sv.fees.lateFee > 0 && sv.fees.lateAfter && `${t('Late arrival')} ${sv.fees.lateAfter} +${peso(sv.fees.lateFee)}`, sv.fees.foreignIdFee > 0 && `${t('Foreign ID')} +${peso(sv.fees.foreignIdFee)} ${t('per head')}`].filter(Boolean).join(' · ')}</p>}
      {o && (
        <>
          {o.perWay && waysPick(`${t('Trip')}`, d.ways, (w) => set({ ways: w }))}
          {transfer ? (
            <>
              <p className="from-booking__note extra-optional">{t('Flight details are optional. Add them now if you have them, or send them in the chat: we confirm everything with you there.')}</p>
              <fieldset className="extra-leg"><legend>{o.leg === 'departure' ? t('Departure (return flight)') : t('Arrival')}</legend>
                <div className="extra-fields">
                  {airportField(d.airport, (v) => set({ airport: v }))}
                  <label className="input-label">{t('Flight #')}<input value={d.flight} maxLength={20} onChange={(e) => set({ flight: e.target.value })} /></label>
                  {dateSel(d.date, (v) => set({ date: v }))}
                  <label className="input-label">{t('Time')}<input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} /></label>
                </div>
              </fieldset>
              {both && (
                <fieldset className="extra-leg"><legend>{t('Departure (return flight)')}</legend>
                  <div className="extra-fields">
                    {airportField(d.airport2, (v) => set({ airport2: v }))}
                    <label className="input-label">{t('Flight #')}<input value={d.flight2} maxLength={20} onChange={(e) => set({ flight2: e.target.value })} /></label>
                    {dateSel(d.date2, (v) => set({ date2: v }))}
                    <label className="input-label">{t('Time')}<input type="time" value={d.time2} onChange={(e) => set({ time2: e.target.value })} /></label>
                  </div>
                </fieldset>
              )}
              <fieldset className="extra-leg"><legend>{t('Who is travelling')}</legend>
                {o.basis === 'age'
                  ? <div className="extra-fields">{ageSteppers}{num(t('Foreign ID holders'), 'foreignIds')}</div>
                  : <div className="extra-fields extra-fields--4">{num(t('Adults'), 'adults')}{num(t('Kids (4-5 years old)'), 'kids45')}{num(t('Kids below 3'), 'kids3')}{num(t('Foreign ID holders'), 'foreignIds')}</div>}
              </fieldset>
              {o.basis === 'unit' && <div className="extra-fields">{stepper(t('How many {unit}s', { unit: o.unitLabel || t('unit') }), d.qty, 1, o.maxQty, (n) => set({ qty: n }))}</div>}
            </>
          ) : (
            <div className="extra-fields">
              {sv.askDate && <div className="extra-wide">{dateSel(d.date, (v) => set({ date: v }))}</div>}
              {sv.askTime && <label className="input-label">{t('Time (optional)')}<input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} /></label>}
              {o.basis === 'age' && ageSteppers}
              {o.basis === 'person' && sv.kind === 'activity' && stepper(t('No. of person'), d.persons, 1, pax, (n) => set({ persons: n }))}
              {o.basis === 'unit' && stepper(t('How many {unit}s', { unit: o.unitLabel || t('unit') }), d.qty, 1, o.maxQty, (n) => set({ qty: n }))}
              {sv.detailLabel && <label className="input-label extra-wide">{sv.detailLabel} <span className="opt">({t('optional')})</span><input value={d.detail} maxLength={80} onChange={(e) => set({ detail: e.target.value })} /></label>}
            </div>
          )}
        </>
      )}
      <div className="extra-foot">
        <span>{o ? <>{t('Adds')} <strong>{peso(total)}</strong>{o.basis === 'person' && <small> · {d.persons} {t('pax')}</small>}</> : need}{o && need && <small className="extra-need"> {need}</small>}{fees.map((f) => <small key={f.label} className="extra-fee">{f.label} +{peso(f.amount)}</small>)}</span>
        <Button disabled={Boolean(need)} onClick={() => onAdd(build())}>{search.get().noRoom ? t('Add to my request') : t('Add to my stay')}</Button>
      </div>
    </div>
  )
}
