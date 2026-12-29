import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Volume2, VolumeX } from 'lucide-react'
import type { CleanStatus, TurnoverRow } from '@atelevi/domain/housekeeping'
import { addDays, todayIso } from '@atelevi/domain/dates'
import { fmtDuration, type Profile, type RoomRecord } from '@atelevi/domain/housegame'
import { Notice, toast } from '../ui'
import { useAccess } from './access'
import { ApiError, staffApi } from '../lib/staffApi'
import { THEMES, useHkMe, useHkSound, useHkTheme } from './hk/theme'
import { BadgeBook } from './hk/Book'
import { Celebrate, Leaderboard, PointsRules, ProfileCard, RoomTimes, TeamGoal, type Cele } from './hk/Game'
import { TaskCard } from './hk/Cards'
import { HkTable } from './hk/Table'
import '../hk.css'

const monthName = (m: string) => m ? new Date(m + '-01T00:00:00Z').toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'This month'
type View = 'tasks' | 'stats' | 'badges' | 'table'
const VIEWS: [View, string][] = [['tasks', 'My rooms'], ['stats', 'Team and records'], ['badges', 'Badges'], ['table', 'Table']]
type Game = { month: string; records: RoomRecord[]; monthRecords: RoomRecord[]; profiles: Profile[]; week: { name: string; xp: number; rooms: number }[] }

/** Housekeeping: the rooms to turn over, one big button each, with points, a time record and a thank-you after every room.
 *  Two looks (Game and Classy), chosen per device. A manager can switch to the plain table. */
export function StaffHousekeeping() {
  const access = useAccess(), ro = !access.can('housekeeping', 'edit'), ahead = access.can('hkahead', 'view')
  const [off, setOff] = useState(0)   // days from today, shown with Back and Next arrows
  const [theme, setTheme] = useHkTheme(), [me, setMe] = useHkMe(), [sound, setSound] = useHkSound()
  const [rows, setRows] = useState<TurnoverRow[] | null>(null), [cleaners, setCleaners] = useState<string[]>([]), [today, setToday] = useState(''), [game, setGame] = useState<Game>({ month: '', records: [], monthRecords: [], profiles: [], week: [] }), [recMode, setRecMode] = useState<'all' | 'month'>('all'), [hkRooms, setHkRooms] = useState<{ id: string; name: string; sqm: number | null }[]>([])
  const [bad, setBad] = useState(''), [busy, setBusy] = useState(''), [view, setView] = useState<View>('tasks'), [cele, setCele] = useState<Cele | null>(null), [adding, setAdding] = useState(false), [name, setName] = useState('')
  const goalShown = useRef('')
  const load = useCallback(() => staffApi.housekeeping(addDays(todayIso(), -7)).then((r) => { setRows(r.turnovers); setCleaners(r.cleaners); setToday(r.today); setGame(r.game); setHkRooms(r.rooms); setBad('') }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load housekeeping.')), [])
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load() }, 60_000); return () => clearInterval(t) }, [load])

  const mine = useMemo(() => game.profiles.find((p) => p.name.toLowerCase() === me.toLowerCase()) ?? null, [game, me])
  const todays = useMemo(() => (rows ?? []).filter((r) => r.date === today), [rows, today])
  const readyToday = todays.filter((r) => r.status === 'ready').length

  // everything for today is ready: a team celebration, once a day
  useEffect(() => { if (todays.length > 0 && readyToday >= todays.length && goalShown.current !== today && !cele) { goalShown.current = today; try { if (localStorage.getItem('atelevi-hk-goal') !== today) { localStorage.setItem('atelevi-hk-goal', today); setCele({ award: { xp: 0, parts: [{ label: 'Every room ready today', xp: 0 }], secs: null }, level: mine?.level ?? 1, leveledUp: false, newBadges: [], room: 'All of today’s rooms', secs: null, best: false, n: readyToday }) } } catch { /* ignore */ } } }, [readyToday, todays.length, today, cele, mine?.level])
  if (bad) return <Notice tone="danger" title={bad} />
  if (!rows) return <p className="muted-note" aria-busy="true">Loading housekeeping…</p>

  const save = async (r: TurnoverRow, patch: { cleaner?: string; status?: CleanStatus }) => {
    setBusy(r.key)
    try {
      const x = await staffApi.setClean({ roomId: r.roomId, date: r.date, ...patch })
      setRows((cur) => cur && cur.map((t) => (t.key === r.key ? { ...t, cleaner: x.state.cleaner, status: x.state.status, at: x.state.at, by: x.state.by, startedAt: x.state.status === 'cleaning' ? x.state.startedAt ?? null : null, secs: x.state.secs ?? null, xp: x.state.xp ?? 0, canUndo: x.canUndo } : t))); setCleaners(x.cleaners)
      if (x.profile) setGame((g) => ({ ...g, profiles: [...g.profiles.filter((p) => p.name.toLowerCase() !== x.profile!.name.toLowerCase()), x.profile!] }))
      if (x.celebration) {
        const secs = x.state.secs ?? x.celebration.award.secs, prevBest = mine?.bestSecs ?? null
        setCele({ ...x.celebration, room: r.room, secs: x.celebration.award.secs, best: secs !== null && x.celebration.award.secs !== null && (prevBest === null || secs < prevBest), n: x.profile?.rooms ?? 1 })
        void load()   // the week's board
      }
    } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save. Try again.') } finally { setBusy('') }
  }
  /** bring a card into view once the list has re-ordered, so the screen follows what the person just did */
  const follow = (key: string, block: ScrollLogicalPosition) => window.setTimeout(() => document.getElementById(`hk-${key}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block }), 80)
  const start = async (r: TurnoverRow) => { await save(r, { cleaner: r.cleaner || me, status: 'cleaning' }); follow(r.key, 'start') }
  const cancel = async (r: TurnoverRow) => { await save(r, { status: 'pending', cleaner: r.cleaner.toLowerCase() === me.toLowerCase() ? '' : r.cleaner }); follow(r.key, 'center') }
  const ready = (r: TurnoverRow) => save(r, { ...(r.cleaner ? {} : { cleaner: me }), status: 'ready' })
  const addMe = async () => { const n = name.trim(); if (!n) return; setName(''); setAdding(false); setMe(n); if (!cleaners.some((c) => c.toLowerCase() === n.toLowerCase())) { try { const x = await staffApi.setCleaners([...cleaners, n]); setCleaners(x.cleaners) } catch { /* the name is added when the first room is started */ } } }

  const lastRow = rows.reduce((m, r) => (r.date > m ? r.date : m), today), maxOff = ahead ? Math.max(1, Math.round((Date.parse(lastRow + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000)) : 1
  const shownDay = addDays(today, Math.max(-1, Math.min(maxOff, off))), list = rows.filter((r) => r.date === shownDay)
  const dayWord = shownDay === today ? 'Today' : shownDay === addDays(today, -1) ? 'Yesterday' : shownDay === addDays(today, 1) ? 'Tomorrow' : '', heading = `${dayWord ? dayWord + ' · ' : ''}${new Date(shownDay + 'T00:00:00Z').toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}`
  const toDo = list.filter((r) => r.status !== 'ready').length
  const rank = (r: TurnoverRow) => (r.status === 'cleaning' ? 0 : r.status === 'pending' ? (r.sameDay ? 1 : 2) : 3)
  const sorted = [...list].sort((a, b) => rank(a) - rank(b) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const groups: [string, TurnoverRow[]][] = [['Being cleaned', sorted.filter((r) => r.status === 'cleaning')], ['Needs cleaning', sorted.filter((r) => r.status === 'pending')], ['Ready', sorted.filter((r) => r.status === 'ready')]]
  const sizes = hkRooms.filter((r) => r.sqm !== null).map((r) => ({ room: r.name, sqm: r.sqm as number }))
  const records = rows.filter((r) => r.secs && r.status === 'ready').sort((a, b) => (a.secs ?? 0) - (b.secs ?? 0)).slice(0, 8)

  return (
    <div className={`hk hk--${theme}`}>
      <div className="hk-top">
        <div className="hk-views" role="tablist" aria-label="Housekeeping views">{VIEWS.map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{l}</button>)}</div>
        <div className="hk-look" role="group" aria-label="Look">
          {THEMES.map((t) => <button key={t.id} type="button" className={theme === t.id ? 'on' : ''} aria-pressed={theme === t.id} title={t.hint} onClick={() => setTheme(t.id)}>{t.label}</button>)}
          <button type="button" className={`hk-sound ${sound ? 'on' : ''}`} aria-pressed={sound} aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Sound on' : 'Sound off'} onClick={() => setSound(!sound)}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
        </div>
      </div>

      {view === 'badges' && (me ? <BadgeBook stats={mine?.stats ?? {}} rooms={hkRooms} name={me} /> : <p className="hk-empty">Pick your name on My rooms to see your badges.</p>)}
      {view === 'table' && <HkTable ahead={ahead} rows={rows} cleaners={cleaners} today={today} ro={ro} busy={busy} onSave={save} onRefresh={() => void load()} />}

      {view === 'tasks' && (
        <>
          <section className="hk-me" aria-label="Who is working">
            <span className="hk-me__label">{me ? 'Working today:' : 'Who is working?'}</span>
            <div className="hk-me__chips" role="group" aria-label="Pick your name">
              {cleaners.map((c) => <button key={c} type="button" className={c.toLowerCase() === me.toLowerCase() ? 'on' : ''} aria-pressed={c.toLowerCase() === me.toLowerCase()} onClick={() => setMe(c)}>{c}</button>)}
              {!ro && (adding
                ? <span className="hk-me__add"><input autoFocus aria-label="Your name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addMe(); if (e.key === 'Escape') setAdding(false) }} placeholder="Your name" /><button type="button" onClick={() => void addMe()}>Add</button></span>
                : <button type="button" className="hk-me__new" onClick={() => setAdding(true)}>+ New name</button>)}
            </div>
          </section>
          {me && <ProfileCard p={mine} name={me} theme={theme} rooms={hkRooms} onBook={() => setView('badges')} />}
          <TeamGoal ready={readyToday} total={todays.length} />
          <PointsRules sizes={sizes} />
          <nav className="hk-datebar" aria-label="Choose the day">
            <button type="button" className="hk-datebar__go" disabled={off <= -1} onClick={() => setOff(off - 1)} aria-label="Back one day"><ChevronLeft size={22} aria-hidden="true" /><span>Back</span></button>
            <div className="hk-datebar__day" aria-live="polite"><h2 className="hk-h">{heading}</h2><p>{list.length === 0 ? 'No checkouts' : toDo === 0 ? `All ${list.length} ready` : `${toDo} of ${list.length} to do`}</p>{shownDay !== today && <button type="button" className="hk-link" onClick={() => setOff(0)}>Back to today</button>}</div>
            <button type="button" className="hk-datebar__go" disabled={off >= maxOff} onClick={() => setOff(off + 1)} aria-label="Next day"><span>Next</span><ChevronRight size={22} aria-hidden="true" /></button>
          </nav>
          {list.length === 0 && <p className="hk-empty">No checkouts to turn over on this day. Enjoy the calm.</p>}
          {groups.filter(([, g]) => g.length).map(([label, g]) => (
            <section key={label} className="hk-group" aria-label={label}>
              <h3 className="hk-group__h">{label}<span>{g.length}</span></h3>
              <div className="hk-cards">{g.map((r) => <TaskCard key={r.key} r={r} me={me} ro={ro} busy={busy === r.key} cleaners={cleaners} today={today} onStart={() => void start(r)} onReady={() => void ready(r)} onReopen={() => void save(r, { status: 'cleaning' })} onCancel={() => void cancel(r)} onCleaner={(c) => void save(r, { cleaner: c })} />)}</div>
            </section>
          ))}
        </>
      )}

      {view === 'stats' && (
        <>
          <section className="hk-panel" aria-label="This week"><h2 className="hk-h">This week’s team board</h2><Leaderboard week={game.week} me={me} /></section>
          {me && <ProfileCard p={mine} name={me} theme={theme} rooms={hkRooms} onBook={() => setView('badges')} />}
          {me && <RoomTimes p={mine} rooms={hkRooms} name={me} />}
          <PointsRules sizes={sizes} />
          <section className="hk-panel" aria-label="Time records"><h2 className="hk-h">Room time records</h2>
            <div className="hk-book__filter" role="group" aria-label="Period">{([['all', 'All time'], ['month', monthName(game.month)]] as ['all' | 'month', string][]).map(([v, l]) => <button key={v} type="button" className={recMode === v ? 'on' : ''} aria-pressed={recMode === v} onClick={() => setRecMode(v)}>{l}</button>)}</div>
            {(recMode === 'month' ? game.monthRecords : game.records).every((r) => r.timed === 0) ? <p className="hk-empty">Press Start when you begin a room and Mark ready when you finish, and the times are recorded here: the fastest, the longest and the average for each room.</p>
              : <div className="hk-rec"><table><thead><tr><th>Room</th><th>Fastest</th><th>Average</th><th>Longest</th><th>Cleaned</th></tr></thead>
                <tbody>{(recMode === 'month' ? game.monthRecords : game.records).map((r) => <tr key={r.roomId}><th scope="row">{r.room}</th>
                  <td>{r.fastest ? <><b>{fmtDuration(r.fastest.secs)}</b><small>{r.fastest.by}</small></> : '—'}</td>
                  <td>{r.avgSecs ? <b>{fmtDuration(r.avgSecs)}</b> : '—'}</td>
                  <td>{r.longest ? <><b>{fmtDuration(r.longest.secs)}</b><small>{r.longest.by}</small></> : '—'}</td>
                  <td>{r.cleaned}</td></tr>)}</tbody></table></div>}
          </section>
        </>
      )}
      {cele && <Celebrate c={cele} theme={theme} sound={sound} rooms={hkRooms} onDone={() => setCele(null)} />}
    </div>
  )
}
