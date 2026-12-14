import { useEffect, useState } from 'react'
import { staffApi, type Reports } from '../lib/staffApi'
import { Bars } from '../admin/Overview'
import { Card } from '../admin/kit'
import { peso } from '../ui'
import { LIVE } from '../state'
import { SectionTabs, TabPanel, useTab } from '../admin/SectionTabs'
import { BusinessHealth } from './Business'
import { RoomCalendars } from './RoomCalendars'
import { ExportData } from './Export'

const STATUSES = ['New', 'Replied', 'Positive inquiry', 'Booked', 'Lost', 'Cancelled']
const monthName = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })

const dayLabel = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })

function HBars({ rows }: { rows: { label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n))
  return <div className="hbars">{rows.map((r) => <div key={r.label}><span>{r.label}</span><i style={{ width: `${(r.n / max) * 100}%` }} /><b>{r.n}</b></div>)}</div>
}

type Tab = 'business' | 'calendars' | 'site' | 'export'
const TABS = ['business', 'calendars', 'site', 'export'] as const
/** Reports for the owners: is the business prospering, who is in which room, how the guest site is doing, and the Excel download. */
export function StaffReports() {
  const [tab, setTab] = useTab<Tab>('reports', LIVE ? 'business' : 'site', TABS)
  return (
    <>
      <SectionTabs label="Reports" value={tab} onChange={setTab} tabs={LIVE ? [{ id: 'business', label: 'Business' }, { id: 'calendars', label: 'Room calendars' }, { id: 'site', label: 'Guest site' }, { id: 'export', label: 'Excel download' }] : [{ id: 'site', label: 'Guest site' }]} />
      <TabPanel id={tab}>{!LIVE ? <SiteReports /> : tab === 'business' ? <BusinessHealth /> : tab === 'calendars' ? <RoomCalendars /> : tab === 'export' ? <ExportData /> : <SiteReports />}</TabPanel>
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
