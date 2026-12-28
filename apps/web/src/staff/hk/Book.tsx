import { useState } from 'react'
import { badgeCount, badgesOf, earnedCount, progress, type Progress } from '@atelevi/domain/badges'

type Room = { id: string; name: string }
type Filter = 'all' | 'rooms' | 'earned'

/** One family of badges: the steps reached, and the next one to aim for. */
function FamilyCard({ p }: { p: Progress }) {
  const all = badgesOf(p.family), total = p.family.tiers.length, got = all.slice(0, p.got), next = all.slice(p.got, p.got + 3)
  const prev = p.got ? p.family.tiers[p.got - 1] : 0, pct = p.next === null ? 100 : Math.round(((p.value - prev) / (p.next - prev)) * 100)
  return (
    <details className={`hk-fam ${p.got ? 'has' : ''}`}>
      <summary>
        <span className="hk-fam__icon" aria-hidden="true">{p.family.icon}</span>
        <span className="hk-fam__title"><b>{p.family.title}</b><small>{p.got} of {total} · {p.next === null ? 'all earned' : `${p.value} / ${p.next}`}</small></span>
        <span className="hk-xp hk-fam__bar" role="progressbar" aria-label={`${p.family.title}: next step`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></span>
      </summary>
      <ul className="hk-fam__list">
        {got.slice(-12).reverse().map((b) => <li key={b.id} className={`on metal-${b.metal} ${b.trophy ? 'trophy' : ''}`} title={b.how}><span aria-hidden="true">{b.icon}</span><small>{b.name}</small></li>)}
        {next.map((b) => <li key={b.id} className="off" title={b.how}><span aria-hidden="true">🔒</span><small>{b.how}</small></li>)}
      </ul>
      {got.length > 12 && <p className="hk-fam__more">and {got.length - 12} earlier</p>}
    </details>
  )
}

/** Every badge there is, by family, for one cleaner. */
export function BadgeBook({ stats, rooms, name }: { stats: Record<string, number>; rooms: Room[]; name: string }) {
  const [f, setF] = useState<Filter>('all')
  const list = progress(stats, rooms), have = earnedCount(stats, rooms), total = badgeCount(rooms)
  const shown = list.filter((p) => (f === 'rooms' ? /^room(fast)?:/.test(p.family.id) : f === 'earned' ? p.got > 0 : true))
  const roomGroup = f === 'rooms' ? shown : []
  return (
    <section className="hk-panel hk-book" aria-label="Badge book">
      <h2 className="hk-h">{name ? `${name}’s badge book` : 'Badge book'}</h2>
      <p className="hk-book__count"><b>{have.toLocaleString()}</b> of {total.toLocaleString()} badges</p>
      <div className="hk-book__filter" role="group" aria-label="Show">
        {([['all', 'All'], ['rooms', 'Room trophies'], ['earned', 'Earned']] as [Filter, string][]).map(([v, l]) => <button key={v} type="button" className={f === v ? 'on' : ''} aria-pressed={f === v} onClick={() => setF(v)}>{l}</button>)}
      </div>
      {f === 'rooms' && roomGroup.length === 0 && <p className="hk-empty">Add rooms on the Rooms page to see their trophies.</p>}
      <div className="hk-fams">{shown.map((p) => <FamilyCard key={p.family.id} p={p} />)}</div>
    </section>
  )
}
