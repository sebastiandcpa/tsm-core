// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { OrdersPage } from './OrdersPage'
import type { OrderNote } from './types'


const summary = { total: 2, no_empezada: 0, en_proceso: 2, terminado: 0, fuera_de_fecha: 0 }

const blankDates = {
  fecha_creacion: null, fecha_creacion_estimada: false,
  fecha_inicio_fabricacion_real: null, fecha_fin_fabricacion_real: null,
  fecha_inicio_fabricacion_configurada: null, fecha_fin_fabricacion_configurada: null,
  fecha_termino_documental: null, fecha_termino_documental_incierta: false,
  fecha_despacho_planificada: null, fecha_despacho_real: null,
}

const note: OrderNote = {
  texto: 'Esperando material para continuar soldadura.',
  actualizada_por: 'Producción Oficina',
  actualizada_en: '2026-09-12T20:20:00Z',
}

const inProgress = {
  id: 120, number: '2026-0120', client: 'EQUANS', description: 'Estructura metálica',
  status: 'En Proceso',
  dates: { start: '2026-08-21', end: '2026-08-30', doc_start: '2026-08-21', doc_commitment: '2026-08-30' },
  fechas: {
    ...blankDates,
    fecha_creacion: '2026-08-21',
    fecha_inicio_fabricacion_real: '2026-08-24',
    fecha_inicio_fabricacion_configurada: '2026-08-21',
    fecha_termino_documental: '2026-08-30',
    fecha_despacho_planificada: '2026-09-18',
  },
  nota: note,
  progress: { production: 65 },
  operational: { lots: 2, elements: 12, completed: 4, personnel: 3,
    pieces: { pending: 6, fabrication: 8, ready: 9, galvanized: 11, complete: 0 } },
}

const dispatched = {
  id: 121, number: '2026-0121', client: 'CENS', description: 'Soportes',
  status: 'En Proceso',
  dates: { start: '2026-08-01', end: null, doc_start: '2026-08-01', doc_commitment: null },
  fechas: { ...blankDates, fecha_despacho_planificada: '2026-09-18', fecha_despacho_real: '2026-09-19' },
  nota: null,
  progress: { production: 100 },
  operational: { lots: 0, elements: 0, completed: 0, personnel: 0, pieces: null },
}

function response(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function stub(put: { body?: unknown; status?: number } = {}, orders = [inProgress, dispatched]) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'PUT') return response(put.body ?? { data: null }, put.status ?? 200)
    return response({
      data: orders,
      meta: { page: 1, page_size: 25, total: 2, total_pages: 1 },
      summary,
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderOrders(permissions: string[]) {
  const user: CurrentUser = {
    id: 1, display_name: 'Sebastian DC', roles: ['produccion_oficina'], permissions,
  }
  return render(
    <MemoryRouter initialEntries={['/orders']}>
      <SessionProvider user={user}>
        <Routes>
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:number" element={<h1>Detalle de prueba</h1>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

async function rowOf(number: string) {
  const table = await screen.findByRole('table')
  const header = await within(table).findByRole('rowheader', { name: new RegExp(number) })
  return header.closest('tr') as HTMLTableRowElement
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('tabla de Órdenes de trabajo', () => {
  it('conserva el orden natural por número que entrega el servidor', async () => {
    stub()
    renderOrders(['ot.view'])

    const table = await screen.findByRole('table')
    const numbers = within(table).getAllByRole('rowheader').map((cell) => cell.textContent?.trim())

    expect(numbers).toEqual(['2026-0120', '2026-0121'])
  })

  it('conserva las diez columnas en una sola fila de encabezados', async () => {
    stub()
    renderOrders(['ot.view'])

    const table = await screen.findByRole('table')
    const headers = within(table).getAllByRole('columnheader').map((cell) => cell.textContent?.trim())
    const columns = Array.from(table.querySelectorAll('colgroup col')).map((column) => ({
      className: column.className,
      span: column.getAttribute('span') || '1',
    }))

    expect(headers).toEqual([
      'OT', 'Cliente', 'Descripción', 'Creación', 'Inicio fab.', 'Fin fab.', 'Fin doc.', 'Despacho', 'Comp.', 'Estado',
    ])
    expect(table.querySelectorAll('thead tr')).toHaveLength(1)
    expect(columns).toEqual([
      { className: 'orders-table__col-ot', span: '1' },
      { className: 'orders-table__col-client', span: '1' },
      { className: 'orders-table__col-description', span: '1' },
      { className: 'orders-table__col-date orders-table__col-date--creation', span: '1' },
      { className: 'orders-table__col-date orders-table__col-date--start', span: '1' },
      { className: 'orders-table__col-date orders-table__col-date--finish', span: '1' },
      { className: 'orders-table__col-date orders-table__col-date--document', span: '1' },
      { className: 'orders-table__col-date orders-table__col-date--dispatch', span: '1' },
      { className: 'orders-table__col-progress', span: '1' },
      { className: 'orders-table__col-status', span: '1' },
    ])
    expect(screen.queryByText('Abastecimiento')).toBeNull()
  })

  it('abre la ficha desde la fila y navega al detalle desde el código de la OT', async () => {
    stub()
    renderOrders(['ot.view'])
    const actor = userEvent.setup()
    const row = within(await rowOf('2026-0120'))
    const trigger = row.getByRole('button', { name: /Ver ficha de la OT/ })
    await actor.click(row.getByRole('cell', { name: 'EQUANS' }))
    const panel = screen.getByRole('complementary', { name: 'Estructura metálica' })
    expect(screen.queryByRole('columnheader', { name: 'Creación' })).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Galvanizado' })).toBeTruthy()
    expect(row.getByText('4 / 12')).toBeTruthy()
    expect(row.getByText('11')).toBeTruthy()
    expect(within(panel).getByText('Creación de la OT')).toBeTruthy()
    expect(within(panel).getByText('Despacho planificado')).toBeTruthy()
    expect(within(panel).getByText(note.texto)).toBeTruthy()
    await actor.click(within(panel).getByRole('button', { name: 'Cerrar ficha de la OT' }))
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Creación' })).toBeTruthy()
    expect(document.activeElement).toBe(trigger)
    await actor.keyboard('{Enter}')
    expect(screen.getByRole('complementary')).toBeTruthy()
    await actor.click(row.getByRole('link', { name: '2026-0120' }))
    expect(screen.getByRole('heading', { name: 'Detalle de prueba' })).toBeTruthy()
  })

  it('pone la fecha corta en la celda, la completa en el título y una raya cuando no consta', async () => {
    stub()
    renderOrders(['ot.view'])

    const cells = within(await rowOf('2026-0120')).getAllByRole('cell')
    const [, , creation, start, end, docEnd] = cells

    expect(creation.textContent).toBe('21/08/26')
    expect(creation.getAttribute('title')).toContain('21/08/2026')
    expect(start.textContent).toBe('21/08/26')
    expect(end.textContent).toBe('—')
    expect(end.getAttribute('title')).toContain('no consta')
    expect(docEnd.textContent).toBe('30/08/26')
  })

  it('distingue un despacho planificado de uno real', async () => {
    stub()
    renderOrders(['ot.view'])

    const planned = within(await rowOf('2026-0120')).getAllByRole('cell')[6]
    const real = within(await rowOf('2026-0121')).getAllByRole('cell')[6]

    expect(planned.textContent).toBe('18/09/26Plan.')
    expect(planned.getAttribute('title')).toContain('Despacho planificado')
    expect(real.textContent).toBe('19/09/26')
    expect(real.classList.contains('is-real')).toBe(true)
    expect(real.getAttribute('title')).toContain('Despacho real')
  })
})

describe('nota operativa', () => {
  it('muestra una nota sin autor con su texto y fecha, sin atribuciones inventadas', async () => {
    stub({}, [{ ...inProgress, nota: { ...note, actualizada_por: null } }, dispatched])
    const actor = userEvent.setup()
    renderOrders(['ot.view', 'ot.note.edit'])
    const trigger = within(await rowOf('2026-0120')).getByRole('button', { name: 'Nota de la OT 2026-0120' })
    await actor.hover(trigger)
    const tip = await screen.findByRole('tooltip')
    expect(tip.textContent).toContain(note.texto)
    expect(tip.textContent).not.toContain('Autor no registrado')
    await actor.click(trigger)
    expect(screen.getByRole('dialog').textContent).not.toContain('Autor no registrado')
  })

  it.each([false, true])('oculta la atribución de carga Excel en la burbuja y el diálogo (edición: %s)', async (editable) => {
    stub({}, [{ ...inProgress, nota: { ...note, actualizada_por: 'Importación Excel autorizada por Sebastian' } }, dispatched])
    const actor = userEvent.setup()
    renderOrders(editable ? ['ot.view', 'ot.note.edit'] : ['ot.view'])
    const trigger = within(await rowOf('2026-0120')).getByRole('button', { name: 'Nota de la OT 2026-0120' })
    await actor.hover(trigger)
    const tip = await screen.findByRole('tooltip')
    expect(tip.textContent).toContain(note.texto)
    expect(tip.textContent).not.toContain('Importación Excel autorizada por Sebastian')
    expect(tip.textContent).not.toContain('Autor no registrado')
    expect(tip.textContent).toMatch(/12\/09\/2026.*15:20/)
    await actor.click(trigger)
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).not.toContain('Importación Excel autorizada por Sebastian')
    expect(dialog.querySelector('time')?.dateTime).toBe(note.actualizada_en)
  })

  it('se lee al pasar el ratón, con su autor y la hora de Lima', async () => {
    stub()
    const actor = userEvent.setup()
    renderOrders(['ot.view'])

    const trigger = within(await rowOf('2026-0120')).getByRole('button', { name: 'Nota de la OT 2026-0120' })
    await actor.hover(trigger)

    const tip = await screen.findByRole('tooltip')
    expect(tip.textContent).toContain(note.texto)
    expect(tip.textContent).toContain('Producción Oficina')
    expect(tip.textContent).toMatch(/12\/09\/2026.*15:20/)
  })

  it('sin nota y sin permiso no dibuja ningún indicador', async () => {
    stub()
    renderOrders(['ot.view'])

    const row = await rowOf('2026-0121')

    expect(within(row).queryByRole('button', { name: /nota/i })).toBeNull()
  })

  it('quien tiene permiso la escribe desde la fila y la fila se actualiza', async () => {
    const saved = {
      texto: 'Priorizar armado mañana en turno mañana.',
      actualizada_por: 'Sebastian DC',
      actualizada_en: '2026-09-13T14:00:00Z',
    }
    const fetchMock = stub({ body: { data: saved } })
    const actor = userEvent.setup()
    renderOrders(['ot.view', 'ot.note.edit'])

    const row = await rowOf('2026-0121')
    await actor.click(within(row).getByRole('button', { name: 'Agregar nota a la OT 2026-0121' }))
    const dialog = screen.getByRole('dialog', { name: 'Agregar nota a la OT 2026-0121' })
    await actor.type(within(dialog).getByLabelText('Mensaje general OT'), saved.texto)
    await actor.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(String(put?.[0])).toBe('/api/v1/orders/121/note')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ texto: saved.texto })
    expect(within(row).getByRole('button', { name: 'Nota de la OT 2026-0121' })).toBeTruthy()
  })

  it('desplazar la tabla no cierra el editor recién abierto', async () => {
    stub()
    const actor = userEvent.setup()
    renderOrders(['ot.view', 'ot.note.edit'])

    const row = await rowOf('2026-0121')
    await actor.click(within(row).getByRole('button', { name: 'Agregar nota a la OT 2026-0121' }))
    row.closest('table')?.parentElement?.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('scroll'))

    expect(screen.getByRole('dialog', { name: 'Agregar nota a la OT 2026-0121' })).toBeTruthy()
  })

  it('cancelar no guarda nada', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders(['ot.view', 'ot.note.edit'])

    const row = await rowOf('2026-0120')
    await actor.click(within(row).getByRole('button', { name: 'Nota de la OT 2026-0120' }))
    const dialog = screen.getByRole('dialog', { name: 'Nota de la OT 2026-0120' })
    expect((within(dialog).getByLabelText('Mensaje general OT') as HTMLTextAreaElement).value).toBe(note.texto)
    await actor.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })

  it('si el guardado falla, el editor sigue abierto y lo dice', async () => {
    stub({
      status: 403,
      body: { success: false, error: { code: 'PERMISSION_DENIED', message: 'No tienes permiso para consultar este recurso.' } },
    })
    const actor = userEvent.setup()
    renderOrders(['ot.view', 'ot.note.edit'])

    const row = await rowOf('2026-0120')
    await actor.click(within(row).getByRole('button', { name: 'Nota de la OT 2026-0120' }))
    const dialog = screen.getByRole('dialog', { name: 'Nota de la OT 2026-0120' })
    await actor.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await within(dialog).findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
