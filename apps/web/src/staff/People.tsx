import { useCallback, useEffect, useState } from 'react'
import { Copy, KeyRound, Plus, UserPlus } from 'lucide-react'
import { timeAgo } from '@atelevi/domain/dates'
import { ApiError, staffApi, type Person } from '../lib/staffApi'
import { Button, Modal, Notice, toast } from '../ui'
import { Card, Field } from '../admin/kit'
import { copyText } from '../guest/Sent'
import { passphrase } from './passphrase'
import { staffSession } from './session'
import { JOBS, JOB_BLURB, JOB_NAME, type Job } from '@atelevi/domain/roles'

function JobPick({ value, onChange }: { value: Job; onChange: (j: Job) => void }) {
  return <Field label="Job" hint={JOB_BLURB[value]}><select value={value} onChange={(e) => onChange(e.target.value as Job)}>{JOBS.map((j) => <option key={j} value={j}>{JOB_NAME[j]}</option>)}</select></Field>
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 24)

export function StaffPeople() {
  const ss = staffSession.use()
  const me = ss.phase === 'in' ? ss.user.id : ''
  const [people, setPeople] = useState<Person[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('')
  const [modal, setModal] = useState<null | { kind: 'admin' } | { kind: 'super' } | { kind: 'edit'; person: Person }>(null)
  const load = useCallback(async () => {
    try { setPeople((await staffApi.people()).people); setError('') } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not load people.') } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  return (
    <>
      <Card title="People who can sign in" sub="Staff use a username and password. Owners use Google, or a username and password if they have no email. A person’s job decides what they can open: see Roles."
        action={<div className="card-actions"><Button variant="secondary" onClick={() => setModal({ kind: 'super' })}><Plus size={16} /> Owner</Button><Button onClick={() => setModal({ kind: 'admin' })}><UserPlus size={16} /> Add staff</Button></div>}>
        {error && <Notice tone="danger" title={error} />}
        <div className="people-list">
          {people.map((p) => (
            <button key={p.id} className={`person ${p.active ? '' : 'person--off'}`} onClick={() => setModal({ kind: 'edit', person: p })}>
              <span className="avatar">{p.name.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase()}</span>
              <span className="person__main"><strong>{p.name}{p.id === me && ' (you)'}</strong><small>{p.role === 'super' ? 'Owner' : JOB_NAME[p.job ?? 'front']} · {!p.google ? `@${p.username} · ` : ''}{p.email || 'no email'}</small></span>
              <span className="person__meta">{!p.active ? <span className="status status--lost">Turned off</span> : p.locked ? <span className="status status--cancelled">Locked</span> : p.mustChangePassword ? <span className="status status--replied">Not signed in yet</span> : <span className="status status--booked">Active</span>}<small>{p.lastSignIn ? `Last sign-in ${timeAgo(p.lastSignIn)}` : 'Never signed in'}</small></span>
            </button>
          ))}
          {!loading && people.length === 0 && !error && <p className="empty-row">No one yet.</p>}
        </div>
      </Card>
      {modal?.kind === 'admin' && <AddAdmin onClose={() => setModal(null)} onDone={load} />}
      {modal?.kind === 'super' && <AddSuper onClose={() => setModal(null)} onDone={load} />}
      {modal?.kind === 'edit' && <EditPerson person={modal.person} isMe={modal.person.id === me} onClose={() => setModal(null)} onDone={load} />}
    </>
  )
}

/** The message the owner sends a person with their sign-in: the same for a new person and for a password reset. */
function signInMessage(username: string, password: string, email: string, reset = false) {
  // the address people are given is the public one, even when an owner is signed in through the workers.dev address
  const site = /\.workers\.dev$/.test(location.hostname) ? 'https://atelevi.com' : location.origin
  return `Atelevi staff sign-in\nAddress: ${site}/#/login\nUsername: ${username}\n${reset ? 'New temporary password' : 'Temporary password'}: ${password}\n${email ? `We will email a 6-digit code to ${email} each time you sign in.` : 'You sign in with your username and password.'} You will choose your own ${reset ? 'new ' : ''}password the first time.`
}

function AddAdmin({ onClose, onDone, role = 'admin', onBack }: { onClose: () => void; onDone: () => void; role?: 'admin' | 'super'; onBack?: () => void }) {
  const [name, setName] = useState(''), [username, setUsername] = useState(''), [email, setEmail] = useState(''), [pw, setPw] = useState(passphrase())
  const [job, setJob] = useState<Job>('front'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [made, setMade] = useState<{ username: string; password: string; email: string } | null>(null)
  // the address people are given is the public one, even when an owner is signed in through the workers.dev address
  const site = /\.workers\.dev$/.test(location.hostname) ? 'https://atelevi.com' : location.origin
  const save = async () => {
    setBusy(true); setError('')
    try { await staffApi.addAdmin({ displayName: name.trim(), username: username.trim().toLowerCase(), email: email.trim(), password: pw, ...(role === 'admin' ? { job } : {}) }, role); setMade({ username: username.trim().toLowerCase(), password: pw, email: email.trim() }); onDone() }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not add this admin.') } finally { setBusy(false) }
  }
  const details = made && signInMessage(made.username, made.password, made.email)
  return (
    <Modal title={made ? (role === 'super' ? 'Super admin added' : 'Staff member added') : role === 'super' ? 'Add a super admin with a password' : 'Add a staff member'} onClose={onClose}>
      {made ? (
        <div className="modal-stack">
          <Notice tone="success" title="Share these details privately">This password is shown only now. The admin must choose their own at first sign-in.</Notice>
          <pre className="share-box">{details}</pre>
          <div className="modal__foot"><Button variant="secondary" onClick={async () => toast((await copyText(details!)) ? 'Copied' : 'Could not copy')}><Copy size={16} /> Copy details</Button><Button onClick={onClose}>Done</Button></div>
        </div>
      ) : (
        <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
          {onBack && <Notice tone="info" title="No email needed">This super admin signs in with a username and password, like an admin, and can use everything a super admin can. An email is optional and only adds a sign-in code.</Notice>}
          <Field label="Name shown to staff"><input value={name} onChange={(e) => { setName(e.target.value); if (!username || username === slug(name)) setUsername(slug(e.target.value)) }} maxLength={60} autoFocus /></Field>
          {role === 'admin' && <JobPick value={job} onChange={setJob} />}
          <Field label="Username" hint="Letters, numbers, dots and dashes. Used to sign in."><input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" spellCheck={false} maxLength={32} /></Field>
          <Field label="Their email (optional)" hint="With an email, sign-in also asks for a 6-digit code sent there. Leave it empty and a username and password are enough."><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" /></Field>
          <Field label="Temporary password" hint="At least 8 characters. They choose their own at first sign-in."><span className="promo-row"><input value={pw} onChange={(e) => setPw(e.target.value)} spellCheck={false} /><Button variant="ghost" onClick={() => setPw(passphrase())}><KeyRound size={15} /> New</Button></span></Field>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="modal__foot">{onBack && <Button variant="ghost" onClick={onBack}>Use Google instead</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !name.trim() || username.length < 3 || (email.trim() !== '' && !email.includes('@')) || pw.length < 10}>{busy ? 'Adding…' : 'Add staff'}</Button></div>
        </form>
      )}
    </Modal>
  )
}

function AddSuper({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [withPassword, setWithPassword] = useState(false)
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { await staffApi.addSuper({ displayName: name.trim(), email: email.trim() }); toast('Super admin added'); onDone(); onClose() }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not add this super admin.') } finally { setBusy(false) }
  }
  if (withPassword) return <AddAdmin role="super" onClose={onClose} onDone={onDone} onBack={() => setWithPassword(false)} />
  return (
    <Modal title="Add a super admin" onClose={onClose}>
      <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Notice tone="info" title="Super admins sign in with Google">Only this exact Google email can get in. There is no password to share.</Notice>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus /></Field>
        <Field label="Their Google email" hint="The Gmail or Google Workspace address they sign in to Google with."><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" /></Field>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="modal__foot"><Button variant="ghost" onClick={() => setWithPassword(true)}>No email? Use a password</Button><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !name.trim() || !email.includes('@')}>{busy ? 'Adding…' : 'Add super admin'}</Button></div>
      </form>
    </Modal>
  )
}

function EditPerson({ person, isMe, onClose, onDone }: { person: Person; isMe: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(person.name), [username, setUsername] = useState(person.username), [email, setEmail] = useState(person.email)
  const [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [reset, setReset] = useState<string | null>(null)
  const admin = !person.google, [job, setJob] = useState<Job>(person.job ?? 'front')
  const run = async (patch: Parameters<typeof staffApi.editPerson>[1], ok: string, close = true) => {
    setBusy(true); setError('')
    try { await staffApi.editPerson(person.id, patch); toast(ok); onDone(); if (close) onClose() } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save.') } finally { setBusy(false) }
  }
  const dirty = (person.role === 'admin' && job !== (person.job ?? 'front')) || name.trim() !== person.name || (admin && username !== person.username) || email.trim().toLowerCase() !== person.email
  return (
    <Modal title={person.name} onClose={onClose}>
      <div className="modal-stack">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
        {person.role === 'admin' && <JobPick value={job} onChange={setJob} />}
        {admin && <Field label="Username"><input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" spellCheck={false} maxLength={32} /></Field>}
        <Field label={admin ? 'Email for sign-in codes (optional)' : 'Google email'} hint={admin ? 'Empty means username and password only, with no code.' : 'Changing this means a different Google account must sign in.'}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" /></Field>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="modal__foot"><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={busy || !dirty} onClick={() => void run({ ...(person.role === 'admin' && job !== (person.job ?? 'front') && { job }), ...(name.trim() !== person.name && { displayName: name.trim() }), ...(admin && username !== person.username && { username }), ...(email.trim().toLowerCase() !== person.email && { email: email.trim() }) }, 'Saved')}>Save changes</Button></div>

        {person.locked && person.active && (
          <div className="danger-zone">
            <strong>This account is locked</strong>
            <p>Too many wrong passwords in a row. It unlocks by itself after 15 minutes, or you can let them try again now.</p>
            <Button variant="secondary" disabled={busy} onClick={() => void run({ unlock: true }, 'Unlocked. They can try again now.', true)}>Unlock now</Button>
          </div>
        )}
        {admin && (
          <div className="danger-zone">
            <strong>Reset password</strong>
            {reset ? <><Notice tone="success" title="Password reset">Share this privately. They are signed out everywhere and must choose a new one.</Notice><pre className="share-box">{signInMessage(person.username, reset, person.email, true)}</pre><Button variant="secondary" onClick={async () => toast((await copyText(signInMessage(person.username, reset, person.email, true))) ? 'Copied' : 'Could not copy')}><Copy size={16} /> Copy details</Button></>
              : <span className="promo-row"><input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New temporary password" spellCheck={false} /><Button variant="ghost" onClick={() => setPw(passphrase())}><KeyRound size={15} /> New</Button><Button variant="secondary" disabled={busy || pw.length < 10} onClick={async () => { setBusy(true); setError(''); try { await staffApi.editPerson(person.id, { newPassword: pw }); setReset(pw); onDone() } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not reset.') } finally { setBusy(false) } }}>Reset</Button></span>}
          </div>
        )}
        {!isMe && (
          <div className="danger-zone">
            <strong>{person.active ? 'Turn off this account' : 'Turn this account back on'}</strong>
            <p>{person.active ? 'They are signed out right away and cannot sign in. Their past actions keep their name.' : 'They will be able to sign in again.'}</p>
            <Button variant={person.active ? 'danger' : 'secondary'} disabled={busy} onClick={() => void run({ active: !person.active }, person.active ? 'Account turned off' : 'Account turned on')}>{person.active ? 'Turn off' : 'Turn on'}</Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
