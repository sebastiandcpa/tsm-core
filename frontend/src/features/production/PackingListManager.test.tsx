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
import { SessionProvider } from '../../shared/session'
import { PackingListManager } from './components/PackingListManager'
import { PackingListRail } from './components/PackingListRail'
import type { ProductionOrderWorkspace } from './types'

const parsePackingListExcelMock = vi.hoisted(() => vi.fn())
vi.mock('./packingListExcel', () => ({ parsePackingListExcel: parsePackingListExcelMock }))

const packingLists: ProductionOrderWorkspace['packing_lists'] = [{
  id: 41, name: 'PL Principal', site: 'Taller', order: 0, version: 3, component_count: 2,
}]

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
      packingLists={packingLists} activeId={41} onClose={() => setOpen(false)} onChanged={() => undefined} />}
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
      await actor.selectOptions(screen.getByLabelText('Packing list'), '')
      expect(screen.getByLabelText('Nombre del packing list')).toBeTruthy()
      expect(screen.getByText('Seleccionar archivo Excel')).toBeTruthy()
      expect(container.querySelector('input[type="file"][accept=".xlsx"]')).not.toBeNull()
    })
  }
})

describe('Packing List API integration', () => {
  it('imports an explicitly repeated structure and preserves the source quantities', async () => {
    const row = { marca: 'EI', cantidad: 2, peso_total_kg: 24, area_total_m2: 3, categoria: 'FABRICACION', subcategoria: 'EEMM_CERCO' }
    parsePackingListExcelMock.mockResolvedValue({ fileName: '2026-0007.xlsx', sheetName: 'PL', sourceBase64: 'ZXhjZWw=',
      components: [row], detectedOrderCodes: ['2026-0007'], mismatchedOrderCodes: [], warnings: [] })
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({ pl: { id: 42 } }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    const { container } = render(<PackingListManager orderId={7} orderNumber="2026-0007" packingLists={packingLists} activeId={41}
      startNew onClose={() => undefined} onChanged={() => undefined} />)
    await actor.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['xlsx'], '2026-0007.xlsx'))
    await actor.click(await screen.findByRole('radio', { name: 'Por estructura' }))
    // Multiplicador libre: los atajos ×2, ×4… o cualquier número en «Otro».
    await actor.click(screen.getByRole('radio', { name: '×4' }))
    expect(screen.getByText(/Cada cantidad del Excel se multiplica por 4/)).toBeTruthy()
    const save = screen.getByRole('button', { name: 'Importar' })
    await actor.clear(screen.getByLabelText('Estructuras del lote'))
    expect(save.hasAttribute('disabled')).toBe(true)
    await actor.type(screen.getByLabelText('Estructuras del lote'), '10')
    await actor.click(save)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      source_file: { rows: [row] },
      componentes: [{ ...row, cantidad: 20, peso_total_kg: 240, area_total_m2: 30 }],
      import_meta: { alcance_fabricacion: { base: 'estructura', estructuras: 10 } },
    })
  })

  it('creates the packing list from the workbook in one request and keeps its totals', async () => {
    parsePackingListExcelMock.mockResolvedValue({
      fileName: '2026-0007.xlsx', sheetName: 'PL', sourceBase64: 'ZXhjZWw=',
      components: [{ marca: 'MA', cantidad: 2, peso_total_kg: 32.61, peso_unitario_kg: 16.3, categoria: 'FABRICACION' }],
      detectedOrderCodes: ['2026-0007'], mismatchedOrderCodes: [], warnings: [],
    })
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ pl: { id: 42 }, version: 2 }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    const onClose = vi.fn()
    const actor = userEvent.setup()
    const { container } = render(<PackingListManager orderId={7} orderNumber="2026-0007" packingLists={packingLists}
      activeId={41} startNew onClose={onClose} onChanged={onChanged} />)

    await actor.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['xlsx'], '2026-0007.xlsx'))
    const save = await screen.findByRole('button', { name: 'Importar' })
    expect((screen.getByLabelText('Nombre del packing list') as HTMLInputElement).value).toBe('Lote 1')
    expect(screen.queryByLabelText(/Estructuras a fabricar/)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    await actor.type(screen.getByLabelText('Site'), 'Taller')
    await actor.click(save)

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(42))
    expect(onClose).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/produccion/packing_lists/importar')
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(request).toMatchObject({
      ot_id: 7, nombre: 'Lote 1', source_file: { base64: 'ZXhjZWw=' },
      componentes: [{ cantidad: 2, peso_total_kg: 32.61 }],
      import_meta: { avance_sin_ruta: true, site: 'Taller' },
    })
    expect(request.import_meta).not.toHaveProperty('alcance_fabricacion')
  })


  it('imports the reviewed lot quantities and recalculated totals with the original row retained', async () => {
    parsePackingListExcelMock.mockResolvedValue({ fileName: '2026-0007.xlsx', sheetName: 'PL',
      components: [{ marca: 'MA', descripcion: 'Mástil', cantidad: 2, peso_unitario_kg: 12.1, peso_total_kg: 24.2, categoria: 'FABRICACION' }],
      fabricationCount: 1, supplyCount: 0, totalWeightKg: 24.2, detectedOrderCodes: ['2026-0007'], mismatchedOrderCodes: [], canConfirmStaleHeader: false, warnings: [] })
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => json(init?.method === 'POST' ? { success: true } : { data: { version: 0 } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    const { container } = render(<PackingListManager orderId={7} orderNumber="2026-0007" packingLists={packingLists} activeId={41}
      onClose={() => undefined} onChanged={() => undefined} />)
    await actor.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['xlsx'], '2026-0007.xlsx'))
    await screen.findByLabelText('Cantidad fila 1')
    await actor.clear(screen.getByLabelText('Cantidad fila 1'))
    await actor.type(screen.getByLabelText('Cantidad fila 1'), '1')
    expect((screen.getByLabelText('Peso total fila 1') as HTMLInputElement).value).toBe('12.1')
    expect(screen.getByRole('button', { name: 'Importar' }).hasAttribute('disabled')).toBe(true)
    await actor.click(screen.getByRole('checkbox', { name: /Confirmo las 1 filas/ }))
    await actor.click(screen.getByRole('button', { name: 'Importar' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
    const sent = JSON.parse(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string)
    expect(sent.componentes[0]).toMatchObject({ cantidad: 1, peso_total_kg: 12.1 })
    expect(sent.import_meta.ajustes[0]).toMatchObject({ antes: { cantidad: 2, peso_total_kg: 24.2 }, despues: { cantidad: 1, peso_total_kg: 12.1 } })
  })
  it('keeps the validated workbook ready to import from the packing list', async () => {
    parsePackingListExcelMock.mockResolvedValue({
      fileName: 'packing_0007.xlsx', sheetName: 'PL', components: [{ marca: 'MA', cantidad: 2, categoria: 'FABRICACION' }],
      fabricationCount: 1, supplyCount: 0, totalWeightKg: 120,
      detectedOrderCodes: ['2026-0007'], mismatchedOrderCodes: [],
      canConfirmStaleHeader: false, warnings: [],
    })
    const actor = userEvent.setup()
    const { container, rerender } = render(<PackingListManager orderId={7} orderNumber="2026-0007"
      packingLists={packingLists} activeId={41} onClose={() => undefined} onChanged={() => undefined} />)

    const file = new File(['xlsx'], 'packing_0007.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    await actor.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file)

    expect(await screen.findByText('packing_0007.xlsx')).toBeTruthy()
    expect(parsePackingListExcelMock).toHaveBeenCalledWith(expect.any(File), '2026-0007', '')
    expect((screen.getByRole('button', { name: 'Importar' }) as HTMLButtonElement).disabled).toBe(false)

    rerender(<PackingListManager orderId={7} orderNumber="2026-0007"
      packingLists={[{ ...packingLists[0] }]} activeId={41} onClose={() => undefined} onChanged={() => undefined} />)

    expect(screen.getByText('packing_0007.xlsx')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importar' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByRole('button', { name: 'Configurar ruta' })).toBeNull()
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
      activeId={41}
      onClose={() => undefined} onChanged={() => undefined} />)

    await actor.clear(screen.getByLabelText('Nombre del packing list'))
    await actor.type(screen.getByLabelText('Nombre del packing list'), 'Estructura principal')
    await actor.clear(screen.getByLabelText('Site'))
    await actor.type(screen.getByLabelText('Site'), 'Frente norte')
    await actor.click(screen.getByRole('button', { name: 'Guardar datos' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/produccion/packing_lists/41', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ nombre: 'Estructura principal', site: 'Frente norte' }),
    })))
  })
})

function renderManager(onChanged = vi.fn(), count = 0) {
  // Borrar y archivar lotes es del administrador (production.lot.correct).
  return render(<SessionProvider user={{ ...admin, permissions: [...admin.permissions, 'production.lot.correct'] }}>
    <PackingListManager orderId={7} orderNumber="2026-0136" packingLists={[{ ...packingLists[0], name: 'TV-H42', component_count: count }]} activeId={41} onClose={() => undefined} onChanged={onChanged} />
  </SessionProvider>)
}

describe('Borrado de packing list', () => {
  it('asks which packing list to delete and reloads after the confirmed empty deletion', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => json(init?.method === 'DELETE' ? { success: true, deleted: true } : { data: { version: 0 } }))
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
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: { version: 0 } })))
    renderManager(vi.fn(), 2)
    expect((screen.getByRole('button', { name: 'Borrar' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Este packing list tiene piezas. Archivar lo quita de la producción y conserva su historial/)).toBeTruthy()
  })

})
