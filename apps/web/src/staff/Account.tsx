import { useState } from 'react'
import { ApiError, staffApi } from '../lib/staffApi'
import { Brand, Button, Notice, toast } from '../ui'
import { Card, Field } from '../admin/kit'
import { app } from '../state'
import { setStaff, signOutStaff, staffSession } from './session'

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [cur, setCur] = useState(''), [next, setNext] = useState(''), [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [show, setShow] = useState(false)
  const type = show ? 'text' : 'password'
  const save = async () => {
    if (next !== again) { setError('The two new passwords are not the same.'); return }
    setBusy(true); setError('')
    try { await staffApi.changePassword(cur, next); toast('Password changed'); setCur(''); setNext(''); setAgain(''); onDone() }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not change it.') } finally { setBusy(false) }
  }
  return (
    <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <Field label="Current password"><input type={type} value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
      <Field label="New password" hint="At least 8 characters. You decide. A short phrase of a few words is easy to remember and hard to guess."><input type={type} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
      <Field label="New password again"><input type={type} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" /></Field>
      <label className="check-row"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords</label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <Button type="submit" disabled={busy || !cur || next.length < 8}>{busy ? 'Saving…' : 'Change password'}</Button>
    </form>
  )
}

export function AccountPage() {
  const ss = staffSession.use()
  const user = ss.phase === 'in' ? ss.user : null
  const [name, setName] = useState(user?.name ?? ''), [username, setUsername] = useState(user?.username ?? '')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  if (!user) return null
  const admin = !user.google
  const dirty = name.trim() !== user.name || (admin && username !== user.username)
  const save = async () => {
    setBusy(true); setError('')
    try { setStaff((await staffApi.editMe({ ...(name.trim() !== user.name && { displayName: name.trim() }), ...(admin && username !== user.username && { username }) })).user); toast('Saved') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save.') } finally { setBusy(false) }
  }
  return (
    <div className="dash-grid pricing-grid">
      <div className="cards-col">
        <Card title="Your details" sub={admin ? 'You sign in with your username and password.' : 'You sign in with Google.'}>
          <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <Field label="Name shown to staff"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
            {admin && <Field label="Username"><input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" spellCheck={false} maxLength={32} /></Field>}
            <Field label={admin ? 'Email for sign-in codes' : 'Google email'} hint="A super admin can change this for you."><input value={user.email} readOnly placeholder="None: username and password only" /></Field>
            {error && <p className="field-error" role="alert">{error}</p>}
            <Button type="submit" disabled={busy || !dirty || !name.trim()}>Save</Button>
          </form>
        </Card>
      </div>
      <div className="cards-col">
        {admin ? <Card title="Change your password" sub="You will be signed out on your other devices."><PasswordForm onDone={() => void 0} /></Card>
          : <Card title="Password"><p>Your sign-in is handled by Google, so there is no password here. Turn on 2-step verification in your Google account for extra safety.</p></Card>}
        <Card title="Sign out"><Button variant="secondary" onClick={() => void signOutStaff()}>Sign out of this device</Button></Card>
      </div>
    </div>
  )
}

/** Shown before anything else when a super admin has set or reset the password. */
export function ForcedPassword() {
  const st = app.use(), ss = staffSession.use()
  const user = ss.phase === 'in' ? ss.user : null
  return (
    <main className="login">
      <div className="login-card">
        <Brand name={st.hotel.name} />
        <h1>Choose your own password</h1>
        <p>Hi {user?.name}. The password you were given is only for your first sign-in. Pick one only you know.</p>
        <Notice tone="info" title="Enter the temporary password as your current password" />
        <PasswordForm onDone={() => user && setStaff({ ...user, mustChangePassword: false })} />
        <button className="text-button" onClick={() => void signOutStaff()}>Sign out</button>
      </div>
    </main>
  )
}
