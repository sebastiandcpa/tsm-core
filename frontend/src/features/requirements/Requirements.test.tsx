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
  ot_id: 5, ot_numero: '2026-0033', solicitante_id: 7, solicitante_nombre: 'Sebastian DC',
  observaciones: null, estado: 'PENDIENTE', total_detalles: 2, resumen: 'Plancha 3mm (+1)',
}

const service: RequirementSummary = {
  id: 2, numero: 'REQ-S01', fecha: '2026-09-09', tipo: 'SERVICIO',
  ot_id: 5, ot_numero: '2026-0033', solicitante_id: 7, solicitante_nombre: 'Sebastian DC',
  observaciones: null, estado: 'EN_PROCESO', total_detalles: 1, resumen: 'Galvanizado',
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
    vi.stubGlobal('fetch', vi.fn())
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
    vi.stubGlobal('fetch', vi.fn())
    const actor = userEvent.setup()
    renderForm()

    expect(screen.getAllByRole('row')).toHaveLength(2) // cabecera + 1 fila
    await actor.click(screen.getByRole('button', { name: /Agregar producto/ }))
    expect(screen.getAllByRole('row')).toHaveLength(3)

    await actor.click(screen.getByRole('button', { name: 'Eliminar la fila 2' }))
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('valida el número y la cantidad antes de enviar', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.click(screen.getByRole('button', { name: 'Guardar requerimiento' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/número/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('envía el requerimiento y navega al detalle', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: purchaseDetail }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderForm()

    await actor.type(screen.getByLabelText('Número'), 'REQ-001')
    await actor.type(screen.getByLabelText(/Producto de la fila 1/), 'Plancha 3mm')
    await actor.type(screen.getByLabelText(/Cantidad de la fila 1/), '2.5')
    await actor.click(screen.getByRole('button', { name: 'Guardar requerimiento' }))

    expect(await screen.findByRole('heading', { name: 'Detalle creado' })).toBeTruthy()
    const body = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))
    expect(body.numero).toBe('REQ-001')
    expect(body.tipo).toBe('COMPRA')
    expect(body.detalles).toHaveLength(1)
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
      expect(last?.[0]).toContain('/requirements/1')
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
