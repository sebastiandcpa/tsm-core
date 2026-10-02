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
