import { useEffect, useState } from 'react'
import { staffApi, type Reports } from '../lib/staffApi'
import { Bars } from '../admin/Overview'
import { Card } from '../admin/kit'
import { peso } from '../ui'
import { LIVE } from '../state'
import { staffSession } from './session'
import { SectionTabs, TabPanel, useTab } from '../admin/SectionTabs'
import { HBars } from './HBars'
import { GuestActivity } from './GuestActivity'
import { BusinessHealth } from './Business'
import { ExportData } from './Export'
import { demandOf, demandCsv, type Demand } from '@atelevi/domain/demand'

const STATUSES = ['New', 'Replied', 'Quoted', 'Positive inquiry', 'Booked', 'Lost', 'Cancelled']
const monthName = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })

const dayLabel = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })


type Tab = 'business' | 'demand' | 'activity' | 'site' | 'export'
const TABS = ['business', 'demand', 'activity', 'site', 'export'] as const
/** Reports for the owners: is the business prospering, who is in which room, how the guest site is doing, and the Excel download. */
export function StaffReports() {
  const ss = staffSession.use(), owner = ss.phase === 'in' && ss.user.role === 'super'   // guest activity is for owners only: others do not see the tab at all
  const [tab0, setTab] = useTab<Tab>('reports', LIVE ? 'business' : 'site', TABS)
  const tab: Tab = tab0 === 'activity' && !owner ? (LIVE ? 'business' : 'site') : tab0
  return (
    <>
      <SectionTabs label="Reports" value={tab} onChange={setTab} tabs={LIVE ? [{ id: 'business', label: 'Business' }, { id: 'demand', label: 'Dates & lead time' }, ...(owner ? [{ id: 'activity' as const, label: 'Guest activity' }] : []), { id: 'site', label: 'Guest site' }, { id: 'export', label: 'Excel download' }] : [{ id: 'demand', label: 'Dates & lead time' }, ...(owner ? [{ id: 'activity' as const, label: 'Guest activity' }] : []), { id: 'site', label: 'Guest site' }]} />
      <TabPanel id={tab}>{tab === 'demand' ? <DemandReport /> : tab === 'activity' ? <GuestActivity /> : !LIVE ? <SiteReports /> : tab === 'business' ? <BusinessHealth />  : tab === 'export' ? <ExportData /> : <SiteReports />}</TabPanel>
    </>
  )
}

/** How the guest site is doing: counts only. No guest names, no tracking of individual visitors. */
function SiteReports() {
  const [days, setDays] = useState(30), [r, setR] = useState<Reports | null>(null), [bad, setBad] = useState(false)
  useEffect(() => { setR(null); setBad(false); staffApi.reports(days).then(setR).catch(() => setBad(true)) }, [days])
  const t = r?.totals, span = days === 1 ? 'Today' : `Last ${days} days`
  const stats: [string, string, string][] = t ? [
    ['Visits', t.visits.toLocaleString(), span], ['Inquiries sent', t.inquiries.toLocaleString(), span],
    ['Inquiries per 100 visits', (t.conversion * 100).toFixed(1), 'How many visitors send an inquiry'], ['Booked', String(t.booked), peso(t.bookedValue) + ' in total'],
    ['Average quoted total', t.inquiries ? peso(t.avgQuote) : '—', 'Per inquiry'], ['Average stay', t.inquiries ? `${t.avgNights} nights` : '—', 'Across inquiries'],
    ['Waiting over 2 hours', String(t.waiting), t.waiting ? 'Reply soon' : 'All answered'],
  ] : []
  return (
    <>
      <div className="toolbar"><label className="search-mini">Period <select value={days} onChange={(e) => setDays(+e.target.value)} aria-label="Report period"><option value={1}>Today</option><option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label></div>
      {bad && <p className="muted-note">We could not load the reports. Refresh to try again.</p>}
      {!r && !bad && <p className="muted-note" aria-busy="true">Loading…</p>}
      {r && t && (
        <>
          <div className="stats-grid">{stats.map(([l, v, d]) => <article className="stat-card" key={l}><span>{l}</span><strong>{v}</strong><small>{d}</small></article>)}</div>
          <div className="dash-grid dash-grid--even">
            <Card className="chart-card" title="Visits per day" sub={span}><Bars values={r.perDay.map((d) => d.visits)} labels={r.perDay.map((d) => d.day)} unit="visits" /></Card>
            <Card className="chart-card" title="Inquiries per day" sub={span}><Bars values={r.perDay.map((d) => d.inquiries)} labels={r.perDay.map((d) => d.day)} unit="inquiries" /></Card>
          </div>
          <Card className="report-gap" title="Day by day" sub="Newest first. Booked counts inquiries sent that day that are now Booked.">
            <div className="table-card daily-table">
              <div className="table-head"><span>Date</span><span>Visits</span><span>Inquiries</span><span>Booked</span><span>Booked value</span></div>
              {[...r.perDay].reverse().map((d) => <div className="table-row" key={d.day}><span><strong>{dayLabel(d.day)}</strong></span><span>{d.visits.toLocaleString()}</span><span>{d.inquiries}</span><span>{d.booked ?? 0}</span><span>{d.bookedValue ? peso(d.bookedValue) : '—'}</span></div>)}
            </div>
          </Card>
          <div className="dash-grid dash-grid--even">
            <Card title="Inquiries by status">{t.inquiries ? <HBars rows={STATUSES.filter((s) => r.byStatus[s]).map((s) => ({ label: s, n: r.byStatus[s] }))} /> : <p className="muted-note">No inquiries in this period yet.</p>}</Card>
            <Card title="Inquiries by room" sub="A multi-room inquiry counts for each room">{r.byRoom.length ? <HBars rows={r.byRoom.map((x) => ({ label: x.name, n: x.inquiries }))} /> : <p className="muted-note">No inquiries in this period yet.</p>}</Card>
          </div>
          <Card className="report-gap" title="When guests want to stay" sub="Inquiries by the month of check-in">{r.byMonth.length ? <HBars rows={r.byMonth.map((x) => ({ label: monthName(x.month), n: x.inquiries }))} /> : <p className="muted-note">Nothing yet.</p>}</Card>
          <p className="muted-note">Visits count guest page loads, with no names or personal details. {r.note ?? ''}</p>
        </>
      )}
    </>
  )
}

const longDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const leadText = (n: number) => (n <= 0 ? 'Same day' : n === 1 ? '1 day' : n < 60 ? `${n} days` : `${Math.round(n / 30)} months`)

/** Which dates guests ask for, and how early they ask. Dates and counts only: no names, phone numbers or messages. */
function DemandReport() {
  const [d, setD] = useState<Demand | null>(null), [note, setNote] = useState<string | null>(null), [bad, setBad] = useState(false), [all, setAll] = useState(false)
  useEffect(() => { staffApi.demand().then((r) => { setD(demandOf(r.inquiries)); setNote(r.note) }).catch(() => setBad(true)) }, [])
  if (bad) return <p className="muted-note">We could not load the report. Refresh to try again.</p>
  if (!d) return <p className="muted-note" aria-busy="true">Loading…</p>
  if (!d.total) return <p className="muted-note">No inquiries yet. This report fills in as guests send inquiries.</p>
  const save = () => { const url = URL.createObjectURL(new Blob(['\ufeff' + demandCsv(d.records)], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = 'atelevi-inquiry-dates.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
  const top = d.byCheckInMonth.slice().sort((a, b) => b.n - a.n)[0], rows = all ? d.records : d.records.slice(0, 20)
  const stats: [string, string, string][] = [
    ['Inquiries counted', String(d.total), 'Every inquiry on record'], ['Usual lead time', leadText(d.lead.median), 'Half of guests ask this early or earlier'],
    ['Average lead time', leadText(Math.round(d.lead.average)), 'Days before check-in'], ['Busiest check-in month', top ? monthName(top.month) : '—', top ? `${top.n} inquiries` : ''],
  ]
  return (
    <>
      <div className="stats-grid">{stats.map(([l, v, s]) => <article className="stat-card" key={l}><span>{l}</span><strong>{v}</strong><small>{s}</small></article>)}</div>
      <div className="dash-grid dash-grid--even">
        <Card title="How early guests inquire" sub="Days between sending the inquiry and the check-in"><HBars rows={d.lead.buckets.map((b) => ({ label: b.label, n: b.n }))} /></Card>
        <Card title="Dates guests ask for most" sub="Check-in dates with the most inquiries">{<HBars rows={d.topDates.map((x) => ({ label: longDay(x.date), n: x.n }))} />}</Card>
      </div>
      <div className="dash-grid dash-grid--even">
        <Card title="Check-in by month" sub="The month guests want to arrive"><HBars rows={d.byCheckInMonth.map((x) => ({ label: monthName(x.month), n: x.n }))} /></Card>
        <Card title="Inquiries sent by month" sub="When guests contact you"><HBars rows={d.bySentMonth.map((x) => ({ label: monthName(x.month), n: x.n }))} /></Card>
      </div>
      <div className="dash-grid dash-grid--even">
        <Card title="Check-in by weekday"><HBars rows={d.byWeekday} /></Card>
        <Card title="Length of stay"><HBars rows={d.byNights} /></Card>
      </div>
      <Card className="report-gap" title="Record of inquiries" sub="Newest first. Reference, when it was sent, the dates asked for and how many days ahead." action={<button type="button" className="btn btn-secondary" onClick={save}>Download CSV</button>}>
        <div className="table-card daily-table">
          <div className="table-head"><span>Reference</span><span>Sent</span><span>Check-in</span><span>Nights</span><span>Ahead</span></div>
          {rows.map((r) => <div className="table-row" key={r.ref}><span><strong>{r.ref}</strong></span><span>{longDay(r.sent)}</span><span>{longDay(r.checkIn)}</span><span>{r.nights}</span><span>{leadText(r.leadDays)}</span></div>)}
        </div>
        {d.records.length > 20 && <p><button type="button" className="btn btn-ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${d.records.length}`}</button></p>}
      </Card>
      <p className="muted-note">Dates in Philippine time. Cancelled and lost inquiries are included, because they still show what guests wanted. {note ?? ''}</p>
    </>
  )
}
