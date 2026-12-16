import { ArrowRight, Plus } from 'lucide-react'
import { app, hasDraftChanges, overlapsOf } from '../state'
import { dayLabels, inquirySeries, visitSeries } from '../data/seed'
import { fmtShort } from '@atelevi/domain/dates'
import { Button, go } from '../ui'
import { Card } from './kit'

export function Bars({ values, labels, unit }: { values: number[]; labels: string[]; unit: string }) {
  const max = Math.max(...values, 1)
  return (
    <>
      <div className="chart" role="img" aria-label={`${unit} per day for the last ${values.length} days`}>
        {values.map((v, i) => <span key={i} title={`${fmtShort(labels[i])}: ${v} ${unit}`} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />)}
      </div>
      <div className="chart-labels"><span>{fmtShort(labels[0])}</span><span>{fmtShort(labels[Math.floor(labels.length / 3)])}</span><span>{fmtShort(labels[Math.floor((labels.length * 2) / 3)])}</span><span>{fmtShort(labels[labels.length - 1])}</span></div>
    </>
  )
}

export function Overview() {
  const st = app.use(), s = st.session!, sup = s.role === 'super'
  const base = sup ? '/super' : '/admin'
  const by = (x: string) => st.inquiries.filter((q) => q.status === x).length
  const open = st.inquiries.filter((q) => q.status !== 'Booked' && q.status !== 'Lost')
  const overlapCount = open.filter((q) => overlapsOf(st, q).length > 0).length
  const waiting = st.inquiries.filter((q) => q.status === 'New' && Date.now() - q.createdAt > 2 * 3600e3).length
  const labels = dayLabels()
  const stats = sup
    ? [['Visits', st.counters.visits.toLocaleString(), 'All time'], ['Inquiries sent', st.counters.sent.toLocaleString(), 'All time'], ['Conversion', `${((st.counters.sent / st.counters.visits) * 100).toFixed(1)}%`, 'Inquiries per visit'], ['Booked', String(by('Booked')), 'In the inbox']]
    : [['New inquiries', String(by('New')), 'Need a reply'], ['Quote sent', String(by('Replied') + by('Quoted')), 'Waiting on guest'], ['Booked', String(by('Booked')), 'Confirmed'], ['Overlap alerts', String(overlapCount), overlapCount ? 'Check now' : 'All clear']]
  const hour = new Date().getHours()
  return (
    <>
      <div className="welcome"><div><h2>{hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}, {s.name.split(' ')[0]}</h2><p>Here is what needs your attention today.</p></div><Button onClick={() => go(`${base}/inquiries`)}><Plus /> Open inbox</Button></div>
      <div className="stats-grid">{stats.map(([l, v, d]) => <article className="stat-card" key={l}><span>{l}</span><strong>{v}</strong><small>{d}</small></article>)}</div>
      <div className="dash-grid">
        <Card className="chart-card" title={sup ? 'Visits per day' : 'Inquiries per day'} sub="Last 14 days (sample data)"><Bars values={sup ? visitSeries : inquirySeries} labels={labels} unit={sup ? 'visits' : 'inquiries'} /></Card>
        <Card className="attention" title="Needs attention" sub={`${overlapCount + waiting + (sup && hasDraftChanges(st) ? 1 : 0)} items`} action={<button onClick={() => go(`${base}/notifications`)}>View all</button>}>
          <button className="attention-item danger" onClick={() => go(`${base}/inquiries`)}><span>{overlapCount}</span><div><strong>Overlap warnings</strong><small>Open inquiries that share rooms and dates</small></div><ArrowRight /></button>
          <button className="attention-item warning" onClick={() => go(`${base}/inquiries`)}><span>{waiting}</span><div><strong>Waiting over 2 hours</strong><small>New inquiries with no reply yet</small></div><ArrowRight /></button>
          {sup && <button className="attention-item info" onClick={() => go('/super/pricing')}><span>{hasDraftChanges(st) ? 1 : 0}</span><div><strong>Unpublished prices</strong><small>{hasDraftChanges(st) ? 'You have changes guests cannot see yet' : 'Everything is published'}</small></div><ArrowRight /></button>}
        </Card>
      </div>
      {sup && <div className="dash-grid"><Card title="Inquiries per day" sub="Last 14 days (sample data)"><Bars values={inquirySeries} labels={labels} unit="inquiries" /></Card><Card title="Sheet sync" sub="Staff sheet to booking page"><p className="muted-note">Last synced {Math.round((Date.now() - st.lastSync) / 60000)} minutes ago. Guests see the sheet’s booked nights plus every inquiry marked Booked.</p><Button variant="secondary" onClick={() => go('/super/system')}>Open system settings</Button></Card></div>}
    </>
  )
}

export function Reports() {
  const st = app.use()
  const statuses = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked', 'Lost'] as const
  const byRoom = st.rooms.map((r) => ({ name: r.name, n: st.inquiries.filter((q) => q.rooms.some((x) => x.roomId === r.id)).length }))
  const avg = Math.round(st.inquiries.reduce((a, q) => a + q.quote.total, 0) / Math.max(1, st.inquiries.length))
  const replies = st.inquiries.map((q) => { const r = q.history.find((h) => /changed/.test(h.text)); return r ? r.at - q.createdAt : null }).filter((x): x is number => x !== null)
  const avgReply = replies.length ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length / 60000) : 0
  const overlapCount = st.inquiries.filter((q) => overlapsOf(st, q).length).length
  const maxRoom = Math.max(1, ...byRoom.map((r) => r.n))
  return (
    <>
      <div className="stats-grid">
        {[['Inquiries in the inbox', String(st.inquiries.length), 'Including sample data'], ['Average quoted total', `₱${avg.toLocaleString('en-PH')}`, 'Per inquiry'], ['Average time to first reply', `${avgReply} min`, 'New to next status'], ['Inquiries with an overlap', String(overlapCount), 'Same room, shared nights']].map(([l, v, d]) => <article className="stat-card" key={l}><span>{l}</span><strong>{v}</strong><small>{d}</small></article>)}
      </div>
      <div className="dash-grid">
        <Card title="Inquiries by status">
          <div className="hbars">{statuses.map((x) => { const n = st.inquiries.filter((q) => q.status === x).length; return <div key={x}><span>{x}</span><i style={{ width: `${(n / Math.max(1, st.inquiries.length)) * 100}%` }} /><b>{n}</b></div> })}</div>
        </Card>
        <Card title="Inquiries by room" sub="A multi-room inquiry counts for each room">
          <div className="hbars">{byRoom.map((r) => <div key={r.name}><span>{r.name}</span><i style={{ width: `${(r.n / maxRoom) * 100}%` }} /><b>{r.n}</b></div>)}</div>
        </Card>
      </div>
    </>
  )
}
