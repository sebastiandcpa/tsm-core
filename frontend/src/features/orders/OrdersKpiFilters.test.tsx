// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { OrdersPage } from './OrdersPage'

/**
 * Los KPI del catálogo son filtros: pulsarlos acota el listado sin sustituir la
 * búsqueda ni el rango de fechas, y sus números siguen siendo del catálogo
 * completo (los cuenta el backend, no la página que se está viendo).
 */

const GRANTS = ['ot.view', 'ot.create']

function user(): CurrentUser {
  return { id: 1, display_name: 'Sebastian DC', roles: ['administrador_sistema'], permissions: GRANTS }
}

const summary = {
  total: 203, no_empezada: 12, en_proceso: 8, terminado: 183, fuera_de_fecha: 4,
}

const order = {
  id: 90, number: '2026-0010', client: 'CENS', description: 'Estructuras',
  status: 'En Proceso', dates: { start: '2026-02-06', end: null },
  progress: { production: 0, warehouse: 0 },
}

function json(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function stub() {
  // La firma declara la URL para poder leer los parámetros de la petición.
  const fetchMock = vi.fn(async (_input: RequestInfo | URL) => json({
    data: [order],
    meta: { page: 1, page_size: 25, total: 1, total_pages: 1 },
    summary,
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Parámetros de la última petición del listado. */
function lastQuery(fetchMock: ReturnType<typeof stub>): URLSearchParams {
  const url = String(fetchMock.mock.calls.at(-1)?.[0])
  return new URLSearchParams(url.slice(url.indexOf('?') + 1))
}

function renderOrders() {
  return render(
    <MemoryRouter initialEntries={['/orders']}>
      <SessionProvider user={user()}><OrdersPage /></SessionProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('KPI del catálogo como filtros', () => {
  it('separa el propósito de la página del nombre del módulo', async () => {
    stub()
    renderOrders()

    expect(screen.getByRole('heading', { level: 1, name: 'Órdenes de trabajo' })).toBeTruthy()
    expect(screen.getByText('Plazos, avance y estado de cada OT')).toBeTruthy()
    expect(screen.queryByText('Fabricación y abastecimiento de cada OT, de la más reciente a la más antigua')).toBeNull()
    const catalog = await screen.findByRole('region', { name: 'Catálogo de órdenes de trabajo' })
    expect(within(catalog).getByRole('search')).toBeTruthy()
    expect(screen.queryByText('Catálogo operativo')).toBeNull()
    expect(screen.queryByText(/órdenes encontradas/)).toBeNull()
  })

  it('cada KPI es un control accesible, no un texto decorativo', async () => {
    stub()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    const buttons = within(strip).getAllByRole('button')
    expect(buttons.map((node) => node.querySelector('span')?.textContent))
      .toEqual(['Total OT', 'No empezada', 'En proceso', 'Terminada', 'Fuera de fecha'])
    // Sin filtro, «Total OT» es el estado activo: se están viendo todas.
    expect(buttons.map((node) => node.getAttribute('aria-pressed')))
      .toEqual(['true', 'false', 'false', 'false', 'false'])
  })

  it.each([
    ['No empezada', 'No Empezado'],
    ['En proceso', 'En Proceso'],
    ['Terminada', 'Terminado'],
    ['Fuera de fecha', 'fuera_de_fecha'],
  ])('«%s» filtra el listado por %s', async (label, expected) => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    const kpi = within(strip).getAllByRole('button').find(
      (node) => node.querySelector('span')?.textContent === label,
    ) as HTMLElement
    await actor.click(kpi)

    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe(expected))
    expect(kpi.getAttribute('aria-pressed')).toBe('true')
    // Sólo uno activo a la vez.
    expect(within(strip).getAllByRole('button').filter(
      (node) => node.getAttribute('aria-pressed') === 'true',
    )).toHaveLength(1)
  })

  it('«Total OT» quita el filtro y vuelve a mostrar todas', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    const buttons = within(strip).getAllByRole('button')
    await actor.click(buttons[1])
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe('No Empezado'))

    await actor.click(buttons[0])
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBeNull())
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false')
  })

  it('volver a pulsar el KPI activo lo desactiva', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    const kpi = within(strip).getAllByRole('button')[2]
    await actor.click(kpi)
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe('En Proceso'))
    await actor.click(kpi)
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBeNull())
  })

  it('se combina con la búsqueda en vez de reemplazarla', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    await actor.click(within(strip).getAllByRole('button')[2])
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe('En Proceso'))

    await actor.type(screen.getByLabelText('Buscar órdenes de trabajo'), 'CENS')
    await actor.click(screen.getByRole('button', { name: 'Buscar' }))

    await waitFor(() => {
      const query = lastQuery(fetchMock)
      expect(query.get('status')).toBe('En Proceso')
      expect(query.get('search')).toBe('CENS')
    })
  })

  it('se combina con el rango de fechas de inicio', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    await actor.click(within(strip).getAllByRole('button')[3])
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe('Terminado'))

    const range = screen.getByRole('group', { name: 'Filtrar por fecha de inicio' })
    const inputs = Array.from(range.querySelectorAll('input'))
    await actor.type(inputs[0], '2026-02-01')
    await actor.type(inputs[1], '2026-03-01')

    await waitFor(() => {
      const query = lastQuery(fetchMock)
      expect(query.get('status')).toBe('Terminado')
      expect(query.get('start_from')).toBe('2026-02-01')
      expect(query.get('start_to')).toBe('2026-03-01')
    })
  })

  it('los números del KPI no cambian al filtrar: son del catálogo completo', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    const values = () => within(strip).getAllByRole('button').map((node) => node.querySelector('strong')?.textContent)
    expect(values()).toEqual(['203', '12', '8', '183', '4'])

    await actor.click(within(strip).getAllByRole('button')[1])
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe('No Empezado'))
    expect(values()).toEqual(['203', '12', '8', '183', '4'])
  })

  it('el cambio de vista Lista/Tarjetas conserva el filtro', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    await actor.click(within(strip).getAllByRole('button')[2])
    await waitFor(() => expect(lastQuery(fetchMock).get('status')).toBe('En Proceso'))

    await actor.click(screen.getByRole('button', { name: /Tarjetas/ }))
    expect(within(strip).getAllByRole('button')[2].getAttribute('aria-pressed')).toBe('true')
    expect(lastQuery(fetchMock).get('status')).toBe('En Proceso')
  })

  it('expone los filtros activos y permite restablecerlos juntos', async () => {
    const fetchMock = stub()
    const actor = userEvent.setup()
    renderOrders()

    const strip = await screen.findByLabelText('Resumen del catálogo de órdenes')
    await actor.click(within(strip).getAllByRole('button')[2])
    await actor.type(screen.getByLabelText('Buscar órdenes de trabajo'), 'CENS')
    await actor.click(screen.getByRole('button', { name: 'Buscar' }))

    await actor.click(screen.getByText('Filtros', { selector: 'summary' }))
    const range = screen.getByRole('group', { name: 'Filtrar por fecha de inicio' })
    const inputs = Array.from(range.querySelectorAll('input'))
    await actor.type(inputs[0], '2026-02-01')

    const active = await screen.findByLabelText('Filtros activos')
    expect(within(active).getByRole('button', { name: 'Quitar filtro En proceso' })).toBeTruthy()
    expect(within(active).getByRole('button', { name: 'Quitar búsqueda CENS' })).toBeTruthy()
    expect(within(active).getByRole('button', { name: 'Quitar rango de fecha de inicio' })).toBeTruthy()

    await actor.click(within(active).getByRole('button', { name: 'Restablecer' }))
    await waitFor(() => {
      const query = lastQuery(fetchMock)
      expect(query.get('status')).toBeNull()
      expect(query.get('search')).toBeNull()
      expect(query.get('start_from')).toBeNull()
    })
    expect(screen.queryByLabelText('Filtros activos')).toBeNull()
  })
})
