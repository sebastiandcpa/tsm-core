// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { summarizeDraft, type ProgressRow } from '../production/packingProgress'
import { driveCandidatesPath, uploadAndPublishTrackingPhoto } from './api'
import { OrderWorkspacePage, type OrderHeaderPresentation } from './OrderWorkspacePage'
import type { OrderWorkspace, WorkspaceDocument, WorkspaceEvent, WorkspacePhoto } from './types'

type ReadableWorkspace = OrderWorkspace & {
  tracking: OrderWorkspace['tracking'] & { photos: WorkspacePhoto[]; manual_messages: WorkspaceEvent[] }
  documents: NonNullable<OrderWorkspace['documents']>
}

const admin: CurrentUser = {
  id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions: ['ot.view', 'ot.edit', 'ot.scope.edit', 'reports.generate'],
}
const office: CurrentUser = {
  id: 2, display_name: 'Oficina', roles: ['produccion_oficina'], permissions: ['ot.view', 'ot.scope.edit', 'production.view', 'production.edit', 'messages.view', 'messages.write', 'reports.generate'],
}
const combined: CurrentUser = {
  id: 3, display_name: 'Admin Oficina', roles: ['administrador_sistema', 'produccion_oficina'],
  permissions: [...new Set([...admin.permissions, ...office.permissions])],
}
const commercial: CurrentUser = {
  id: 4, display_name: 'Comercial', roles: ['comercial'], permissions: ['ot.view', 'messages.view', 'reports.view'],
}
const management: CurrentUser = {
  id: 5, display_name: 'Gerencia', roles: ['gerencia'], permissions: ['ot.view'],
}
const administration: CurrentUser = {
  id: 6, display_name: 'Administración', roles: ['administracion'], permissions: ['ot.view'],
}

function workspaceFor(user: CurrentUser): ReadableWorkspace {
  return {
    order: {
      id: 7,
      number: '2026-0042',
      client: 'Cliente Andino',
      description: 'Estructura nave principal',
      status: 'En Proceso',
      site: 'Taller Lima',
      dates: {
        start: '2026-08-01', end: '2026-09-15',
        doc_start: '2026-08-01', doc_commitment: '2026-09-15',
      },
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
        image_url: '/seguimiento/fotos/91/imagen',
        thumbnail_url: '/seguimiento/fotos/91/miniatura', process: 'Armado',
        uploaded_by: 'Oficina Producción', updated_at: '2026-09-05T14:30:00',
      }],
      processes: [{ key: 'armado', name: 'Armado', progress: 75, status: 'En proceso', active: true }],
      manual_messages: [],
      audit_events: [{ id: 501, mensaje: 'Publicó evidencia fotográfica.', fecha: '05/09/2026 14:30' }],
    },
    documents: {
      reportes: [{
        id: 71, category: 'reportes', drive_file_id: 'drive-plan-71', name: 'plano-general.pdf',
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
      tracking_documents_v2: true,
      view_scope: user.permissions.includes('ot.scope.edit'),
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

function renderWorkspace(user: CurrentUser, fetchMock?: ReturnType<typeof vi.fn>, renderHeader?: (data: OrderHeaderPresentation) => React.ReactNode) {
  const mock = fetchMock || vi.fn().mockResolvedValue(json({ data: workspaceFor(user) }))
  vi.stubGlobal('fetch', mock)
  render(
    <MemoryRouter initialEntries={['/orders/7']}>
      <SessionProvider user={user}>
        <Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage renderHeader={renderHeader} />} /></Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
  return mock
}

describe('regreso al catálogo filtrado', () => {
  it('usa la consulta de origen en el enlace de Resumen', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: workspaceFor(admin) })))
    const returnTo = '/orders?status=En+Proceso&page=3&view=table'
    render(<MemoryRouter initialEntries={[{ pathname: '/orders/7', state: { ordersReturnTo: returnTo } }]}>
      <SessionProvider user={admin}><Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage />} /></Routes></SessionProvider>
    </MemoryRouter>)
    expect((await screen.findByRole('link', { name: 'Volver al catálogo' })).getAttribute('href')).toBe(returnTo)
    expect(screen.queryByRole('navigation', { name: 'Ruta' })).toBeNull()
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function openMessaging(actor?: ReturnType<typeof userEvent.setup>) {
  const trigger = screen.getByRole('button', { name: /Mensajería/ })
  if (actor) await actor.click(trigger)
  else await userEvent.click(trigger)
  return screen.getByRole('dialog', { name: 'Mensajería' })
}

describe('isolated header presentation', () => {
  it('keeps permission gates and messaging callbacks in the page when the header is replaced', async () => {
    const header = (data: OrderHeaderPresentation) => <header><h1 id="order-title">{data.number}</h1>{data.actions}</header>
    renderWorkspace(office, undefined, header)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(screen.queryByRole('link', { name: /Editar OT/ })).toBeNull()
    await openMessaging()
    expect(screen.getByRole('dialog', { name: 'Mensajería' })).toBeTruthy()
    cleanup()
    renderWorkspace(management, undefined, header)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(screen.queryByRole('button', { name: /Mensajería/ })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Resumen' })).toBeTruthy()
  })

  it('passes unavailable metrics as null instead of manufacturing zeroes', async () => {
    const workspace = workspaceFor(office)
    workspace.section_errors = { lots: 'Lotes no disponibles', personnel: 'Personal no disponible' }
    const header = vi.fn((data: OrderHeaderPresentation) => <header><h1 id="order-title">{data.number}</h1>{data.actions}</header>)
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })), header)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(header.mock.lastCall?.[0]).toMatchObject({ progress: 62.5, completed: 2, total: 4, lots: null, personnel: null, productionStart: null, documentQuantity: null })
    expect(header.mock.lastCall?.[0].dates?.filter(entry => /fabricación|Despacho/.test(entry.label)).every(entry => entry.value === null)).toBe(true)
    cleanup()
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })
    const indicators = screen.getByLabelText('Indicadores de la OT')
    for (const label of ['Lotes', 'Personal asignado']) {
      expect(within(indicators).getByText(label).nextElementSibling?.textContent).toBe('—')
    }
  })
})

describe('OT workspace real tracking DTO', () => {
  it.each([office, combined])('opens the packing list and restricts sharing for $display_name', async (user) => {
    const reader = { ...user, permissions: [...user.permissions, 'production.order.view'] }
    const workspace = workspaceFor(reader)
    const rows: ProgressRow[] = [
      { id: '1', code: 'S-8', description: 'Diagonal', location: 'Castillo', profile: '', material: '',
        quantity: 10, weight: '50', unit_weight: '5', included: true, perneria: false,
        counts: { pending: 3, enabled: 0, process: 0, ready: 5, galvanized: 2, complete: 0 } },
    ]
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspace })
      if (url.includes('/packing-lists/41/avance')) return json({ data: {
        rows, exists_at_date: true, summary: summarizeDraft(rows), history: [{ date: '2026-09-04' }],
      } })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    renderWorkspace(reader, fetchMock)
    expect(await screen.findByRole('rowheader', { name: 'S-8' })).toBeTruthy()
    expect(Boolean(screen.queryByRole('button', { name: 'Compartir OT' }))).toBe(user === combined)
    expect(screen.queryByRole('button', { name: 'Copiar enlace' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Avance de producción' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('tab', { name: 'Alcance' })).toBeNull()
    const lot = within(screen.getByRole('complementary', { name: 'Resumen del lote' }))
    expect(lot.getByText('50,00 kg')).toBeTruthy()
    expect(lot.getAllByText('Galvanizado').map(label =>
      [...(label.nextElementSibling?.children ?? [])].map(value => value.textContent),
    )).toEqual([['2', '20 %'], ['10,00 kg', '20 %']])
    fireEvent.change(screen.getByLabelText('Fecha de corte'), { target: { value: '2026-09-03' } })
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('avance?as_of=2026-09-03'))).toBe(true))
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Buscar código o pieza' }), 'otro')
    expect(screen.queryByRole('rowheader', { name: 'S-8' })).toBeNull()
    expect(screen.getByText('No hay códigos que coincidan con la búsqueda.')).toBeTruthy()
  })

  it.each([admin, office, commercial, management])('shows Producción in the order detail for $display_name', async (user) => {
    const fetchMock = renderWorkspace(user)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(screen.queryByRole('tab', { name: 'Alcance' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Avance de producción' })).toBeTruthy()
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/scope'))).toBe(false)
  })

  it('opens Producción from a former Alcance link and offers the direct packing list flow', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: workspaceFor(office) })))
    render(<MemoryRouter initialEntries={['/orders/7?section=alcance']}>
      <SessionProvider user={office}>
        <Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage />} /></Routes>
      </SessionProvider>
    </MemoryRouter>)
    const tab = await screen.findByRole('tab', { name: 'Avance de producción' })
    await waitFor(() => expect(tab.getAttribute('aria-selected')).toBe('true'))
    const panel = screen.getByRole('tabpanel', { name: 'Avance de producción' })
    expect(within(panel).getByRole('link', { name: 'Abrir producción' }).getAttribute('href')).toBe('/production/orders/2026-0042')
  })

  it('recorre información, fechas y origen desde el expediente elegido', async () => {
    renderWorkspace(admin)
    await screen.findByRole('heading', { name: /2026-0042/ })
    const index = screen.getByRole('navigation', { name: 'Consultar expediente de la OT' })
    expect(screen.getByRole('heading', { name: 'Suministro y entrega' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Fechas de la OT' })).toBeNull()
    await userEvent.click(within(index).getByRole('button', { name: /Fechas/ }))
    expect(screen.getByRole('heading', { name: 'Fechas de la OT' })).toBeTruthy()
    expect(within(screen.getByRole('tabpanel')).getByText('Inicio documental')).toBeTruthy()
    await userEvent.click(within(index).getByRole('button', { name: /Documento de origen/ }))
    expect(screen.getByText('Referencia documental')).toBeTruthy()
    expect(screen.getByText('Sin Sub-OT registradas.')).toBeTruthy()
    expect(within(index).queryByRole('button', { name: /Horas registradas/ })).toBeNull()
  })

  it('sin permisos de contenido no hay pestañas de fotos ni documentos, ni mensajería', async () => {
    const plant: CurrentUser = { id: 9, display_name: 'Planta', roles: ['produccion_planta'], permissions: ['ot.view'] }
    const workspace: OrderWorkspace = {
      ...workspaceFor(plant),
      documents: null,
      capabilities: { ...workspaceFor(plant).capabilities, view_messages: false, view_photos: false, view_documents: false },
    }
    workspace.tracking = { ...workspace.tracking, photos: null, manual_messages: null }
    renderWorkspace(plant, vi.fn().mockResolvedValue(json({ data: workspace })))

    expect(await screen.findByRole('heading', { name: /2026-0042/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Resumen' })).toBeTruthy()
    for (const name of ['Alcance', 'Fotografías', 'Reportes', 'Documentos']) {
      expect(screen.queryByRole('tab', { name })).toBeNull()
    }
    expect(screen.queryByRole('button', { name: /Mensajería/ })).toBeNull()
    expect(screen.queryByText('Sin fotografías publicadas')).toBeNull()
  })

  it('un enlace de la campana abre la pestaña de la sección', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: workspaceFor(admin) })))
    render(
      <MemoryRouter initialEntries={['/orders/7?section=documents&category=otros']}>
        <SessionProvider user={admin}>
          <Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage />} /></Routes>
        </SessionProvider>
      </MemoryRouter>,
    )
    const tab = await screen.findByRole('tab', { name: 'Documentos' })
    await waitFor(() => expect(tab.getAttribute('aria-selected')).toBe('true'))
    expect(screen.getByText('memoria-calculo.pdf', { selector: 'strong' })).toBeTruthy()
  })

  it('renders a real lot, worker, photograph, plan and generic document', async () => {
    const actor = userEvent.setup()
    renderWorkspace(admin)
    expect(await screen.findByRole('heading', { name: /2026-0042/ })).toBeTruthy()
    await actor.click(screen.getByRole('tab', { name: 'Avance de producción' }))
    expect(screen.getByRole('heading', { name: 'PL Nave Principal' })).toBeTruthy()
    const lotSheet = document.querySelector('.ot-lot-sheet') as HTMLElement
    expect(lotSheet.textContent).toContain('Taller 1')
    expect(within(lotSheet).getByText('Elementos').nextElementSibling?.textContent).toBe('4')
    expect(within(lotSheet).getByText('Unidades').nextElementSibling?.textContent).toBe('8')

    await actor.click(screen.getByRole('tab', { name: 'Personal asignado' }))
    expect(screen.getByText('Rosa Quispe')).toBeTruthy()
    expect(screen.getByText('Armadora')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(screen.getByText('avance-armado.jpg')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reporte fotográfico' })).toBeNull()

    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))
    expect(screen.getByText('plano-general.pdf')).toBeTruthy()
    // Reportes: una tarjeta por día con la primera página como vista previa.
    const card = screen.getByText('plano-general.pdf').closest('li') as HTMLElement
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/api/seguimiento/documentos/71/miniatura')
    expect(within(card).getByRole('link', { name: /Descargar/ }).getAttribute('href')).toBe('/api/seguimiento/documentos/71/descargar')
    await actor.click(screen.getByRole('button', { name: 'Ver plano-general.pdf' }))
    const preview = screen.getByRole('dialog', { name: 'plano-general.pdf' })
    expect(within(preview).getByTitle('Vista previa de plano-general.pdf').getAttribute('src'))
      .toBe('/api/seguimiento/documentos/71/contenido')
    expect(preview.querySelectorAll('a[target="_blank"]')).toHaveLength(0)
    await actor.click(within(preview).getByRole('button', { name: 'Cerrar' }))

    await actor.click(screen.getByRole('tab', { name: 'Documentos' }))
    expect(screen.getByText('memoria-calculo.pdf', { selector: 'strong' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Descargar/ }).getAttribute('href')).toBe('/api/seguimiento/documentos/72/descargar')
  })

  it('shows reports and documents as preview cards, with the format when there is no preview', async () => {
    const actor = userEvent.setup()
    const workspace = workspaceFor(office)
    workspace.documents.reportes = [
      ...(workspace.documents.reportes as WorkspaceDocument[]),
      {
        id: 73, category: 'reportes', drive_file_id: 'drive-plan-73',
        name: 'detalle-base.dwg', mime_type: 'application/acad',
        download_url: '/api/seguimiento/documentos/73/descargar',
        updated_at: '2026-09-05T12:00:00',
      },
    ]
    workspace.documents.otros = [
      ...(workspace.documents.otros as WorkspaceDocument[]),
      {
        id: 74, category: 'otros', drive_file_id: 'drive-doc-74',
        name: 'certificado.docx',
        mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        download_url: '/api/seguimiento/documentos/74/descargar',
        updated_at: '2026-09-05T13:00:00',
      },
    ]
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))
    expect(screen.getByText('plano-general.pdf')).toBeTruthy()
    expect(screen.getByText('detalle-base.dwg')).toBeTruthy()
    expect(screen.queryByText('Sin fecha registrada')).toBeNull()

    await actor.click(screen.getByRole('tab', { name: 'Documentos' }))
    expect(screen.getByText('memoria-calculo.pdf', { selector: 'strong' })).toBeTruthy()
    expect(screen.getByText('certificado.docx', { selector: 'strong' })).toBeTruthy()
    // Documentos usa las mismas tarjetas con vista previa que Reportes.
    const card = screen.getByText('certificado.docx', { selector: 'strong' }).closest('li')!
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/api/seguimiento/documentos/74/miniatura')
    expect(within(card).getByRole('button', { name: 'Ver' })).toBeTruthy()
    expect(screen.queryByText('Sin fecha registrada')).toBeNull()
    // Un formato sin miniatura (DWG) muestra su formato en lugar de pedir una vista previa.
    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))
    const dwg = screen.getByText('detalle-base.dwg', { selector: 'strong' }).closest('li')!
    expect(dwg.querySelector('img')).toBeNull()
    expect(within(dwg).getByText('DWG')).toBeTruthy()
  })

  it('keeps unsupported document formats in an internal metadata modal', async () => {
    const actor = userEvent.setup()
    const workspace = workspaceFor(office)
    workspace.documents.reportes = [{
      id: 73, category: 'reportes', drive_file_id: 'drive-plan-73',
      name: 'detalle-base.dwg', mime_type: 'application/acad', size: 540300,
      download_url: '/api/seguimiento/documentos/73/descargar',
    }]
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))

    const trigger = screen.getByRole('button', { name: 'Ver detalle-base.dwg' })
    await actor.click(trigger)
    const modal = screen.getByRole('dialog', { name: 'detalle-base.dwg' })
    expect(within(modal).getByText('Vista previa no disponible para este formato.')).toBeTruthy()
    expect(within(modal).getByText('application/acad')).toBeTruthy()
    expect(within(modal).getByRole('link', { name: /Descargar/ }).getAttribute('href'))
      .toBe('/api/seguimiento/documentos/73/descargar')
    expect(modal.querySelectorAll('iframe, img, a[target="_blank"]')).toHaveLength(0)

    await actor.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })

  it('renders a published raster image inline without opening another tab', async () => {
    const actor = userEvent.setup()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const workspace = workspaceFor(office)
    workspace.documents.otros = [{
      id: 75, category: 'otros', drive_file_id: 'drive-doc-75',
      name: 'croquis.png', mime_type: 'image/png', size: 80400, previewable: true,
      preview_url: '/api/seguimiento/documentos/75/contenido',
      download_url: '/api/seguimiento/documentos/75/descargar',
    }]
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Documentos' }))
    await actor.click(screen.getByRole('button', { name: 'Ver' }))

    const modal = screen.getByRole('dialog', { name: 'croquis.png' })
    const image = within(modal).getByAltText('croquis.png')
    expect(image.getAttribute('src')).toBe('/api/seguimiento/documentos/75/contenido')
    expect(within(modal).getByRole('status', { name: 'Cargando vista previa de croquis.png' })).toBeTruthy()
    fireEvent.load(image)
    expect(within(modal).queryByRole('status')).toBeNull()
    expect(open).not.toHaveBeenCalled()
    open.mockRestore()
  })

  it('unlinks the exact document reference and leaves its sibling to the refreshed workspace', async () => {
    const actor = userEvent.setup()
    const initial = workspaceFor(office)
    initial.documents.reportes = [
      ...(initial.documents.reportes as WorkspaceDocument[]),
      {
        id: 73, category: 'reportes', drive_file_id: 'drive-plan-73',
        name: 'detalle-base.dwg', mime_type: 'application/acad',
        download_url: '/api/seguimiento/documentos/73/descargar',
      },
    ]
    const refreshed = workspaceFor(office)
    let reads = 0
    const calls: Array<[string, RequestInit | undefined]> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if (url.endsWith('/api/v1/orders/7/workspace')) {
        reads += 1
        return json({ data: reads === 1 ? initial : refreshed })
      }
      if (url.endsWith('/api/seguimiento/7/documentos/reportes/73') && init?.method === 'DELETE') {
        return json({ success: true, document_id: 73 })
      }
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))

    const row = screen.getByText('detalle-base.dwg').closest('article, li') as HTMLElement
    await actor.click(within(row).getByRole('button', { name: 'Retirar' }))
    await actor.click(within(row).getByRole('button', { name: 'Confirmar retiro' }))

    await waitFor(() => expect(screen.queryByText('detalle-base.dwg')).toBeNull())
    expect(screen.getByText('plano-general.pdf')).toBeTruthy()
    expect(calls.some(([url, init]) => (
      url.endsWith('/documentos/reportes/73') && init?.method === 'DELETE'
    ))).toBe(true)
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
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Personal asignado' }))
    expect(screen.getByText('Actualización de base de datos requerida')).toBeTruthy()
    expect(screen.getByText('Rosa Quispe')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(screen.getByText('avance-armado.jpg')).toBeTruthy()
    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))
    expect(screen.getByText('plano-general.pdf')).toBeTruthy()
  })
})

describe('OT workspace capability union', () => {
  it.each([
    ['Administrator only', admin, false, true],
    ['Production Office only', office, true, true],
    ['Administrator + Production Office', combined, true, true],
    ['Commercial', commercial, false, false],
    ['Gerencia', management, false, false],
    ['Administración', administration, false, false],
  ] as const)('%s reads while tracking/report actions follow capabilities', async (_label, user, canWrite, canReport) => {
    const actor = userEvent.setup()
    renderWorkspace(user)
    expect(await screen.findByRole('heading', { name: /2026-0042/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Informes de la OT' })).toBeNull()

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(Boolean(screen.queryByLabelText('Seleccionar fotografía'))).toBe(canWrite)
    expect(screen.queryByRole('link', { name: 'Crear informe' })).toBeNull()

    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))
    expect(Boolean(screen.queryByLabelText('Seleccionar reporte'))).toBe(canWrite)
    await actor.click(screen.getByRole('tab', { name: 'Documentos' }))
    expect(Boolean(screen.queryByLabelText('Seleccionar documento'))).toBe(canWrite)
    if (canWrite) expect((screen.getByLabelText('Seleccionar documento') as HTMLInputElement).accept).toContain('.jpg')
    expect(Boolean(screen.queryByRole('link', { name: 'Crear informe' }))).toBe(canReport)
  })

  it('abre la selección de informes de la OT desde Documentos', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/v1/orders/7/workspace')) return json({ data: workspaceFor(office) })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Documentos' }))
    const link = screen.getByRole('link', { name: 'Crear informe' })
    expect(link.getAttribute('href')).toBe('/orders/2026-0042/informes')
  })

  it('recorre las pestañas superiores con teclado y mantiene el foco en la seleccionada', async () => {
    const actor = userEvent.setup()
    renderWorkspace(office, vi.fn(async input => json({ data: String(input).endsWith('/incidents') ? [] : workspaceFor(office) })))
    await screen.findByRole('heading', { name: /2026-0042/ })
    const navigation = screen.getByRole('tablist', { name: 'Contenido de la OT' })
    expect(navigation.getAttribute('aria-orientation')).toBe('horizontal')
    within(navigation).getByRole('tab', { name: 'Resumen' }).focus()
    await actor.keyboard('{End}')
    const last = within(navigation).getByRole('tab', { name: 'Incidencias' })
    expect(last.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(last)
    await actor.keyboard('{Home}{ArrowLeft}')
    expect(last.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(last)
    await actor.keyboard('{ArrowRight}')
    const first = within(navigation).getByRole('tab', { name: 'Resumen' })
    expect(first.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(first)
  })
})

describe('Production Office tracking uploads', () => {
  it('shows upload progress and ignores a duplicate submit while pending', async () => {
    let resolveUpload: (value: Response) => void = () => {}
    const calls: Array<[string, RequestInit | undefined]> = []
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if ((!init?.method || init.method === 'GET') && url.endsWith('/api/v1/orders/7/workspace')) {
        return Promise.resolve(json({ data: workspaceFor(office) }))
      }
      if (init?.method === 'POST' && url.endsWith('/fotos/subir')) {
        return new Promise<Response>((resolve) => { resolveUpload = resolve })
      }
      if (init?.method === 'PUT' && url.endsWith('/fotos')) return Promise.resolve(json({ success: true, photos: [] }))
      return Promise.reject(new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`))
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    await actor.upload(
      screen.getByLabelText('Seleccionar fotografía'),
      new File(['photo'], 'pendiente.jpg', { type: 'image/jpeg' }),
    )

    const submit = screen.getByRole('button', { name: 'Subir fotografía' })
    fireEvent.click(submit)
    fireEvent.click(submit)
    expect(await screen.findByRole('status', { name: 'Subiendo pendiente.jpg' })).toBeTruthy()
    expect(calls.filter(([url, init]) => url.endsWith('/fotos/subir') && init?.method === 'POST')).toHaveLength(1)

    resolveUpload(json({ success: true, photo: { id: 'uploaded-photo', nombre: 'pendiente.jpg' } }, 201))
    expect(await screen.findByText('Fotografía publicada y seguimiento actualizado.')).toBeTruthy()
  })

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
      if (init?.method === 'POST' && url.endsWith('/documentos/reportes/subir')) return json({ success: true, file: { id: 'uploaded-plan' } }, 201)
      if (init?.method === 'PUT' && url.endsWith('/documentos/reportes')) return json({ success: true, document: {} })
      if (init?.method === 'POST' && url.endsWith('/documentos/otros/subir')) return json({ success: true, file: { id: 'uploaded-document' } }, 201)
      if (init?.method === 'PUT' && url.endsWith('/documentos/otros')) return json({ success: true, document: {} })
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    const photo = new File(['photo'], 'nuevo-avance.jpg', { type: 'image/jpeg' })
    await actor.upload(screen.getByLabelText('Seleccionar fotografía'), photo)
    expect(screen.getByText('nuevo-avance.jpg')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Subir fotografía' }))
    expect(await screen.findByText('Fotografía publicada y seguimiento actualizado.')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Reportes' }))
    const plan = new File(['%PDF'], 'plano-revision.pdf', { type: 'application/pdf' })
    await actor.upload(screen.getByLabelText('Seleccionar reporte'), plan)
    expect(screen.getByText('plano-revision.pdf')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Subir reporte' }))
    expect(await screen.findByText('Reporte publicado y seguimiento actualizado.')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'Documentos' }))
    const document = new File(['%PDF'], 'informe-calidad.pdf', { type: 'application/pdf' })
    await actor.upload(screen.getByLabelText('Seleccionar documento'), document)
    expect(screen.getByText('informe-calidad.pdf')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Subir documento' }))
    expect(await screen.findByText('Documento publicado y seguimiento actualizado.')).toBeTruthy()

    expect(calls.filter(([url, init]) => (!init?.method || init.method === 'GET') && url.endsWith('/workspace'))).toHaveLength(3)
    await actor.click(screen.getByRole('button', { name: 'Historial de cambios' }))
    expect(screen.getByText('Actividad refrescada después de publicar seguimiento.')).toBeTruthy()
    expect(calls.map(([url, init]) => [url, init?.method])).toEqual(expect.arrayContaining([
      ['/api/seguimiento/7/fotos/subir', 'POST'],
      ['/api/seguimiento/7/fotos', 'PUT'],
      ['/api/seguimiento/7/documentos/reportes/subir', 'POST'],
      ['/api/seguimiento/7/documentos/reportes', 'PUT'],
      ['/api/seguimiento/7/documentos/otros/subir', 'POST'],
      ['/api/seguimiento/7/documentos/otros', 'PUT'],
    ]))
    const photoPublish = calls.find(([url, init]) => url.endsWith('/fotos') && init?.method === 'PUT')
    expect(JSON.parse(String(photoPublish?.[1]?.body))).toEqual({
      mode: 'append', photos: [{ id: 'uploaded-photo' }],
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


describe('Google Drive selection across the three file tabs', () => {
  const photoCandidates = {
    success: true, category: 'fotos', label: 'Fotografías', presentation: 'gallery',
    expected_folders: ['FOTOGRAFIAS'], folder_found: true, ot_folder_found: true,
    category_folder_found: true, folder_id: 'ot-folder', folder_name: 'OT_2026-0042',
    source_folders: [{ id: 'ot-folder', name: 'OT_2026-0042', location_label: 'OT_2026-0042' }],
    max_photos: 12,
    files: [
      {
        id: 'drive-photo-nuevo', name: 'izaje.jpg', mime_type: 'image/jpeg', size: 48211,
        capture_date: '2026-09-08T10:15:00', thumbnail_url: 'https://drive.example/izaje',
        folder_id: 'ot-folder', folder_name: 'OT_2026-0042', published: false,
      },
      {
        id: 'drive-photo-91', name: 'avance-armado.jpg', mime_type: 'image/jpeg', size: 31004,
        capture_date: '2026-09-07T09:00:00', thumbnail_url: 'https://drive.example/avance',
        folder_id: 'ot-folder', folder_name: 'OT_2026-0042', published: true,
      },
    ],
  }
  const planCandidates = {
    success: true, category: 'reportes', label: 'Reportes', presentation: 'documents',
    expected_folders: ['PLANOS'], folder_found: true, ot_folder_found: true,
    category_folder_found: true, folder_id: 'ot-folder', folder_name: 'OT_2026-0042',
    source_folders: [{ id: 'plans-folder', name: 'PLANOS', location_label: 'PLANOS' }],
    files: [
      {
        id: 'drive-plan-existente', name: 'plano-montaje.pdf', mime_type: 'application/pdf',
        size: 120400, capture_date: null, modified_time: '2026-09-04T10:00:00Z',
        previewable: true, folder_id: 'plans-folder', folder_name: 'PLANOS',
        location_label: 'PLANOS', published: false,
      },
      {
        id: 'drive-plan-revision', name: 'plano-revision-02.dwg', mime_type: 'application/acad',
        size: 540300, capture_date: null, modified_time: '2026-09-05T10:00:00Z',
        previewable: false, folder_id: 'plans-folder', folder_name: 'PLANOS',
        location_label: 'PLANOS', published: false,
      },
    ],
  }
  const documentCandidates = {
    ...planCandidates, category: 'otros', label: 'Documentos',
    files: [
      {
        ...planCandidates.files[0], id: 'drive-doc-existente', name: 'metrados.xlsx',
        mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        previewable: false,
      },
      {
        ...planCandidates.files[1], id: 'drive-doc-protocolo', name: 'protocolo-calidad.docx',
        mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        previewable: false,
      },
    ],
  }

  function driveFetch(user: CurrentUser) {
    const calls: Array<[string, RequestInit | undefined]> = []
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if (url.endsWith('/api/v1/orders/7/workspace')) return json({ data: workspaceFor(user) })
      if (url.endsWith(driveCandidatesPath(7, 'photos'))) return json(photoCandidates)
      if (url.endsWith(driveCandidatesPath(7, 'reports'))) return json(planCandidates)
      if (url.endsWith(driveCandidatesPath(7, 'documents'))) return json(documentCandidates)
      if (init?.method === 'PUT' && url.endsWith('/fotos')) return json({ success: true, photos: [] })
      if (init?.method === 'PUT' && url.endsWith('/documentos/reportes')) return json({ success: true, document: {} })
      if (init?.method === 'PUT' && url.endsWith('/documentos/otros')) return json({ success: true, document: {} })
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    return { calls, mock }
  }

  it('publishes an existing Drive photograph by reference and never uploads it again', async () => {
    const { calls, mock } = driveFetch(office)
    const actor = userEvent.setup()
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(calls.some(([url]) => url.includes('/candidatos'))).toBe(false)

    await actor.click(screen.getByRole('button', { name: 'Seleccionar fotografías de Drive' }))
    expect(await screen.findByRole('button', { name: /izaje\.jpg/ })).toBeTruthy()
    expect(calls.filter(([url]) => url.includes('/fotos/candidatos'))).toHaveLength(1)
    const picker = within(screen.getByRole('dialog'))
    expect(picker.getAllByRole('heading', { level: 3 }).map((node) => node.textContent))
      .toEqual(['08/09/2026', '07/09/2026'])

    await actor.click(screen.getByRole('button', { name: /izaje\.jpg/ }))
    await actor.click(screen.getByRole('button', { name: 'Publicar 2 fotografías' }))
    expect(await screen.findByText('Fotografías publicadas desde Google Drive.')).toBeTruthy()

    const publish = calls.find(([url, init]) => url.endsWith('/fotos') && init?.method === 'PUT')
    expect(JSON.parse(String(publish?.[1]?.body))).toEqual({
      photos: [{ id: 'drive-photo-91' }, { id: 'drive-photo-nuevo' }],
      expected_photo_ids: ['drive-photo-91'],
    })
    expect(calls.some(([url, init]) => url.endsWith('/subir') && init?.method === 'POST')).toBe(false)
  })

  it.each([
    ['Reportes', 'Seleccionar reporte de Drive', 'plano-montaje.pdf', 'plano-revision-02.dwg', ['drive-plan-existente', 'drive-plan-revision'], '/documentos/reportes', 'Publicar 2 reportes', 'Reportes publicados desde Google Drive.'],
    ['Documentos', 'Seleccionar documento de Drive', 'metrados.xlsx', 'protocolo-calidad.docx', ['drive-doc-existente', 'drive-doc-protocolo'], '/documentos/otros', 'Publicar 2 documentos', 'Documentos publicados desde Google Drive.'],
  ])('publishes an existing Drive file from %s without date grouping', async (
    tab, trigger, fileName, secondFileName, fileIds, path, confirm, message,
  ) => {
    const { calls, mock } = driveFetch(office)
    const actor = userEvent.setup()
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: tab }))
    await actor.click(screen.getByRole('button', { name: trigger }))
    expect(await screen.findByRole('button', { name: new RegExp(fileName) })).toBeTruthy()
    expect(within(screen.getByRole('dialog')).queryAllByRole('heading', { level: 3 })).toHaveLength(0)

    await actor.click(screen.getByRole('button', { name: new RegExp(fileName) }))
    await actor.click(screen.getByRole('button', { name: new RegExp(secondFileName) }))
    await actor.click(screen.getByRole('button', { name: confirm }))
    expect(await screen.findByText(message)).toBeTruthy()

    const publish = calls.find(([url, init]) => url.endsWith(path) && init?.method === 'PUT')
    expect(JSON.parse(String(publish?.[1]?.body))).toEqual({ file_ids: fileIds })
    expect(calls.some(([url, init]) => url.endsWith('/subir') && init?.method === 'POST')).toBe(false)
  })

  it('groups the published gallery by the day each photograph was taken', async () => {
    const workspace = workspaceFor(office)
    workspace.tracking.photos = [
      { ...workspace.tracking.photos[0], capture_date: '2026-09-07T09:00:00' },
      {
        id: 92, drive_file_id: 'drive-photo-92', name: 'izaje.jpg',
        image_url: '/seguimiento/fotos/92/imagen', capture_date: '2026-09-08T10:15:00',
        updated_at: '2026-09-05T14:30:00',
      },
      {
        id: 93, drive_file_id: 'drive-photo-93', name: 'sin-fecha.jpg',
        image_url: '/seguimiento/fotos/93/imagen', updated_at: null,
      },
    ]
    const actor = userEvent.setup()
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual([
      '08/09/2026', '07/09/2026', 'Sin fecha registrada',
    ])
  })

  it('paints cards from previews and opens the photograph inside the page', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const actor = userEvent.setup()
    renderWorkspace(office)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    const card = screen.getByAltText('avance-armado.jpg')
    expect(card.getAttribute('src')).toBe('/seguimiento/fotos/91/miniatura')
    expect(card.getAttribute('loading')).toBe('lazy')
    expect(document.querySelectorAll('.workspace-photo-card a[target="_blank"]')).toHaveLength(0)

    await actor.click(screen.getByRole('button', { name: 'Ver avance-armado.jpg' }))

    const viewer = await screen.findByRole('dialog', { name: 'avance-armado.jpg' })
    expect(viewer.querySelector('.photo-lightbox__full')?.getAttribute('src'))
      .toBe('/seguimiento/fotos/91/imagen')
    expect(open).not.toHaveBeenCalled()
    open.mockRestore()
  })

  it('withdraws a photograph without reloading the whole workspace', async () => {
    const calls: Array<[string, RequestInit | undefined]> = []
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if (url.endsWith('/api/v1/orders/7/workspace')) return json({ data: workspaceFor(office) })
      if (init?.method === 'PUT' && url.endsWith('/fotos')) return json({ success: true, photos: [] })
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    await actor.click(screen.getByRole('button', { name: 'Retirar del seguimiento' }))
    await actor.click(screen.getByRole('button', { name: 'Confirmar retiro' }))

    expect(await screen.findByText('Fotografía retirada del seguimiento.')).toBeTruthy()
    expect(screen.getByText('Sin fotografías publicadas')).toBeTruthy()
    expect(calls.filter(([url, init]) => (!init?.method || init.method === 'GET') && url.endsWith('/workspace'))).toHaveLength(1)
    expect(calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1)
  })

  it('keeps the photograph visible while withdrawal is pending and after a failure', async () => {
    let resolveWithdrawal: (value: Response) => void = () => {}
    const calls: Array<[string, RequestInit | undefined]> = []
    const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push([url, init])
      if (url.endsWith('/api/v1/orders/7/workspace')) return Promise.resolve(json({ data: workspaceFor(office) }))
      if (init?.method === 'PUT' && url.endsWith('/fotos')) {
        return new Promise<Response>((resolve) => { resolveWithdrawal = resolve })
      }
      return Promise.reject(new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`))
    })
    const actor = userEvent.setup()
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    await actor.click(screen.getByRole('button', { name: 'Retirar del seguimiento' }))
    await actor.click(screen.getByRole('button', { name: 'Confirmar retiro' }))

    const card = screen.getByText('avance-armado.jpg').closest('article, li') as HTMLElement
    expect(card.getAttribute('aria-busy')).toBe('true')
    expect(within(card).getByRole('status', { name: 'Retirando avance-armado.jpg' })).toBeTruthy()
    expect(calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1)

    resolveWithdrawal(json({ success: false, error: 'Drive no respondió.' }, 502))
    expect(await screen.findByText('Drive no respondió.')).toBeTruthy()
    expect(screen.getByText('avance-armado.jpg')).toBeTruthy()
    expect(calls.filter(([url]) => url.endsWith('/workspace'))).toHaveLength(1)
  })

  it('gives focus back to the tab control that opened the picker', async () => {
    const { mock } = driveFetch(office)
    const actor = userEvent.setup()
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    const trigger = screen.getByRole('button', { name: 'Seleccionar fotografías de Drive' })
    await actor.click(trigger)
    const dialog = await screen.findByRole('dialog')
    expect(document.activeElement).toBe(dialog)

    await actor.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })

  it('keeps a published photograph usable when its image cannot be loaded', async () => {
    const actor = userEvent.setup()
    renderWorkspace(office)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    const image = screen.getByAltText('avance-armado.jpg')
    fireEvent.error(image)

    await waitFor(() => expect(screen.queryByAltText('avance-armado.jpg')).toBeNull())
    expect(screen.getByTestId('workspace-photo-placeholder-91')).toBeTruthy()
    expect(screen.getByText('avance-armado.jpg')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retirar del seguimiento' })).toBeTruthy()
  })

  it('offers Drive selection on the three tabs only to who may change tracking', async () => {
    const tabs: Array<[string, string]> = [
      ['Fotografías', 'Seleccionar fotografías de Drive'],
      ['Reportes', 'Seleccionar reporte de Drive'],
      ['Documentos', 'Seleccionar documento de Drive'],
    ]
    const actor = userEvent.setup()
    renderWorkspace(admin)
    await screen.findByRole('heading', { name: /2026-0042/ })
    for (const [tab, label] of tabs) {
      await actor.click(screen.getByRole('tab', { name: tab }))
      expect(screen.queryByRole('button', { name: label })).toBeNull()
    }

    cleanup()
    renderWorkspace(office)
    await screen.findByRole('heading', { name: /2026-0042/ })
    for (const [tab, label] of tabs) {
      await actor.click(screen.getByRole('tab', { name: tab }))
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
  })
})

describe('waiting states and process cards', () => {
  it('shows one compact cascade to the left of Retirando, and keeps the card', async () => {
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/v1/orders/7/workspace')) return json({ data: workspaceFor(office) })
      if (init?.method === 'PUT' && url.endsWith('/fotos')) return new Promise<Response>(() => {})
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })

    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))
    await actor.click(screen.getByRole('button', { name: 'Retirar del seguimiento' }))
    await actor.click(screen.getByRole('button', { name: 'Confirmar retiro' }))

    const pending = await screen.findByRole('button', { name: /Retirando/ })
    const loaders = pending.querySelectorAll('.cascade-loader')
    expect(loaders).toHaveLength(1)
    expect(loaders[0].className).toContain('cascade-loader--compact')
    expect(loaders[0].querySelectorAll('i')).toHaveLength(3)
    expect(pending.firstElementChild).toBe(loaders[0])
    expect(pending.lastElementChild).toBe(loaders[0])
    expect(screen.getByAltText('avance-armado.jpg')).toBeTruthy()
  })

  it('gives the process cards room without letting a badge escape', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')

    expect(css).toContain('.workspace-process-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 222px), 1fr)); gap: 12px; }')
    expect(css).toContain('.workspace-process { display: flex; min-width: 0; min-height: 110px; flex-direction: column; padding: 13px;')
    expect(css).toContain('justify-content: space-between; gap: 10px; flex-wrap: wrap;')
    expect(css).toContain('.workspace-process > div > strong { min-width: 0; overflow-wrap: anywhere;')
    expect(css).toContain('.workspace-process > div > .status-badge { flex: 0 0 auto; }')
    expect(css).toContain('.workspace-process > b { display: block; margin: 9px 0 10px;')
  })
})

describe('compact OT summary', () => {
  it('shows supply, delivery and zero counts directly, keeping dates exclusively in their reader', async () => {
    const workspace = workspaceFor(office)
    workspace.order.origin = {
      ot_id: 7, fecha_creacion_ot: null, fecha_creacion_estimada: false,
      doc_tipo: null, doc_numero: null, doc_fecha_emision: null, documento_id: null,
      comp_termino_original: '2026-09-15', comp_termino_incierto: false,
      area_responsable: null, suministro: 'Suministro de Monopolo de 29.50m galvanizado',
      cantidad: 1, lugar_entrega: 'TOP SOLUTION', doc_fecha_inicio: '2026-09-02',
    }
    workspace.order.fechas = {
      fecha_creacion: null, fecha_creacion_estimada: false,
      fecha_inicio_fabricacion_real: null, fecha_fin_fabricacion_real: null,
      fecha_inicio_fabricacion_configurada: '2026-09-09', fecha_fin_fabricacion_configurada: null,
      fecha_termino_documental: '2026-09-15', fecha_termino_documental_incierta: false,
      fecha_despacho_planificada: null, fecha_despacho_real: null,
    }
    workspace.tracking.component_count = 38
    workspace.tracking.completed_count = 0
    workspace.tracking.personnel = []
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    const panel = await screen.findByRole('region', { name: 'Suministro y entrega' })
    let panelForValues = panel
    const value = (label: string) => within(panelForValues).getByText(label).closest('div')?.querySelector('dd')?.textContent
    expect(value('Suministro')).toBe('Suministro de Monopolo de 29.50m galvanizado')
    expect(value('Cantidad documental')).toBe('1')
    expect(value('Lugar de entrega')).toBe('TOP SOLUTION')
    const indicators = screen.getByLabelText('Indicadores de la OT')
    const indicator = (label: string) => within(indicators).getByText(label).nextElementSibling?.textContent
    expect(indicator('Elementos completos')).toBe('0 / 38')
    expect(indicator('Lotes')).toBe('1')
    expect(indicator('Personal asignado')).toBe('0')
    for (const label of ['Elementos completos', 'Lotes', 'Personal asignado']) expect(within(panel).queryByText(label)).toBeNull()
    expect(within(panel).queryByText('Fechas clave')).toBeNull()
    expect(within(panel).queryByText('Inicio documental')).toBeNull()
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Consultar expediente de la OT' })).getByRole('button', { name: /Fechas/ }))
    panelForValues = screen.getByRole('region', { name: 'Fechas de la OT' })
    expect(value('Inicio documental')).toBe('02/09/2026')
    expect(value('Término documental')).toBe('15/09/2026')
    expect(value('Inicio de fabricación')).toBe('09/09/2026')
    expect(value('Término de fabricación')).toBe('Por definir')
    expect(value('Despacho planificado')).toBe('Por definir')
    expect(screen.queryByRole('button', { name: 'Ver datos de la OT' })).toBeNull()
  })

  it('keeps the summary compact and opens the expanded OT statistics', async () => {
    const workspace = workspaceFor(office)
    workspace.tracking.packing_metrics = { quantity: 25.7, weight: 35 }
    renderWorkspace(office, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })

    const strip = screen.getByLabelText('Indicadores de la OT')
    expect(screen.queryByRole('region', { name: 'Datos ampliados de la OT' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver datos de la OT' })).toBeNull()
    const details = screen.getByRole('region', { name: 'Suministro y entrega' })
    for (const label of ['Elementos completos', 'Lotes', 'Personal asignado']) {
      expect(within(strip as HTMLElement).getByText(label)).toBeTruthy()
      expect(within(details).queryByText(label)).toBeNull()
    }
    expect([...strip.querySelectorAll('dt')].map(item => item.textContent)).toEqual(['Avance general', 'Lotes', 'Elementos completos', 'Personal asignado'])
    expect(document.querySelector('.ot-workspace__title')?.textContent).toContain('En Proceso')
    // El avance general es el peso listo del packing list (35 %), no el avance de producción (62,5 %).
    expect(strip.textContent).toContain('35.0% por peso')
    expect(strip.textContent).not.toContain('62.5%')
    expect(strip.querySelectorAll('.progress-track')).toHaveLength(1)
    expect(document.querySelector('.ot-workspace__header')?.contains(strip)).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Estadísticas' }))
    expect(within(screen.getByRole('dialog', { name: 'Estadísticas' })).getByRole('progressbar', { name: 'Piezas listas' }).getAttribute('aria-valuenow')).toBe('25.7')
    expect(within(screen.getByRole('dialog', { name: 'Estadísticas' })).queryByRole('progressbar', { name: 'Peso listo' })).toBeNull()
  })

  it('gives the process section the shared heading instead of browser defaults', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')
    const shared = readFileSync('src/styles/workspace.css', 'utf8').replace(/\r\n/g, '\n')

    expect(shared).toContain('.section-title__text > :is(h2, h3) {\n  margin: 0;')
    expect(shared).toContain('.section-title__text > p {\n  margin: 0;')
    expect(css).toContain('.order-workspace-page .surface > .workspace-process-grid { padding: 10px 14px 14px; }')
  })

  it('leaves the accepted tabs and action row alone', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')

    expect(css).toContain('.workspace-section-toolbar { display: flex;')
    expect(css).toContain('.workspace-source-actions { display: flex; min-width: 0; flex: 1 1 560px; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }')
  })
})

describe('OT header, KPI strip and photograph dates', () => {
  it('groups page-owned actions by the OT number and places the catalog link in the internal header', async () => {
    renderWorkspace(admin)
    await screen.findByRole('heading', { name: /2026-0042/ })
    const back = screen.getByRole('link', { name: /Volver al catálogo/ })
    const header = document.querySelector('.ot-workspace__header') as HTMLElement
    expect(header.contains(back)).toBe(true)
    expect(within(header).queryByRole('navigation', { name: 'Ruta' })).toBeNull()
    expect(within(header).getByRole('heading', { level: 1 }).textContent).toBe('OT 2026-0042')
    expect(within(header).getByText('Estructura nave principal')).toBeTruthy()
    expect(within(header).getByText('En Proceso')).toBeTruthy()
    const communication = within(header).getByRole('group', { name: 'Comunicación de la OT' })
    expect(within(communication).getByRole('button', { name: 'Avisos' })).toBeTruthy()
    expect(communication.nextElementSibling).toBe(within(header).getByRole('group', { name: 'Acciones de la OT' }))
    expect(within(header).getByRole('group', { name: 'Acciones de la OT' }).contains(within(header).getByRole('link', { name: 'Editar OT' }))).toBe(true)
    expect(within(header).getByRole('group', { name: 'Acciones de la OT' }).lastElementChild).toBe(back)
    expect(screen.queryByRole('button', { name: /Mensajería/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Editar OT/ })).toBeTruthy()
  })

  it('right-aligns the header aside and stacks it cleanly when narrow', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')

    expect(css).toContain('.order-workspace-page .object-header--workspace { display: grid; grid-template-columns: minmax(0, 1fr) auto;')
    expect(css).toContain('.order-workspace-page .object-header__aside { display: flex; grid-column: 2;')
    expect(css).toMatch(/\.order-workspace-page \.object-header__back \{ min-height: 36px;[^}]*border: 1px solid/)
    const narrow = css.slice(css.indexOf('  .order-workspace-page .object-header--workspace { grid-template-columns'))
    expect(narrow).toContain('grid-template-columns: minmax(0, 1fr);')
    expect(narrow.slice(0, 500)).toContain('.order-workspace-page .object-header__aside { grid-column: 1;')
    expect(css).toContain('@media (max-width: 460px)')
  })

  it('separates lot identity, state, progress and the operational summary', async () => {
    renderWorkspace(admin)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await userEvent.click(screen.getByRole('tab', { name: 'Avance de producción' }))
    const general = screen.getByRole('region', { name: 'Historial de avance por proceso' })
    const lots = screen.getByRole('region', { name: 'Packing Lists' })
    expect(lots.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(general).getByRole('progressbar', { name: 'Armado' }).getAttribute('aria-valuenow')).toBe('75')
    expect(general.closest('details')).toBeNull()

    const lot = document.querySelector('.ot-lot-sheet') as HTMLElement
    expect(within(lot).getByRole('heading', { name: 'PL Nave Principal' })).toBeTruthy()
    expect(within(lot.querySelector('header')!).getByText('En proceso', { selector: '.status-badge' })).toBeTruthy()
    expect(within(lot).getByRole('progressbar', { name: 'Avance PL Nave Principal' }).getAttribute('aria-valuenow')).toBe('62.5')
    expect(within(lot).getByText('Completados').nextElementSibling?.textContent).toBe('2')
    expect(within(lot).getByText('En proceso', { selector: 'dt' }).nextElementSibling?.textContent).toBe('1')
    expect(within(lot).getByText('Pendientes').nextElementSibling?.textContent).toBe('1')
  })

  it('states Avance general once, with its value and its bar', async () => {
    renderWorkspace(admin)
    await screen.findByRole('heading', { name: /2026-0042/ })

    const strip = screen.getByLabelText('Indicadores de la OT')
    const cell = strip.querySelector(':scope > div') as HTMLElement
    expect(within(cell).getAllByText('Avance general')).toHaveLength(1)
    expect(within(cell).getAllByText('62.5%')).toHaveLength(1)
    expect(cell.querySelectorAll('.progress-cell__label')).toHaveLength(0)

    expect(cell.querySelector('.progress-track')).toBeTruthy()
    const bar = cell.querySelector('.progress-cell')
    expect(bar?.getAttribute('role')).toBe('progressbar')
    expect(bar?.getAttribute('aria-label')).toBe('Avance general')
    expect(bar?.getAttribute('aria-valuenow')).toBe('62.5')
    expect(bar?.getAttribute('aria-valuetext')).toBe('62.5%')
    const details = screen.getByRole('region', { name: 'Suministro y entrega' })
    for (const label of ['Elementos completos', 'Lotes', 'Personal asignado']) {
      expect(within(strip).getAllByText(label)).toHaveLength(1)
      expect(within(details).queryByText(label)).toBeNull()
    }
    expect(screen.queryByRole('button', { name: 'Ver datos de la OT' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Datos ampliados de la OT' })).toBeNull()
  })

  it('files a Timestamp-app photograph under its capture day and a plain one under its upload day', async () => {
    const actor = userEvent.setup()
    const workspace = workspaceFor(admin)
    workspace.tracking.photos = [
      {
        id: 91, drive_file_id: 'drive-photo-91', name: '1786980558188.jpg',
        image_url: '/seguimiento/fotos/91/imagen', thumbnail_url: '/seguimiento/fotos/91/miniatura',
        uploaded_by: 'Sebastian DC',
        updated_at: '2026-09-08T20:26:00+00:00',
        effective_date: '2026-08-17T15:29:18.188000+00:00', date_source: 'capture',
      },
      {
        id: 92, drive_file_id: 'drive-photo-92', name: 'd3d7a188-663b-433e-8776-1a2b3c4d5e6f.jpg',
        image_url: '/seguimiento/fotos/92/imagen', thumbnail_url: '/seguimiento/fotos/92/miniatura',
        uploaded_by: 'Sebastian DC',
        updated_at: '2026-09-08T20:26:00+00:00',
        effective_date: '2026-09-08T20:26:00+00:00', date_source: 'upload',
      },
    ]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: workspace })))
    render(
      <MemoryRouter initialEntries={['/orders/7']}>
        <SessionProvider user={admin}>
          <Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage />} /></Routes>
        </SessionProvider>
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Fotografías' }))

    const days = [...document.querySelectorAll('.workspace-photo-day h3, .drive-picker__day h3')]
      .map((node) => node.textContent)
    expect(days).toEqual(['08/09/2026', '17/08/2026'])

    const taken = screen.getByText(/Tomada 17 ago\. 2026, 10:29/)
    expect(taken.textContent).toContain('Sebastian DC')
    expect(screen.getByText(/Subida 8 se\w*\.? 2026, 3:26/)).toBeTruthy()
    expect(screen.queryByText(/Tomada 8 se\w*\.? 2026/)).toBeNull()
    expect(screen.queryByText(/8:26/)).toBeNull()
  })

  it('reads instants against America/Lima instead of the viewer clock', () => {
    const source = readFileSync('src/shared/businessTime.ts', 'utf8')

    expect(source).toContain("export const BUSINESS_TIME_ZONE = 'America/Lima'")
    expect(source).toContain('timeZone: BUSINESS_TIME_ZONE')
    expect(source).not.toContain('3600000')
    expect(source).not.toContain('getTimezoneOffset')
    expect(source).not.toContain('setHours')

    const page = readFileSync('src/features/orders/OrderWorkspacePage.tsx', 'utf8')
    expect(page).toContain('formatBusinessDateTime')
    expect(page).not.toContain("new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' })")
  })

  it('keeps one cascade and no ellipsis on every pending label', () => {
    const page = readFileSync('src/features/orders/OrderWorkspacePage.tsx', 'utf8')
    const picker = readFileSync('src/features/orders/components/DrivePicker.tsx', 'utf8')

    expect(page).toContain('/> Subiendo</>')
    expect(page).toContain('/> Retirando</>')
    expect(picker).toContain('/> Publicando</>')
    for (const source of [page, picker]) {
      for (const word of ['Subiendo', 'Retirando', 'Publicando']) {
        expect(source).not.toContain(word + '…')
        expect(source).not.toContain(word + '...')
      }
    }
  })
})

describe('OT communication, audit and incidents', () => {
  it('uses the complete workspace width for summary, incidents and history', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')

    expect(css).toContain('.ot-detail__summary { display: grid; grid-template-columns: minmax(0, 1fr);')
    expect(css).toContain('.workspace-communication { display: grid; width: 100%; min-width: 0;')
    expect(css).not.toMatch(/\.workspace-communication\s*\{[^}]*max-width:/)
  })

  it('keeps messaging separate from audit and incidents and applies message RBAC', async () => {
    renderWorkspace(admin)
    await screen.findByRole('heading', { name: /2026-0042/ })

    expect(within(screen.getByRole('tablist', { name: 'Contenido de la OT' })).getByRole('tab', { name: 'Avance de producción' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Mensajería/ })).toBeNull()

    cleanup()
    renderWorkspace(commercial)
    await screen.findByRole('heading', { name: /2026-0042/ })
    const messaging = await openMessaging()
    expect(within(messaging).queryByRole('tab')).toBeNull()
    expect(within(messaging).queryByText(/Historial|Incidencias/)).toBeNull()
    expect(screen.getByText('Sin mensajes')).toBeTruthy()
    expect(screen.queryByLabelText('Nuevo mensaje')).toBeNull()
  })

  it('keeps the page scrollable while the chat window is open', async () => {
    const actor = userEvent.setup()
    renderWorkspace(office)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await openMessaging(actor)

    expect(document.body.style.overflow).toBe('')
    expect(screen.getByRole('dialog', { name: 'Mensajería' }).getAttribute('aria-modal')).toBeNull()
  })

  it('loads existing messages and sends once while preserving the OT context', async () => {
    const workspace = workspaceFor(office)
    workspace.tracking.manual_messages = [
      { id: 12, mensaje: 'Segundo mensaje', usuario_nombre: 'Rosa', fecha: '02/09/2026 09:00' },
      { id: 11, mensaje: 'Primer mensaje', usuario_nombre: 'Luis', fecha: '01/09/2026 08:00' },
    ]
    let resolveSend: (value: Response) => void = () => {}
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/v1/orders/7/workspace')) return Promise.resolve(json({ data: workspace }))
      if (url.endsWith('/api/mensajes/enviar') && init?.method === 'POST') {
        return new Promise<Response>((resolve) => { resolveSend = resolve })
      }
      return Promise.reject(new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`))
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await openMessaging(actor)

    const existing = [...document.querySelectorAll('.workspace-message p')].map((item) => item.textContent)
    expect(existing).toEqual(['Primer mensaje', 'Segundo mensaje'])
    const composer = screen.getByLabelText('Nuevo mensaje')
    await actor.type(composer, 'Avance coordinado con calidad')
    const submit = screen.getByRole('button', { name: 'Enviar mensaje' })
    fireEvent.click(submit)
    fireEvent.click(submit)
    expect(fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/api/mensajes/enviar') && init?.method === 'POST')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Enviando…' }).hasAttribute('disabled')).toBe(true)

    resolveSend(json({ success: true, mensaje: {
      id: 13, mensaje: 'Avance coordinado con calidad', usuario_nombre: 'Oficina', fecha: '02/09/2026 10:00',
    } }, 201))
    expect(await screen.findByText('Mensaje enviado.')).toBeTruthy()
    expect(screen.getByText('Avance coordinado con calidad')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /2026-0042/ })).toBeTruthy()
    expect((composer as HTMLTextAreaElement).value).toBe('')
  })

  it('destaca un mensaje como aviso con su etiqueta y una clave que evita duplicarlo', async () => {
    const sent: Record<string, unknown>[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspaceFor(office) })
      if (url.endsWith('/api/mensajes/enviar') && init?.method === 'POST') {
        sent.push(JSON.parse(String(init.body)))
        if (sent.length === 1) return json({ error: { code: 'NETWORK', message: 'Se cortó la conexión.' } }, 503)
        return json({ success: true, replayed: false, mensaje: {
          id: 30, mensaje: 'Faltan planchas', usuario_id: office.id, usuario_nombre: 'Oficina', fecha: '25/09/2026 10:00',
          importante: { etiqueta: 'FALTA_MATERIAL', marcado_en: '2026-09-25T15:00:00Z' }, mi_lectura: null,
          lecturas: { leidos: 0, destinatarios: 4 },
        } }, 201)
      }
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await openMessaging(actor)
    await actor.type(screen.getByLabelText('Nuevo mensaje'), 'Faltan planchas')
    await actor.click(screen.getByRole('checkbox', { name: 'Destacar como aviso' }))
    await actor.selectOptions(screen.getByRole('combobox', { name: 'Tipo de aviso' }), 'FALTA_MATERIAL')
    await actor.click(screen.getByRole('button', { name: 'Enviar aviso' }))
    expect(await screen.findByText('Se cortó la conexión.')).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Enviar aviso' }))
    expect(await screen.findByText('Aviso enviado.')).toBeTruthy()

    const [first, retry] = sent
    expect(first).toMatchObject({ ot_id: 7, mensaje: 'Faltan planchas', importante: true, etiqueta: 'FALTA_MATERIAL' })
    expect(typeof first.idempotency_key).toBe('string')
    expect(retry.idempotency_key).toBe(first.idempotency_key)
    const message = screen.getByText('Faltan planchas').closest('li') as HTMLElement
    expect(within(message).getByText('Falta material')).toBeTruthy()
    expect(within(message).getByRole('button', { name: /Leído por 0 de 4/ })).toBeTruthy()
  })

  it('registra la lectura de un aviso ajeno sólo cuando la conversación se muestra', async () => {
    const workspace = workspaceFor(office)
    workspace.tracking.manual_messages = [
      { id: 40, mensaje: 'Revisar soldadura', usuario_id: 99, usuario_nombre: 'Calidad', fecha: '25/09/2026 09:00',
        importante: { etiqueta: 'CALIDAD', marcado_en: '2026-09-25T14:00:00Z' }, mi_lectura: null, lecturas: null },
      { id: 41, mensaje: 'Mensaje corriente', usuario_id: 99, usuario_nombre: 'Calidad', fecha: '25/09/2026 09:05',
        importante: null, mi_lectura: null, lecturas: null },
    ]
    const reads: unknown[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspace })
      if (url.endsWith('/api/v1/orders/7/messages/read') && init?.method === 'POST') {
        reads.push(JSON.parse(String(init.body)))
        return json({ data: { recorded: [40], already_read: [], ignored: [] } })
      }
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(reads).toHaveLength(0)
    const dialog = await openMessaging(actor)
    expect(within(dialog).getByText('Calidad', { selector: '.workspace-message__tag' })).toBeTruthy()
    await waitFor(() => expect(reads).toEqual([{ message_ids: [40] }]))
    expect(within(dialog).queryByRole('button', { name: /Leído por/ })).toBeNull()
  })

  it('«Avisos de esta OT» activa fotografías sólo para esta OT y nombra lo obligatorio', async () => {
    const subscriptions = [
      { category: 'order.fin_doc', label: 'Cambios de Fin doc.', kind: 'event', scope: 'order', mandatory: true,
        default_enabled: true, global_enabled: true, global_override: null, orders: [] },
      { category: 'order.photos', label: 'Fotografías publicadas', kind: 'event', scope: 'order', mandatory: false,
        default_enabled: false, global_enabled: false, global_override: null, orders: [] },
      { category: 'attendance.device', label: 'Terminales', kind: 'alert', scope: 'global', mandatory: true,
        default_enabled: true, global_enabled: true, global_override: null, orders: [] },
    ]
    const puts: unknown[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspaceFor(office) })
      if (url.endsWith('/api/v1/notifications/subscriptions') && init?.method === 'PUT') {
        puts.push(JSON.parse(String(init.body)))
        return json({ data: { ...subscriptions[1], orders: [{ order: { id: 7, number: '2026-0042' }, enabled: true }] } })
      }
      if (url.endsWith('/api/v1/notifications/subscriptions')) return json({ data: subscriptions })
      if (url.endsWith('/api/v1/orders/7/due-reminder')) return json({ data: {
        order_id: 7, fin_doc: '2026-10-15', fin_doc_uncertain: false, enabled: true, days: null,
        effective_days: 3, default_days: 3, source: 'DEFAULT', updated_at: null, updated_by: null,
      }, capabilities: { edit: false } })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    const trigger = screen.getByRole('button', { name: 'Avisos' })
    await actor.click(trigger)
    const panel = await screen.findByRole('region', { name: 'Avisos de la OT 2026-0042' })
    const photos = await within(panel).findByRole('checkbox', { name: 'Fotografías publicadas en esta OT' })
    expect(within(panel).getByText(/Siempre te llegan: cambios de Fin doc\./)).toBeTruthy()
    expect(within(panel).queryByText('Terminales')).toBeNull()
    expect(within(panel).getByText(/3 días antes del Fin doc\. 15\/10\/2026/)).toBeTruthy()
    expect(within(panel).queryByRole('link', { name: 'Cambiar anticipación' })).toBeNull()

    await actor.click(photos)
    await waitFor(() => expect(puts).toEqual([{ category: 'order.photos', order_id: 7, enabled: true }]))
    expect(await within(panel).findByText('Ajustado solo para esta OT.')).toBeTruthy()
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Avisos de la OT 2026-0042' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('shows a real send error and keeps the draft for retry', async () => {
    const actor = userEvent.setup()
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspaceFor(office) })
      if (url.endsWith('/api/mensajes/enviar') && init?.method === 'POST') {
        return json({ error: { code: 'MESSAGE_FAILED', message: 'No se pudo registrar el mensaje.' } }, 500)
      }
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    renderWorkspace(office, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await openMessaging(actor)
    const composer = screen.getByLabelText('Nuevo mensaje') as HTMLTextAreaElement
    await actor.type(composer, 'Este texto no debe perderse')
    await actor.click(screen.getByRole('button', { name: 'Enviar mensaje' }))
    expect(await screen.findByText('No se pudo registrar el mensaje.')).toBeTruthy()
    expect(composer.value).toBe('Este texto no debe perderse')
  })

  it('renders audit newest first and remains read-only, including its empty state', async () => {
    const workspace = workspaceFor(admin)
    workspace.tracking.audit_events = [
      { id: 20, mensaje: 'Evento anterior', usuario_nombre: 'Sistema', fecha: '01/09/2026' },
      { id: 22, mensaje: 'Evento reciente', usuario_nombre: 'Rosa', fecha: '02/09/2026' },
    ]
    const actor = userEvent.setup()
    renderWorkspace(admin, vi.fn().mockResolvedValue(json({ data: workspace })))
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('button', { name: 'Historial de cambios' }))
    expect([...document.querySelectorAll('.workspace-timeline__item strong')].map((item) => item.textContent))
      .toEqual(['Evento reciente', 'Evento anterior'])
    expect(screen.queryByRole('button', { name: /Editar|Eliminar|Resolver/ })).toBeNull()

    cleanup()
    const empty = workspaceFor(admin)
    empty.tracking.audit_events = []
    renderWorkspace(admin, vi.fn().mockResolvedValue(json({ data: empty })))
    await screen.findByRole('heading', { name: /2026-0042/ })
    await userEvent.click(screen.getByRole('button', { name: 'Historial de cambios' }))
    expect(screen.getByText('Sin historial')).toBeTruthy()
  })

  it('lazy-loads only this OT incidents and exposes real metadata read-only', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspaceFor(admin) })
      if (url.endsWith('/api/v1/orders/7/incidents')) return json({ data: [{
        id: 9, order_id: 7, lot_id: 41, lot_name: 'PL Nave Principal', component_id: 81,
        component_code: 'M-5', process_name: 'Soldado', type: 'Calidad', severity: 'ALTA',
        state: 'ABIERTA', description: 'Cordón requiere revisión.', reporter: 'Rosa Quispe',
        reported_at: '2026-09-07T15:00:00+00:00', resolution: null,
      }] })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(admin, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/incidents'))).toBe(false)
    await actor.click(screen.getByRole('tab', { name: 'Incidencias' }))
    const panel = screen.getByRole('tabpanel', { name: 'Incidencias' })
    expect(await screen.findByText('Cordón requiere revisión.')).toBeTruthy()
    expect(within(panel).getByText('PL Nave Principal')).toBeTruthy()
    expect(within(panel).getByText('M-5')).toBeTruthy()
    expect(within(panel).getByText('Soldado')).toBeTruthy()
    expect(screen.getByText('Rosa Quispe')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Crear|Editar|Resolver/ })).toBeNull()
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/v1/orders/7/incidents'))).toHaveLength(1)

    await actor.click(screen.getByRole('tab', { name: 'Avance de producción' }))
    await actor.click(screen.getByRole('tab', { name: 'Incidencias' }))
    expect(screen.getByText('Cordón requiere revisión.')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/v1/orders/7/incidents'))).toHaveLength(1)
  })

  it('consulta cada caso en el lector común, con su estado, contexto y resolución', async () => {
    const base = {
      order_id: 7, lot_id: 41, lot_name: 'PL Nave Principal', component_id: 81,
      component_code: 'M-5', process_name: 'Soldado', severity: 'ALTA',
      reporter: 'Rosa Quispe', reported_at: '2026-09-07T15:00:00+00:00',
    }
    renderWorkspace(admin, vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/workspace')) return json({ data: workspaceFor(admin) })
      if (String(input).endsWith('/incidents')) return json({ data: [
        { ...base, id: 9, type: 'Calidad', state: 'ABIERTA', description: 'Cordón requiere revisión.', resolution: null },
        { ...base, id: 10, type: 'Material', state: 'RESUELTA', description: 'Faltaba una pieza.', resolution: 'Pieza recibida y verificada.' },
      ] })
      throw new Error(`Solicitud inesperada: ${input}`)
    }))
    await screen.findByRole('heading', { name: /2026-0042/ })
    await userEvent.click(screen.getByRole('tab', { name: 'Incidencias' }))
    const navigation = await screen.findByRole('navigation', { name: 'Seleccionar incidencia' })
    expect(navigation.closest('.workspace-tracking-surface')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Calidad', level: 2 })).toBeTruthy()
    await userEvent.click(within(navigation).getByRole('button', { name: /^Material/ }))
    const selected = screen.getByRole('article', { name: 'Material' })
    expect(within(selected).getByText('Faltaba una pieza.')).toBeTruthy()
    expect(within(selected).getByText('RESUELTA')).toBeTruthy()
    expect(within(selected).getByText('Pieza recibida y verificada.')).toBeTruthy()
    expect(within(selected).getByText('M-5')).toBeTruthy()
    expect(screen.queryByText('Cordón requiere revisión.')).toBeNull()
    expect(screen.queryByRole('button', { name: /Crear|Editar|Resolver/ })).toBeNull()
  })

  it('isolates incident loading failures and supports an empty retry result', async () => {
    let incidentReads = 0
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/workspace')) return json({ data: workspaceFor(admin) })
      if (url.endsWith('/incidents')) {
        incidentReads += 1
        return incidentReads === 1
          ? json({ error: { code: 'ORDER_INCIDENTS_UNAVAILABLE', message: 'No se pudieron cargar las incidencias de la OT.' } }, 500)
          : json({ data: [] })
      }
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    const actor = userEvent.setup()
    renderWorkspace(admin, fetchMock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    await actor.click(screen.getByRole('tab', { name: 'Incidencias' }))
    expect(await screen.findByText('No se pudieron cargar las incidencias de la OT.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /2026-0042/ })).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: /Reintentar/ }))
    expect(await screen.findByText('Sin incidencias')).toBeTruthy()
  })
})

describe('pestaña de horas hombre', () => {
  const conTareo: CurrentUser = {
    id: 6, display_name: 'Planeamiento', roles: ['planeamiento'],
    permissions: ['ot.view', 'production.labor.view', 'production.labor_cost.view'],
  }

  it('aparece para quien puede consultar el tareo', async () => {
    renderWorkspace(conTareo)
    expect(await screen.findByRole('tab', { name: 'Horas hombre' })).toBeTruthy()
  })

  it('Costos y presupuestos consulta horas por OT sin tareo global', async () => {
    renderWorkspace({
      id: 7, display_name: 'Costos y presupuestos', roles: ['costos_presupuestos'],
      permissions: ['ot.view', 'production.labor_cost.view'],
    })
    expect(await screen.findByRole('tab', { name: 'Horas hombre' })).toBeTruthy()
  })

  it('no existe para Comercial', async () => {
    renderWorkspace(commercial)
    await screen.findByRole('tab', { name: 'Resumen' })
    expect(screen.queryByRole('tab', { name: 'Horas hombre' })).toBeNull()
  })
})

describe('foto editorial guardada por OT', () => {
  const savedCover = { kind: 'photo' as const, image_url: '/api/v1/orders/7/header-photo/image?v=3', name: 'Cañete.png', x: 50, y: 50, zoom: 100, version: 3, updated_at: '2026-10-03T10:00:00', updated_by: 'Admin' }
  function fixture() {
    return { ...workspaceFor(admin), header_cover: savedCover, capabilities: { ...workspaceFor(admin).capabilities, edit_header_photo: true } }
  }

  it('starts without a default photograph and publishes one explicit Drive reference with its framing', async () => {
    const workspace: OrderWorkspace = { ...fixture(), header_cover: null }
    const candidate = { id: 'drive-own-photo', name: 'Cañete · montaje.jpg', mime_type: 'image/jpeg', thumbnail_url: '/api/v1/orders/7/header-photo/drive/drive-own-photo/thumbnail' }
    const listing = { ot_folder_found: true, folder_name: '2026-0042', files: [candidate, { ...candidate, id: 'another-photo', name: 'Soldadura.jpg' }] }
    const mock = vi.fn((input: string, init?: RequestInit) => {
      if (input.endsWith('/drive-candidates')) return Promise.resolve(json(listing))
      if (init?.method === 'POST') return Promise.resolve(json({ data: { ...savedCover, name: candidate.name, drive_file_id: candidate.id, x: 75, version: 1 } }))
      return Promise.resolve(json({ data: workspace }))
    })
    renderWorkspace(admin, mock)
    await userEvent.click(await screen.findByRole('button', { name: 'Elegir foto de referencia' }))
    expect(document.querySelector('.editorial-cover')).toBeNull()
    expect(mock.mock.calls.some(([input]) => input.endsWith('/drive-candidates'))).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Buscar foto en Drive' }))
    await screen.findByRole('button', { name: `Elegir ${candidate.name}` })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar foto por nombre' }), 'Canete')
    expect(screen.queryByRole('button', { name: 'Elegir Soldadura.jpg' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: `Elegir ${candidate.name}` }))
    fireEvent.change(screen.getByRole('slider', { name: 'Posición horizontal' }), { target: { value: '75' } })
    await userEvent.click(screen.getByRole('button', { name: 'Publicar referencia' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const call = mock.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(call[0]).toBe('/api/v1/orders/7/header-photo')
    expect(JSON.parse(String(call[1]?.body))).toEqual({ kind: 'photo', name: candidate.name, drive_file_id: candidate.id, x: 75, y: 50, zoom: 100, expected_version: 0 })
    expect(await screen.findByText('Foto de referencia publicada para esta OT.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cambiar foto' })))
    const photoPreview = screen.getByRole('button', { name: 'Ver foto de referencia' })
    expect(photoPreview.querySelector('img')?.style.objectPosition).toBe('75% 50%')
    await userEvent.click(photoPreview)
    expect(screen.getByRole<HTMLImageElement>('img', { name: /Cañete/ }).style.objectPosition).toBe('')
    expect(mock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  })

  it('retries an unavailable Drive listing and cancels the selection without publishing', async () => {
    const workspace: OrderWorkspace = { ...fixture(), header_cover: null }
    let attempts = 0
    const mock = vi.fn((input: string, _init?: RequestInit) => {
      if (input.endsWith('/drive-candidates')) return Promise.resolve(++attempts === 1
        ? json({ error: { code: 'DRIVE_UNAVAILABLE', message: 'Drive no está disponible. Vuelve a intentar.' } }, 503)
        : json({ ot_folder_found: true, folder_name: '2026-0042', files: [{ id: 'drive-own-photo', name: 'Referencia.png', mime_type: 'image/png' }] }))
      return Promise.resolve(json({ data: workspace }))
    })
    renderWorkspace(admin, mock)
    const trigger = await screen.findByRole('button', { name: 'Elegir foto de referencia' })
    await userEvent.click(trigger)
    await userEvent.click(screen.getByRole('button', { name: 'Buscar foto en Drive' }))
    await screen.findByText('Drive no está disponible. Vuelve a intentar.')
    await userEvent.click(screen.getByRole('button', { name: /Reintentar/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Elegir Referencia.png' }))
    expect(screen.getByText('Referencia.png')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.editorial-cover')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(attempts).toBe(2)
    expect(mock.mock.calls.some(call => (call[1] as RequestInit | undefined)?.method === 'POST')).toBe(false)
  })

  it('saves framing through the API with its version, waits, then announces success', async () => {
    const workspace = fixture()
    let complete!: (response: Response) => void
    const mock = vi.fn((input: string, init?: RequestInit) => {
      if (init?.method === 'POST') return new Promise<Response>(resolve => { complete = resolve })
      return Promise.resolve(json({ data: workspace }))
    })
    renderWorkspace(admin, mock)
    await screen.findByRole('button', { name: 'Cambiar foto' })
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar foto' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Posición horizontal' }), { target: { value: '70' } })
    await userEvent.click(screen.getByRole('button', { name: 'Publicar referencia' }))
    expect(screen.getByRole('button', { name: 'Guardando…' }).hasAttribute('disabled')).toBe(true)
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeTruthy()
    const call = mock.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(call[0]).toBe('/api/v1/orders/7/header-photo')
    expect(JSON.parse(String(call[1]?.body))).toEqual({ kind: 'photo', name: 'Cañete.png', x: 70, y: 50, zoom: 100, expected_version: 3 })
    workspace.header_cover = { ...savedCover, x: 70, version: 4, image_url: '/api/v1/orders/7/header-photo/image?v=4' }
    complete(json({ data: workspace.header_cover }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText('Foto de referencia publicada para esta OT.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cambiar foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto de referencia' }))
    expect(screen.getByRole('img', { name: /Cañete/ }).getAttribute('src')).toContain('v=4')
  })

  it('preserves the draft and existing photo on failure, and retries successfully', async () => {
    const workspace = fixture()
    let attempts = 0
    const mock = vi.fn((input: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        attempts += 1
        return Promise.resolve(attempts === 1
          ? json({ error: { code: 'COVER_SAVE_FAILED', message: 'No se pudo guardar la foto. Vuelve a intentar.' } }, 500)
          : json({ data: { ...savedCover, x: 80, version: 4 } }))
      }
      return Promise.resolve(json({ data: workspace }))
    })
    renderWorkspace(admin, mock)
    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar foto' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Posición horizontal' }), { target: { value: '80' } })
    await userEvent.click(screen.getByRole('button', { name: 'Publicar referencia' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Vuelve a intentar')
    expect((screen.getByRole('slider', { name: 'Posición horizontal' }) as HTMLInputElement).value).toBe('80')
    expect(screen.getByRole('button', { name: 'Ver foto de referencia' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Publicar referencia' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(attempts).toBe(2)
  })

  it('cancels without making a mutation and hides editing when the server denies it', async () => {
    const workspace = fixture()
    const mock = vi.fn().mockResolvedValue(json({ data: workspace }))
    renderWorkspace(admin, mock)
    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(mock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
    cleanup()
    workspace.capabilities.edit_header_photo = false
    renderWorkspace(office, mock)
    await screen.findByRole('heading', { name: /2026-0042/ })
    expect(screen.queryByRole('button', { name: 'Cambiar foto' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto de referencia' }))
    expect(screen.getByRole('img', { name: /Cañete/ })).toBeTruthy()
  })
})
