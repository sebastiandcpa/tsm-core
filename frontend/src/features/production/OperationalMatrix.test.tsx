// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

describe('ProductionPanel execution integration', () => {
  it('keeps the global process summary separate from the selected lot progress', async () => {
    const payload = workspace(true)
    payload.process_summaries = [{ code: 'hab', name: 'Habilitado', progress: 50 }]
    payload.components = [component(9, 'LOTE-PENDIENTE')]
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: payload })))
    render(<ProductionPanel orderId={77} />)
    const rail = await screen.findByRole('article', { name: 'Avance global por proceso' })
    expect(within(rail).getByText('50%')).toBeTruthy()
  })
  it('weights the process strip by kg and exposes integrity issues from every Packing List', async () => {
    const payload = workspace(true)
    const heavy = component(9, 'PESADO')
    heavy.total_weight_kg = 90
    heavy.processes = heavy.processes.map((cell) => ({
      ...cell,
      progress: cell.code === 'hab' ? 100 : 0,
    }))
    const light = component(10, 'LIVIANO')
    light.total_weight_kg = 10
    payload.components = [heavy, light]
    payload.summary.integrity_issues = 1
    payload.progress_issues = [{
      component_id: 55,
      component_code: 'SIN-PESO-OTRA-PL',
      packing_list_id: 42,
      packing_list_name: 'PL Secundaria',
      missing_weight: true,
      missing_route: false,
      missing_processes: ['arm'],
    }]
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: payload })))

    render(<ProductionPanel orderId={77} />)

    const processRail = await screen.findByRole('article', { name: 'Avance global por proceso' })
    expect(within(processRail).getByText('90%')).toBeTruthy()
    expect(screen.getByText('SIN-PESO-OTRA-PL')).toBeTruthy()
    expect(screen.getByText('PL Secundaria')).toBeTruthy()
    // La alerta nombra el proceso como la matriz, no por su código.
    expect(screen.getByText(/sin peso válido.*procesos sin registro: Armado/)).toBeTruthy()
  })

  it('opens the centered operation modal after choosing a row process and adds no request per rendered row', async () => {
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
    await actor.click(screen.getByRole('menuitem', { name: /Habilitado.*0 \/ 3.*Pendiente/ }))

    expect(await screen.findByRole('heading', { name: 'M-6 · Habilitado' })).toBeTruthy()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      '/api/v1/production/orders/77',
      '/api/v1/production/progress/901/execution',
    ])

    const dialog = screen.getByRole('dialog', { name: 'M-6 · Habilitado' })
    expect(dialog.classList.contains('production-operation-modal')).toBe(true)
    expect(dialog.classList.contains('production-drawer')).toBe(false)
    const enabled = Array.from(dialog.querySelectorAll<HTMLElement>([
      'button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])',
      'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
    ].join(',')))
    enabled.at(-1)?.focus()
    await actor.tab()
    expect(document.activeElement).toBe(enabled[0])

    await actor.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'M-6 · Habilitado' })).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })

  it('defines a full-height mobile operation surface without changing matrix sticky anchors', () => {
    const executionCss = readFileSync('src/features/production/components/execution.css', 'utf8')
    const matrixCss = readFileSync('src/features/production/production-order.css', 'utf8')

    expect(executionCss).toContain('@media (max-width: 680px)')
    expect(executionCss).toContain('width: 100vw; height: 100dvh; max-height: 100dvh;')
    expect(matrixCss).toContain('.matrix-col-actions { position: sticky; right: 84px; z-index: 24;')
    expect(matrixCss).toContain('.matrix-col-total { position: sticky; right: 0; z-index: 22;')
  })
})


/**
 * The row-action column belongs to the user's production capability, while
 * each menu action also honors the authoritative execution capability.
 *
 * The regression these cover: the actions column was gated on
 * `capabilities.execute`, which the backend computes as
 * `production.edit AND route_configuration.executable AND schema support`. An OT
 * A schema-incomplete or closed OT keeps the discoverable column, but none of
 * its process actions may issue the predictable GET -> 409 request. A migrated
 * inherited route remains executable when its normalized rows and schema are
 * valid.
 */
function inheritedRouteWorkspace(capabilities: Partial<ProductionOrderWorkspace['capabilities']> = {}): ProductionOrderWorkspace {
  const base = workspace(true)
  return {
    ...base,
    route_configuration: {
      ...base.route_configuration,
      mode: 'LEGACY',
      state: 'LEGACY',
      route_id: null,
      code: 'R1',
      name: 'Fabricación pintada',
      active_version: null,
      draft_version: null,
      active_route_code: null,
      // A migrated route with normalized rows is executable without becoming
      // an OT-owned manual route.
      executable: true,
      locked: true,
      lock_reason: 'La ruta heredada no se edita desde aquí.',
    },
    capabilities: {
      view: true,
      edit: true,
      execute: true,
      configure_route: false,
      view_tracking: true,
      view_reports: true,
      ...capabilities,
    },
  }
}

describe('production row actions on an inherited route', () => {
  function stubWorkspace(payload: ProductionOrderWorkspace) {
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
      if (url === '/api/v1/production/orders/77') return json({ data: payload })
      if (url === '/api/v1/production/progress/901/execution') return json({ data: execution })
      throw new Error(`Solicitud inesperada: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('keeps the kebab column but disables processes when execution is unavailable', async () => {
    const fetchMock = stubWorkspace(inheritedRouteWorkspace({ execute: false }))
    const actor = userEvent.setup()
    render(<ProductionPanel orderId={77} />)

    const trigger = await screen.findByRole('button', { name: 'Acciones del elemento M-6' })
    expect(screen.getByText('Heredada')).toBeTruthy()
    await actor.click(trigger)
    const menu = await screen.findByRole('menu', { name: 'Acciones de M-6' })
    for (const item of within(menu).getAllByRole('menuitem')) {
      expect(item.hasAttribute('disabled')).toBe(true)
    }
    expect(within(menu).getByText('Ejecución no disponible para esta OT')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('opens the exact configured flow with no request, and executes the exact progress row', async () => {
    const fetchMock = stubWorkspace(inheritedRouteWorkspace())
    const actor = userEvent.setup()
    render(<ProductionPanel orderId={77} />)

    const trigger = await screen.findByRole('button', { name: 'Acciones del elemento M-6' })
    await actor.click(trigger)

    // Opening the menu is pure client state: the flow is already in the payload.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const menu = await screen.findByRole('menu', { name: 'Acciones de M-6' })
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent?.slice(2, 30))).toEqual([
      'Habilitado0 / 3 · Pendiente', 'Armado0 / 3 · Pendiente', 'Soldadura0 / 3 · Pendiente',
      'Limpieza0 / 3 · Pendiente', 'Liberación0 / 3 · Pendiente', 'Galvanizado0 / 3 · Pendiente',
      'Arenado0 / 3 · Pendiente', 'Pintura0 / 3 · Pendiente',
    ])

    await actor.click(screen.getByRole('menuitem', { name: /Habilitado.*0 \/ 3.*Pendiente/ }))

    // The progress row is taken from the payload, never rebuilt from the label
    // or the row position.
    await waitFor(() => expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      '/api/v1/production/orders/77',
      '/api/v1/production/progress/901/execution',
    ]))
    const dialog = await screen.findByRole('dialog', { name: 'M-6 · Habilitado' })
    expect(dialog.classList.contains('production-operation-modal')).toBe(true)
    // Neither of the surfaces this replaced comes back.
    expect(dialog.classList.contains('production-drawer')).toBe(false)
    expect(document.querySelector('.production-execution-panel-bottom')).toBeNull()
  })

  it('places the column immediately before Avance Total on an inherited route', async () => {
    stubWorkspace(inheritedRouteWorkspace())
    const { container } = render(<ProductionPanel orderId={77} />)
    await screen.findByRole('button', { name: 'Acciones del elemento M-6' })

    const groupCells = Array.from(container.querySelectorAll('.production-matrix thead tr:first-child > th'))
    expect(groupCells.at(-2)?.classList.contains('matrix-col-actions')).toBe(true)
    expect(groupCells.at(-1)?.classList.contains('matrix-col-total')).toBe(true)
    const bodyCells = Array.from(container.querySelectorAll('.production-matrix tbody tr:first-child > *'))
    expect(bodyCells.at(-2)?.classList.contains('matrix-col-actions')).toBe(true)
    expect(bodyCells.at(-1)?.classList.contains('matrix-col-total')).toBe(true)
  })

  it.each([
    ['Producción Oficina', { edit: true, execute: false }, true],
    ['Administrador + Producción Oficina', { edit: true, execute: true }, true],
    ['Administrador solo', { edit: false, execute: false }, false],
    ['Rol de solo lectura', { edit: false, execute: false, view_tracking: true }, false],
  ] as const)('%s: row actions follow the production capability', async (_role, capabilities, visible) => {
    stubWorkspace(inheritedRouteWorkspace(capabilities))
    render(<ProductionPanel orderId={77} />)
    await screen.findByRole('table')

    await waitFor(() => expect(
      Boolean(screen.queryByRole('button', { name: 'Acciones del elemento M-6' })),
    ).toBe(visible))
  })

  it('still offers the column when no process has a progress row yet, and says so', async () => {
    const payload = inheritedRouteWorkspace()
    payload.components = [{
      ...payload.components[0],
      processes: payload.components[0].processes.map((cell) => ({ ...cell, progress_id: null })),
    }]
    stubWorkspace(payload)
    const actor = userEvent.setup()
    render(<ProductionPanel orderId={77} />)

    const trigger = await screen.findByRole('button', { name: 'Acciones del elemento M-6' })
    await actor.click(trigger)

    const menu = await screen.findByRole('menu', { name: 'Acciones de M-6' })
    // Hiding the column would have told the operator nothing; a disabled menu
    // that names the flow tells them the route has no execution rows yet.
    for (const item of within(menu).getAllByRole('menuitem')) {
      expect(item.hasAttribute('disabled')).toBe(true)
    }
    expect(within(menu).getByText('Sin procesos ejecutables')).toBeTruthy()
  })
})
