// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'

/**
 * La barra termina en: tema, campana, perfil (nombre y rol principal) y salir.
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
  it('el orden es tema, campana, perfil y salir', () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    const profile = screen.getByRole('link', { name: 'Abrir perfil de Sebastian DC, Administrador del sistema' })
    const right = profile.closest('.appbar__right') as HTMLElement
    const controls = [...right.querySelectorAll(':scope > button, :scope > a, :scope > div > button:first-child')]
      .map((element) => (element.getAttribute('aria-label') || '').split(',')[0])
    expect(controls).toEqual(['Cambiar a tema oscuro', 'Avisos', 'Abrir perfil de Sebastian DC', 'Cerrar sesión'])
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
