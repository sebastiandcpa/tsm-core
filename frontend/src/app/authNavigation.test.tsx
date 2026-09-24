// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { AppShell } from './layouts/AppShell'
import type { CurrentUser } from '../shared/types'

function json(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="pathname">{location.pathname}</span>
}

const anonymous = json({ data: { authenticated: false, user: null } })

function renderApp(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <LocationProbe />
      <App />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('La pantalla pública descarta la ruta protegida', () => {
  it('deja la URL en /login cuando la sesión cerrada estaba en /production', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(anonymous))
    renderApp('/production')

    await screen.findByLabelText('Usuario')
    await waitFor(() => expect(screen.getByTestId('pathname').textContent).toBe('/login'))
  })

  it('tampoco conserva el detalle de una OT como destino pendiente', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(anonymous))
    renderApp('/orders/2026-0010')

    await screen.findByLabelText('Usuario')
    await waitFor(() => expect(screen.getByTestId('pathname').textContent).toBe('/login'))
    // No queda ningún rastro del destino protegido al que se intentó entrar.
    expect(screen.getByTestId('pathname').textContent).not.toContain('orders')
  })

  it('tras autenticarse el destino es la raíz, que resuelve al Dashboard', async () => {
    const replace = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, assign: vi.fn(), reload: vi.fn(), replace },
    })
    try {
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/v1/auth/login') && init?.method === 'POST') {
          return json({ data: { authenticated: true, user: { id: 1, display_name: 'Sebastian DC', roles: [], permissions: [] } } })
        }
        return anonymous
      })
      vi.stubGlobal('fetch', fetchMock)
      const actor = userEvent.setup()
      renderApp('/production')

      await actor.type(await screen.findByLabelText('Usuario'), 'sebastian')
      await actor.type(screen.getByLabelText('Contraseña'), 'una-clave-valida')
      await actor.click(screen.getByRole('button', { name: 'Ingresar' }))

      await waitFor(() => expect(replace).toHaveBeenCalledWith('/'))
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})


describe('Cerrar sesión limpia la URL', () => {
  const user: CurrentUser = {
    id: 1, display_name: 'Sebastian DC',
    roles: ['administrador_sistema'], permissions: ['ot.view', 'production.tracking.view'],
  }

  it('sale a la raíz y no recarga la ruta protegida en la que estaba', async () => {
    const replace = vi.fn()
    const reload = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, assign: vi.fn(), reload, replace },
    })
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: { ok: true } })))
      const actor = userEvent.setup()
      render(
        <MemoryRouter initialEntries={['/production']}>
          <AppShell user={user}><p>contenido</p></AppShell>
        </MemoryRouter>,
      )

      await actor.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

      await waitFor(() => expect(replace).toHaveBeenCalledWith('/'))
      // `replace`, no `reload`: la ruta protegida no puede quedar viva en el
      // historial para que Atrás la recupere.
      expect(reload).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})
