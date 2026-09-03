import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ErrorState } from './PageState'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('React page failure', error, info.componentStack)
  }

  render() {
    if (this.state.failed) {
      return <ErrorState message="La interfaz encontró un error inesperado. Recarga la página para continuar." />
    }
    return this.props.children
  }
}
