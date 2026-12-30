import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { SECURITY_KINDS, type SecurityReport, type SecurityStatus } from '@atelevi/domain/security'
import { ApiError, staffApi } from '../lib/staffApi'
import { Card } from '../admin/kit'
import { HBars } from './HBars'
import { Button, toast } from '../ui'

const STATUS: Record<SecurityStatus, { label: string; tone: string }> = {
  quiet: { label: 'Quiet', tone: 'ok' },
  busy: { label: 'Busy', tone: 'warn' },
  pressure: { label: 'Under pressure', tone: 'bad' },
}
const dayLabel = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })

/** What the site has refused lately, so the owners can see a push before it hurts: too many requests, failed human checks, wrong staff passwords,
 *  odd requests. Counts and addresses only. Owners only. */
export function StaffSecurity() {
  const [days, setDays] = useState(7), [r, setR] = useState<SecurityReport | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setBusy(true); setBad('')
    try { setR((await staffApi.security(days)).report) } catch (e) { setBad(e instanceof ApiError ? `${e.text} (${e.status})` : 'We could not reach the site. Refresh and try again.') } finally { setBusy(false) }
  }, [days])
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load() }, 60_000); return () => clearInterval(t) }, [load])
  const copy = async (ip: string) => { try { await navigator.clipboard.writeText(ip); toast('Address copied') } catch { toast('Could not copy. Select the address and copy it.') } }
  return (
    <>
      <div className="toolbar">
        <label className="search-mini">Period <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period"><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label>
        <Button variant="secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={16} className={busy ? 'spin-once' : ''} aria-hidden="true" /> {busy ? 'Refreshing…' : 'Refresh'}</Button>
      </div>
      {bad && <p className="ex-err" role="alert">{bad}</p>}
      {r && (
        <>
          <div className={`sec-status sec-status--${STATUS[r.status].tone}`} role="status"><strong>{STATUS[r.status].label}</strong><span>{r.summary}</span></div>
          <div className="dash-grid dash-grid--even">
            <Card title="What the site refused" sub="Counted every minute. Cloudflare already stops the biggest floods before they reach the site.">
              <table className="plain-table"><thead><tr><th>What</th><th>Last hour</th><th>Last 24 hours</th><th>This period</th></tr></thead>
                <tbody>{r.kinds.map((k) => <tr key={k.kind}><td>{k.label}</td><td>{k.hour}</td><td>{k.day}</td><td>{k.period}</td></tr>)}</tbody></table>
            </Card>
            <Card title="The last 24 hours" sub="Every refusal, by hour (Philippine time).">
              <HBars rows={r.hours.map((h) => ({ label: h.hour, n: h.n }))} />
            </Card>
            {days > 1 && <Card title="Day by day"><HBars rows={r.days.map((d) => ({ label: dayLabel(d.day), n: d.n }))} /></Card>}
            <Card title="Busiest addresses" sub="Kept for 30 days and shown to owners only. To stop one, block it in Cloudflare (steps below).">
              {r.topIps.length ? (
                <table className="plain-table"><thead><tr><th>Address</th><th>Refusals</th><th>What it did</th><th /></tr></thead>
                  <tbody>{r.topIps.map((x) => <tr key={x.ip}><td><code>{x.ip}</code></td><td>{x.n}</td><td>{x.kinds.map((k) => SECURITY_KINDS[k]).join('; ')}</td><td><button type="button" className="text-button" onClick={() => void copy(x.ip)}>Copy</button></td></tr>)}</tbody></table>
              ) : <p className="muted-note">No refused requests in this period.</p>}
            </Card>
            <Card title="Places they asked for" sub="The addresses on the site that were hit most when refused.">
              {r.topPaths.length ? <HBars rows={r.topPaths.map((x) => ({ label: x.path, n: x.n }))} /> : <p className="muted-note">Nothing yet.</p>}
            </Card>
          </div>
        </>
      )}
      <Card title="If the site is under attack" sub="Done in the Cloudflare dashboard, where the site's address (atelevi.com) is managed. Menu names move around from time to time, so search the dashboard for the words in bold if one is not where it says.">
        <ol className="sec-steps">
          <li><b>Check it is real.</b> The status above says Under pressure, or the site is slow or not opening for guests.</li>
          <li><b>Under Attack mode.</b> In Security settings, set the security level to <b>I'm Under Attack</b>. Every visitor gets a few-second check first, and bots fail it. Turn it back to normal when the status is Quiet again.</li>
          <li><b>Block one address.</b> Security, then Security rules, then Create rule. Choose <b>IP Source Address</b> equals the address from the table above, and the action <b>Block</b>.</li>
          <li><b>Bot Fight Mode.</b> In Security settings, turn <b>Bot Fight Mode</b> on. It is free and works all the time.</li>
          <li><b>Rate limit.</b> The free plan includes one rate-limiting rule. Make it for addresses that start with /api/ and block an address for 10 minutes if it sends more than 100 requests in 10 seconds.</li>
          <li>Cloudflare's DDoS protection is always on and needs no setting. Guests' inquiries, the Supabase database and staff sign-in all keep working behind it.</li>
        </ol>
      </Card>
    </>
  )
}
