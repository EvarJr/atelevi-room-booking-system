import { useEffect, useMemo } from 'react'
import { badgeCount, earnedCount, findBadge, nearest } from '@atelevi/domain/badges'
import { fmtDuration, GAME, sizeBonus, targets, type Award, type Profile } from '@atelevi/domain/housegame'
import { chime, thanksFor, titleFor, type HkTheme } from './theme'

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?'

/** Who is working: name, level, points to the next level, streak and the time records. */
export function ProfileCard({ p, name, theme, rooms, onBook }: { p: Profile | null; name: string; theme: HkTheme; rooms: { id: string; name: string }[]; onBook: () => void }) {
  const level = p?.level ?? 1, stats = p?.stats ?? {}, goals = nearest(stats, rooms)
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
        <li><b>{p?.worstSecs ? fmtDuration(p.worstSecs) : '—'}</b><span>longest time</span></li>
      </ul>
      <div className="hk-goals">
        <p><b>{earnedCount(stats, rooms).toLocaleString()}</b> of {badgeCount(rooms).toLocaleString()} badges <button type="button" className="hk-link" onClick={onBook}>Open badge book</button></p>
        {goals.length > 0 && <ul aria-label="Next badges">{goals.map((g) => <li key={g.family.id}><span aria-hidden="true">{g.family.icon}</span><span>{g.family.title}: {g.value} / {g.next}</span><span className="hk-xp" aria-hidden="true"><i style={{ width: `${g.pct}%` }} /></span></li>)}</ul>}
      </div>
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
export function Celebrate({ c, theme, sound, rooms, onDone }: { c: Cele; theme: HkTheme; sound: boolean; rooms: { id: string; name: string }[]; onDone: () => void }) {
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
        {c.newBadges.length > 0 && <ul className="hk-cele__badges">{[...c.newBadges].sort((a, b) => Number(b.startsWith('room:')) - Number(a.startsWith('room:'))).slice(0, 5).map((id) => { const b = findBadge(id, rooms); return b ? <li key={id} className={b.trophy ? 'trophy' : ''}><span aria-hidden="true">{b.icon}</span> {b.trophy ? 'New trophy' : 'New badge'}: {b.name}</li> : null })}{c.newBadges.length > 5 && <li>and {c.newBadges.length - 5} more badges</li>}</ul>}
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

/** The rules, so everyone knows how the points work. */
export function PointsRules({ sizes }: { sizes: { room: string; sqm: number }[] }) {
  const ex = [...sizes].sort((a, b) => a.sqm - b.sqm)
  return (
    <details className="hk-rules">
      <summary>How points work</summary>
      <ul>
        <li><b>+{GAME.base}</b> every room you make ready.</li>
        <li><b>+1</b> for every {GAME.sizeStep} sqm above {GAME.sizeFrom} sqm, up to +{GAME.sizeMax}. Bigger rooms take more work.</li>
        <li><b>+{GAME.rush}</b> for a same-day turnover, when the next guest arrives the same day.</li>
        <li><b>+{GAME.fastBonus}</b> if you finish within the fast time, <b>+{GAME.onTimeBonus}</b> if you finish within the on-time target. Both grow with room size ({GAME.fastMin} and {GAME.onTimeMin} minutes for a {GAME.refSqm} sqm room).</li>
        <li>Press Start when you begin and Mark ready when you finish. A room marked ready in under {GAME.tooQuickSecs / 60} minutes still earns its points, but the time is not counted.</li>
        <li>Points never go down. Slow days cost nothing. Level up as your points grow, and keep a daily streak going.</li>
      </ul>
      {ex.length > 0 && (
        <table className="hk-rules__table"><caption>Your rooms</caption><thead><tr><th>Room</th><th>Size</th><th>Size points</th><th>Fast</th><th>On time</th></tr></thead>
          <tbody>{ex.map((r) => <tr key={r.room}><td>{r.room}</td><td>{r.sqm} sqm</td><td>+{sizeBonus(r.sqm)}</td><td>{targets(r.sqm).fast} min</td><td>{targets(r.sqm).onTime} min</td></tr>)}</tbody></table>
      )}
    </details>
  )
}

/** One person's times in each room: how many times, the usual time, the quickest and the longest. */
export function RoomTimes({ p, rooms, name }: { p: Profile | null; rooms: { id: string; name: string }[]; name: string }) {
  const rows = (p?.byRoom ?? []).filter((x) => x.n > 0)
  return (
    <section className="hk-panel" aria-label="Your times by room"><h2 className="hk-h">{name}’s times by room</h2>
      {rows.length === 0 ? <p className="hk-empty">Your times for each room show here once you have cleaned some.</p>
        : <div className="hk-rec"><table><thead><tr><th>Room</th><th>Cleaned</th><th>Usual</th><th>Fastest</th><th>Longest</th></tr></thead>
          <tbody>{rows.map((x) => <tr key={x.roomId}><th scope="row">{rooms.find((r) => r.id === x.roomId)?.name ?? 'Removed room'}</th><td>{x.n}</td><td>{x.avgSecs ? fmtDuration(x.avgSecs) : '—'}</td><td>{x.best ? fmtDuration(x.best) : '—'}</td><td>{x.worst ? fmtDuration(x.worst) : '—'}</td></tr>)}</tbody></table></div>}
    </section>
  )
}
