import { useEffect, useState } from 'react'
import { LockKeyhole, Mail } from 'lucide-react'
import { app } from '../state'
import { ApiError, staffApi } from '../lib/staffApi'
import { Brand, Button, go, Notice } from '../ui'
import { checkHelp, retryCheck, turnstileEnabled, useTurnstile } from '../guest/Turnstile'
import { setStaff, staffSession } from './session'

export function StaffLogin() {
  const st = app.use(), ss = staffSession.use()
  const bot = useTurnstile()
  const [user, setUser] = useState(''), [pass, setPass] = useState(''), [show, setShow] = useState(false)
  const [step, setStep] = useState<'password' | 'code'>('password')
  const [challenge, setChallenge] = useState(''), [hint, setHint] = useState(''), [code, setCode] = useState('')
  const [queued, setQueued] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(ss.phase === 'out' ? ss.notice ?? '' : ''), [wait, setWait] = useState(0)

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t) }, [wait])
  useEffect(() => { if (ss.phase === 'in') go('/staff') }, [ss.phase])
  // the bot check runs in the background; if it is still working when Continue is pressed, sign in the moment it is ready
  useEffect(() => { if (queued && bot.token) { setError(''); void login() } }, [queued, bot.token]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (queued && bot.failed) { setQueued(false); setError(checkHelp(bot.code)) } }, [queued, bot.failed]) // eslint-disable-line react-hooks/exhaustive-deps

  // a check that is slow gets a second start after 8 s, and after 20 s we stop waiting and say so, so the page never sits there silently
  useEffect(() => {
    if (!queued || bot.token) return
    const again = setTimeout(retryCheck, 8000)
    const stop = setTimeout(() => { setQueued(false); setError('The security check is taking too long. Check your connection, turn off any VPN or ad blocker for this site, then press Continue again.'); retryCheck() }, 20000)
    return () => { clearTimeout(again); clearTimeout(stop) }
  }, [queued, bot.token])

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.text : 'Something went wrong. Try again.')

  const login = async () => {
    if (busy || !user.trim() || !pass) return
    if (turnstileEnabled && !bot.token) {
      if (bot.failed) { setError(checkHelp(bot.code)); return }
      setQueued(true); setError(''); return // signs in by itself when the check finishes
    }
    setQueued(false); setBusy(true); setError('')
    try {
      const r = await staffApi.login(user.trim().toLowerCase(), pass, bot.token ?? undefined)
      if (r.user) { setStaff(r.user); go('/staff'); return }
      setChallenge(r.challengeId ?? ''); setHint(r.emailHint ?? ''); setStep('code'); setWait(30); setPass('')
    } catch (e) { fail(e); bot.reset() } finally { setBusy(false) }
  }
  const verify = async () => {
    if (busy || code.length !== 6) return
    setBusy(true); setError('')
    try { setStaff((await staffApi.verify(challenge, code)).user); go('/staff') } catch (e) {
      fail(e); setCode('')
      if (e instanceof ApiError && e.code === 'code-expired') { setStep('password'); bot.reset() }
    } finally { setBusy(false) }
  }
  const resend = async () => {
    if (wait > 0) return
    try { const r = await staffApi.resend(challenge); setHint(r.emailHint); setWait(30); setError('') } catch (e) { fail(e) }
  }

  if (ss.phase === 'off') return (
    <main className="login"><div className="login-card">
      <Brand name={st.hotel.name} onClick={() => go('/')} />
      <h1>Staff sign in</h1>
      <Notice tone="warning" title="Staff sign-in is not set up yet">The owners need to finish the setup first. It will work here once that is done.</Notice>
      <button className="text-button" onClick={() => go('/')}>Back to guest site</button>
    </div></main>
  )

  return (
    <main className="login">
      <div className="login-card">
        <Brand name={st.hotel.name} onClick={() => go('/')} />
        {step === 'password' ? <>
          <h1>Staff sign in</h1>
          <p>Admins sign in with the username and password a super admin gave you.</p>
          <form className="login-form" onSubmit={(e) => { e.preventDefault(); void login() }}>
            <label className="input-label">Username<input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
            <label className="input-label">Password<span className="pw-field"><input type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" /><button type="button" className="pw-toggle" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></span></label>
            <div ref={bot.box} className="bot-check" />
            {queued && !error && <p className="login-wait" role="status">Checking that the page is safe. You will be signed in as soon as it is done.</p>}
            {error && <p className="field-error" role="alert">{error}</p>}
            <Button type="submit" disabled={busy || queued}><LockKeyhole size={17} /> {busy || queued ? 'Checking…' : 'Continue'}</Button>
          </form>
          <div className="login-or"><span>Super admins</span></div>
          <a className="button button--secondary" href="/api/staff/google-start"><GoogleMark /> Continue with Google</a>
          <small className="login-note">Only Google accounts saved by an owner can sign in. Forgot your password? Ask a super admin to reset it.</small>
        </> : <>
          <h1>Check your email</h1>
          <p>We sent a 6-digit code to <strong>{hint}</strong>. It works for 10 minutes.</p>
          <form className="login-form" onSubmit={(e) => { e.preventDefault(); void verify() }}>
            <label className="input-label">Sign-in code<input className="code-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" autoFocus /></label>
            {error && <p className="field-error" role="alert">{error}</p>}
            <Button type="submit" disabled={busy || code.length !== 6}><Mail size={17} /> {busy ? 'Checking…' : 'Sign in'}</Button>
          </form>
          <div className="login-row">
            <button className="text-button" onClick={resend} disabled={wait > 0}>{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}</button>
            <button className="text-button" onClick={() => { setStep('password'); setCode(''); setError(''); bot.reset() }}>Use a different account</button>
          </div>
        </>}
      </div>
    </main>
  )
}

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.9 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
)
