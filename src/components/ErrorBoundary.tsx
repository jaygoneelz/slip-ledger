import { Component, type ReactNode } from 'react'

interface Props {
  onReset: () => void
  children: ReactNode
}

/** Keeps a bad data file or snapshot from blanking the whole page. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="panel status-panel" role="alert">
        <p>Something in this data couldn't be shown ({this.state.error.message}).</p>
        <div className="status-panel__actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              this.setState({ error: null })
              this.props.onReset()
            }}
          >
            Switch to the sample programme
          </button>
        </div>
      </div>
    )
  }
}
