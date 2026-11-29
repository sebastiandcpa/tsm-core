// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OperationalMatrix, type ProductionExecutionTarget } from './components/OperationalMatrix'
import { ProductionPanel } from './components/ProductionPanel'
import { plantDate, summarizeDraft, type PackingProgress, type ProductionDay, type ProgressRow } from './packingProgress'
import type { ProductionOrderComponent, ProductionOrderWorkspace } from './types'

const processColumns = [
  ['hab', 'Habilitado'],
  ['arm', 'Armado'],
  ['sol', 'Soldadura'],
  ['lim', 'Limpieza'],
  ['lib', 'Liberación'],
  ['gal', 'Galvanizado'],
  ['are', 'Arenado'],
  ['pin', 'Pintura'],
].map(([code, name]) => ({ code, name }))

const routeSteps = processColumns.map((process, index) => ({
  process_id: index + 1,
  code: process.code,
  name: process.name,
  order: index,
  weight: [15, 15, 15, 10, 10, 15, 10, 10][index],
}))

function component(id: number, code: string): ProductionOrderComponent {
  return {
    id,
    code,
    description: 'Montante',
    quantity: 3,
    unit: 'UND',
    profile: null,
    material: null,
    length_mm: 5995,
    unit_weight_kg: 114.5,
    total_weight_kg: 343.5,
    route: { id: 4, code: 'R1', name: 'Ruta estándar' },
    dates: { start: null, end: null },
    progress: 0,
    processes: processColumns.map((process, index) => ({
      progress_id: id * 100 + index + 1,
      process_id: index + 1,
      code: process.code,
      name: process.name,
      order: index,
      weight: routeSteps[index].weight,
      state: 'PENDIENTE',
      completed_quantity: null,
      progress: 0,
      dates: { start: null, end: null },
    })),
  }
}

const selectedPackingList: NonNullable<ProductionOrderWorkspace['selected_packing_list']> = {
  id: 41,
  name: 'PL Principal',
  site: 'Taller',
  progress: 0,
  total_weight_kg: 343.5,
  advanced_weight_kg: 0,
}

function workspace(edit: boolean): ProductionOrderWorkspace {
  return {
    order: {
      id: 77,
      number: '2026-0077',
      client: 'Cliente industrial',
      description: 'Estructura',
      status: 'En Proceso',
      dates: { start: '2026-09-01', end: null },
      site: 'Taller',
    },
    summary: {
      progress: 0,
      total_weight_kg: 343.5,
      advanced_weight_kg: 0,
      unweighted_components: 0,
      integrity_issues: 0,
      packing_lists: 1,
      fabrication_items: 1,
      supply_items: 0,
    },
    packing_lists: [{ id: 41, name: 'PL Principal', site: 'Taller', order: 0, version: 3, component_count: 1 }],
    selected_packing_list: selectedPackingList,
    routes: [{ id: 4, code: 'R1', name: 'Ruta estándar', processes: routeSteps }],
    route_configuration: {
      mode: 'MANUAL',
      schema_ready: true,
      state: 'ACTIVE',
      route_id: 4,
      code: 'R1',
      name: 'Ruta estándar',
      steps: routeSteps,
      total_weight: 100,
      active_version: { id: 8, number: 1, state: 'PUBLICADA', total_weight: 100, steps: routeSteps },
      draft_version: null,
      active_route_code: 'R1',
      executable: true,
      locked: false,
      lock_reason: null,
      catalog: routeSteps.map((step) => ({ id: step.process_id, code: step.code, name: step.name })),
    },
    process_columns: processColumns,
    components: [component(9, 'M-6')],
    progress_issues: [],
    legacy_routes: { workspace: '/produccion/77', tracking: '/seguimiento/ot/2026-0077' },
    capabilities: { view: true, edit, execute: edit, configure_route: edit, view_tracking: true, view_reports: true },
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

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function viewportRect(left: number, top: number, width = 30, height = 30): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect
}

describe('OperationalMatrix row actions', () => {
  it('shows one three-dot action per editable element without issuing per-row requests', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const manyComponents = Array.from({ length: 24 }, (_, index) => component(index + 1, `M-${index + 1}`))
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={manyComponents} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    expect(screen.getAllByRole('button', { name: /Acciones del elemento/ })).toHaveLength(24)
    expect(fetchMock).not.toHaveBeenCalled()
    await actor.click(screen.getByRole('button', { name: 'Acciones del elemento M-1' }))
    expect(await screen.findByRole('menu', { name: 'Acciones de M-1' })).toBeTruthy()
    expect(screen.getAllByRole('menuitem')).toHaveLength(processColumns.length)
    expect(screen.getByRole('menuitem', { name: /Liberación.*0 \/ 3.*Pendiente/ })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not expose mutation actions when the workspace is read-only', () => {
    const onExecute = vi.fn()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit={false} canExecute={false} processColumns={processColumns}
      components={[component(9, 'M-6')]} emptyMessage="Sin elementos" onExecute={onExecute} />)

    expect(screen.queryByRole('button', { name: 'Acciones del elemento M-6' })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver ejecución de M-6: Habilitado' })).toBeNull()
  })

  it('passes the exact OT, Packing List, component and process target to the existing execution flow', async () => {
    const onExecute = vi.fn<(target: ProductionExecutionTarget, trigger: HTMLButtonElement) => void>()
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(9, 'M-6')]} emptyMessage="Sin elementos" onExecute={onExecute} />)

    const trigger = screen.getByRole('button', { name: 'Acciones del elemento M-6' })
    await actor.click(trigger)
    const menu = await screen.findByRole('menu', { name: 'Acciones de M-6' })
    expect(menu).toBeTruthy()
    await actor.click(screen.getByRole('menuitem', { name: /Soldadura.*0 \/ 3.*Pendiente/ }))

    expect(onExecute).toHaveBeenCalledWith({
      orderId: 77,
      packingListId: 41,
      componentId: 9,
      componentCode: 'M-6',
      progressId: 903,
      processCode: 'sol',
      processName: 'Soldadura',
    }, trigger)
    expect(screen.queryByRole('menu', { name: 'Acciones de M-6' })).toBeNull()
  })

  it('supports keyboard navigation, dismissal and focus restoration', async () => {
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(9, 'M-6')]} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    const trigger = screen.getByRole('button', { name: 'Acciones del elemento M-6' }) as HTMLButtonElement
    await actor.click(trigger)
    await screen.findByRole('menu', { name: 'Acciones de M-6' })
    const items = screen.getAllByRole('menuitem')
    expect(document.activeElement).toBe(items[0])
    await actor.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(items[1])
    await actor.keyboard('{End}')
    expect(document.activeElement).toBe(items.at(-1))
    await actor.keyboard('{Escape}')

    expect(screen.queryByRole('menu', { name: 'Acciones de M-6' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('keeps only one menu, replaces it from the exact next row and closes on outside click', async () => {
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(11, 'M-11'), component(12, 'M-12')]} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    const first = screen.getByRole('button', { name: 'Acciones del elemento M-11' })
    const second = screen.getByRole('button', { name: 'Acciones del elemento M-12' })
    vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(viewportRect(700, 90))
    vi.spyOn(second, 'getBoundingClientRect').mockReturnValue(viewportRect(640, 180))

    await actor.click(first)
    expect(await screen.findByRole('menu', { name: 'Acciones de M-11' })).toBeTruthy()
    await actor.click(second)

    expect(screen.queryByRole('menu', { name: 'Acciones de M-11' })).toBeNull()
    expect(await screen.findByRole('menu', { name: 'Acciones de M-12' })).toBeTruthy()
    expect(screen.getAllByRole('menu')).toHaveLength(1)

    fireEvent.click(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('stays open and follows its trigger through captured vertical or horizontal scroll', async () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(700)
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(11, 'M-11')]} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    const trigger = screen.getByRole('button', { name: 'Acciones del elemento M-11' })
    let rect = viewportRect(870, 100)
    vi.spyOn(trigger, 'getBoundingClientRect').mockImplementation(() => rect)
    await actor.click(trigger)
    const menu = await screen.findByRole('menu', { name: 'Acciones de M-11' })
    await waitFor(() => expect(menu.style.top).toBe('138px'))
    expect(menu.style.left).toBe('676px')

    fireEvent.wheel(window, { deltaY: 80 })
    fireEvent.touchStart(document.body, { touches: [{ clientX: 500, clientY: 300 }] })
    fireEvent.touchMove(document.body, { touches: [{ clientX: 500, clientY: 240 }] })
    expect(screen.getByRole('menu', { name: 'Acciones de M-11' })).toBe(menu)

    rect = viewportRect(700, 240)
    fireEvent.scroll(window)

    await waitFor(() => expect(menu.style.top).toBe('278px'))
    expect(menu.style.left).toBe('506px')
    expect(screen.getByRole('menu', { name: 'Acciones de M-11' })).toBe(menu)
  })

  it('opens above near the lower edge and clamps the right-aligned menu inside a narrow viewport', async () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(300)
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(11, 'M-11')]} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    const trigger = screen.getByRole('button', { name: 'Acciones del elemento M-11' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(viewportRect(370, 270))
    await actor.click(trigger)
    const menu = await screen.findByRole('menu', { name: 'Acciones de M-11' })

    await waitFor(() => expect(menu.dataset.placement).toBe('top'))
    expect(menu.style.left).toBe('158px')
    expect(menu.style.top).toBe('8px')
    expect(menu.style.maxHeight).toBe('254px')
  })

  it('closes when filtering actually removes the origin row', async () => {
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(11, 'M-11'), component(12, 'M-12')]} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    await actor.click(screen.getByRole('button', { name: 'Acciones del elemento M-11' }))
    expect(await screen.findByRole('menu', { name: 'Acciones de M-11' })).toBeTruthy()
    await actor.type(screen.getByRole('textbox', { name: 'Buscar elemento por marca o descripción' }), 'M-12')

    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Acciones de M-11' })).toBeNull())
    expect(screen.queryByRole('button', { name: 'Acciones del elemento M-11' })).toBeNull()
  })

  it('keeps Actions beside Total with eight process groups and a non-overlapping sticky offset', () => {
    const { container } = render(<div style={{ width: 320 }}><OperationalMatrix
      orderId={77} packingListId={41} canEdit canExecute processColumns={processColumns}
      components={[component(9, 'M-6')]} emptyMessage="Sin elementos" onExecute={() => undefined}
    /></div>)

    expect(screen.getAllByRole('columnheader', { name: /Habilitado|Armado|Soldadura|Limpieza|Liberación|Galvanizado|Arenado|Pintura/ })).toHaveLength(8)
    const groupCells = Array.from(container.querySelectorAll('.production-matrix thead tr:first-child > th'))
    expect(groupCells.at(-2)?.classList.contains('matrix-col-actions')).toBe(true)
    expect(groupCells.at(-1)?.classList.contains('matrix-col-total')).toBe(true)
    const bodyCells = Array.from(container.querySelectorAll('.production-matrix tbody tr:first-child > *'))
    expect(bodyCells.at(-2)?.classList.contains('matrix-col-actions')).toBe(true)
    expect(bodyCells.at(-1)?.classList.contains('matrix-col-total')).toBe(true)

    const css = readFileSync('src/features/production/production-order.css', 'utf8')
    expect(css).toContain('.matrix-col-actions { position: sticky; right: 84px; z-index: 24;')
    expect(css).toContain('.matrix-col-total { position: sticky; right: 0; z-index: 22;')
    expect(css).toContain('.matrix-row-action-menu { position: fixed; z-index: 1250;')
  })
})

describe('ProductionPanel · packing list', () => {
  function stubWorkspace(canEdit: boolean) {
    const payload = workspace(canEdit)
    payload.capabilities.structure_batches = true
    payload.packing_lists.push({ id: 42, name: 'PL Secundario', site: null, order: 1, version: 1, component_count: 1 })
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/v1/production/orders/77') return json({ data: payload })
      if (url === '/api/v1/production/orders/77?packing_list_id=42') {
        return json({ data: { ...payload, selected_packing_list: { ...selectedPackingList, id: 42, name: 'PL Secundario' } } })
      }
      if (url.startsWith('/api/v1/production/orders/77/jornada?date=')) {
        const date = new URLSearchParams(url.split('?')[1]).get('date') ?? ''
        const data: ProductionDay = {
          date, today: plantDate(), version: 0, drafts: {}, closed_at: null, updated_at: null, open_dates: [],
        }
        return json({ data })
      }
      if (url.endsWith('/avance')) {
        const secondary = url.includes('/42/')
        const rows: ProgressRow[] = [{
          id: '101', code: secondary ? 'S-2' : 'M-6', description: 'Montante', location: 'Taller',
          profile: 'Tubo 4', material: '', quantity: 10, weight: '500', unit_weight: '50',
          included: true, perneria: false,
          counts: { pending: 10, enabled: 0, process: 0, ready: 0, galvanized: 0, complete: 0 },
        }]
        const data: PackingProgress = {
          rows, order: '2026-0077', packing_name: secondary ? 'PL Secundario' : 'PL Principal',
          client: 'Cliente industrial', site: 'Taller', version: 1, initialized: true, exists_at_date: true,
          as_of: null, packing_version: 1, current_packing_version: 1, reconciliation: [], history: [],
          summary: summarizeDraft(rows),
        }
        return json({ data })
      }
      throw new Error('Solicitud inesperada: ' + url)
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('opens the state sheet directly even when the order has a published route', async () => {
    const fetchMock = stubWorkspace(true)
    const actor = userEvent.setup()
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)

    await actor.click(await screen.findByRole('button', { name: 'Editar M-6' }))
    const target = within(screen.getByRole('combobox', { name: 'Hacia' }))
    expect(target.getAllByRole('option').map(option => option.textContent)).toEqual(['Habilitado', 'En proceso'])
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Cantidad' }), { target: { value: '8' } })
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(within(screen.getByRole('row', { name: /M-6/ })).getByText('2')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Distribución por cantidad' })).getByText('8')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Guardar borrador' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByRole('button', { name: 'Procesos' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Registrar avance por lote' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Acciones del elemento M-6' })).toBeNull()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      '/api/v1/production/orders/77',
      `/api/v1/production/orders/77/jornada?date=${plantDate()}`,
      '/api/v1/production/orders/77/packing-lists/41/avance',
    ])
  })

  it('loads the selected packing list and respects read-only permission', async () => {
    stubWorkspace(false)
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)
    expect(await screen.findByRole('rowheader', { name: 'M-6' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar M-6' })).toBeNull()
    expect(screen.queryByText('Gestionar producción')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cerrar jornada' })).toBeNull()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Lote' }), '42')
    expect(await screen.findByRole('rowheader', { name: 'S-2' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar S-2' })).toBeNull()
    expect(screen.queryByRole('rowheader', { name: 'M-6' })).toBeNull()
  })
})
