import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './lib/ErrorBoundary'
import { PageProblem } from './guest/PageProblem'
import './index.css'
import { finishGoogleSignIn } from './staff/session'

// the site was updated while this page was open, so a piece it needs is gone: load the new version once instead of showing a blank screen
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('atelevi-reloaded') ?? 0)
    if (Date.now() - last < 60_000) return   // already tried a moment ago: do not loop
    sessionStorage.setItem('atelevi-reloaded', String(Date.now()))
  } catch { /* storage is off: reload anyway, once per page load */ }
  e.preventDefault(); location.reload()
})

// a Google sign-in returns here with a token in the address: use it before anything is drawn
void finishGoogleSignIn().finally(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary fallback={(_, retry) => <PageProblem retry={retry} />}>{/* the last safety net: whatever breaks, never a blank screen */}
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  ))
