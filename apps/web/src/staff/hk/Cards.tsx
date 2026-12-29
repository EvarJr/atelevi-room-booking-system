import { clock, fmtDuration, sizeBonus, targets } from '@atelevi/domain/housegame'
import type { CleanStatus, TurnoverRow } from '@atelevi/domain/housekeeping'
import { Check, Play, RotateCcw, Sparkles } from 'lucide-react'
import { useNow } from './theme'

const dayLabel = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** The time record while a room is being cleaned: a ring that fills towards the usual time, and a running clock. */
export function TimerRing({ startedAt, sqm }: { startedAt: number; sqm: number | null }) {
  const now = useNow(true), secs = Math.max(0, Math.floor((now - startedAt) / 1000)), t = targets(sqm), goal = t.onTime * 60, fast = t.fast * 60
  const R = 42, C = 2 * Math.PI * R, pct = Math.min(1, secs / goal), tone = secs <= fast ? 'fast' : secs <= goal ? 'ok' : 'long'
  return (
    <div className={`hk-timer hk-timer--${tone}`} role="timer" aria-label={`Cleaning for ${fmtDuration(secs)}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r={R} className="hk-timer__track" /><circle cx="50" cy="50" r={R} className="hk-timer__fill" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} /></svg>
      <div className="hk-timer__clock"><b>{clock(secs)}</b><small>{secs <= fast ? 'Lightning pace' : secs <= goal ? 'Right on time' : 'Take your time'}</small></div>
    </div>
  )
}

interface CardProps {
  r: TurnoverRow; me: string; ro: boolean; busy: boolean; cleaners: string[]; today: string
  onStart: () => void; onReady: () => void; onReopen: () => void; onCancel: () => void; onCleaner: (name: string) => void
}
const STATUS_TEXT: Record<CleanStatus, string> = { pending: 'Needs cleaning', cleaning: 'Being cleaned', ready: 'Ready' }

/** One room to turn over, with one big button for the next step. */
export function TaskCard({ r, me, ro, busy, cleaners, today, onStart, onReady, onReopen, onCancel, onCleaner }: CardProps) {
  const rush = r.sameDay && r.status !== 'ready', mine = !!me && r.cleaner.toLowerCase() === me.toLowerCase()
  return (
    <article id={`hk-${r.key}`} className={`hk-card hk-card--${r.status} ${rush ? 'is-rush' : ''} ${mine ? 'is-mine' : ''}`} aria-label={`${r.room}: ${STATUS_TEXT[r.status]}`}>
      <header>
        <h3>{r.room}</h3>
        <span className="hk-chip">{STATUS_TEXT[r.status]}</span>
        {rush && <span className="hk-chip hk-chip--rush">⚡ Same-day</span>}
      </header>
      <p className="hk-card__meta">{r.date === today ? 'Checkout today' : `Checkout ${dayLabel(r.date)}`}{r.guest ? ` · ${r.guest} leaving` : ''}</p>
      {r.sqm !== null && r.status !== 'ready' && <p className="hk-card__size">{r.sqm} sqm · ready in {targets(r.sqm).fast} min for the speed bonus{sizeBonus(r.sqm) > 0 ? ` · +${sizeBonus(r.sqm)} pts for the size` : ''}</p>}
      <p className="hk-card__next">{r.next ? (r.sameDay ? `Next guest arrives today: ${r.next.guest || 'guest'}` : `Next guest ${dayLabel(r.next.from)}${r.next.guest ? `: ${r.next.guest}` : ''}`) : 'No one booked after this stay yet'}</p>
      {r.status === 'cleaning' && r.startedAt && <TimerRing startedAt={r.startedAt} sqm={r.sqm} />}
      {r.status === 'ready' && <p className="hk-card__done"><Check size={18} aria-hidden="true" /> Ready{r.cleaner ? ` · ${r.cleaner}` : ''}{r.secs ? ` · ⏱ ${fmtDuration(r.secs)}` : ''}{r.xp ? ` · +${r.xp} pts` : ''}</p>}
      {!ro && (
        <div className="hk-card__actions">
          {r.status === 'pending' && <button type="button" className="hk-big" disabled={busy || !me || r.date !== today} onClick={onStart}><Play size={20} aria-hidden="true" /> {r.date !== today ? (r.date > today ? 'Starts on the day' : 'Day has passed') : me ? 'Start cleaning' : 'Pick your name first'}</button>}
          {r.status === 'cleaning' && <button type="button" className="hk-big hk-big--go" disabled={busy} onClick={onReady}><Sparkles size={20} aria-hidden="true" /> Mark ready</button>}
          {r.status === 'cleaning' && <button type="button" className="hk-link" disabled={busy} onClick={onCancel}><RotateCcw size={14} aria-hidden="true" /> Cancel, I started by mistake</button>}
          {r.status === 'ready' && r.canUndo && <button type="button" className="hk-link" disabled={busy} onClick={onReopen}><RotateCcw size={14} aria-hidden="true" /> Undo, I marked it ready by mistake</button>}
          {r.status === 'ready' && !r.canUndo && <small className="hk-card__note">Only the person who marked it ready can undo this.</small>}
          {r.status !== 'ready' && (
            <label className="hk-who">Cleaner
              <select value={r.cleaner} disabled={busy} onChange={(e) => onCleaner(e.target.value)}><option value="">Unassigned</option>{[...new Set([...cleaners, ...(r.cleaner ? [r.cleaner] : [])])].map((c) => <option key={c} value={c}>{c}</option>)}</select>
            </label>
          )}
        </div>
      )}
    </article>
  )
}
