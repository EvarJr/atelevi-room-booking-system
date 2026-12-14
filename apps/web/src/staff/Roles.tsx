import { useEffect, useMemo, useState } from 'react'
import { AREAS, AREA_NAME, DEFAULT_GRANTS, JOBS, JOB_BLURB, JOB_NAME, VIEW_ONLY, YES_NO, type Area, type Grants, type Job, type Level } from '@atelevi/domain/roles'
import { ApiError, staffApi } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { Card } from '../admin/kit'

type Table = Record<Job, Grants>
const LABEL: Record<Level, string> = { none: 'No access', view: 'View only', edit: 'View and change' }
const choices = (a: Area): Level[] => (YES_NO.includes(a) ? ['none', 'edit'] : VIEW_ONLY.includes(a) ? ['none', 'view'] : ['none', 'view', 'edit'])
const word = (a: Area, l: Level) => (YES_NO.includes(a) ? (l === 'edit' ? 'Yes' : 'No') : LABEL[l])
const copy = (t: Table): Table => Object.fromEntries(JOBS.map((j) => [j, { ...t[j] }])) as Table

/** The owners' checklist: for every job, what each part of the system allows. Owners can always do everything. */
export function StaffRoles() {
  const [saved, setSaved] = useState<Table | null>(null), [draft, setDraft] = useState<Table | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { staffApi.roles().then((r) => { setSaved(r.grants); setDraft(copy(r.grants)) }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the roles.')) }, [])
  const changed = useMemo(() => (saved && draft ? JOBS.reduce((n, j) => n + AREAS.filter((a) => saved[j][a] !== draft[j][a]).length, 0) : 0), [saved, draft])
  if (bad) return <Notice tone="danger" title="That did not work">{bad}</Notice>
  if (!draft || !saved) return <p className="muted-note" aria-busy="true">Loading…</p>
  const set = (j: Job, a: Area, l: Level) => setDraft({ ...draft, [j]: { ...draft[j], [a]: l } })
  const save = async () => {
    setBusy(true); setBad('')
    try { await staffApi.saveRoles(draft); setSaved(copy(draft)); toast('Roles saved. They apply right away.') }
    catch (e) { setBad(e instanceof ApiError ? e.text : 'Could not save. Check your connection and try again.') } finally { setBusy(false) }
  }
  return (
    <div className="roles">
      <Notice tone="info" title="Owners can do everything">
        Owners are not on this list. They can open every page and change every setting, and everything they do is written to the Change log like anyone else’s. The jobs below decide what everyone else sees.
      </Notice>
      <Card title="What each job may do" sub="Pick one answer for each part of the system. People with that job see the change the next time they open a page." action={<div className="card-actions">
        <Button variant="ghost" disabled={busy} onClick={() => setDraft(copy(DEFAULT_GRANTS))}>Use the suggested set</Button>
        <Button disabled={busy || !changed} onClick={() => void save()}>{changed ? `Save ${changed} change${changed === 1 ? '' : 's'}` : 'Saved'}</Button>
      </div>}>
        <div className="roles-scroll">
          <table className="roles-grid">
            <caption className="sr-only">What each job may do, part by part</caption>
            <thead>
              <tr>
                <th scope="col">Part of the system</th>
                {JOBS.map((j) => <th scope="col" key={j}><strong>{JOB_NAME[j]}</strong><small>{JOB_BLURB[j]}</small></th>)}
              </tr>
            </thead>
            <tbody>
              {AREAS.map((a) => (
                <tr key={a}>
                  <th scope="row">{AREA_NAME[a]}</th>
                  {JOBS.map((j) => (
                    <td key={j} className={draft[j][a] !== DEFAULT_GRANTS[j][a] ? 'is-changed' : ''} data-level={draft[j][a]}>
                      <select aria-label={`${AREA_NAME[a]} for ${JOB_NAME[j]}`} value={draft[j][a]} onChange={(e) => set(j, a, e.target.value as Level)}>
                        {choices(a).map((l) => <option key={l} value={l}>{word(a, l)}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted-note">A highlighted answer differs from the suggested set. Money, profit and the cash count are the parts to keep tight: give them only to people you trust with the books.</p>
      </Card>
      <Card title="Always for owners only" sub="No job can be given these.">
        <ul className="roles-fixed">
          <li>People and roles: adding people, changing jobs, resetting passwords</li>
          <li>Rooms, Pricing, Services, Packages and Content</li>
          <li>Starting capital, and removing a recorded payment</li>
          <li>Maintenance and the sheet connections</li>
        </ul>
      </Card>
      <Card title="Rules built in" sub="These hold for every job.">
        <ul className="roles-fixed">
          <li>Nobody can verify money they recorded themselves. Another person has to check it. Owners are exempt, and what they do is logged.</li>
          <li>Anything a person tries without permission is refused by the server and written to the Change log as “access denied”.</li>
          <li>Guest names are for staff only and never reach the guest site.</li>
        </ul>
      </Card>
    </div>
  )
}
