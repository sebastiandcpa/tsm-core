// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasCapability } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import {
  archivePackingList, createPackingList, importPackingList, updatePackingListIdentity,
} from './api'
import { PackingListManager } from './components/PackingListManager'
import { PackingListRail } from './components/PackingListRail'
import type { ProductionOrderWorkspace, ProductionRouteConfiguration } from './types'
import type { OrderScope, ScopeItem } from '../orders/scope/types'

const parsePackingListExcelMock = vi.hoisted(() => vi.fn())
vi.mock('./packingListExcel', () => ({ parsePackingListExcel: parsePackingListExcelMock }))

const packingLists: ProductionOrderWorkspace['packing_lists'] = [{
  id: 41, name: 'PL Principal', site: 'Taller', order: 0, version: 3, component_count: 2,
}]

const activeRoute: ProductionRouteConfiguration = {
  mode: 'MANUAL', schema_ready: true, state: 'ACTIVE', route_id: 7,
  code: 'OTM-7', name: 'Fabricación pintada', total_weight: 100,
  steps: [{ process_id: 1, code: 'hab', name: 'Habilitado', order: 0, weight: 100 }],
  active_version: { id: 3, number: 1, state: 'PUBLICADA', total_weight: 100, steps: [{ process_id: 1, code: 'hab', name: 'Habilitado', order: 0, weight: 100 }] },
  draft_version: null, active_route_code: 'OTM-7', executable: true,
  locked: false, lock_reason: null, catalog: [{ id: 1, code: 'hab', name: 'Habilitado' }],
}

const missingRoute: ProductionRouteConfiguration = {
  ...activeRoute, mode: 'UNCONFIGURED', state: 'UNCONFIGURED', route_id: null,
  code: null, name: 'Sin ruta configurada', total_weight: 0, steps: [],
  active_version: null, active_route_code: null, executable: false,
}

const admin: CurrentUser = { id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions: ['ot.view', 'users.manage'] }
const office: CurrentUser = { id: 2, display_name: 'Oficina', roles: ['produccion_oficina'], permissions: ['ot.view', 'production.view', 'production.edit'] }
const combined: CurrentUser = {
  id: 3, display_name: 'Combinado', roles: ['administrador_sistema', 'produccion_oficina'],
  permissions: [...new Set([...admin.permissions, ...office.permissions])],
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function Harness({ user }: { user: CurrentUser }) {
  const [open, setOpen] = useState(false)
  const canManage = hasCapability(user, 'production.edit')
  return <>
    <PackingListRail items={packingLists} activeId={41} onSelect={() => undefined}
      canManage={canManage} onManage={() => setOpen(true)} />
    {open && canManage && <PackingListManager orderId={7} orderNumber="2026-0007"
      packingLists={packingLists} activeId={41} route={activeRoute} canConfigureRoute
      onConfigureRoute={() => undefined} onClose={() => setOpen(false)} onChanged={() => undefined} />}
  </>
}

afterEach(() => {
  cleanup()
  parsePackingListExcelMock.mockReset()
  vi.unstubAllGlobals()
})

describe('Packing List capability and controls', () => {
  it('hides operational controls from administrator-only users', () => {
    render(<Harness user={admin} />)
    expect(screen.queryByRole('button', { name: 'Administrar Packing Lists' })).toBeNull()
  })

  for (const [label, user] of [['Production Office', office], ['combined roles', combined]] as const) {
    it(`opens create and import controls for ${label}`, async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ success: true, rutas: [{ id: 1, codigo: 'R1', nombre: 'Estándar' }] })))
      const actor = userEvent.setup()
      const { container } = render(<Harness user={user} />)
      await actor.click(screen.getByRole('button', { name: 'Administrar Packing Lists' }))
      await actor.click(await screen.findByRole('button', { name: '+ Nuevo' }))
      expect(screen.getByLabelText('Nombre del nuevo Packing List')).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Crear' })).toBeTruthy()
      expect(screen.getByText('Seleccionar archivo Excel')).toBeTruthy()
      expect(container.querySelector('input[type="file"][accept=".xlsx"]')).not.toBeNull()
    })
  }
})

describe('Packing List API integration', () => {
  it('imports the reviewed lot quantities and recalculated totals with the original row retained', async () => {
    parsePackingListExcelMock.mockResolvedValue({ fileName: '2026-0007.xlsx', sheetName: 'PL',
      components: [{ marca: 'MA', descripcion: 'Mástil', cantidad: 2, peso_unitario_kg: 12.1, peso_total_kg: 24.2, categoria: 'FABRICACION' }],
      fabricationCount: 1, supplyCount: 0, totalWeightKg: 24.2, detectedOrderCodes: ['2026-0007'], mismatchedOrderCodes: [], canConfirmStaleHeader: false, warnings: [] })
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => json(init?.method === 'POST' ? { success: true } : { data: { alcances: [], estructuras: [], packing_lists: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    const { container } = render(<PackingListManager orderId={7} orderNumber="2026-0007" packingLists={packingLists} activeId={41}
      route={activeRoute} canConfigureRoute onConfigureRoute={() => undefined} onClose={() => undefined} onChanged={() => undefined} />)
    await actor.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['xlsx'], '2026-0007.xlsx'))
    await screen.findByLabelText('Cantidad lote fila 1')
    await actor.clear(screen.getByLabelText('Cantidad lote fila 1'))
    await actor.type(screen.getByLabelText('Cantidad lote fila 1'), '1')
    expect((screen.getByLabelText('Peso total fila 1') as HTMLInputElement).value).toBe('12.1')
    expect(screen.getByRole('button', { name: 'Importar' }).hasAttribute('disabled')).toBe(true)
    await actor.click(screen.getByRole('checkbox', { name: /Confirmo las 1 filas/ }))
    await actor.click(screen.getByRole('button', { name: 'Importar' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
    const sent = JSON.parse(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string)
    expect(sent.componentes[0]).toMatchObject({ cantidad: 1, peso_total_kg: 12.1 })
    expect(sent.import_meta.ajustes[0]).toMatchObject({ antes: { cantidad: 2, peso_total_kg: 24.2 }, despues: { cantidad: 1, peso_total_kg: 12.1 } })
  })
  it('creates through the manager and requests a persisted workspace reload', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/rutas')) return json({ success: true, rutas: [] })
      if (init?.method === 'POST' && String(input).endsWith('/packing_lists')) return json({ success: true, pl: { id: 42 } }, 201)
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${String(input)}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    const actor = userEvent.setup()
    render(<PackingListManager orderId={7} orderNumber="2026-0007" packingLists={packingLists}
      activeId={41} route={activeRoute} canConfigureRoute onConfigureRoute={() => undefined}
      onClose={() => undefined} onChanged={onChanged} />)

    await actor.click(screen.getByRole('button', { name: '+ Nuevo' }))
    await actor.type(screen.getByLabelText('Nombre del nuevo Packing List'), 'PL Nueva')
    await actor.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(42))
    expect(fetchMock).toHaveBeenCalledWith('/api/produccion/packing_lists', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ ot_id: 7, nombre: 'PL Nueva' }),
    }))
  })

  it('validates Excel without a route and preserves it while route state reloads', async () => {
    parsePackingListExcelMock.mockResolvedValue({
      fileName: 'packing_0007.xlsx', sheetName: 'PL', components: [{ marca: 'MA', cantidad: 2, categoria: 'FABRICACION' }],
      fabricationCount: 1, supplyCount: 0, totalWeightKg: 120,
      detectedOrderCodes: ['2026-0007'], mismatchedOrderCodes: [],
      canConfirmStaleHeader: false, warnings: [],
    })
    const actor = userEvent.setup()
    const onConfigureRoute = vi.fn()
    const { container, rerender } = render(<PackingListManager orderId={7} orderNumber="2026-0007"
      packingLists={packingLists} activeId={41} route={missingRoute} canConfigureRoute
      onConfigureRoute={onConfigureRoute} onClose={() => undefined} onChanged={() => undefined} />)

    const input = container.querySelector<HTMLInputElement>('input[type="file"]')
    expect(input).not.toBeNull()
    await actor.upload(input!, new File(['xlsx'], 'packing_0007.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))

    expect(await screen.findByText('packing_0007.xlsx')).toBeTruthy()
    expect(screen.getByText('Archivo seleccionado y validado localmente')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importar' }) as HTMLButtonElement).disabled).toBe(true)
    await actor.click(screen.getByRole('button', { name: 'Configurar ruta' }))
    expect(onConfigureRoute).toHaveBeenCalledOnce()

    rerender(<PackingListManager orderId={7} orderNumber="2026-0007"
      packingLists={[{ ...packingLists[0] }]} activeId={41} route={activeRoute} canConfigureRoute
      onConfigureRoute={onConfigureRoute} onClose={() => undefined} onChanged={() => undefined} />)

    expect(screen.getByText('packing_0007.xlsx')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importar' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('uses the existing create, identity, archive and versioned import endpoints', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST' && String(input).endsWith('/packing_lists')) return json({ success: true, pl: { id: 42 } }, 201)
      if (init?.method === 'POST' && String(input).endsWith('/importar')) return json({ success: true, message: 'OK', version: 4 })
      return json({ success: true })
    })
    vi.stubGlobal('fetch', fetchMock)

    await createPackingList(7, 'PL Nueva')
    await updatePackingListIdentity(42, 'PL Renombrada', 'Frente norte')
    await archivePackingList(42)
    await importPackingList({
      pl_id: 42,
      expected_version: 3,
      componentes: [{ marca: 'A-1', cantidad: 1 }],
      import_meta: {
        schema_version: 2, archivo: '2026-0007.xlsx', hoja: 'PL', site: 'Taller',
        ruta_codigo: 'R1', ot_detectadas: ['2026-0007'], ot_diferencia_confirmada: false,
        advertencias: [],
      },
    })

    expect(fetchMock.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([
      ['/api/produccion/packing_lists', 'POST'],
      ['/api/produccion/packing_lists/42', 'PUT'],
      ['/api/produccion/packing_lists/42', 'DELETE'],
      ['/api/produccion/importar', 'POST'],
    ])
    const importRequest = JSON.parse(String(fetchMock.mock.calls[3][1]?.body))
    expect(importRequest).toMatchObject({ pl_id: 42, expected_version: 3 })
  })

  it('saves a clean structure name and its site together', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<PackingListManager orderId={7} orderNumber="2026-0007" packingLists={packingLists}
      activeId={41} route={activeRoute} canConfigureRoute onConfigureRoute={() => undefined}
      onClose={() => undefined} onChanged={() => undefined} />)

    await actor.clear(screen.getByLabelText('Nombre del lote / Packing List'))
    await actor.type(screen.getByLabelText('Nombre del lote / Packing List'), 'Estructura principal')
    await actor.clear(screen.getByLabelText('Site'))
    await actor.type(screen.getByLabelText('Site'), 'Frente norte')
    await actor.click(screen.getByRole('button', { name: 'Guardar datos' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/produccion/packing_lists/41', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ nombre: 'Estructura principal', site: 'Frente norte' }),
    })))
  })
})

function destinationScope(): OrderScope {
  const item = (id: number, state: 'BORRADOR' | 'CONFIRMADO'): ScopeItem => ({
    id, ot_id: 7, sub_ot_id: id, granularidad: 'ESTRUCTURAS', descripcion: null, unidad: 'TORRE',
    cantidad_confirmada: state === 'CONFIRMADO' ? 1 : null, estado: state, version: 1,
    creado_por: null, fecha_creacion: null, confirmado_por: null, fecha_confirmacion: null,
    motivo_retiro: null, fecha_retiro: null, sub_ot: { id, numero: `2026-0136-${id}`, estado: 'VIGENTE' },
    documental: { cantidad: 1, texto: id === 1 ? 'Torre 18 m' : 'Torre 42 m' },
    estructuras: { activas: id === 1 ? 1 : 0, retiradas: 0, sin_site: 0 }, alertas: [], aclaraciones: [],
  })
  return {
    tipos: [], packing_lists: [{ id: 41, nombre: 'TV-H42', estructura_ids: [] }],
    orden: { id: 7, numero: '2026-0136', cliente: 'FAIPTEL', estado_operacional: 'EN_EJECUCION', archivada: false },
    documental: null, sub_ots: [{ id: 1, numero: '2026-0136-1', descripcion: 'Torre 18 m', cantidad: 1, orden: 1, estado: 'VIGENTE' }, { id: 2, numero: '2026-0136-2', descripcion: 'Torre 42 m', cantidad: 1, orden: 2, estado: 'VIGENTE' }],
    alcances: [item(1, 'BORRADOR'), item(2, 'CONFIRMADO')],
    estructuras: [{ id: 21, alcance_id: 1, codigo: 'T02', codigo_cliente: null, tipo_diseno: 'TV 42 m', tipo_id: null, version: 1, estado: 'ACTIVA', motivo_retiro: null, fecha_retiro: null, site: { id: 5, nombre: 'GRANJA PULPINES', cliente: 'FAIPTEL', codigo: null, referencia: null, activo: true } }],
    sites_heredados: [], alertas: [], permisos: { editar: true, ampliar: true, aclarar: true, confirmar: true },
  }
}

function renderManager(onChanged = vi.fn(), count = 0) {
  return render(<PackingListManager orderId={7} orderNumber="2026-0136" packingLists={[{ ...packingLists[0], name: 'TV-H42', component_count: count }]} activeId={41} route={activeRoute} canConfigureRoute onConfigureRoute={() => undefined} onClose={() => undefined} onChanged={onChanged} />)
}

describe('Sites, Sub-OT y borrado de PL', () => {
  it('shows the misplaced draft structure instead of hiding it and offers correction', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: destinationScope() })))
    renderManager()
    const option = await screen.findByRole('option', { name: /GRANJA PULPINES · 2026-0136-1 · T02 · Cantidad pendiente/ })
    expect((option as HTMLOptionElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Corregir vínculo de T02' })).toBeTruthy()
  })

  it('saves the explicit site/sub-OT destination on the existing packing list', async () => {
    const scope = destinationScope()
    scope.estructuras[0].alcance_id = 2
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => json(init?.method === 'PUT' ? { success: true } : { data: scope }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderManager()
    await screen.findByRole('option', { name: 'GRANJA PULPINES · 2026-0136-2 · T02' })
    await actor.selectOptions(screen.getByLabelText('Destino del Packing List'), '21')
    expect((screen.getByLabelText('Site') as HTMLInputElement).value).toBe('GRANJA PULPINES')
    expect((screen.getByLabelText('Site') as HTMLInputElement).disabled).toBe(true)
    await actor.click(screen.getByRole('button', { name: 'Guardar datos' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/produccion/packing_lists/41', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ nombre: 'TV-H42', site: 'GRANJA PULPINES', estructura_ids: [21], expected_version: 3 }) }))
  })

  it('asks which packing list to delete and reloads after the confirmed empty deletion', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => json(init?.method === 'DELETE' ? { success: true, deleted: true } : { data: destinationScope() }))
    vi.stubGlobal('fetch', fetchMock)
    const changed = vi.fn()
    const actor = userEvent.setup()
    renderManager(changed)
    await actor.click(screen.getByRole('button', { name: 'Borrar' }))
    expect(screen.getByRole('region', { name: 'Confirmar borrado del Packing List' }).textContent).toContain('TV-H42')
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    await actor.click(screen.getByRole('button', { name: 'Borrar Packing List' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/produccion/packing_lists/41?permanent=1&expected_version=3', expect.objectContaining({ method: 'DELETE' }))
    await waitFor(() => expect(changed).toHaveBeenCalledWith(undefined))
  })

  it('does not offer permanent deletion of a packing list with pieces', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: destinationScope() })))
    renderManager(vi.fn(), 2)
    expect((screen.getByRole('button', { name: 'Borrar' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Este PL tiene piezas: Archivar conserva su historial/)).toBeTruthy()
  })

  it('requires explicit Sub-OT selection and returns to the manager on Escape', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => json(String(input).includes('/sites') ? { data: [destinationScope().estructuras[0].site] } : { data: destinationScope() })))
    const actor = userEvent.setup()
    renderManager()
    await actor.click(await screen.findByRole('button', { name: 'Vincular site a Sub-OT' }))
    expect((screen.getByLabelText('Sub-OT') as HTMLSelectElement).value).toBe('')
    expect(screen.queryByRole('dialog', { name: 'Administrar Packing Lists' })).toBeNull()
    await actor.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Administrar Packing Lists' })).toBeTruthy()
  })

  it('corrects T02 to the 42 m Sub-OT without retiring it or creating another structure', async () => {
    const scope = destinationScope()
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => json(String(input).includes('/sites') ? { data: [scope.estructuras[0].site] } : { data: scope }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderManager()
    await actor.click(await screen.findByRole('button', { name: 'Corregir vínculo de T02' }))
    await actor.selectOptions(screen.getByLabelText('Sub-OT'), '2')
    await actor.type(screen.getByLabelText('Motivo de la corrección'), 'La torre de 42 m se creó en la Sub-OT de 18 m.')
    await actor.click(screen.getByRole('button', { name: 'Guardar vínculo' }))
    const sent = JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body))
    expect(sent).toMatchObject({ sub_ot_id: 2, alcance_id: 2, expected_alcance_version: 1, estructura_id: 21, expected_version: 1, site_id: 5 })
    expect(sent.confirmacion).toBeUndefined()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  })
})
