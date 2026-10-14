// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearDiagnostics, lastUiErrorDiagnostic } from '../diagnostics'
import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never {
  throw new Error('No se pudo leer la lista')
}

afterEach(() => {
  cleanup()
  clearDiagnostics()
  vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
  it('una pantalla rota no rompe la siguiente: cambiar de ruta la reinicia', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = render(<ErrorBoundary resetKey="/orders"><Broken /></ErrorBoundary>)
    expect(screen.getByRole('alert').textContent).toContain('error inesperado')
    expect(screen.getByRole('button', { name: 'Recargar página' })).toBeTruthy()
    expect(lastUiErrorDiagnostic()?.message).toBe('No se pudo leer la lista')

    rerender(<ErrorBoundary resetKey="/planning"><p>Planeamiento</p></ErrorBoundary>)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Planeamiento')).toBeTruthy()
  })

  it('sin sesión (sin buzón) no ofrece reportar', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<ErrorBoundary resetKey="/x"><Broken /></ErrorBoundary>)
    expect(screen.queryByRole('button', { name: 'Reportar este problema' })).toBeNull()
  })
})
