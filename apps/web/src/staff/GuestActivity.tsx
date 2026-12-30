import { useEffect, useState } from 'react'
import { PAGE_LABEL, SEND_PROBLEMS, type Journey } from '@atelevi/domain/activity'
import { ApiError, staffApi } from '../lib/staffApi'
import { Card } from '../admin/kit'
import { HBars } from './HBars'
import { peso, toast } from '../ui'
import { PUBLIC_SITE, SRC_RE } from '@atelevi/domain/source'

const monthName = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const longDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const stamp = (ms: number) => new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
/** A link for a Facebook post or an ad: the same site, with a name on the end so the report shows how many guests it brought. */
function LinkBuilder() {
  const [name, setName] = useState('fbpost')
  const clean = name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+/, '').slice(0, 24).replace(/[-_]+$/, '')
  const link = SRC_RE.test(clean) ? `${PUBLIC_SITE}/?src=${clean}` : ''
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied') } catch { toast('Could not copy. Select the link and copy it.') } }
  return (
    <Card title="Make a link for a post or an ad" sub="Use a different name for each post. The table above then shows how many guests each one brought.">
      <div className="link-builder">
        <label className="search-mini">Name <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Link name" maxLength={40} placeholder="fbpost" /></label>
        <code>{link || 'Use letters and numbers'}</code>
        <button type="button" className="button button--secondary" disabled={!link} onClick={() => void copy()}>Copy link</button>
      </div>
    </Card>
  )
}
const leadText = (n: number) => (n <= 0 ? 'Same day' : n === 1 ? '1 day' : n < 60 ? `${n} days` : `${Math.round(n / 30)} months`)
type Data = NonNullable<Awaited<ReturnType<typeof staffApi.activity>>>

/** What guests did on the site, anonymously: the dates and guests they searched (also when they never sent an inquiry), the rooms they opened and chose,
 *  and how far each one went. Searches made by signed-in staff are kept apart and labelled "Admin search". */
export function GuestActivity() {
  const [days, setDays] = useState(30), [who, setWho] = useState<'exclude' | 'only' | 'all'>('exclude'), [notSent, setNotSent] = useState(false)
  const [d, setD] = useState<Data | null>(null), [bad, setBad] = useState(''), [open, setOpen] = useState<string | null>(null)
  useEffect(() => { setD(null); setBad(''); staffApi.activity(days, who, notSent).then(setD).catch((e) => setBad(e instanceof ApiError ? `${e.text} (${e.status})` : 'We could not reach the site. Refresh and try again.')) }, [days, who, notSent])
  const room = (id: string) => d?.rooms[id] ?? id
  const r = d?.report
  return (
    <>
      <div className="toolbar">
        <label className="search-mini">Period <select value={days} onChange={(e) => setDays(+e.target.value)} aria-label="Period"><option value={0}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label>
        <label className="search-mini">Show <select value={who} onChange={(e) => setWho(e.target.value as typeof who)} aria-label="Whose activity"><option value="exclude">Guests only</option><option value="only">Admin searches only</option><option value="all">Guests and admin searches</option></select></label>
        <label className="check-inline"><input type="checkbox" checked={notSent} onChange={(e) => setNotSent(e.target.checked)} /> Only guests who did not send an inquiry</label>
      </div>
      {bad && <p className="muted-note" role="alert">We could not load the report: {bad}</p>}
      {!d && !bad && <p className="muted-note" aria-busy="true">Loading…</p>}
      {r && d && (!r.visitors ? <p className="muted-note">Nothing recorded for this selection yet. It fills in as guests use the site.</p> : (
        <>
          <div className="stats-grid">{([
            ['Visitors', r.visitors, 'Each device counts once'], ['Searched dates', r.searchers, 'Reached the available rooms'],
            ['Searched, did not send', r.notSent, 'No inquiry from them'], ['Sent an inquiry', r.sentCount, 'Reached the last step'],
          ] as [string, number, string][]).map(([l, v, s]) => <article className="stat-card" key={l}><span>{l}</span><strong>{v.toLocaleString()}</strong><small>{s}</small></article>)}</div>
          <div className="dash-grid dash-grid--even">
            <Card title="How far guests went" sub="Visitors who reached each page or went further"><HBars rows={r.funnel.map((f) => ({ label: f.label, n: f.n }))} /></Card>
            <Card title="Rooms: looked at and chosen" sub="Guests who opened a room, and guests who chose it">{r.rooms.length ? <HBars rows={r.rooms.flatMap((x) => [{ label: `${room(x.roomId)} · looked at`, n: x.viewed }, { label: `${room(x.roomId)} · chosen`, n: x.picked }])} /> : <p className="muted-note">No room was opened yet.</p>}</Card>
          </div>
          <div className="dash-grid dash-grid--even">
            <Card title="Dates guests searched" sub="Check-in dates searched most">{r.topDates.length ? <HBars rows={r.topDates.map((x) => ({ label: longDay(x.date), n: x.n }))} /> : <p className="muted-note">No searches yet.</p>}</Card>
            <Card title="How early they search" sub={r.searchers ? `Usually ${leadText(r.lead.median)} before the stay` : ''}><HBars rows={r.lead.buckets} /></Card>
          </div>
          <div className="dash-grid dash-grid--even">
            <Card title="Searched check-in by month"><HBars rows={r.byMonth.map((x) => ({ label: monthName(x.month), n: x.n }))} /></Card>
            <Card title="Number of guests searched"><HBars rows={r.pax} /></Card>
          </div>
          <Card title="Where guests came from" sub="How each guest first reached the site, and how many of them searched and sent an inquiry">
            <table className="plain-table"><thead><tr><th>From</th><th>Guests</th><th>Searched dates</th><th>Sent an inquiry</th></tr></thead>
              <tbody>{r.sources.map((x) => <tr key={x.src}><td>{x.label}</td><td>{x.visitors}</td><td>{x.searched}</td><td>{x.sent}</td></tr>)}</tbody></table>
          </Card>
          <Card title="Busy hours" sub="Guests on the site in each hour of the day (Manila time), added up over the period. The best time to post is just before the busiest hours."><HBars rows={r.byHour.filter((h) => h.visitors > 0).map((h) => ({ label: `${hourName(h.hour)}${h.sent ? ` · ${h.sent} sent` : ''}`, n: h.visitors }))} /></Card>
          <LinkBuilder />
          <Card title="Pressed Send but it did not go through" sub={r.sendTrouble.pressed ? `${r.sendTrouble.pressed} guest${r.sendTrouble.pressed === 1 ? '' : 's'} pressed Send. ${r.sendTrouble.stuck} never got an inquiry through.` : 'No guest has pressed Send in this period.'}>{r.sendTrouble.reasons.length ? <HBars rows={r.sendTrouble.reasons.map((x) => ({ label: x.label, n: x.n }))} /> : <p className="muted-note">No problems when sending.</p>}</Card>
          <Card title="Where guests who did not send stopped" sub={r.reviewTotal.n ? `The last page they were on. Those who reached the review page saw a typical total of ${peso(r.reviewTotal.median)} (${r.reviewTotal.n} guest${r.reviewTotal.n === 1 ? '' : 's'}).` : 'The last page they were on, among guests who searched dates.'}>{r.stoppedAt.length ? <HBars rows={r.stoppedAt.map((x) => ({ label: x.label, n: x.n }))} /> : <p className="muted-note">Every guest who searched sent an inquiry.</p>}</Card>
          <Card title="Dates with no available room" sub="Stays guests searched when every room was taken. These are the dates people wanted but could not book.">{r.noRooms.length ? <HBars rows={r.noRooms.map((x) => ({ label: `${longDay(x.checkIn)} to ${longDay(x.checkOut)}`, n: x.n }))} /> : <p className="muted-note">Every search so far found a room.</p>}</Card>
          <Card title="Length of stay searched"><HBars rows={r.nights} /></Card>
          <Card className="report-gap" title="Each visitor" sub="Newest first. Unknown guests: only a number, no name or contact. Open one to see where they went.">
            <div className="table-card daily-table">
              <div className="table-head"><span>Visitor</span><span>Last seen</span><span>Went as far as</span><span>Dates searched</span><span>Rooms</span></div>
              {r.journeys.map((j) => <Row key={j.visitor} j={j} open={open === j.visitor} toggle={() => setOpen(open === j.visitor ? null : j.visitor)} room={room} />)}
            </div>
          </Card>
          <p className="muted-note">Anonymous: a random code in the guest’s browser, kept {90} days. Guests who switch on “Do Not Track” are not counted. Times are Philippine time.{d.capped ? ' Showing the latest 20,000 actions.' : ''}</p>
        </>
      ))}
    </>
  )
}

function Row({ j, open, toggle, room }: { j: Journey; open: boolean; toggle: () => void; room: (id: string) => string }) {
  const s = j.searches[0], more = j.searches.length - 1
  return (
    <>
      <button type="button" className="table-row table-row--button" aria-expanded={open} onClick={toggle}>
        <span><strong>{j.label}</strong>{j.staff && <em className="tag tag--staff"> Admin search</em>}{j.sent && <em className="tag tag--ok"> Sent inquiry</em>}{!j.sent && j.problems.length > 0 && <em className="tag tag--warn"> Send failed</em>}</span>
        <span>{stamp(j.last)}</span><span>{PAGE_LABEL[j.furthest]}</span>
        <span>{s ? `${longDay(s.checkIn)} to ${longDay(s.checkOut)} · ${s.adults + s.kids} guests${s.none ? ' · no room available' : ''}${more > 0 ? ` (+${more} more)` : ''}` : '—'}</span>
        <span>{j.picked.length ? `Chose ${j.picked.map(room).join(', ')}` : j.viewed.length ? `Looked at ${j.viewed.length}` : '—'}</span>
      </button>
      {open && <div className="journey" role="region" aria-label={`${j.label} activity`}>
        {j.problems.length > 0 && <p><b>Send did not go through:</b> {j.problems.map((x) => SEND_PROBLEMS[x]).join('; ')}{j.sent ? ' (they sent it later)' : ''}</p>}
        <p><b>Stopped at:</b> {j.sent ? 'Sent an inquiry' : PAGE_LABEL[j.leftAt]}</p>
        {(j.price.from != null || j.price.total != null) && <p><b>Price seen:</b> {[j.price.from != null ? `from ${peso(j.price.from)} for the cheapest room` : '', j.price.total != null ? `${peso(j.price.total)} total on the review page` : ''].filter(Boolean).join(' · ')}</p>}
        <p><b>Pages, in order:</b> {j.pages.length ? j.pages.map((p) => PAGE_LABEL[p]).join(' → ') : '—'}</p>
        {j.searches.map((x, i) => <p key={i}><b>Searched:</b> {longDay(x.checkIn)} to {longDay(x.checkOut)}, {x.adults} adult{x.adults === 1 ? '' : 's'}{x.kids ? `, ${x.kids} child${x.kids === 1 ? '' : 'ren'}` : ''}, {x.rooms} room{x.rooms === 1 ? '' : 's'}{x.none && <em className="tag tag--warn"> No room available</em>}</p>)}
        {j.viewed.length > 0 && <p><b>Looked at:</b> {j.viewed.map(room).join(', ')}</p>}
        {j.picked.length > 0 && <p><b>Chose:</b> {j.picked.map(room).join(', ')}</p>}
        <p><b>First seen:</b> {stamp(j.first)}</p>
      </div>}
    </>
  )
}
