import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { finishGoogleSignIn } from './staff/session'

// a Google sign-in returns here with a token in the address: use it before anything is drawn
void finishGoogleSignIn().finally(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  ))
