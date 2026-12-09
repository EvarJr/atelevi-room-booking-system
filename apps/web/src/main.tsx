import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './staff-ui.css'
import { finishGoogleSignIn } from './staff/session'

// the page keeps one fixed size: block pinch and double-tap zoom, which some phones still allow after user-scalable=no
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault())
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })

// a Google sign-in returns here with a token in the address: use it before anything is drawn
void finishGoogleSignIn().finally(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  ))
