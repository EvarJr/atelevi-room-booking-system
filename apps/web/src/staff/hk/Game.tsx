import { useEffect, useMemo } from 'react'
import { BADGES, fmtDuration, type Award, type Profile } from '@atelevi/domain/housegame'
import { chime, thanksFor, titleFor, type HkTheme } from './theme'

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?'

/** Who is working: name, level, points to the next level, streak and the time records. */
export function ProfileCard({ p, name, theme }: { p: Profile | null; name: string; theme: HkTheme }) {
  const level = p?.level ?? 1, have = new Set(p?.badges ?? [])
  return (
    <section className="hk-profile" aria-label={`${name}'s progress`}>
      <div className="hk-avatar" aria-hidden="true"><span>{initials(name)}</span><em>{level}</em></div>
      <div className="hk-profile__main">
        <h2>{name}</h2>
        <p className="hk-profile__title">{titleFor(theme, level)} · Level {level}</p>
        <div className="hk-xp" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p?.pct ?? 0}><i style={{ width: `${Math.max(4, p?.pct ?? 0)}%` }} /></div>
        <p className="hk-xp__text">{p ? `${p.into} / ${p.need} points to level ${level + 1}` : 'Make your first room ready to earn points'}</p>
      </div>
      <ul className="hk-stats" aria-label="Your numbers">
        <li><b>{p?.today ?? 0}</b><span>today</span></li>
        <li><b>{p?.rooms ?? 0}</b><span>rooms in all</span></li>
        <li className={p && p.streak > 0 ? 'is-lit' : ''}><b>{p?.streak ?? 0}<span aria-hidden="true">🔥</span></b><span>day streak</span></li>
        <li><b>{p?.avgSecs ? fmtDuration(p.avgSecs) : '—'}</b><span>usual time</span></li>
        <li><b>{p?.bestSecs ? fmtDuration(p.bestSecs) : '—'}</b><span>best time</span></li>
      </ul>
      <ul className="hk-badges" aria-label="Badges">
        {BADGES.map((b) => <li key={b.id} className={have.has(b.id) ? 'is-on' : ''} title={`${b.name}: ${b.how}`}><span aria-hidden="true">{b.icon}</span><small>{b.name}</small></li>)}
      </ul>
    </section>
  )
}

/** The day's goal: how many of today's rooms are ready. */
export function TeamGoal({ ready, total }: { ready: number; total: number }) {
  const pct = total ? Math.round((ready / total) * 100) : 0, done = total > 0 && ready >= total, R = 36, C = 2 * Math.PI * R
  return (
    <section className={`hk-goal ${done ? 'is-done' : ''}`} aria-label="Today's goal">
      <svg viewBox="0 0 88 88" className="hk-goal__ring" aria-hidden="true"><circle cx="44" cy="44" r={R} className="hk-goal__track" /><circle cx="44" cy="44" r={R} className="hk-goal__fill" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} /></svg>
      <div className="hk-goal__text"><b>{ready}<small> / {total}</small></b><span>rooms ready today</span></div>
      <p className="hk-goal__msg">{total === 0 ? 'No checkouts today. Enjoy the calm.' : done ? 'Every room is ready. Thank you, team! 🎉' : `${total - ready} to go. You can do it together.`}</p>
    </section>
  )
}

/** The celebration after a room is made ready: points, a kind word, new badges and a level up. */
export interface Cele { award: Award; level: number; leveledUp: boolean; newBadges: string[]; room: string; secs: number | null; best: boolean; n: number }
export function Celebrate({ c, theme, sound, onDone }: { c: Cele; theme: HkTheme; sound: boolean; onDone: () => void }) {
  useEffect(() => { if (sound) chime(c.leveledUp); const id = window.setTimeout(onDone, c.leveledUp || c.newBadges.length ? 6500 : 4200); return () => window.clearTimeout(id) }, [c, sound, onDone])
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => ({ x: Math.round((i * 37) % 100), d: +(((i * 53) % 90) / 100).toFixed(2), t: +(1.8 + ((i * 29) % 14) / 10).toFixed(1), r: (i * 47) % 360, h: (i * 61) % 6 })), [])
  return (
    <div className="hk-cele" role="dialog" aria-live="polite" aria-label="Room ready" onClick={onDone}>
      <div className="hk-confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} className={`c${b.h}`} style={{ left: `${b.x}%`, animationDelay: `${b.d}s`, animationDuration: `${b.t}s`, transform: `rotate(${b.r}deg)` }} />)}</div>
      <div className="hk-cele__card">
        <p className="hk-cele__room">{c.room} is ready</p>
        <p className="hk-cele__xp" aria-label={`${c.award.xp} points`}>+{c.award.xp}<small> pts</small></p>
        <ul className="hk-cele__parts">{c.award.parts.map((p) => <li key={p.label}><span>{p.label}</span><b>+{p.xp}</b></li>)}</ul>
        {c.secs !== null && <p className="hk-cele__time">⏱ {fmtDuration(c.secs)}{c.best ? ' · your fastest yet!' : ''}</p>}
        {c.leveledUp && <p className="hk-cele__level">Level {c.level}: {titleFor(theme, c.level)}!</p>}
        {c.newBadges.length > 0 && <ul className="hk-cele__badges">{c.newBadges.map((id) => { const b = BADGES.find((x) => x.id === id)!; return <li key={id}><span aria-hidden="true">{b.icon}</span> New badge: {b.name}</li> })}</ul>}
        <p className="hk-cele__thanks">{thanksFor(theme, c.n)}</p>
      </div>
    </div>
  )
}

/** This week's points, a friendly board for the whole team. */
export function Leaderboard({ week, me }: { week: { name: string; xp: number; rooms: number }[]; me: string }) {
  const medal = ['🥇', '🥈', '🥉']
  if (!week.length) return <p className="hk-empty">No rooms finished this week yet. The board fills in as the team works.</p>
  return (
    <ol className="hk-board">
      {week.map((w, i) => <li key={w.name} className={w.name.toLowerCase() === me.toLowerCase() ? 'is-me' : ''}><span className="hk-board__rank" aria-hidden="true">{medal[i] ?? i + 1}</span><span className="hk-board__name">{w.name}</span><span className="hk-board__rooms">{w.rooms} room{w.rooms === 1 ? '' : 's'}</span><b>{w.xp} pts</b></li>)}
    </ol>
  )
}
