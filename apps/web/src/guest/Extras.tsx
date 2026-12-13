import { useEffect, useRef, useState } from 'react'
import { X, Check, Car, Compass, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react'
import { fromDay, fmtShort, fmtWeekday, toDay } from '@atelevi/domain/dates'
import { ageTotal, bandText, pricedBands, sizeText, transferFees, describeExtra, isPackage, optionTotal, suggestedCounts, suggestedQty, type ExtraLine, type ExtraPick, type Service, type ServiceOption } from '@atelevi/domain/services'
import { services, extrasOf, paxOf } from '../state'
import { search, patchSearch } from '../state'
import type { RoomSelection } from '@atelevi/domain/types'
import { Button, Photo, peso, toast } from '../ui'
import { nightsText, t } from '../i18n'

const KIND_ICON = { transfer: Car, activity: Compass, other: Sparkles } as const
const priceText = (o: ServiceOption) => o.basis === 'age' ? t('By age') : o.basis === 'person' ? t('{price} per person', { price: peso(o.price) }) : o.basis === 'unit' ? t('{price} per {unit}', { price: peso(o.price), unit: o.unitLabel || t('unit') }) : t('{price} for the group', { price: peso(o.price) })
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }

interface Draft {
  optionId: string; qty: number; persons: number; date: string; time: string; detail: string
  airport: string; flight: string; date2: string; time2: string; airport2: string; flight2: string
  adults: number; kids45: number; kids3: number; foreignIds: number
  counts: Record<string, number>
}

const HIDE_KEY = 'atelevi.hiddenExtras'
const readHidden = (): string[] => { try { const v = JSON.parse(sessionStorage.getItem(HIDE_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
const saveHidden = (l: string[]) => { try { sessionStorage.setItem(HIDE_KEY, JSON.stringify(l)) } catch { /* private mode: it is only a convenience */ } }
/** The lowest price a guest would pay for one of this service's options, to show as "From". */
const fromPrice = (sv: Service): number => {
  const all = sv.options.flatMap((o) => o.basis === 'age' ? o.ages.map((a) => a.price) : [o.price]).filter((n) => n > 0)
  return all.length ? Math.min(...all) : 0
}

/** "Suggested for your stay": one bubble per service the super admin offers, in a row that slides sideways. A guest can hide a bubble
 *  with the x, or open it to read everything about the service full screen and add it. Prices are fixed; staff confirm availability in the chat. */
export function ExtrasPanel({ selection }: { selection: RoomSelection[] }) {
  const cat = services.use(), s = search.use()
  const [open, setOpen] = useState<string | null>(null), [hidden, setHidden] = useState<string[]>(readHidden)
  const row = useRef<HTMLDivElement>(null)
  if (!cat.services.length) return null
  const pax = paxOf(selection), priced = extrasOf(s, selection)
  const dates = Array.from({ length: toDay(s.checkOut) - toDay(s.checkIn) + 1 }, (_, i) => fromDay(toDay(s.checkIn) + i))
  const remove = (l: ExtraLine) => patchSearch({ extras: s.extras.filter((p) => !(p.serviceId === l.serviceId && p.optionId === l.optionId && (p.date ?? undefined) === l.date)) })
  const add = (p: ExtraPick) => {
    const key = (x: ExtraPick) => `${x.serviceId}/${x.optionId}/${x.date ?? ''}`
    patchSearch({ extras: [...s.extras.filter((x) => key(x) !== key(p)), p] }) // the same option on the same day is replaced, never doubled
    setOpen(null); toast(t('Added to your stay'))
  }
  const hide = (id: string) => { const next = [...hidden, id]; setHidden(next); saveHidden(next) }
  const showAll = () => { setHidden([]); saveHidden([]) }
  const shown = cat.services.filter((sv) => !hidden.includes(sv.id)), hiddenCount = cat.services.length - shown.length
  const slide = (dir: -1 | 1) => row.current?.scrollBy({ left: dir * Math.max(240, row.current.clientWidth * 0.8), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  const current = cat.services.find((x) => x.id === open)
  return (
    <section className="panel extras-panel" aria-labelledby="extras-h">
      <div className="extras-head">
        <h2 id="extras-h">{t('Suggested for your stay')}</h2>
        {hiddenCount > 0 && <button type="button" className="link-btn" onClick={showAll}>{t('Show {n} hidden', { n: hiddenCount })}</button>}
      </div>
      <p className="muted-note">{t('Optional. Prices are fixed. We confirm availability with you in the chat.')}</p>
      {priced && priced.lines.length > 0 && (
        <ul className="extra-added">
          {priced.lines.map((l) => (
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
                    {sv.photo ? <Photo src={sv.photo} alt="" zoom={false} className="bubble__photo" /> : <span className="bubble__photo bubble__photo--icon"><Icon size={34} /></span>}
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
      {priced && <p className="extras-sum">{t('Extras so far')}: <strong>{peso(priced.total)}</strong> · {nightsText(toDay(s.checkOut) - toDay(s.checkIn))}</p>}
      {current && <ServiceSheet service={current} pax={pax} dates={dates} onAdd={add} onClose={() => setOpen(null)} />}
    </section>
  )
}

/** Everything about one service, full screen, with the form to add it at the bottom. */
function ServiceSheet({ service: sv, pax, dates, onAdd, onClose }: { service: Service; pax: number; dates: string[]; onAdd: (p: ExtraPick) => void; onClose: () => void }) {
  const Icon = KIND_ICON[sv.kind], close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'; close.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = overflow; prev?.focus?.() }
  }, [onClose])
  const fees = sv.kind === 'transfer' && sv.fees ? [sv.fees.lateFee > 0 && sv.fees.lateAfter && `${t('Late arrival')} ${sv.fees.lateAfter} +${peso(sv.fees.lateFee)}`, sv.fees.foreignIdFee > 0 && `${t('Foreign ID')} +${peso(sv.fees.foreignIdFee)} ${t('per head')}`].filter(Boolean) : []
  return (
    <div className="svc-sheet" role="dialog" aria-modal="true" aria-label={sv.name}>
      <div className="svc-sheet__bar"><b>{sv.name}</b><button ref={close} type="button" className="svc-sheet__close" aria-label={t('Close')} onClick={onClose}><X size={20} /></button></div>
      <div className="svc-sheet__scroll">
        <div className="svc-sheet__inner">
          {sv.photo ? <Photo src={sv.photo} alt={sv.name} zoom={false} className="svc-sheet__photo" /> : <div className="svc-sheet__photo svc-sheet__photo--icon"><Icon size={56} /></div>}
          <h2>{sv.name}</h2>
          {sv.tagline && <p className="svc-sheet__tag">{sv.tagline}</p>}
          {sv.description && <p className="svc-sheet__desc">{sv.description}</p>}
          <h3>{t('What is offered')}</h3>
          <ul className="svc-list">
            {sv.options.map((o) => (
              <li key={o.id}>
                <div className="svc-list__top"><b>{o.name}</b><span>{priceText(o)}</span></div>
                {o.note && <small>{o.note}</small>}
                {isPackage(o) && <small className="extra-opt__inc">{t('Includes')}: {o.includes.join(', ')}</small>}
                {o.basis === 'age' && <small>{o.ages.map((a) => `${a.label} (${bandText(a)}): ${a.price ? peso(a.price) : t('free')}`).join(' · ')}</small>}
                {o.basis === 'age' && (o.sizes ?? []).map((z, k) => <small key={k} className="extra-opt__size">{sizeText(z)}: {o.ages.map((a) => `${a.label} ${(z.prices[a.id] ?? a.price) ? peso(z.prices[a.id] ?? a.price) : t('free')}`).join(' · ')}</small>)}
                {o.basis === 'unit' && o.capacity ? <small>{t('One {unit} takes up to {n} guests', { unit: o.unitLabel || t('unit'), n: o.capacity })}</small> : null}
              </li>
            ))}
          </ul>
          {sv.airports.length > 0 && <p className="svc-fact"><b>{t('Airports and jetties')}:</b> {sv.airports.join(', ')}</p>}
          {fees.length > 0 && <p className="svc-fact"><b>{t('Extra charges')}:</b> {fees.join(' · ')}</p>}
          <p className="svc-fact svc-fact--soft">{t('Prices are fixed. We confirm availability with you in the chat before anything is final.')}</p>
          <h3>{t('Add it to your stay')}</h3>
          <ExtraForm service={sv} pax={pax} dates={dates} onAdd={onAdd} />
        </div>
      </div>
    </div>
  )
}

function ExtraForm({ service: sv, pax, dates, onAdd }: { service: Service; pax: number; dates: string[]; onAdd: (p: ExtraPick) => void }) {
  const q = search.get()
  const [d, setD] = useState<Draft>({
    optionId: '', qty: 1, persons: pax, date: dates[0], time: '', detail: '', airport: '', flight: '', date2: dates[dates.length - 1], time2: '', airport2: '', flight2: '',
    adults: q.adults, kids45: q.kids.filter((a) => a >= 4 && a <= 5).length, kids3: q.kids.filter((a) => a <= 3).length, foreignIds: 0, counts: {},
  })
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))
  const o = sv.options.find((x) => x.id === d.optionId)
  const upgrades = sv.options.filter((x) => x.upgrade), singles = sv.options.filter((x) => !isPackage(x) && !x.upgrade), packs = sv.options.filter((x) => isPackage(x) && !x.upgrade)
  const transfer = sv.kind === 'transfer', both = transfer && o?.leg === 'both'
  const pickOption = (x: ServiceOption) => set({ counts: x.basis === 'age' ? suggestedCounts(x.ages, q.adults, q.kids) : {}, optionId: x.id, qty: suggestedQty(x, pax), date: transfer && x.leg === 'departure' ? dates[dates.length - 1] : dates[0] })
  const people = o?.basis === 'age' ? Object.values(d.counts).reduce((n, v) => n + v, 0) : 0
  const need = !o ? t('Choose one option first.') : o.basis === 'age' && (people < 1 || people > pax) ? (people < 1 ? t('Choose how many people.') : t('That is more people than your booking has.')) : sv.askDate && !d.date ? t('Choose a date.') : transfer && sv.airports.length && (!d.airport || (both && !d.airport2)) ? t('Choose the airport.') : ''
  const base = o ? (o.basis === 'age' ? ageTotal(pricedBands(o, people), d.counts) : optionTotal(o, o.basis === 'person' ? d.persons : pax, d.qty)) : 0
  const fees = o ? transferFees(sv, o, { time: d.time, foreignIds: d.foreignIds }) : []
  const total = base + fees.reduce((n, f) => n + f.amount, 0)
  const row = (x: ServiceOption) => (
    <label className={`extra-opt ${d.optionId === x.id ? 'is-on' : ''}`} key={x.id}>
      <input type="radio" name={`opt-${sv.id}`} checked={d.optionId === x.id} onChange={() => pickOption(x)} />
      <span className="extra-opt__text"><b>{x.name}</b>{x.note && <small>{x.note}</small>}{isPackage(x) && <small className="extra-opt__inc">{t('Includes')}: {x.includes.join(', ')}</small>}{x.basis === 'age' && <small>{x.ages.map((a) => `${a.label} (${bandText(a)}): ${a.price ? peso(a.price) : t('free')}`).join(' · ')}</small>}{x.basis === 'age' && (x.sizes ?? []).map((z, k) => <small key={k} className="extra-opt__size">{sizeText(z)}: {x.ages.map((a) => `${a.label} ${(z.prices[a.id] ?? a.price) ? peso(z.prices[a.id] ?? a.price) : t('free')}`).join(' · ')}</small>)}</span>
      <span className="extra-opt__price">{priceText(x)}</span>
    </label>
  )
  const dateSel = (value: string, on: (v: string) => void, label = t('Date')) => <label className="input-label">{label}<select value={value} onChange={(e) => on(e.target.value)}>{dates.map((x) => <option key={x} value={x}>{fmtWeekday(x)}</option>)}</select></label>
  const airportField = (value: string, on: (v: string) => void) => sv.airports.length
    ? <label className="input-label">{t('Airport')}<select value={value} onChange={(e) => on(e.target.value)}><option value="">{t('Choose…')}</option>{sv.airports.map((a) => <option key={a}>{a}</option>)}</select></label>
    : <label className="input-label">{t('Airport')}<input value={value} maxLength={40} onChange={(e) => on(e.target.value)} /></label>
  const num = (label: string, key: 'adults' | 'kids45' | 'kids3' | 'foreignIds') => <label className="input-label">{label}<input type="number" inputMode="numeric" min={0} max={50} value={d[key]} onChange={(e) => set({ [key]: Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))) } as Partial<Draft>)} /></label>
  const stepper = (label: string, value: number, min: number, max: number, on: (n: number) => void) => (
    <label className="input-label">{label}
      <span className="stepper-inline"><button type="button" aria-label={t('Fewer')} disabled={value <= min} onClick={() => on(value - 1)}>−</button><b aria-live="polite">{value}</b><button type="button" aria-label={t('More')} disabled={value >= max} onClick={() => on(value + 1)}>+</button></span>
    </label>
  )
  const ageSteppers = o?.basis === 'age' ? pricedBands(o, people).map((a) => <div className="extra-age" key={a.id}>{stepper(`${a.label} (${bandText(a)})`, d.counts[a.id] ?? 0, 0, 50, (n) => set({ counts: { ...d.counts, [a.id]: n } }))}<small>{a.price ? t('{price} each', { price: peso(a.price) }) : t('free')}</small></div>) : null
  const build = (): ExtraPick => ({
    serviceId: sv.id, optionId: d.optionId,
    ...(o!.basis === 'unit' ? { qty: d.qty } : {}), ...(o!.basis === 'person' && sv.kind === 'activity' && d.persons !== pax ? { persons: d.persons } : {}),
    ...(sv.askDate ? { date: d.date } : {}), ...(sv.askTime && d.time ? { time: d.time } : {}),
    ...(o!.basis === 'age' ? { counts: Object.fromEntries(Object.entries(d.counts).filter(([, n]) => n > 0)) } : {}),
    ...(transfer ? { airport: d.airport, ...(d.flight.trim() ? { flight: d.flight.trim() } : {}), ...(o!.basis === 'age' ? {} : { adults: d.adults, kids45: d.kids45, kids3: d.kids3 }), foreignIds: d.foreignIds,
      ...(both ? { date2: d.date2, ...(d.time2 ? { time2: d.time2 } : {}), airport2: d.airport2, ...(d.flight2.trim() ? { flight2: d.flight2.trim() } : {}) } : {}) } : {}),
    ...(!transfer && sv.detailLabel && d.detail.trim() ? { detail: d.detail.trim() } : {}),
  })
  const c = search.use()
  return (
    <div className="extra-form">
      {sv.description && <p className="muted-note">{sv.description}</p>}
      {singles.length > 0 && <div className="extra-group" role="radiogroup" aria-label={sv.name}>{packs.length > 0 && <h4>{t('Single options')}</h4>}{singles.map(row)}</div>}
      {upgrades.length > 0 && <div className="extra-group" role="radiogroup" aria-label={`${sv.name} ${t('Upgrade service')}`}><h4>{t('Upgrade service')}</h4>{upgrades.map(row)}</div>}
      {packs.length > 0 && <div className="extra-group" role="radiogroup" aria-label={`${sv.name} ${t('packages')}`}><h4>{t('Packages')}</h4>{packs.map(row)}</div>}
      {sv.kind === 'transfer' && sv.fees && (sv.fees.lateFee > 0 || sv.fees.foreignIdFee > 0) && <p className="muted-note extra-fees">{t('Extra charges')}: {[sv.fees.lateFee > 0 && sv.fees.lateAfter && `${t('Late arrival')} ${sv.fees.lateAfter} +${peso(sv.fees.lateFee)}`, sv.fees.foreignIdFee > 0 && `${t('Foreign ID')} +${peso(sv.fees.foreignIdFee)} ${t('per head')}`].filter(Boolean).join(' · ')}</p>}
      {o && (
        <>
          {(transfer || sv.kind === 'activity') && <p className="muted-note extra-who">{t('Lead guest')}: <b>{c.contactName || '—'}</b> · CP#: <b>{c.contactPhone || '—'}</b> · Email: <b>{c.contactEmail || '—'}</b>{!(c.contactName && c.contactPhone) && <small> {t('Fill in the Room booking form so we do not have to ask again.')}</small>}</p>}
          {transfer ? (
            <>
              <fieldset className="extra-leg"><legend>{o.leg === 'departure' ? t('Departure (return flight)') : t('Arrival')}</legend>
                <div className="extra-fields">
                  {airportField(d.airport, (v) => set({ airport: v }))}
                  <label className="input-label">{t('Flight #')} <span className="opt">({t('optional')})</span><input value={d.flight} maxLength={20} onChange={(e) => set({ flight: e.target.value })} /></label>
                  {dateSel(d.date, (v) => set({ date: v }))}
                  <label className="input-label">{t('Time (optional)')}<input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} /></label>
                </div>
              </fieldset>
              {both && (
                <fieldset className="extra-leg"><legend>{t('Departure (return flight)')}</legend>
                  <div className="extra-fields">
                    {airportField(d.airport2, (v) => set({ airport2: v }))}
                    <label className="input-label">{t('Flight #')} <span className="opt">({t('optional')})</span><input value={d.flight2} maxLength={20} onChange={(e) => set({ flight2: e.target.value })} /></label>
                    {dateSel(d.date2, (v) => set({ date2: v }))}
                    <label className="input-label">{t('Time (optional)')}<input type="time" value={d.time2} onChange={(e) => set({ time2: e.target.value })} /></label>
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
              {sv.askDate && dateSel(d.date, (v) => set({ date: v }))}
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
        <span>{o ? <>{t('Adds')} <strong>{peso(total)}</strong>{o.basis === 'person' && <small> · {d.persons} {t('pax')}</small>}</> : need}{o && need && <small className="extra-need"> {need}</small>}{fees.map((f) => <small key={f.label} className="extra-fee"> · {f.label} +{peso(f.amount)}</small>)}</span>
        <Button disabled={Boolean(need)} onClick={() => onAdd(build())}>{t('Add to my stay')}</Button>
      </div>
    </div>
  )
}
