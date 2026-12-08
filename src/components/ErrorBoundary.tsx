import { Component, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Fängt Fehler in einer Seite ab, damit nicht die ganze App leer bleibt */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mt-10 rounded-2xl bg-danger/10 p-4 text-ink">
        <h2 className="mb-2 font-bold">Hier ist etwas schiefgelaufen.</h2>
        <p className="mb-3 text-sm">Deine Daten sind sicher. Lade die Seite neu oder geh zurück.</p>
        <pre className="overflow-auto text-xs whitespace-pre-wrap opacity-70">{this.state.error.message}</pre>
        <button type="button" className="mt-3 min-h-12 rounded-xl bg-danger px-4 font-semibold text-[#1d0705]" onClick={() => location.reload()}>
          Neu laden
        </button>
      </div>
    )
  }
}
