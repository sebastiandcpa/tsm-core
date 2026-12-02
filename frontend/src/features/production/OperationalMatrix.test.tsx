// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OperationalMatrix, type ProductionExecutionTarget } from './components/OperationalMatrix'
import { ProductionPanel } from './components/ProductionPanel'
import { SessionProvider } from '../../shared/session'

// Corregir un lote (eliminar códigos o lotes) es del administrador: production.lot.correct.
const lotCorrector = { id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions: ['production.lot.correct'] }
const peopleManager = { ...lotCorrector, permissions: ['production.lot.correct', 'production.personnel.assign'] }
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
  function stubWorkspace(canEdit: boolean, options: { record?: boolean; twoRows?: boolean; routed?: boolean; people?: boolean } = {}) {
    const payload = workspace(canEdit)
    if (options.routed) payload.components = [component(101, 'M-6')]
    payload.capabilities.structure_batches = true
    payload.capabilities.record = options.record ?? canEdit
    payload.packing_lists.push({ id: 42, name: 'PL Secundario', site: null, order: 1, version: 1, component_count: 1 })
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'DELETE' && url.startsWith('/api/produccion/packing_lists/')) return json({ success: true })
      if (init?.method === 'POST' && url === '/api/v1/production/orders/77/jornada') {
        const body = JSON.parse(String(init.body))
        const data: ProductionDay = {
          date: body.date, today: plantDate(), version: 1, closed_at: null, updated_at: new Date().toISOString(), open_dates: [],
          drafts: { '41': { base_version: 1, packing_version: 1, moves: body.moves } },
        }
        return json({ data })
      }
      if (url === '/api/v1/production/orders/77') return json({ data: payload })
      if (options.people && url.startsWith('/api/v1/production/orders/77/packing-lists/41/participaciones?date=')) {
        const date = new URLSearchParams(url.split('?')[1]).get('date')
        return json({ data: { date, rows: { '101': [
          { personnel_id: 1, name: 'Ana Torres', active: true, quantity: 10 },
          { personnel_id: 2, name: 'Luis Pérez', active: true, quantity: 4 }] } } })
      }
      if (options.people && url.startsWith('/api/v1/production/personnel?search=')) return json({ data: [{ id: 3, name: 'Marta Díaz' }] })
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
        if (options.twoRows) rows.push({ ...rows[0], id: '102', code: 'LOG-1', description: 'Caja de pernos', quantity: 2, weight: null })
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

  it('shows who worked on each code and opens the personnel dialog from Registro', async () => {
    stubWorkspace(true, { people: true })
    const actor = userEvent.setup()
    render(<SessionProvider user={peopleManager}><MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter></SessionProvider>)

    const button = await screen.findByRole('button', { name: 'Personal de M-6 (2)' })
    expect(button.getAttribute('title')).toBe('Ana Torres: 10\nLuis Pérez: 4')
    await actor.click(button)
    const dialog = await screen.findByRole('dialog', { name: 'Personal · M-6' })
    expect((within(dialog).getByRole('spinbutton', { name: 'Piezas de Luis Pérez' }) as HTMLInputElement).value).toBe('4')
    expect(await within(dialog).findByRole('button', { name: /Marta Díaz/ })).toBeTruthy()
  })

  it('does not offer personnel when the database does not support it yet', async () => {
    stubWorkspace(true)
    render(<SessionProvider user={peopleManager}><MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter></SessionProvider>)
    await screen.findByRole('spinbutton', { name: 'En proceso M-6' })
    expect(screen.queryByRole('button', { name: /^Personal de M-6/ })).toBeNull()
  })

  it('fills a state cell on desktop like the phone and saves the draft by itself', async () => {
    const fetchMock = stubWorkspace(true)
    const actor = userEvent.setup()
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)

    // Sin botón «Editar» ni diálogo: se toca la celda y se escribe.
    const process = await screen.findByRole('spinbutton', { name: 'En proceso M-6' }) as HTMLInputElement
    expect(screen.queryByRole('button', { name: 'Editar M-6' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('spinbutton', { name: 'Pendiente M-6' })).toBeNull()
    await actor.click(process)
    await actor.keyboard('8{Enter}')
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && init?.method === 'POST')).toBe(true))
    const [, init] = fetchMock.mock.calls.find(([input, request]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && request?.method === 'POST')!
    expect(JSON.parse(String(init!.body)).moves).toEqual([{ id: '101', from: 'pending', to: 'process', quantity: 8 }])
    expect((await screen.findByRole('spinbutton', { name: 'En proceso M-6' }) as HTMLInputElement).value).toBe('8')
    expect(within(screen.getByRole('region', { name: 'Distribución por cantidad' })).getByText('8')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Procesos' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Registrar avance por lote' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Acciones del elemento M-6' })).toBeNull()
  })

  it('keeps what is typed while a save is in flight and sends it next', async () => {
    const fetchMock = stubWorkspace(true)
    const actor = userEvent.setup()
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)
    await actor.click(await screen.findByRole('spinbutton', { name: 'Habilitado M-6' }))
    await actor.keyboard('2')
    // Pasa directo a otra celda: el primer guardado sale y el segundo valor espera su turno.
    await actor.click(screen.getByRole('spinbutton', { name: 'Listo M-6' }))
    await actor.keyboard('3{Enter}')
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input, init]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && init?.method === 'POST')).toHaveLength(2))
    const last = fetchMock.mock.calls.filter(([input, init]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && init?.method === 'POST').at(-1)!
    const moves = JSON.parse(String(last[1]!.body)).moves
    expect(moves[0]).toEqual({ id: '101', from: 'pending', to: 'enabled', quantity: 2 })
    const intoReady = moves.filter((move: { to: string }) => move.to === 'ready')
    expect(intoReady.reduce((total: number, move: { quantity: number }) => total + move.quantity, 0)).toBe(3)
  })

  it('lets the plant record the day without managing production', async () => {
    stubWorkspace(false, { record: true })
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)
    expect(await screen.findByRole('spinbutton', { name: 'Listo M-6' })).toBeTruthy()
    expect(screen.queryByText('Gestionar producción')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Eliminar M-6' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Asignar personal a M-6' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Guardar avance del día' })).toBeTruthy()
  })

  it('no longer offers route-based Personal assignment in the daily sheet', async () => {
    stubWorkspace(true, { twoRows: true, routed: true })
    const assigner = { ...lotCorrector, permissions: ['production.lot.correct', 'production.personnel.assign'] }
    render(<SessionProvider user={assigner}><MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter></SessionProvider>)
    expect(await screen.findByRole('button', { name: 'Eliminar M-6' })).toBeTruthy()
    // Las rutas eran del flujo anterior: la hoja diaria ya no ofrece asignar personal por proceso.
    expect(screen.queryByRole('button', { name: 'Asignar personal a M-6' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Cambiar piezas de M-6' })).toBeTruthy()
  })

  it('removes a code from the control so it stops counting in totals', async () => {
    const fetchMock = stubWorkspace(true, { twoRows: true })
    const actor = userEvent.setup()
    render(<SessionProvider user={lotCorrector}><MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter></SessionProvider>)
    await actor.click(await screen.findByRole('button', { name: 'Eliminar LOG-1' }))
    const dialog = screen.getByRole('dialog', { name: 'Eliminar LOG-1' })
    expect(within(dialog).getByText(/Dejará de contar en las piezas, los kilos y los porcentajes/)).toBeTruthy()
    await actor.click(within(dialog).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
    const [, init] = fetchMock.mock.calls.find(([, request]) => request?.method === 'POST')!
    const body = JSON.parse(String(init!.body))
    expect(body).toMatchObject({ action: 'reconcile', confirmed: true, rows: [{ id: '102', included: false }] })
    expect(body.observation).toContain('LOG-1')
  })

  it('deletes a lot from the lot list; a lot with codes is archived', async () => {
    const fetchMock = stubWorkspace(true)
    const actor = userEvent.setup()
    render(<SessionProvider user={lotCorrector}><MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter></SessionProvider>)
    expect(await screen.findByRole('rowheader', { name: 'M-6' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Configurar ruta de fabricación' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enlaces y fotos' })).toBeNull()
    await actor.click(screen.getByText('PL Principal', { selector: 'summary span' }))
    await actor.click(screen.getByRole('button', { name: 'Eliminar lote PL Secundario' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Eliminar lote PL Secundario' }))
    expect(dialog.getByText(/dejará de verse y de contar en el avance de la OT/)).toBeTruthy()
    await actor.click(dialog.getByRole('button', { name: 'Eliminar lote' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) =>
      String(input) === '/api/produccion/packing_lists/42' && init?.method === 'DELETE')).toBe(true))
  })

  it('shows a compact spreadsheet on a phone and saves each item as it is applied', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 720px)', media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    }))
    const fetchMock = stubWorkspace(true)
    const actor = userEvent.setup()
    render(<SessionProvider user={lotCorrector}><MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter></SessionProvider>)
    const sheet = await screen.findByRole('region', { name: 'Avance por código' })
    expect(within(sheet).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Código', 'Cant.', 'HAB.', 'PROC.', 'PEND.', 'LISTO', 'GALV.', 'COMP.'])
    expect(within(sheet).getByLabelText('Pendiente M-6: 10')).toBeTruthy()
    await actor.click(within(sheet).getByRole('button', { name: 'Editar M-6' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Registrar avance · M-6' }))
    expect(dialog.getByRole('button', { name: /Pendiente/ }).getAttribute('aria-pressed')).toBe('true')
    await actor.click(dialog.getByRole('button', { name: 'En proceso' }))
    await actor.click(dialog.getByRole('button', { name: 'Todas (10)' }))
    expect((dialog.getByRole('spinbutton', { name: 'Cantidad' }) as HTMLInputElement).value).toBe('10')
    expect(dialog.getByRole('button', { name: 'Eliminar M-6' })).toBeTruthy()
    await actor.click(dialog.getByRole('button', { name: 'Aplicar' }))
    // En el celular cada ítem se guarda en el borrador apenas se aplica.
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && init?.method === 'POST')).toBe(true))
    const [, init] = fetchMock.mock.calls.find(([input, request]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && request?.method === 'POST')!
    expect(JSON.parse(String(init!.body))).toMatchObject({ action: 'save', moves: [{ id: '101', from: 'pending', to: 'process', quantity: 10 }] })
    // Quien gestiona también escribe directo en las celdas del celular.
    await waitFor(() => expect((within(sheet).getByRole('spinbutton', { name: 'En proceso M-6' }) as HTMLInputElement).value).toBe('10'))
  })

  it('lets the plant fill a cell with the number pad on a phone and saves it right away', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 720px)', media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    }))
    const fetchMock = stubWorkspace(false, { record: true })
    const actor = userEvent.setup()
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)
    const sheet = await screen.findByRole('region', { name: 'Avance por código' })
    expect(within(sheet).queryByRole('button', { name: 'Editar M-6' })).toBeNull()
    expect(within(sheet).queryByRole('spinbutton', { name: 'Pendiente M-6' })).toBeNull()
    const ready = within(sheet).getByRole('spinbutton', { name: 'Listo M-6' }) as HTMLInputElement
    expect(ready.inputMode).toBe('numeric')
    await actor.click(ready)
    await actor.keyboard('4{Enter}')
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && init?.method === 'POST')).toBe(true))
    const [, init] = fetchMock.mock.calls.find(([input, request]) =>
      String(input) === '/api/v1/production/orders/77/jornada' && request?.method === 'POST')!
    expect(JSON.parse(String(init!.body)).moves).toEqual([
      { id: '101', from: 'pending', to: 'enabled', quantity: 4 },
      { id: '101', from: 'enabled', to: 'ready', quantity: 4 },
    ])
    expect((await within(sheet).findByRole('spinbutton', { name: 'Listo M-6' }) as HTMLInputElement).value).toBe('4')
  })

  it('loads the selected packing list and respects read-only permission', async () => {
    stubWorkspace(false)
    render(<MemoryRouter><ProductionPanel orderId={77} /></MemoryRouter>)
    expect(await screen.findByRole('rowheader', { name: 'M-6' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar M-6' })).toBeNull()
    expect(screen.queryByText('Gestionar producción')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cerrar jornada' })).toBeNull()

    await userEvent.click(screen.getByText('PL Principal', { selector: 'summary span' }))
    await userEvent.click(screen.getByRole('button', { name: /PL Secundario/ }))
    expect(await screen.findByRole('rowheader', { name: 'S-2' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar S-2' })).toBeNull()
    expect(screen.queryByRole('rowheader', { name: 'M-6' })).toBeNull()
  })
})
