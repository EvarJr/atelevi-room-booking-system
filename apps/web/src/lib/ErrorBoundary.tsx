import { Component, type ReactNode } from 'react'
import { dropAllDrafts } from './drafts'
import { Button } from '../ui'

/** If one screen breaks, show what happened and a way out instead of a blank page. The menu around it keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string; /** what to show instead when the screen breaks (the staff message by default) */ fallback?: (error: Error, retry: () => void) => ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error('screen crashed', error) }
  render() {
    if (!this.state.error) return this.props.children
    if (this.props.fallback) return this.props.fallback(this.state.error, () => this.setState({ error: null }))
    return (
      <div className="dash-card crash-card" role="alert">
        <h2>This page could not open</h2>
        <p>Something in this browser’s saved, unsaved edits may be out of date. Your saved content on the server is safe.</p>
        <p className="muted-note">Details for support: {this.state.error.message}</p>
        <div className="crash-actions">
          <Button onClick={() => { dropAllDrafts(); location.reload() }}>Discard unsaved edits and reload</Button>
          <Button variant="secondary" onClick={() => this.setState({ error: null })}>Try again</Button>
        </div>
      </div>
    )
  }
}
