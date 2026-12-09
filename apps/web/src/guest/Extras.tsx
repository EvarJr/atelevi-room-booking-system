import { useState } from 'react'
import { Plus, X, Check, Car, Compass, Sparkles } from 'lucide-react'
import { fromDay, fmtWeekday, toDay } from '@atelevi/domain/dates'
import { isPackage, optionTotal, suggestedQty, type ExtraLine, type ExtraPick, type Service, type ServiceOption } from '@atelevi/domain/services'
import { services, extrasOf, paxOf } from '../state'
import { search, patchSearch } from '../state'
import type { RoomSelection } from '@atelevi/domain/types'
import { Button, Photo, peso } from '../ui'
import { nightsText, t } from '../i18n'

const KIND_ICON = { transfer: Car, activity: Compass, other: Sparkles } as const
const priceText = (o: ServiceOption) => o.basis === 'person' ? t('{price} per person', { price: peso(o.price) }) : o.basis === 'unit' ? t('{price} per {unit}', { price: peso(o.price), unit: o.unitLabel || t('unit') }) : t('{price} for the group', { price: peso(o.price) })
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }

interface Draft { optionId: string; qty: number; date: string; time: string; detail: string }

/** "Add to your stay": the services a super admin offers. Prices are fixed; staff confirm availability in the chat. */
export function ExtrasPanel({ selection }: { selection: RoomSelection[] }) {
  const cat = services.use(), s = search.use()
  const [open, setOpen] = useState<string | null>(null)
  if (!cat.services.length) return null
  const pax = paxOf(selection), priced = extrasOf(s, selection)
  const dates = Array.from({ length: toDay(s.checkOut) - toDay(s.checkIn) + 1 }, (_, i) => fromDay(toDay(s.checkIn) + i))
  const linesOf = (id: string): ExtraLine[] => priced?.lines.filter((l) => l.serviceId === id) ?? []
  const remove = (l: ExtraLine) => patchSearch({ extras: s.extras.filter((p) => !(p.serviceId === l.serviceId && p.optionId === l.optionId && (p.date ?? undefined) === l.date)) })
  const add = (p: ExtraPick) => {
    const key = (x: ExtraPick) => `${x.serviceId}/${x.optionId}/${x.date ?? ''}`
    patchSearch({ extras: [...s.extras.filter((x) => key(x) !== key(p)), p] }) // the same option on the same day is replaced, never doubled
    setOpen(null)
  }
  return (
    <section className="panel extras-panel" aria-labelledby="extras-h">
      <h2 id="extras-h">{t('Add to your stay')}</h2>
      <p className="muted-note">{t('Optional. Prices are fixed. We confirm availability with you in the chat.')}</p>
      {cat.services.map((sv) => {
        const Icon = KIND_ICON[sv.kind], mine = linesOf(sv.id), isOpen = open === sv.id
        return (
          <div className={`extra-card ${isOpen ? 'is-open' : ''}`} key={sv.id}>
            <div className="extra-card__head">
              {sv.photo ? <Photo src={sv.photo} alt="" zoom={false} className="extra-card__photo" /> : <span className="extra-card__icon"><Icon size={22} /></span>}
              <div><strong>{sv.name}</strong><small>{sv.tagline}</small></div>
              <Button variant={isOpen ? 'ghost' : 'secondary'} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : sv.id)}>{isOpen ? t('Close') : <><Plus size={16} /> {t('Add')}</>}</Button>
            </div>
            {mine.length > 0 && (
              <ul className="extra-added">
                {mine.map((l) => (
                  <li key={`${l.optionId}/${l.date ?? ''}`}>
                    <Check size={15} />
                    <span><b>{l.option}</b>{l.date && ` · ${fmtWeekday(l.date)}`}{l.time && ` · ${clock(l.time)}`}{l.basis === 'unit' && l.qty > 1 && ` · ${l.qty} ${l.unitLabel || t('unit')}s`}{l.basis === 'person' && ` · ${l.qty} ${t('pax')}`}{l.detail && <small>{l.detailLabel}: {l.detail}</small>}</span>
                    <strong>{peso(l.amount)}</strong>
                    <button type="button" className="icon-btn" aria-label={t('Remove {name}', { name: l.option })} onClick={() => remove(l)}><X size={16} /></button>
                  </li>
                ))}
              </ul>
            )}
            {isOpen && <ExtraForm service={sv} pax={pax} dates={dates} onAdd={add} />}
          </div>
        )
      })}
      {priced && <p className="extras-sum">{t('Extras so far')}: <strong>{peso(priced.total)}</strong> · {nightsText(toDay(s.checkOut) - toDay(s.checkIn))}</p>}
    </section>
  )
}

function ExtraForm({ service: sv, pax, dates, onAdd }: { service: Service; pax: number; dates: string[]; onAdd: (p: ExtraPick) => void }) {
  const [d, setD] = useState<Draft>({ optionId: '', qty: 1, date: dates[0], time: '', detail: '' })
  const o = sv.options.find((x) => x.id === d.optionId)
  const singles = sv.options.filter((x) => !isPackage(x)), packs = sv.options.filter(isPackage)
  const pickOption = (x: ServiceOption) => setD({ ...d, optionId: x.id, qty: suggestedQty(x, pax) })
  const need = !o ? t('Choose one option first.') : sv.askDate && !d.date ? t('Choose a date.') : ''
  const row = (x: ServiceOption) => (
    <label className={`extra-opt ${d.optionId === x.id ? 'is-on' : ''}`} key={x.id}>
      <input type="radio" name={`opt-${sv.id}`} checked={d.optionId === x.id} onChange={() => pickOption(x)} />
      <span className="extra-opt__text"><b>{x.name}</b>{x.note && <small>{x.note}</small>}{isPackage(x) && <small className="extra-opt__inc">{t('Includes')}: {x.includes.join(', ')}</small>}</span>
      <span className="extra-opt__price">{priceText(x)}</span>
    </label>
  )
  return (
    <div className="extra-form">
      {sv.description && <p className="muted-note">{sv.description}</p>}
      {singles.length > 0 && <div className="extra-group" role="radiogroup" aria-label={sv.name}>{packs.length > 0 && <h4>{t('Single options')}</h4>}{singles.map(row)}</div>}
      {packs.length > 0 && <div className="extra-group" role="radiogroup" aria-label={`${sv.name} ${t('packages')}`}><h4>{t('Packages')}</h4>{packs.map(row)}</div>}
      {o && (
        <div className="extra-fields">
          {sv.askDate && <label className="input-label">{t('Date')}<select value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })}>{dates.map((x) => <option key={x} value={x}>{fmtWeekday(x)}</option>)}</select></label>}
          {sv.askTime && <label className="input-label">{t('Time (optional)')}<input type="time" value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} /></label>}
          {o.basis === 'unit' && (
            <label className="input-label">{t('How many {unit}s', { unit: o.unitLabel || t('unit') })}
              <span className="stepper-inline"><button type="button" aria-label={t('Fewer')} disabled={d.qty <= 1} onClick={() => setD({ ...d, qty: d.qty - 1 })}>−</button><b aria-live="polite">{d.qty}</b><button type="button" aria-label={t('More')} disabled={d.qty >= o.maxQty} onClick={() => setD({ ...d, qty: d.qty + 1 })}>+</button></span>
            </label>
          )}
          {sv.detailLabel && <label className="input-label extra-wide">{sv.detailLabel} <span className="opt">({t('optional')})</span><input value={d.detail} maxLength={80} onChange={(e) => setD({ ...d, detail: e.target.value })} /></label>}
        </div>
      )}
      <div className="extra-foot">
        <span>{o ? <>{t('Adds')} <strong>{peso(optionTotal(o, pax, d.qty))}</strong>{o.basis === 'person' && <small> · {pax} {t('pax')}</small>}</> : need}</span>
        <Button disabled={Boolean(need)} onClick={() => onAdd({ serviceId: sv.id, optionId: d.optionId, ...(o!.basis === 'unit' ? { qty: d.qty } : {}), ...(sv.askDate ? { date: d.date } : {}), ...(sv.askTime && d.time ? { time: d.time } : {}), ...(sv.detailLabel && d.detail.trim() ? { detail: d.detail.trim() } : {}) })}>{t('Add to my stay')}</Button>
      </div>
    </div>
  )
}
