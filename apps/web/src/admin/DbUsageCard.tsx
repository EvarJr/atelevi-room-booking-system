// Super admin: how full the free database is, what takes the room, and how long until it is full.
import { useEffect, useState } from 'react'
import { CircleCheck, TriangleAlert, OctagonAlert } from 'lucide-react'
import { staffApi, type DbUsage } from '../lib/staffApi'
import { Card } from './kit'

const mb = (b: number) => (b >= 1024 * 1024 * 100 ? Math.round(b / 1048576) : Math.round((b / 1048576) * 10) / 10) + ' MB'
const kb = (b: number) => (b >= 1048576 ? mb(b) : Math.max(1, Math.round(b / 1024)) + ' KB')
const LABEL: Record<string, string> = { inquiries: 'Inquiries', inquiry_rooms: 'Rooms in inquiries', audit_log: 'Activity log', photos: 'Room photos', images: 'Photos', sessions: 'Sign-ins', availability_blocks: 'Closed nights', settings: 'Settings' }

export function DbUsageCard() {
  const [u, setU] = useState<DbUsage | null>(null), [bad, setBad] = useState(false)
  useEffect(() => { staffApi.dbUsage().then(setU).catch(() => setBad(true)) }, [])
  const note = !u ? null : u.level === 'bad' ? { Icon: OctagonAlert, text: 'Almost full. Tell your developer now: when it is full the site stops saving inquiries.' }
    : u.level === 'warn' ? { Icon: TriangleAlert, text: 'Getting full. Plan to free space or move to a paid plan soon.' }
    : { Icon: CircleCheck, text: 'Plenty of room.' }
  const top = u?.tables[0]?.bytes || 1
  return (
    <Card title="Free space" sub="The free database holds 500 MB. This shows how much is used. It checks again each time you open this page.">
      {bad && <p className="muted-note">Could not read the database size right now.</p>}
      {!u && !bad && <p className="muted-note" aria-busy="true">Loading…</p>}
      {u && !u.available && <p className="muted-note">Not switched on yet. Run migration <code>0015_db_usage.sql</code> in Supabase (SQL editor), then reload this page.</p>}
      {u?.available && note && (
        <div className="db-use">
          <div className="db-use__head"><strong>{mb(u.usedBytes)}</strong> of {mb(u.limitBytes)} used <span>({u.percent}%)</span></div>
          <div className={`db-use__bar db-use__bar--${u.level}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, u.percent)} aria-label="Database space used"><i style={{ width: `${Math.max(1, Math.min(100, u.percent))}%` }} /></div>
          <p className={`av-check__note av-check__note--${u.level === 'ok' ? 'ok' : u.level === 'warn' ? 'warn' : 'bad'}`}><note.Icon size={16} /> {note.text}</p>
          <p className="row-sub">
            {u.perDayBytes == null ? 'The growth forecast appears after a few days of readings.'
              : u.perDayBytes <= 0 ? 'Not growing right now.'
              : u.daysLeft == null ? `Growing about ${kb(u.perDayBytes)} a day.`
              : `Growing about ${kb(u.perDayBytes)} a day. At this pace it is full in about ${u.daysLeft > 730 ? 'more than 2 years' : u.daysLeft > 60 ? `${Math.round(u.daysLeft / 30)} months` : `${u.daysLeft} days`}.`}
          </p>
          {u.tables.length > 0 && (
            <div className="db-use__tables">
              <strong>What takes the room</strong>
              {u.tables.slice(0, 8).map((t) => (
                <div key={t.name} className="db-use__row"><span>{LABEL[t.name] ?? t.name}<small>{t.rows.toLocaleString('en-PH')} rows</small></span><i style={{ width: `${Math.max(2, Math.round((t.bytes / top) * 100))}%` }} /><b>{kb(t.bytes)}</b></div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
