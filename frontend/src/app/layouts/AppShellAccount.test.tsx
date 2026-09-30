// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'

/**
 * La barra termina en: tema, ayuda, campana, perfil (nombre y rol principal) y salir.
 * Los roles secundarios se consultan en Mi perfil, no en un desplegable.
 */

const user = {
  id: 7, display_name: 'Sebastian DC',
  roles: ['administrador_sistema', 'recursos_humanos'], permissions: ['ot.view', 'attendance.view'],
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'X', message: 'x' } }), {
    status: 500, headers: { 'Content-Type': 'application/json' },
  })))
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('barra superior: perfil', () => {
  it('la búsqueda principal abre el catálogo de OT con el término escrito', async () => {
    function Route() {
      const location = useLocation()
      return <output data-testid="route">{location.pathname}:{new URLSearchParams(location.search).get('search')}</output>
    }
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><Route /></AppShell></MemoryRouter>)
    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar en TSM Core' }), 'OT & cliente')
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(screen.getByTestId('route').textContent).toBe('/orders:OT & cliente')
  })

  it('encuentra Cambiar contraseña y abre directamente Seguridad de la cuenta', async () => {
    function Route() {
      const location = useLocation()
      return <output data-testid="route">{location.pathname}{location.search}</output>
    }
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><Route /></AppShell></MemoryRouter>)
    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar en TSM Core' }), 'cambiar contraseña')
    expect(screen.getByRole('option', { name: /Cambiar contraseña/ })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(screen.getByTestId('route').textContent).toBe('/profile?section=security')
  })

  it('sólo sugiere módulos autorizados', async () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar en TSM Core' }), 'producción')
    expect(screen.queryByRole('option', { name: /^Producción/ })).toBeNull()
  })

  it('el orden es búsqueda, tema, ayuda, campana, perfil y salir', () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    const profile = screen.getByRole('link', { name: 'Abrir perfil de Sebastian DC, Administrador del sistema' })
    const right = profile.closest('.appbar__right') as HTMLElement
    const controls = [...right.querySelectorAll(':scope > button, :scope > a, :scope > div > button:first-child')]
      .map((element) => (element.getAttribute('aria-label') || '').split(',')[0])
    expect(controls).toEqual(['Abrir búsqueda', 'Cambiar a tema oscuro', 'Ayuda', 'Avisos', 'Abrir perfil de Sebastian DC', 'Cerrar sesión'])
  })

  it('el perfil muestra sólo el rol principal y lleva a Mi perfil', () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    const profile = screen.getByRole('link', { name: /^Abrir perfil de Sebastian DC/ })
    expect(profile.getAttribute('href')).toBe('/profile')
    expect(profile.textContent).toContain('Administrador del sistema')
    expect(profile.textContent).not.toContain('Recursos Humanos')
    expect(profile.textContent).not.toContain('+1')
    expect(screen.queryByRole('region', { name: 'Cuenta' })).toBeNull()
  })
})

describe('barra superior: nombre del módulo', () => {
  function currentModule(path: string) {
    const { container, unmount } = render(<MemoryRouter initialEntries={[path]}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    const text = container.querySelector('.appbar__current-module')?.textContent
    unmount()
    return text
  }

  it('en la portada del módulo no repite el título de la página', () => {
    expect(currentModule('/orders')).toBeUndefined()
    expect(currentModule('/attendance')).toBeUndefined()
    expect(currentModule('/profile')).toBeUndefined()
  })

  it('no repite la ruta que el detalle de una OT ya muestra', () => {
    expect(currentModule('/orders/2026-0121')).toBeUndefined()
    expect(currentModule('/production/orders/7')).toBeUndefined()
  })

  it('en formularios y detalles sin ruta propia sí dice en qué módulo se está', () => {
    expect(currentModule('/orders/new')).toBe('Órdenes de trabajo')
    expect(currentModule('/orders/2026-0121/edit')).toBe('Órdenes de trabajo')
    expect(currentModule('/requirements/12')).toBe('Requerimientos')
  })
})
