// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'


const user = {
  id: 7, display_name: 'Sebastian DC',
  roles: ['administrador_sistema', 'recursos_humanos'], permissions: ['ot.view', 'reports.view', 'attendance.view'],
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

  it('el orden es búsqueda, preferencias, ayuda, campana, perfil (celular y escritorio) y salir', () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    const profile = screen.getByRole('link', { name: 'Abrir perfil de Sebastian DC, Administrador del sistema' })
    const right = profile.closest('.appbar__right') as HTMLElement
    const controls = [...right.querySelectorAll(':scope > button, :scope > a, :scope > div > button:first-child')]
      .map((element) => (element.getAttribute('aria-label') || '').split(',')[0])
    expect(controls).toEqual(['Abrir búsqueda', 'Preferencias', 'Ayuda', 'Avisos', 'Abrir perfil de Sebastian DC', 'Tu perfil: Sebastian DC', 'Cerrar sesión'])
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

describe('navegación modal en móvil y tablet', () => {
  function openCompactShell() {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    return render(<MemoryRouter initialEntries={['/orders']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
  }
  it('contiene el foco, bloquea el fondo y devuelve el foco al cerrar con Escape', async () => {
    openCompactShell()
    const actor = userEvent.setup()
    const trigger = screen.getByRole('button', { name: 'Abrir menú. Estás en Órdenes de trabajo' })
    await actor.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Módulos' })
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    await actor.tab({ shift: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
    await actor.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Módulos' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(document.body.style.overflow).toBe('')
  })
  it('permite cerrar con el fondo sin habilitar los demás controles', async () => {
    const { container } = openCompactShell()
    const actor = userEvent.setup()
    await actor.click(screen.getByRole('button', { name: 'Abrir menú. Estás en Órdenes de trabajo' }))
    const backdrop = container.querySelector<HTMLButtonElement>('.appbar__scrim')!
    expect(backdrop.closest('[inert]')).toBeNull()
    expect(container.querySelector('.appbar__brand')?.hasAttribute('inert')).toBe(true)
    await actor.click(backdrop)
    expect(screen.queryByRole('dialog', { name: 'Módulos' })).toBeNull()
    expect(container.querySelector('.appbar__brand')?.hasAttribute('inert')).toBe(false)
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

describe('celular: menú desde abajo y hoja «Tu perfil»', () => {
  afterEach(() => {
    document.documentElement.setAttribute('data-theme', 'claro')
    localStorage.clear()
  })

  it('el botón «Menú» de la barra al pie dice dónde se está y abre el mismo menú', async () => {
    const { container } = render(<MemoryRouter initialEntries={['/orders/new']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    const menu = screen.getByRole('button', { name: 'Abrir menú. Estás en Órdenes de trabajo' })
    expect(menu.getAttribute('aria-controls')).toBe('app-navigation')
    await userEvent.click(menu)
    expect(container.querySelector('.app-shell')?.classList.contains('is-drawer-open')).toBe(true)
    expect(menu.getAttribute('aria-expanded')).toBe('true')
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar menú' }))
    expect(container.querySelector('.app-shell')?.classList.contains('is-drawer-open')).toBe(false)
  })

  it('con un solo módulo no hay barra al pie', () => {
    const single = { ...user, roles: ['recursos_humanos'], permissions: ['attendance.view'] }
    const { container } = render(<MemoryRouter initialEntries={['/attendance']}><AppShell user={single}><p>Contenido</p></AppShell></MemoryRouter>)
    expect(container.querySelector('.mobile-dock')).toBeNull()
    expect(container.querySelector('.app-shell')?.classList.contains('has-dock')).toBe(false)
  })

  it('el avatar abre «Tu perfil» con Mi perfil, tema, ayuda y cerrar sesión', async () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /^Tu perfil: Sebastian DC/ }))
    const sheet = screen.getByRole('dialog', { name: 'Tu perfil' })
    expect(within(sheet).getByText('Administrador del sistema')).toBeTruthy()
    expect(within(sheet).getByRole('link', { name: /^Mi perfil/ }).getAttribute('href')).toBe('/profile')
    expect(within(sheet).getByRole('button', { name: /^Reportar un problema/ })).toBeTruthy()
    expect(within(sheet).getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy()

    await userEvent.click(within(sheet).getByRole('button', { name: 'Oscuro' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('oscuro')

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Tu perfil' })).toBeNull()
  })
})

describe('barra superior: preferencias', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-nav')
    document.documentElement.setAttribute('data-theme', 'claro')
    localStorage.clear()
  })

  it('el menú va arriba por defecto; al costado se elige en Preferencias y se recuerda', async () => {
    render(<MemoryRouter initialEntries={['/attendance']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    expect(document.documentElement.hasAttribute('data-nav')).toBe(false)
    expect(document.querySelector('.appbar__trail')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Preferencias' }))
    const panel = screen.getByRole('group', { name: 'Preferencias' })
    expect((within(panel).getByRole('radio', { name: /^Arriba/ }) as HTMLInputElement).checked).toBe(true)

    await userEvent.click(within(panel).getByRole('radio', { name: /^Al costado/ }))
    expect(document.documentElement.getAttribute('data-nav')).toBe('rail')
    expect(localStorage.getItem('tsm.nav')).toBe('rail')
    expect(document.querySelector('.appbar__trail')?.textContent).toBe('Pasa al ERP›Control de asistencia')
    expect(document.querySelectorAll('.nav-toplevel .nav-toplevel__icon')).toHaveLength(2)

    await userEvent.click(within(panel).getByRole('radio', { name: /^Arriba/ }))
    expect(document.documentElement.hasAttribute('data-nav')).toBe(false)
    expect(localStorage.getItem('tsm.nav')).toBe('top')
    expect(document.querySelector('.appbar__trail')).toBeNull()
    const orders = screen.getByRole('link', { name: 'Órdenes de trabajo' })
    expect(orders.textContent).toBe('Órdenes')
    expect(orders.querySelector('.nav-toplevel__icon')).toBeTruthy()
  })

  it('el tema se cambia desde Preferencias', async () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Preferencias' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Preferencias' })).getByRole('radio', { name: 'Oscuro' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('oscuro')
    expect(localStorage.getItem('tsm.theme')).toBe('dark')
  })

  it('sincroniza el estilo del menú con la barra y los íconos renderizados', async () => {
    const root = document.documentElement
    const switches: Array<{ layout: string; topBar: boolean; icons: number }> = []
    const setAttribute = root.setAttribute.bind(root)
    const removeAttribute = root.removeAttribute.bind(root)
    const captureLayout = (layout: string) => {
      switches.push({
        layout,
        topBar: document.querySelector('.nav-groups--preview') !== null,
        icons: document.querySelectorAll('.nav-toplevel__icon').length,
      })
    }
    const setSpy = vi.spyOn(root, 'setAttribute').mockImplementation((name, value) => {
      if (name === 'data-nav') captureLayout(value)
      setAttribute(name, value)
    })
    const removeSpy = vi.spyOn(root, 'removeAttribute').mockImplementation((name) => {
      if (name === 'data-nav') captureLayout('top')
      removeAttribute(name)
    })
    try {
      render(<MemoryRouter initialEntries={['/attendance']}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
      await userEvent.click(screen.getByRole('button', { name: 'Preferencias' }))
      const panel = screen.getByRole('group', { name: 'Preferencias' })
      switches.length = 0
      await userEvent.click(within(panel).getByRole('radio', { name: /^Al costado/ }))
      await userEvent.click(within(panel).getByRole('radio', { name: /^Arriba/ }))
      expect(switches).toEqual([
        { layout: 'rail', topBar: false, icons: 2 },
        { layout: 'top', topBar: true, icons: 2 },
      ])
      expect(screen.getByRole('link', { name: 'Órdenes de trabajo' })).toBeTruthy()
    } finally {
      setSpy.mockRestore()
      removeSpy.mockRestore()
    }
  })
})
