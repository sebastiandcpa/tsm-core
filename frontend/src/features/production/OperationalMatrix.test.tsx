// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OperationalMatrix, type ProductionExecutionTarget } from './components/OperationalMatrix'
import { ProductionPanel } from './components/ProductionPanel'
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
      code: process.code,
      name: process.name,
      order: index,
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
      packing_lists: 1,
      fabrication_items: 1,
      supply_items: 0,
    },
    packing_lists: [{ id: 41, name: 'PL Principal', site: 'Taller', order: 0, version: 3, component_count: 1 }],
    selected_packing_list: selectedPackingList,
    routes: [{ id: 4, code: 'R1', name: 'Ruta estándar', processes: processColumns }],
    process_columns: processColumns,
    components: [component(9, 'M-6')],
    legacy_routes: { workspace: '/produccion/77', tracking: '/seguimiento/ot/2026-0077' },
    capabilities: { view: true, edit, view_tracking: true, view_reports: true },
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
  vi.unstubAllGlobals()
})

describe('OperationalMatrix row actions', () => {
  it('shows one three-dot action per editable element without issuing per-row requests', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const manyComponents = Array.from({ length: 24 }, (_, index) => component(index + 1, `M-${index + 1}`))
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit processColumns={processColumns}
      components={manyComponents} emptyMessage="Sin elementos" onExecute={() => undefined} />)

    expect(screen.getAllByRole('button', { name: /Acciones del elemento/ })).toHaveLength(24)
    expect(fetchMock).not.toHaveBeenCalled()
    await actor.click(screen.getByRole('button', { name: 'Acciones del elemento M-1' }))
    expect(await screen.findByRole('menu', { name: 'Acciones de M-1' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not expose mutation actions when the workspace is read-only', () => {
    const onExecute = vi.fn()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit={false} processColumns={processColumns}
      components={[component(9, 'M-6')]} emptyMessage="Sin elementos" onExecute={onExecute} />)

    expect(screen.queryByRole('button', { name: 'Acciones del elemento M-6' })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ver ejecución de M-6: Habilitado' })).toBeTruthy()
  })

  it('passes the exact OT, Packing List, component and process target to the existing execution flow', async () => {
    const onExecute = vi.fn<(target: ProductionExecutionTarget) => void>()
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit processColumns={processColumns}
      components={[component(9, 'M-6')]} emptyMessage="Sin elementos" onExecute={onExecute} />)

    const trigger = screen.getByRole('button', { name: 'Acciones del elemento M-6' })
    await actor.click(trigger)
    const menu = await screen.findByRole('menu', { name: 'Acciones de M-6' })
    expect(menu).toBeTruthy()
    await actor.click(screen.getByRole('menuitem', { name: 'Registrar / editar Soldadura' }))

    expect(onExecute).toHaveBeenCalledWith({
      orderId: 77,
      packingListId: 41,
      componentId: 9,
      componentCode: 'M-6',
      progressId: 903,
      processCode: 'sol',
      processName: 'Soldadura',
    })
    expect(screen.queryByRole('menu', { name: 'Acciones de M-6' })).toBeNull()
  })

  it('supports keyboard navigation, dismissal and focus restoration', async () => {
    const actor = userEvent.setup()
    render(<OperationalMatrix orderId={77} packingListId={41} canEdit processColumns={processColumns}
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

  it('keeps Actions beside Total with eight process groups and a non-overlapping sticky offset', () => {
    const { container } = render(<div style={{ width: 320 }}><OperationalMatrix
      orderId={77} packingListId={41} canEdit processColumns={processColumns}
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

describe('ProductionPanel execution integration', () => {
  it('opens the existing ExecutionPanel after choosing a row process and adds no request per rendered row', async () => {
    const execution = {
      progress_id: 901,
      component_code: 'M-6',
      process_name: 'Habilitado',
      state: 'PENDIENTE',
      required_quantity: 3,
      completed_quantity: 0,
      packing_list_version: 3,
      assignments: [],
      sessions: [],
      events: [],
      next_event_cursor: null,
      incidents: [],
      capabilities: { edit: true, assign: false, incident: true },
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/v1/production/orders/77') return json({ data: workspace(true) })
      if (url === '/api/v1/production/progress/901/execution') return json({ data: execution })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<ProductionPanel orderId={77} />)

    const trigger = await screen.findByRole('button', { name: 'Acciones del elemento M-6' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await actor.click(trigger)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await actor.click(screen.getByRole('menuitem', { name: 'Registrar / editar Habilitado' }))

    expect(await screen.findByRole('heading', { name: 'M-6 · Habilitado' })).toBeTruthy()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      '/api/v1/production/orders/77',
      '/api/v1/production/progress/901/execution',
    ])
  })
})
