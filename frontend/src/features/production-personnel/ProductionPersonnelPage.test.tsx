// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { ProductionPersonnelPage } from './ProductionPersonnelPage'
import { buildPersonnelPayload, personnelFormFrom } from './personnelForm'

const admin: CurrentUser = {
  id: 1,
  display_name: 'Administrador de prueba',
  roles: ['administrador_sistema'],
  permissions: ['users.manage', 'production.personnel.rate.manage'],
}

const positions = [
  { id: 1, codigo: 'HAB', nombre: 'Habilitador', activo: true },
  { id: 2, codigo: 'ARM', nombre: 'Armador', activo: true },
]

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ProductionPersonnelPage', () => {
  it('excludes inactive assignments and never leaks rate fields without capability', () => {
    const inactive = { id: 3, codigo: 'OLD', nombre: 'Puesto inactivo', activo: false }
    const initial = personnelFormFrom({
      id: 9, nombre: 'Operario', activo: true, puesto_principal: inactive,
      puestos_secundarios: [positions[1], inactive], jornal_actual: '90.00', horas_base_jornal: '8.000',
    }, [...positions, inactive])
    expect(initial.value.puestoPrincipalId).toBe('')
    expect(initial.value.puestosSecundariosIds).toEqual([2])
    expect(initial.inactiveAssignments).toEqual(['Puesto inactivo'])
    expect(buildPersonnelPayload(initial.value, false)).toEqual({
      nombre: 'Operario', activo: true, puesto_principal_id: null, puestos_secundarios_ids: [2],
    })
  })

  it('creates a worker from catalog positions with the exact API payload', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/positions') && (!init?.method || init.method === 'GET')) return json({ data: positions })
      if (url.endsWith('/personnel') && (!init?.method || init.method === 'GET')) return json({ data: [] })
      if (url.endsWith('/personnel') && init?.method === 'POST') return json({ data: { id: 10 }, created: true }, 201)
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    const { container } = render(<SessionProvider user={admin}><ProductionPersonnelPage /></SessionProvider>)

    await actor.click(await screen.findByRole('button', { name: /Nuevo personal/ }))
    await actor.type(screen.getByLabelText('Nombre completo'), 'María Operaria')
    expect(container.querySelector('select[multiple]')).toBeNull()

    await actor.selectOptions(screen.getByLabelText('Puesto principal'), '1')
    expect(screen.queryByRole('checkbox', { name: /Habilitador/ })).toBeNull()
    await actor.click(screen.getByRole('checkbox', { name: /Armador/ }))
    await actor.type(screen.getByLabelText('Jornal actual'), '80.50')
    await actor.type(screen.getByLabelText('Horas base'), '8')
    await actor.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/production/labor/personnel',
      expect.objectContaining({ method: 'POST' }),
    ))
    const request = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/personnel') && init?.method === 'POST')
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      nombre: 'María Operaria',
      activo: true,
      puesto_principal_id: 1,
      puestos_secundarios_ids: [2],
      jornal_actual: '80.5',
      horas_base_jornal: '8',
    })
  })

  it('refreshes principal and secondary choices after creating a position', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/positions') && (!init?.method || init.method === 'GET')) return json({ data: [] })
      if (url.endsWith('/personnel') && (!init?.method || init.method === 'GET')) return json({ data: [] })
      if (url.endsWith('/positions') && init?.method === 'POST') return json({ data: positions[0] }, 201)
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<SessionProvider user={admin}><ProductionPersonnelPage /></SessionProvider>)

    await actor.click(await screen.findByRole('button', { name: /Nuevo personal/ }))
    const emptyCatalog = screen.getByText('No hay puestos activos disponibles.').parentElement!
    await actor.click(within(emptyCatalog).getByRole('button', { name: 'Gestionar puestos' }))
    await actor.type(screen.getByLabelText('Código'), 'HAB')
    await actor.type(screen.getByLabelText('Nombre'), 'Habilitador')
    await actor.click(screen.getByRole('button', { name: 'Guardar' }))

    const principal = await screen.findByLabelText('Puesto principal') as HTMLSelectElement
    expect(Array.from(principal.options).some((option) => option.text === 'Habilitador')).toBe(true)
    expect(screen.getByRole('checkbox', { name: /Habilitador/ })).toBeTruthy()
  })

  it('renders SCHEMA_REQUIRED as an API failure and never as an empty catalog', async () => {
    const failure = { error: { code: 'SCHEMA_REQUIRED', message: 'Se requiere la revisión 20260905_0027.' } }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure, 409)))
    render(<SessionProvider user={admin}><ProductionPersonnelPage /></SessionProvider>)

    expect((await screen.findAllByText('Actualización de base de datos requerida')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Se requiere la revisión 20260905_0027.').length).toBeGreaterThan(0)
    expect(screen.queryByText('No hay personal de producción registrado')).toBeNull()
    expect(screen.queryByText('No hay puestos registrados.')).toBeNull()
  })
})

describe('filtro por línea', () => {
  const people = [
    { id: 1, nombre: 'Lamper Torres, Jose', activo: true, linea: 'TELECOM', puesto_principal: positions[1], puestos_secundarios: [] },
    { id: 2, nombre: 'Zuta Vilca, Edinson', activo: true, linea: 'GRATING', puesto_principal: positions[1], puestos_secundarios: [] },
    { id: 3, nombre: 'Sin Linea, Alguien', activo: true, linea: null, puesto_principal: positions[1], puestos_secundarios: [] },
  ]

  function mount() {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => (
      String(input).includes('/positions')
        ? json({ data: positions })
        : json({ data: people })
    ))
    vi.stubGlobal('fetch', fetchMock)
    render(<SessionProvider user={admin}><ProductionPersonnelPage /></SessionProvider>)
  }

  async function chooseLine(actor: ReturnType<typeof userEvent.setup>, option: string) {
    await actor.click(screen.getByRole('combobox', { name: /Línea/ }))
    await actor.click(screen.getByRole('option', { name: option }))
  }

  it('arranca en Producción y deja Grating fuera de la vista', async () => {
    mount()
    expect(await screen.findByText('Lamper Torres, Jose')).toBeTruthy()
    // Grating apoya de vez en cuando; verla mezclada todos los días estorba.
    expect(screen.queryByText('Zuta Vilca, Edinson')).toBeNull()
    expect(screen.getByRole('combobox', { name: /Línea/ }).textContent).toContain('Producción')
  })

  it('quien no tiene línea cargada no desaparece', async () => {
    mount()
    // Dejarlo fuera de los dos filtros lo volvería imposible de encontrar.
    expect(await screen.findByText('Sin Linea, Alguien')).toBeTruthy()
  })

  it('deja ver Grating cuando se pide', async () => {
    const actor = userEvent.setup()
    mount()
    await screen.findByText('Lamper Torres, Jose')
    await chooseLine(actor, 'Grating')

    expect(screen.getByText('Zuta Vilca, Edinson')).toBeTruthy()
    expect(screen.queryByText('Lamper Torres, Jose')).toBeNull()
  })

  it('con todas las líneas muestra a los tres', async () => {
    const actor = userEvent.setup()
    mount()
    await screen.findByText('Lamper Torres, Jose')
    await chooseLine(actor, 'Todas')

    expect(screen.getByText('Zuta Vilca, Edinson')).toBeTruthy()
    expect(screen.getByText('Sin Linea, Alguien')).toBeTruthy()
  })

  it('permite recorrer el filtro con teclado y mantiene la selección visible', async () => {
    const actor = userEvent.setup()
    mount()
    await screen.findByText('Lamper Torres, Jose')

    const filter = screen.getByRole('combobox', { name: /Línea/ })
    filter.focus()
    await actor.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    expect(filter.textContent).toContain('Grating')
    expect(screen.getByText('Zuta Vilca, Edinson')).toBeTruthy()
  })
})
