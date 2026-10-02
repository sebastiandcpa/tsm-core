// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfilePage } from './ProfilePage'
import { SessionProvider } from '../../shared/session'
import { PreferencesContext } from '../../shared/preferences'
import { NAV_ITEMS } from '../../app/layouts/AppSidebar'
import { createSupportReport } from '../support/api'

const PROFILE = { id: 17, nombre: 'Sebastián DC', username: 'sebastian', roles: ['administrador_sistema', 'calidad'], activo: true }
const REPORT = {
  id: 3, type: 'LENTITUD', state: 'RESUELTO', description: 'La lista de OT tarda.',
  module: 'Órdenes de trabajo', path: '/orders', created_at: '2026-09-26T15:00:00Z',
  updated_at: '2026-09-26T16:00:00Z', response: 'Ya quedó.', responded_at: '2026-09-26T16:00:00Z',
  responded_by: { name: 'Admin' },
}
const ADMIN = {
  id: 17, display_name: PROFILE.nombre, roles: PROFILE.roles,
  permissions: NAV_ITEMS.flatMap((item) => [item.permission, ...(item.requiredPermissions ?? [])]),
}
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
function mockApi(options: { profile?: typeof PROFILE; saveError?: boolean; reportsError?: boolean } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/support/reports/mine')) {
      if (options.reportsError) throw new Error('Sin conexión')
      return response({ data: [REPORT] })
    }
    if (url.endsWith('/profile/password')) return response({ success: true })
    if (init?.method === 'PUT') {
      if (options.saveError) return response({ error: { message: 'Ese usuario ya existe.' } }, 409)
      return response({ data: { id: 17, ...JSON.parse(String(init.body)) } })
    }
    return response({ data: options.profile ?? PROFILE })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
function renderProfile(path = '/profile', user = ADMIN, onIdentityChange?: (name: string) => void) {
  return render(<MemoryRouter initialEntries={[path]}><SessionProvider user={user} onIdentityChange={onIdentityChange}><ProfilePage /></SessionProvider></MemoryRouter>)
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('ProfilePage', () => {
  it('muestra la identidad sólo en Cuenta y los resúmenes de datos reales', async () => {
    mockApi()
    const { container } = renderProfile()
    expect(await screen.findByRole('heading', { name: PROFILE.nombre })).toBeTruthy()
    expect(screen.getByText('@sebastian · Administrador del sistema')).toBeTruthy()
    expect(screen.getByText('Activo')).toBeTruthy()
    expect(screen.getByText('Cuenta #17')).toBeTruthy()
    expect(screen.getByText('Calidad')).toBeTruthy()
    expect(screen.queryByLabelText('Nombre')).toBeNull()
    expect(container.querySelector('.profile-sidebar')?.textContent).not.toContain(PROFILE.nombre)
    await waitFor(() => expect(container.querySelector('.profile-stats')?.textContent).toContain('Respuestas recibidas'))
    const facts = container.querySelectorAll('.profile-stats dd')
    expect(facts[0].textContent).toContain('13')
    expect(facts[1].textContent).toContain('2')
    expect(facts[2].textContent).toContain('1')
    expect(facts[3].textContent).toContain('1')
  })

  it('abre un formulario centrado y conserva los roles al guardar una respuesta parcial', async () => {
    const fetchMock = mockApi()
    const actor = userEvent.setup()
    const onIdentityChange = vi.fn()
    renderProfile('/profile', ADMIN, onIdentityChange)
    await actor.click(await screen.findByRole('button', { name: 'Editar datos' }))
    const dialog = screen.getByRole('dialog', { name: 'Editar datos' })
    const save = within(dialog).getByRole('button', { name: 'Guardar cambios' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText('Nombre'), ' Jr.')
    expect(save.disabled).toBe(false)
    expect(within(dialog).getByLabelText('Vista previa').textContent).toContain('Sebastián DC Jr.')
    await actor.click(save)
    expect((await screen.findByRole('status')).textContent).toContain('Los cambios se hicieron correctamente.')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Sebastián DC Jr.' })).toBeTruthy()
    expect(onIdentityChange).toHaveBeenCalledWith('Sebastián DC Jr.')
    expect(screen.getByText('Calidad')).toBeTruthy()
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(JSON.parse(String(puts[0][1]?.body))).toEqual({ nombre: 'Sebastián DC Jr.', username: 'sebastian' })
  })

  it('Escape descarta el borrador y devuelve el foco a Editar datos', async () => {
    mockApi()
    const actor = userEvent.setup()
    renderProfile()
    const trigger = await screen.findByRole('button', { name: 'Editar datos' })
    await actor.click(trigger)
    await actor.type(screen.getByLabelText('Nombre'), ' borrador')
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    await actor.click(trigger)
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe(PROFILE.nombre)
  })

  it('un error de guardado conserva el formulario y el borrador para corregirlo', async () => {
    mockApi({ saveError: true })
    const actor = userEvent.setup()
    renderProfile()
    await actor.click(await screen.findByRole('button', { name: 'Editar datos' }))
    await actor.type(screen.getByLabelText('Nombre'), ' Jr.')
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Sebastián DC Jr.')
    expect(screen.getByRole('heading', { name: PROFILE.nombre })).toBeTruthy()
  })

  it('habilita el cambio de contraseña sólo con todos los requisitos y confirmación', async () => {
    const fetchMock = mockApi()
    const actor = userEvent.setup()
    renderProfile()
    await actor.click(await screen.findByRole('tab', { name: /^Contraseña/ }))
    const submit = screen.getByRole('button', { name: 'Actualizar contraseña' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    await actor.type(screen.getByLabelText('Contraseña actual'), 'Anterior1!')
    await actor.type(screen.getByLabelText('Nueva contraseña'), 'NuevaClave1!')
    await actor.type(screen.getByLabelText('Confirmar nueva contraseña'), 'NuevaClave1!')
    expect(screen.getByText('Excelente')).toBeTruthy()
    expect(screen.getAllByRole('listitem').filter((item) => item.classList.contains('is-met'))).toHaveLength(5)
    expect(submit.disabled).toBe(false)
    await actor.click(submit)
    expect(await screen.findByText('Contraseña actualizada correctamente.')).toBeTruthy()
    const puts = fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/profile/password'))
    expect(puts).toHaveLength(1)
  })

  it('al salir de Contraseña borra los campos, también mediante un enlace de sección', async () => {
    mockApi()
    const actor = userEvent.setup()
    renderProfile('/profile?section=security')
    await actor.type(await screen.findByLabelText('Contraseña actual'), 'Secreta1!')
    await actor.click(screen.getByRole('tab', { name: /^Cuenta/ }))
    expect(screen.queryByLabelText('Contraseña actual')).toBeNull()
    await actor.click(screen.getByRole('tab', { name: /^Contraseña/ }))
    expect((screen.getByLabelText('Contraseña actual') as HTMLInputElement).value).toBe('')
  })

  it('el botón de Cuenta abre el formulario de contraseña directamente, sin otro modal', async () => {
    mockApi()
    const actor = userEvent.setup()
    renderProfile()
    await actor.click(await screen.findByRole('button', { name: 'Cambiar contraseña' }))
    expect(screen.getByLabelText('Contraseña actual')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('tab', { name: /^Contraseña/ }).getAttribute('aria-selected')).toBe('true')
  })

  it('muestra todos los módulos, pero Planta sólo puede abrir OT y Tareo', async () => {
    mockApi({ profile: { ...PROFILE, roles: ['produccion_planta'] } })
    const plant = { ...ADMIN, roles: ['produccion_planta'], permissions: ['ot.view', 'production.labor.view'] }
    const { container } = renderProfile('/profile?section=access', plant)
    const map = await screen.findByRole('region', { name: 'Mapa de acceso' })
    expect(within(map).getAllByRole('link')).toHaveLength(2)
    expect(within(map).getByRole('link', { name: /^Órdenes de trabajo/ })).toBeTruthy()
    expect(within(map).getByRole('link', { name: /^Tareo de producción/ })).toBeTruthy()
    expect(within(map).queryByRole('link', { name: /^Fotografías de planta/ })).toBeNull()
    expect(within(map).getAllByText('Sin acceso con tu rol')).toHaveLength(11)
    expect(container.querySelectorAll('.profile-module')).toHaveLength(13)
  })

  it('?section=support usa la misma lista de reportes que el resumen', async () => {
    const fetchMock = mockApi()
    renderProfile('/profile?section=support')
    expect(await screen.findByText(REPORT.description)).toBeTruthy()
    expect(screen.getByText(REPORT.response)).toBeTruthy()
    expect(screen.getByText('Resuelto')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/support/reports/mine'))).toHaveLength(1)
  })

  it('un fallo al cargar reportes no muestra un cero inventado en el resumen', async () => {
    mockApi({ reportsError: true })
    const { container } = renderProfile()
    expect(await screen.findByText('No se pudieron cargar')).toBeTruthy()
    expect(container.querySelectorAll('.profile-stats dd')[2].textContent).toContain('—')
  })

  it('un nuevo reporte actualiza el resumen y la lista sin recargar la página', async () => {
    const reports: typeof REPORT[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/support/reports/mine')) return response({ data: [...reports] })
      if (init?.method === 'POST') { reports.push(REPORT); return response({ data: REPORT }) }
      return response({ data: PROFILE })
    }))
    const actor = userEvent.setup()
    const { container } = renderProfile()
    await screen.findByText('Aún ninguno')
    await act(async () => { await createSupportReport({ type: 'LENTITUD', description: REPORT.description, context: {}, idempotency_key: 'perfil-test' }) })
    await waitFor(() => expect(container.querySelectorAll('.profile-stats dd')[2].textContent).toMatch(/^1/))
    await actor.click(screen.getByRole('tab', { name: /^Ayuda y reportes/ }))
    expect(screen.getByText(REPORT.description)).toBeTruthy()
  })

  it('Preferencias usa los mismos controles de tema y navegación que el shell', async () => {
    mockApi()
    const actor = userEvent.setup()
    const onTheme = vi.fn(), onNavLayout = vi.fn()
    render(<MemoryRouter initialEntries={['/profile?section=preferences']}><PreferencesContext.Provider value={{ theme: 'light', navLayout: 'top', onTheme, onNavLayout }}><ProfilePage /></PreferencesContext.Provider></MemoryRouter>)
    await actor.click(await screen.findByRole('radio', { name: 'Oscuro' }))
    await actor.click(screen.getByRole('radio', { name: /^Al costado/ }))
    expect(onTheme).toHaveBeenCalledWith('dark')
    expect(onNavLayout).toHaveBeenCalledWith('rail')
  })
})
