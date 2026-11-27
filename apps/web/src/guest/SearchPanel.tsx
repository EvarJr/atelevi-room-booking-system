import { useState } from 'react'
import { CalendarDays, ChevronDown, CircleHelp, Search, ShieldCheck, Sparkles, Users, X } from 'lucide-react'
import { patchSearch, search } from '../state'
import { fmtRange, nightsBetween } from '@atelevi/domain/dates'
import { Button, Counter, go } from '../ui'
import { DatePicker } from './DatePicker'

export const guestsText = (adults: number, kids: number[]) => `${adults} adult${adults > 1 ? 's' : ''}${kids.length ? `, ${kids.length} kid${kids.length > 1 ? 's' : ''}` : ''}`
const MAX_ADULTS = 100, MAX_KIDS = 30

export function SearchPanel({ compact = false, onDone }: { compact?: boolean; onDone?: () => void }) {
  const s = search.use()
  const [dateOpen, setDateOpen] = useState(false)
  const [guestOpen, setGuestOpen] = useState(false)
  const [error, setError] = useState('')

  const reset = { selected: [] as string[], split: {} }
  const setKids = (n: number) => patchSearch({ kids: n > s.kids.length ? [...s.kids, ...Array(n - s.kids.length).fill(8)] : s.kids.slice(0, n), ...reset })
  const submit = () => {
    if (!s.checkIn || !s.checkOut) { setError('Choose your check-in and check-out dates first.'); setDateOpen(true); return }
    setError(''); onDone?.(); go('/results')
  }
  return (
    <div className={`search-panel ${compact ? 'search-panel--compact' : ''}`}>
      {!compact && (
        <div className="search-panel__heading">
          <div><span className="eyebrow">Find your room</span><h2>When are you coming?</h2></div>
          <span className="best-rate"><ShieldCheck size={18} /> Clear, real prices</span>
        </div>
      )}
      <div className="search-grid">
        <button className="field" onClick={() => { setDateOpen(!dateOpen); setGuestOpen(false) }} aria-expanded={dateOpen}>
          <CalendarDays /><span><small>Check-in to check-out</small><strong>{s.checkIn && s.checkOut ? `${fmtRange(s.checkIn, s.checkOut)} · ${nightsBetween(s.checkIn, s.checkOut)} nights` : 'Choose dates'}</strong></span><ChevronDown />
        </button>
        <button className="field" onClick={() => { setGuestOpen(!guestOpen); setDateOpen(false) }} aria-expanded={guestOpen}>
          <Users /><span><small>Guests</small><strong>{guestsText(s.adults, s.kids)}</strong></span><ChevronDown />
        </button>
        <label className="field promo-field"><Sparkles /><span><small>Promo code</small><input placeholder="Optional" value={s.promo} onChange={(e) => patchSearch({ promo: e.target.value.toUpperCase() })} /></span></label>
        <Button onClick={submit}><Search size={19} /> Search rooms</Button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {dateOpen && <DatePicker checkIn={s.checkIn} checkOut={s.checkOut} onClose={() => setDateOpen(false)} onApply={(a, b) => { patchSearch({ checkIn: a, checkOut: b, ...reset }); setDateOpen(false) }} />}
      {guestOpen && (
        <div className="guest-popover popover" role="dialog" aria-label="Who is staying?">
          <div className="popover__head"><strong>Who is staying?</strong><button className="icon-button" aria-label="Close" onClick={() => setGuestOpen(false)}><X size={19} /></button></div>
          <Counter label="Adults" hint="Age 18 and up" value={s.adults} min={1} max={MAX_ADULTS} setValue={(n) => patchSearch({ adults: n, ...reset })} />
          <Counter label="Kids" hint="Age 0 to 17" value={s.kids.length} max={MAX_KIDS} setValue={setKids} />
          {s.kids.map((age, i) => (
            <label className="age-field" key={i}>Kid {i + 1} age
              <select value={age} onChange={(e) => patchSearch({ kids: s.kids.map((k, j) => j === i ? Number(e.target.value) : k), ...reset })}>
                {Array.from({ length: 18 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'Under 1' : n}</option>)}
              </select>
            </label>
          ))}
          <p>Extra persons are added per room on the next page, if a room needs them.</p>
          <Button onClick={() => setGuestOpen(false)}>Apply guests</Button>
        </div>
      )}
      {!compact && <p className="helper"><CircleHelp size={15} /> Prices are real and include everything shown in the breakdown.</p>}
    </div>
  )
}
