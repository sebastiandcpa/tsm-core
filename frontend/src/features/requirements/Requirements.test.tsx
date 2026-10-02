// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { RequirementsPage } from './RequirementsPage'
import { RequirementFormPage } from './RequirementFormPage'
import { RequirementDetailPage } from './RequirementDetailPage'
import type { Requirement, RequirementSummary } from './types'

const ALL_GRANTS = [
  'requirements.view', 'requirements.create', 'requirements.edit',
  'requirements.status', 'requirements.export', 'requirements.delete',
]

function user(permissions: string[]): CurrentUser {
  return { id: 7, display_name: 'Sebastian DC', roles: ['administrador_sistema'], permissions }
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const purchase: RequirementSummary = {
  id: 1, numero: 'REQ-001', fecha: '2026-09-10', tipo: 'COMPRA',
  ot_id: 5, ot_numero: '2026-0033', centro_costo: null, centro_costo_area: null,
  referencia_tipo: 'OT', referencia_codigo: '2026-0033',
  solicitante_id: 7, solicitante_nombre: 'Sebastian DC',
  observaciones: null, estado: 'PENDIENTE', total_detalles: 2, resumen: 'Plancha 3mm (+1)',
  version: '2026-09-10T15:00:00.000001',
}

const service: RequirementSummary = {
  id: 2, numero: 'REQ-S01', fecha: '2026-09-09', tipo: 'SERVICIO',
  ot_id: 5, ot_numero: '2026-0033', centro_costo: null, centro_costo_area: null,
  referencia_tipo: 'OT', referencia_codigo: '2026-0033',
  solicitante_id: 7, solicitante_nombre: 'Sebastian DC',
  observaciones: null, estado: 'EN_PROCESO', total_detalles: 1, resumen: 'Galvanizado',
  version: '2026-09-09T11:30:00.000002',
}

const purchaseDetail: Requirement = {
  ...purchase,
  observaciones: 'Material para la torre',
  detalles: [
    { id: 11, nombre: 'Plancha 3mm', descripcion: 'ASTM A36', cantidad: 2.5, unidad: 'm2', estatus: 'PENDIENTE' },
    { id: 12, nombre: 'Electrodo 7018', descripcion: null, cantidad: 10, unidad: 'kg', estatus: 'PENDIENTE' },
  ],
}

const serviceDetail: Requirement = {
  ...service,
  detalles: [
    { id: 21, nombre: 'Galvanizado', descripcion: 'Inmersión en caliente', cantidad: null, unidad: null, estatus: 'EN_PROCESO' },
  ],
}

function renderList(permissions = ALL_GRANTS) {
  return render(
    <SessionProvider user={user(permissions)}>
      <MemoryRouter initialEntries={['/requirements']}>
        <Routes>
          <Route path="/requirements" element={<RequirementsPage />} />
          <Route path="/requirements/:requirementId" element={<h1>Detalle</h1>} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  )
}

function renderDetail(permissions = ALL_GRANTS) {
  return render(
    <SessionProvider user={user(permissions)}>
      <MemoryRouter initialEntries={['/requirements/1']}>
        <Routes>
          <Route path="/requirements/:requirementId" element={<RequirementDetailPage />} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  )
}

const costCenterCatalog = [
  { codigo: 'CC-OPERATIVO', nombre: 'Operativo', centros: [
    { codigo: 'CCO-001', area: 'INGENIERÍA' },
    { codigo: 'CCO-002', area: 'PRODUCCIÓN' },
  ] },
  { codigo: 'CC-ADMINISTRATIVO', nombre: 'Gastos administrativos', centros: [
    { codigo: 'CCA-002', area: 'LOGÍSTICA' },
  ] },
]

/**
 * Stub del formulario: responde al catálogo y a la resolución de referencia,
 * y delega en `onWrite` la petición de guardado. Las llamadas de apoyo no se
 * confunden con el envío, que es lo que las pruebas verifican.
 */
function formFetch(options: {
  reference?: (codigo: string) => Response
  write?: () => Response
} = {}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/v1/cost-centers') return json({ data: costCenterCatalog })
    if (url.startsWith('/api/v1/requirements/reference')) {
      const codigo = decodeURIComponent(url.split('codigo=')[1] ?? '')
      return options.reference ? options.reference(codigo) : json({ data: null })
    }
    if (init?.method === 'POST' || init?.method === 'PUT') {
      return options.write ? options.write() : json({ data: purchaseDetail }, 201)
    }
    throw new Error(`Solicitud inesperada: ${url}`)
  })
}

function writeCalls(fetchMock: ReturnType<typeof formFetch>) {
  return fetchMock.mock.calls.filter(
    ([, init]) => init?.method === 'POST' || init?.method === 'PUT',
  )
}

function renderEditForm() {
  return render(
    <SessionProvider user={user(ALL_GRANTS)}>
      <MemoryRouter initialEntries={['/requirements/1/edit']}>
        <Routes>
          <Route path="/requirements/:requirementId/edit" element={<RequirementFormPage mode="edit" />} />
          <Route path="/requirements/:requirementId" element={<h1>Detalle guardado</h1>} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  )
}

function renderForm() {
  return render(
    <SessionProvider user={user(ALL_GRANTS)}>
      <MemoryRouter initialEntries={['/requirements/new']}>
        <Routes>
          <Route path="/requirements/new" element={<RequirementFormPage mode="create" />} />
          <Route path="/requirements/:requirementId" element={<h1>Detalle creado</h1>} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('Requerimientos · listado', () => {
  it('muestra un solo módulo con los dos tipos en la misma tabla', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      data: [purchase, service],
      meta: { page: 1, page_size: 25, total: 2, total_pages: 1 },
    }))
    vi.stubGlobal('fetch', fetchMock)
    renderList()

    expect(await screen.findByRole('link', { name: /REQ-001/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /REQ-S01/ })).toBeTruthy()
    // Una sola tabla, no una por tipo.
    expect(screen.getAllByRole('table')).toHaveLength(1)
    expect(screen.getByText('Compra')).toBeTruthy()
    expect(screen.getByText('Servicio')).toBeTruthy()
  })

  it('filtra por Todos, Compras y Servicios con el mismo listado', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      data: [purchase],
      meta: { page: 1, page_size: 25, total: 1, total_pages: 1 },
    }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderList()
    await screen.findByRole('link', { name: /REQ-001/ })

    const tabs = screen.getByRole('tablist', { name: 'Filtro por tipo de requerimiento' })
    expect(within(tabs).getByRole('tab', { name: 'Todos' }).getAttribute('aria-selected')).toBe('true')

    await actor.click(within(tabs).getByRole('tab', { name: 'Compras' }))
    await waitFor(() => {
      expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('tipo=COMPRA')
    })

    await actor.click(within(tabs).getByRole('tab', { name: 'Servicios' }))
    await waitFor(() => {
      expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('tipo=SERVICIO')
    })
  })

  it('busca por número, OT o producto', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      data: [purchase],
      meta: { page: 1, page_size: 25, total: 1, total_pages: 1 },
    }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderList()
    await screen.findByRole('link', { name: /REQ-001/ })

    await actor.type(screen.getByRole('searchbox'), 'Plancha')
    await actor.click(screen.getByRole('button', { name: 'Buscar' }))

    await waitFor(() => {
      expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('q=Plancha')
    })
  })

  it('ofrece un estado vacío accionable y oculta Nuevo sin permiso', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      data: [], meta: { page: 1, page_size: 25, total: 0, total_pages: 1 },
    }))
    vi.stubGlobal('fetch', fetchMock)
    renderList(['requirements.view'])

    expect(await screen.findByText('Sin requerimientos')).toBeTruthy()
    // Sin requirements.create no se ofrece crear, ni en la cabecera ni en el vacío.
    expect(screen.queryByRole('link', { name: /Nuevo requerimiento/ })).toBeNull()
  })

  it('muestra el estado de error con reintento', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      json({ error: { code: 'BOOM', message: 'Falló la consulta.' } }, 500),
    ))
    renderList()
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})


describe('Requerimientos · formulario', () => {
  it('cambia las columnas del detalle según el tipo elegido', async () => {
    vi.stubGlobal('fetch', formFetch())
    const actor = userEvent.setup()
    renderForm()

    // Compra es el tipo inicial y pide cantidad y unidad.
    expect(screen.getByRole('columnheader', { name: 'Producto' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Cantidad' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Unidad' })).toBeTruthy()

    await actor.click(screen.getByRole('radio', { name: 'Servicio' }))

    // En Servicio esas columnas desaparecen: no aportan nada.
    expect(screen.getByRole('columnheader', { name: 'Servicio' })).toBeTruthy()
    expect(screen.queryByRole('columnheader', { name: 'Cantidad' })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Unidad' })).toBeNull()
  })

  it('agrega y elimina filas de detalle', async () => {
    vi.stubGlobal('fetch', formFetch())
    const actor = userEvent.setup()
    renderForm()

    expect(screen.getAllByRole('row')).toHaveLength(2) // cabecera + 1 fila
    await actor.click(screen.getByRole('button', { name: /Agregar producto/ }))
    expect(screen.getAllByRole('row')).toHaveLength(3)

    await actor.click(screen.getByRole('button', { name: 'Eliminar la fila 2' }))
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('valida el número y la cantidad antes de enviar', async () => {
    const fetchMock = formFetch()
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.click(screen.getByRole('button', { name: /Guardar requerimiento/ }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/número/i)
    expect(writeCalls(fetchMock)).toHaveLength(0)
  })

  it('envía el requerimiento y navega al detalle', async () => {
    const fetchMock = formFetch()
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('Número'), 'REQ-001')
    await actor.type(screen.getByLabelText(/Producto de la fila 1/), 'Plancha 3mm')
    await actor.type(screen.getByLabelText(/Cantidad de la fila 1/), '2.5')
    await actor.click(screen.getByRole('button', { name: /Guardar requerimiento/ }))

    expect(await screen.findByRole('heading', { name: 'Detalle creado' })).toBeTruthy()
    const body = JSON.parse(String(writeCalls(fetchMock).at(-1)?.[1]?.body))
    expect(body.numero).toBe('REQ-001')
    expect(body.tipo).toBe('COMPRA')
    expect(body.detalles).toHaveLength(1)
  })

  it('permite registrar un solicitante distinto de la cuenta activa', async () => {
    const fetchMock = formFetch()
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    const requester = screen.getByLabelText('Solicitante') as HTMLInputElement
    expect(requester.disabled).toBe(false)
    await actor.clear(requester)
    await actor.type(requester, 'Luis · Mantenimiento')
    await actor.type(screen.getByLabelText('Número'), 'REQ-SOL-001')
    await actor.type(screen.getByLabelText(/Producto de la fila 1/), 'Plancha 3mm')
    await actor.type(screen.getByLabelText(/Cantidad de la fila 1/), '2')
    await actor.click(screen.getByRole('button', { name: /Guardar requerimiento/ }))

    const body = JSON.parse(String(writeCalls(fetchMock).at(-1)?.[1]?.body))
    expect(body.solicitante_nombre).toBe('Luis · Mantenimiento')
  })
})


describe('Requerimientos · detalle', () => {
  it('muestra cabecera, observaciones y líneas de una compra', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: purchaseDetail })))
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'REQ-001' })).toBeTruthy()
    expect(screen.getByText('Material para la torre')).toBeTruthy()
    expect(screen.getByText('Plancha 3mm')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Cantidad' })).toBeTruthy()
  })

  it('el campo de texto libre se llama «Nota», en el formulario y en el detalle', async () => {
    // El dato sigue siendo `observaciones` en el modelo y en la API; lo que
    // cambia es cómo lo llama el formato en pantalla y en el Excel.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: purchaseDetail })))
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Nota' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Observaciones' })).toBeNull()

    cleanup()
    vi.stubGlobal('fetch', formFetch())
    renderForm()
    expect(await screen.findByLabelText('Nota')).toBeTruthy()
    expect(screen.queryByLabelText('Observaciones')).toBeNull()
  })

  it('oculta cantidad y unidad en un servicio', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: serviceDetail })))
    renderDetail()

    await screen.findByRole('heading', { name: 'REQ-S01' })
    expect(screen.getByText('Galvanizado')).toBeTruthy()
    expect(screen.queryByRole('columnheader', { name: 'Cantidad' })).toBeNull()
  })

  it('actualiza el estado de una línea con el permiso correspondiente', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ data: purchaseDetail }))
      .mockResolvedValueOnce(json({
        data: { ...purchaseDetail, estado: 'EN_PROCESO',
          detalles: [{ ...purchaseDetail.detalles[0], estatus: 'ENTREGADO' }, purchaseDetail.detalles[1]] },
      }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderDetail()

    await screen.findByRole('heading', { name: 'REQ-001' })
    await actor.selectOptions(
      screen.getByLabelText('Estado de Plancha 3mm'), 'ENTREGADO',
    )

    await waitFor(() => {
      expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('/requirements/1/details/11')
    })
  })

  it('sin permiso de estado muestra el badge en vez del selector', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: purchaseDetail })))
    renderDetail(['requirements.view'])

    await screen.findByRole('heading', { name: 'REQ-001' })
    expect(screen.queryByLabelText('Estado de Plancha 3mm')).toBeNull()
    expect(screen.queryByRole('link', { name: /Editar/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /Exportar/ })).toBeNull()
  })

  it('confirma en un modal antes de marcar todo como entregado', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ data: purchaseDetail }))
      .mockResolvedValueOnce(json({
        data: { ...purchaseDetail, estado: 'COMPLETADO',
          detalles: purchaseDetail.detalles.map((d) => ({ ...d, estatus: 'ENTREGADO' as const })) },
      }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderDetail()

    await screen.findByRole('heading', { name: 'REQ-001' })
    await actor.click(screen.getByRole('button', { name: /Marcar todo como entregado/ }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Completado/)).toBeTruthy()

    await actor.click(within(dialog).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => {
      expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('/requirements/1/complete')
    })
    // La versión vista viaja: no se completa un detalle que nadie revisó.
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({
      expected_version: purchase.version,
    })
    expect((await screen.findByRole('status')).textContent).toMatch(/entregados/i)
  })

  it('el modal de confirmación se cierra con Escape', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: purchaseDetail })))
    const actor = userEvent.setup()
    renderDetail()

    await screen.findByRole('heading', { name: 'REQ-001' })
    await actor.click(screen.getByRole('button', { name: /Marcar todo como entregado/ }))
    expect(await screen.findByRole('dialog')).toBeTruthy()

    await actor.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('elimina el requerimiento tras confirmar en el modal', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ data: purchaseDetail }))
      .mockResolvedValueOnce(json({ data: { id: 1, deleted: true } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderDetail()

    await screen.findByRole('heading', { name: 'REQ-001' })
    await actor.click(screen.getByRole('button', { name: /Eliminar/ }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/no se puede deshacer/i)).toBeTruthy()

    await actor.click(within(dialog).getByRole('button', { name: 'Eliminar definitivamente' }))
    await waitFor(() => {
      const last = fetchMock.mock.calls.at(-1)
      expect(last?.[0]).toBe(`/api/v1/requirements/1?expected_version=${encodeURIComponent(purchase.version!)}`)
      expect(last?.[1]?.method).toBe('DELETE')
    })
  })

  it('sin permiso de borrado no ofrece Eliminar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: purchaseDetail })))
    renderDetail(['requirements.view', 'requirements.edit'])

    await screen.findByRole('heading', { name: 'REQ-001' })
    expect(screen.queryByRole('button', { name: /Eliminar/ })).toBeNull()
  })
})


describe('Requerimientos · OT o centro de costo', () => {
  it('muestra la OT y su cliente cuando el código es una OT real', async () => {
    const fetchMock = formFetch({
      reference: () => json({ data: { tipo: 'OT', codigo: '2026-0098', detalle: 'CENS' } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('OT / Centro de costo'), '2026-0098')
    expect(await screen.findByText('OT 2026-0098 · CENS')).toBeTruthy()
  })

  it.each([
    ['CCO-002', 'PRODUCCIÓN'],
    ['CCA-002', 'LOGÍSTICA'],
    ['CCV-002', 'COMERCIAL'],
  ])('acepta el centro de costo %s y muestra su área', async (codigo, area) => {
    const fetchMock = formFetch({
      reference: (value) => json({
        data: { tipo: 'CENTRO_COSTO', codigo: value.trim().toUpperCase(), detalle: area },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('OT / Centro de costo'), codigo)
    expect(await screen.findByText(`Centro de costo · ${area}`)).toBeTruthy()
    // Nunca se afirma que falta la OT para un centro de costo válido.
    expect(screen.queryByText(/La OT indicada no existe/)).toBeNull()
  })

  it('normaliza el código en minúsculas contra el backend', async () => {
    const fetchMock = formFetch({
      reference: () => json({
        data: { tipo: 'CENTRO_COSTO', codigo: 'CCO-002', detalle: 'PRODUCCIÓN' },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('OT / Centro de costo'), 'cco-002')
    expect(await screen.findByText('Centro de costo · PRODUCCIÓN')).toBeTruthy()
  })

  it('muestra el error del dominio y no envía un código inexistente', async () => {
    const fetchMock = formFetch({
      reference: () => json({
        error: {
          code: 'REQUIREMENT_INVALID',
          message: 'No se encontró una OT ni un centro de costo con ese código.',
        },
      }, 400),
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('Número'), 'REQ-001')
    await actor.type(screen.getByLabelText(/Producto de la fila 1/), 'Plancha 3mm')
    await actor.type(screen.getByLabelText(/Cantidad de la fila 1/), '2.5')
    await actor.type(screen.getByLabelText('OT / Centro de costo'), 'XX-000')

    expect(await screen.findByText(
      'No se encontró una OT ni un centro de costo con ese código.',
    )).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: /Guardar requerimiento/ }))
    expect(writeCalls(fetchMock)).toHaveLength(0)
  })

  it('no despliega el catálogo de centros de costo: se escribe el código', async () => {
    vi.stubGlobal('fetch', formFetch())
    renderForm()

    const field = await screen.findByLabelText('OT / Centro de costo')
    // Ni lista desplegable ni sugerencias del navegador: el campo es un
    // input normal y quien valida es el backend.
    expect(field.getAttribute('list')).toBeNull()
    expect(field.getAttribute('autocomplete')).toBe('off')
    expect(document.querySelectorAll('datalist')).toHaveLength(0)
    expect(document.querySelector('select[id$="-ot"]')).toBeNull()
  })
})

describe('Requerimientos · guardado', () => {
  it('bloquea el botón, anuncia Guardando… y muestra progreso', async () => {
    let resolveWrite: (value: Response) => void = () => undefined
    const pending = new Promise<Response>((resolve) => { resolveWrite = resolve })
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/v1/cost-centers') return json({ data: costCenterCatalog })
      if (url.startsWith('/api/v1/requirements/reference')) return json({ data: null })
      if (init?.method === 'POST') return pending
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('Número'), 'REQ-001')
    await actor.type(screen.getByLabelText(/Producto de la fila 1/), 'Plancha 3mm')
    await actor.type(screen.getByLabelText(/Cantidad de la fila 1/), '2.5')
    await actor.click(screen.getByRole('button', { name: /Guardar requerimiento/ }))

    const saving = await screen.findByRole('button', { name: /Guardando/ })
    expect((saving as HTMLButtonElement).disabled).toBe(true)
    expect(saving.getAttribute('aria-busy')).toBe('true')
    expect(saving.querySelector('.requirement-save__fill')).toBeTruthy()
    expect(saving.querySelector('.requirement-save__spinner')).toBeTruthy()

    // Segundo clic mientras guarda: no puede producir un segundo envío.
    await actor.click(saving)
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)

    resolveWrite(json({ data: purchaseDetail }, 201))
    expect(await screen.findByRole('heading', { name: 'Detalle creado' })).toBeTruthy()
  })

  it('tras un error restaura el botón y permite reintentar', async () => {
    let attempts = 0
    const fetchMock = formFetch({
      write: () => {
        attempts += 1
        return attempts === 1
          ? json({ error: { code: 'REQUIREMENT_FAILED', message: 'No se pudo guardar.' } }, 500)
          : json({ data: purchaseDetail }, 201)
      },
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('Número'), 'REQ-001')
    await actor.type(screen.getByLabelText(/Producto de la fila 1/), 'Plancha 3mm')
    await actor.type(screen.getByLabelText(/Cantidad de la fila 1/), '2.5')
    await actor.click(screen.getByRole('button', { name: /Guardar requerimiento/ }))

    // El formulario no queda bloqueado: el botón vuelve a su estado normal.
    const retry = await screen.findByRole('button', { name: 'Guardar requerimiento' })
    expect((retry as HTMLButtonElement).disabled).toBe(false)

    await actor.click(retry)
    expect(await screen.findByRole('heading', { name: 'Detalle creado' })).toBeTruthy()
    expect(writeCalls(fetchMock)).toHaveLength(2)
  })
})


describe('Requerimientos · edición concurrente', () => {
  function editFetch(write: () => Response) {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/v1/cost-centers') return json({ data: costCenterCatalog })
      if (url.startsWith('/api/v1/requirements/reference')) {
        return json({ data: { tipo: 'OT', codigo: '2026-0033', detalle: 'Cliente' } })
      }
      if (init?.method === 'PUT') return write()
      if (url === '/api/v1/requirements/1') return json({ data: purchaseDetail })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
  }

  it('guarda con la versión que abrió', async () => {
    const fetchMock = editFetch(() => json({ data: purchaseDetail }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderEditForm()

    await screen.findByRole('heading', { name: 'Editar REQ-001' })
    await actor.click(screen.getByRole('button', { name: /Guardar/ }))

    expect(await screen.findByRole('heading', { name: 'Detalle guardado' })).toBeTruthy()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!
    expect(JSON.parse(String(put[1]!.body)).expected_version).toBe(purchase.version)
  })

  it('si otra persona guardó antes, lo dice y no sale del formulario', async () => {
    const message = 'Otra persona modificó este requerimiento mientras lo tenías abierto. Recárgalo para ver sus cambios; los tuyos no se guardaron.'
    vi.stubGlobal('fetch', editFetch(() => json({ error: { code: 'REQUIREMENT_VERSION_CONFLICT', message } }, 409)))
    const actor = userEvent.setup()
    renderEditForm()

    await screen.findByRole('heading', { name: 'Editar REQ-001' })
    await actor.click(screen.getByRole('button', { name: /Guardar/ }))

    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Detalle guardado' })).toBeNull()
  })
})
