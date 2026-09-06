// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { uploadAndPublishTrackingPhoto } from './api'
import { OrderWorkspacePage } from './OrderWorkspacePage'
import type { OrderWorkspace } from './types'

const admin: CurrentUser = {
  id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions: ['ot.view', 'ot.edit'],
}
const office: CurrentUser = {
  id: 2, display_name: 'Oficina', roles: ['produccion_oficina'], permissions: ['ot.view', 'production.view', 'production.edit'],
}
const combined: CurrentUser = {
  id: 3, display_name: 'Admin Oficina', roles: ['administrador_sistema', 'produccion_oficina'],
  permissions: [...new Set([...admin.permissions, ...office.permissions])],
}
const commercial: CurrentUser = {
  id: 4, display_name: 'Comercial', roles: ['comercial'], permissions: ['ot.view', 'reports.view', 'reports.generate'],
}
const management: CurrentUser = {
  id: 5, display_name: 'Gerencia', roles: ['gerencia'], permissions: ['ot.view'],
}
const administration: CurrentUser = {
  id: 6, display_name: 'Administración', roles: ['administracion'], permissions: ['ot.view'],
}

function workspaceFor(user: CurrentUser): OrderWorkspace {
  return {
    order: {
      id: 7,
      number: '2026-0042',
      client: 'Cliente Andino',
      description: 'Estructura nave principal',
      status: 'En Proceso',
      site: 'Taller Lima',
      dates: { start: '2026-08-01', end: '2026-09-15' },
      progress: { production: 62.5, warehouse: 40 },
      summary: { packing_lists: 1, fabrication_items: 4, supply_items: 2, total_weight_kg: 1200, advanced_weight_kg: 750 },
      legacy_routes: { orders: '/catalogo-ot', production: '/produccion/7' },
    },
    tracking: {
      overall_progress: 62.5,
      component_count: 4,
      completed_count: 2,
      lot_count: 1,
      lots: [{
        id: 41, name: 'PL Nave Principal', site: 'Taller 1', progress: 62.5, status: 'En proceso',
        component_count: 4, unit_count: 8, completed_count: 2, in_progress_count: 1, pending_count: 1,
        processes: [{ key: 'armado', name: 'Armado', progress: 75, status: 'En proceso', active: true }],
      }],
      personnel: [{
        id: 12, name: 'Rosa Quispe', principal_position: { id: 3, nombre: 'Armadora' },
        processes: 'Armado', component_count: 3, lot_count: 1,
      }],
      photos: [{
        id: 91, drive_file_id: 'drive-photo-91', name: 'avance-armado.jpg',
        image_url: '/seguimiento/fotos/91/imagen', process: 'Armado',
        uploaded_by: 'Oficina Producción', updated_at: '2026-09-05T14:30:00',
      }],
      processes: [{ key: 'armado', name: 'Armado', progress: 75, status: 'En proceso', active: true }],
      manual_messages: [],
      audit_events: [{ id: 501, mensaje: 'Publicó evidencia fotográfica.', fecha: '05/09/2026 14:30' }],
    },
    documents: {
      planos: [{
        id: 71, category: 'planos', drive_file_id: 'drive-plan-71', name: 'plano-general.pdf',
        mime_type: 'application/pdf', previewable: true,
        preview_url: '/api/seguimiento/documentos/71/contenido',
        download_url: '/api/seguimiento/documentos/71/descargar',
        uploaded_by: 'Oficina Producción', updated_at: '2026-09-04T10:00:00',
      }],
      otros: [{
        id: 72, category: 'otros', drive_file_id: 'drive-doc-72', name: 'memoria-calculo.pdf',
        mime_type: 'application/pdf', previewable: true,
        preview_url: '/api/seguimiento/documentos/72/contenido',
        download_url: '/api/seguimiento/documentos/72/descargar',
        uploaded_by: 'Oficina Producción', updated_at: '2026-09-04T11:00:00',
      }],
    },
    capabilities: {
      edit_ot: user.permissions.includes('ot.edit'),
      open_production: user.permissions.includes('production.view'),
      manage_tracking: user.permissions.includes('production.edit'),
      generate_photo_report: user.permissions.includes('reports.generate'),
    },
  }
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function renderWorkspace(user: CurrentUser, fetchMock?: ReturnType<typeof vi.fn>) {
  const mock = fetchMock || vi.fn().mockResolvedValue(json({ data: workspaceFor(user) }))
  vi.stubGlobal('fetch', mock)
  render(
    <MemoryRouter initialEntries={['/orders/7']}>
      <SessionProvider user={user}>
        <Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage />} /></Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
  return mock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('OT workspace real tracking DTO', () => {
  it('renders a real lot, worker, photograph, plan and generic document', async () => {
    const actor = userEvent.setup()
    renderWorkspace(admin)
    expect(await screen.findByRole('heading', { name: '2026-0042' })).toBeTruthy()
    expect(screen.getByText('PL Nave Principal')).toBeTruthy()
    expect(screen.getByText(/Taller 1 · 4 elementos · 8 unidades/)).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Personal' }))
    expect(screen.getByText('Rosa Quispe')).toBeTruthy()
    expect(screen.getByText('Armadora')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(screen.getByText('avance-armado.jpg')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reporte fotográfico' })).toBeNull()

    await actor.click(screen.getByRole('tab', { name: 'Planos' }))
    expect(screen.getByText('plano-general.pdf')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Abrir/ }).getAttribute('href')).toBe('/api/seguimiento/documentos/71/contenido')

    await actor.click(screen.getByRole('tab', { name: 'Otros documentos' }))
    expect(screen.getByText('memoria-calculo.pdf')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Descargar/ }).getAttribute('href')).toBe('/api/seguimiento/documentos/72/descargar')
  })

  it('keeps personnel visible with a schema warning and leaves other tabs usable', async () => {
    const actor = userEvent.setup()
    const workspace = workspaceFor(admin)
    workspace.section_errors = {
      personnel_positions: {
        code: 'SCHEMA_REQUIRED',
        message: 'El catálogo de puestos requiere la revisión 20260905_0027.',
      },
    }
    renderWorkspace(admin, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: '2026-0042' })

    await actor.click(screen.getByRole('tab', { name: 'Personal' }))
    expect(screen.getByText('Actualización de base de datos requerida')).toBeTruthy()
    expect(screen.getByText('Rosa Quispe')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(screen.getByText('avance-armado.jpg')).toBeTruthy()
    await actor.click(screen.getByRole('tab', { name: 'Planos' }))
    expect(screen.getByText('plano-general.pdf')).toBeTruthy()
  })
})

describe('OT workspace capability union', () => {
  it.each([
    ['Administrator only', admin, false, false],
    ['Production Office only', office, true, false],
    ['Administrator + Production Office', combined, true, false],
    ['Commercial', commercial, false, true],
    ['Gerencia', management, false, false],
    ['Administración', administration, false, false],
  ] as const)('%s reads while tracking/report actions follow capabilities', async (_label, user, canWrite, canReport) => {
    const actor = userEvent.setup()
    renderWorkspace(user)
    expect(await screen.findByRole('heading', { name: '2026-0042' })).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(Boolean(screen.queryByLabelText('Seleccionar fotografía'))).toBe(canWrite)
    expect(Boolean(screen.queryByRole('button', { name: 'Reporte fotográfico' }))).toBe(canReport)

    await actor.click(screen.getByRole('tab', { name: 'Planos' }))
    expect(Boolean(screen.queryByLabelText('Seleccionar plano'))).toBe(canWrite)
    await actor.click(screen.getByRole('tab', { name: 'Otros documentos' }))
    expect(Boolean(screen.queryByLabelText('Seleccionar documento'))).toBe(canWrite)
  })

  it('opens and generates the operational photographic report through its real backend contract', async () => {
    const calls: Array<[string, RequestInit | undefined]> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if (url.endsWith('/api/v1/orders/7/workspace')) return json({ data: workspaceFor(commercial) })
      if (url.endsWith('/reporte/api/fotos/7')) return json({
        success: true,
        fotos: [{ id: 'drive-report-photo', nombre: 'evidencia-reporte.jpg', thumbnail: '/thumb/report-photo' }],
      })
      if (url.endsWith('/api/v1/production/orders/7/photo-report') && init?.method === 'POST') return json({
        data: { html_report: '<html><body>Reporte real</body></html>', image_count: 1, generated_at: '2026-09-06T15:00:00' },
      })
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:photo-report') })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const actor = userEvent.setup()
    renderWorkspace(commercial, fetchMock)
    await screen.findByRole('heading', { name: '2026-0042' })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    await actor.click(screen.getByRole('button', { name: 'Reporte fotográfico' }))
    expect(await screen.findByText('evidencia-reporte.jpg')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: /evidencia-reporte.jpg/ }))
    await actor.click(screen.getByRole('button', { name: 'Generar reporte (1)' }))

    expect(await screen.findByText(/Reporte generado/)).toBeTruthy()
    expect(open).toHaveBeenCalledWith('blob:photo-report', '_blank', 'noopener')
    const request = calls.find(([url, init]) => url.endsWith('/photo-report') && init?.method === 'POST')
    expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({
      selected_images: [{ process_name: 'MATERIA PRIMA', image_id: 'drive-report-photo', image_label: 'evidencia-reporte.jpg' }],
    })
  })
})

describe('Production Office tracking uploads', () => {
  it('uploads and publishes photo, plan and document, then refreshes the workspace and activity', async () => {
    const workspace = workspaceFor(office)
    const refreshedWorkspace = workspaceFor(office)
    refreshedWorkspace.tracking.audit_events = [{
      id: 777, mensaje: 'Actividad refrescada después de publicar seguimiento.', fecha: '06/09/2026 15:10',
    }]
    let workspaceReads = 0
    const calls: Array<[string, RequestInit | undefined]> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if ((!init?.method || init.method === 'GET') && url.endsWith('/api/v1/orders/7/workspace')) {
        workspaceReads += 1
        return json({ data: workspaceReads === 1 ? workspace : refreshedWorkspace })
      }
      if (init?.method === 'POST' && url.endsWith('/fotos/subir')) return json({ success: true, photo: { id: 'uploaded-photo', nombre: 'nuevo-avance.jpg' } }, 201)
      if (init?.method === 'PUT' && url.endsWith('/fotos')) return json({ success: true, photos: [] })
      if (init?.method === 'POST' && url.endsWith('/documentos/planos/subir')) return json({ success: true, file: { id: 'uploaded-plan' } }, 201)
      if (init?.method === 'PUT' && url.endsWith('/documentos/planos')) return json({ success: true, document: {} })
      if (init?.method === 'POST' && url.endsWith('/documentos/otros/subir')) return json({ success: true, file: { id: 'uploaded-document' } }, 201)
      if (init?.method === 'PUT' && url.endsWith('/documentos/otros')) return json({ success: true, document: {} })
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: '2026-0042' })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    const photo = new File(['photo'], 'nuevo-avance.jpg', { type: 'image/jpeg' })
    await actor.upload(screen.getByLabelText('Seleccionar fotografía'), photo)
    expect(screen.getByText('nuevo-avance.jpg')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Subir fotografía' }))
    expect(await screen.findByText('Fotografía publicada y seguimiento actualizado.')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Planos' }))
    const plan = new File(['%PDF'], 'plano-revision.pdf', { type: 'application/pdf' })
    await actor.upload(screen.getByLabelText('Seleccionar plano'), plan)
    expect(screen.getByText('plano-revision.pdf')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Subir plano' }))
    expect(await screen.findByText('Plano publicado y seguimiento actualizado.')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Otros documentos' }))
    const document = new File(['%PDF'], 'informe-calidad.pdf', { type: 'application/pdf' })
    await actor.upload(screen.getByLabelText('Seleccionar documento'), document)
    expect(screen.getByText('informe-calidad.pdf')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Subir documento' }))
    expect(await screen.findByText('Documento publicado y seguimiento actualizado.')).toBeTruthy()

    expect(calls.filter(([url, init]) => (!init?.method || init.method === 'GET') && url.endsWith('/workspace'))).toHaveLength(4)
    await actor.click(screen.getByRole('button', { name: 'Actividad' }))
    expect(screen.getByText('Actividad refrescada después de publicar seguimiento.')).toBeTruthy()
    expect(calls.map(([url, init]) => [url, init?.method])).toEqual(expect.arrayContaining([
      ['/api/seguimiento/7/fotos/subir', 'POST'],
      ['/api/seguimiento/7/fotos', 'PUT'],
      ['/api/seguimiento/7/documentos/planos/subir', 'POST'],
      ['/api/seguimiento/7/documentos/planos', 'PUT'],
      ['/api/seguimiento/7/documentos/otros/subir', 'POST'],
      ['/api/seguimiento/7/documentos/otros', 'PUT'],
    ]))
    const photoPublish = calls.find(([url, init]) => url.endsWith('/fotos') && init?.method === 'PUT')
    expect(JSON.parse(String(photoPublish?.[1]?.body))).toEqual({
      photos: [{ id: 'drive-photo-91' }, { id: 'uploaded-photo' }],
    })
    for (const [url, init] of calls.filter(([url, init]) => url.endsWith('/subir') && init?.method === 'POST')) {
      expect(init?.body, url).toBeInstanceOf(FormData)
    }
  })

  it.each([
    [403, 'No tienes permiso para modificar el seguimiento.'],
    [404, 'La OT no existe.'],
    [409, 'El archivo cambió mientras se publicaba.'],
    [413, 'La fotografía supera el límite permitido.'],
    [415, 'El tipo de fotografía no está permitido.'],
    [500, 'No fue posible guardar la fotografía.'],
  ])('preserves backend %i errors at the upload boundary', async (status, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: false, error: message }, status)))
    await expect(uploadAndPublishTrackingPhoto(
      7,
      new File(['photo'], 'avance.jpg', { type: 'image/jpeg' }),
      [],
    )).rejects.toMatchObject({ status, message })
  })
})
