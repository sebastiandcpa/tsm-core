import { Component, type ErrorInfo, type ReactNode } from 'react'
import { recordUiError } from '../diagnostics'
import { ErrorState } from './PageState'

interface ErrorBoundaryProps {
  children: ReactNode
  resetKey?: string
}

interface ErrorBoundaryState {
  failed: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false, error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState { return { failed: true, error } }

  componentDidCatch(error: Error, info: ErrorInfo) {
    recordUiError(error)
    console.error('React page failure', error, info.componentStack)
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false, error: null })
    }
  }

  render() {
    if (this.state.failed) {
      return <ErrorState
        message="La interfaz encontró un error inesperado. Puedes ir a otro módulo o recargar la página."
        error={this.state.error}
        retry={() => window.location.reload()}
        retryLabel="Recargar página"
      />
    }
    return this.props.children
  }
}
