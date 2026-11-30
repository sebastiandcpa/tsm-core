// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { OrdersPage } from './OrdersPage'
import { ordersReturnTo } from './ordersListState'

const user = { id: 1, display_name: 'Usuario', roles: [], permissions: ['ot.view', 'ot.create'] }
const order = {
  id: 7, number: '2026-0007', client: 'Cliente de prueba', description: 'Estructuras',
  status: 'En Proceso', dates: { start: '2026-10-01', end: null },
  progress: { production: 30, warehouse: 20 },
}

function Detail() {
  const navigate = useNavigate()
  const catalogPath = ordersReturnTo(useLocation().state)
  return <><h1>Detalle de la orden</h1><button onClick={() => navigate(-1)}>Volver al listado</button><Link to={catalogPath}>Volver al catálogo</Link></>
}

function setup(entry = '/orders', catalog?: typeof order[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const params = new URL(String(input), 'http://localhost').searchParams
    const status = params.get('status')
    const page = Number(params.get('page') || 1)
    const pageSize = Number(params.get('page_size') || 12)
    const matching = catalog?.filter(item => !status || item.status === status)
    return new Response(JSON.stringify({
      data: matching ? matching.slice((page - 1) * pageSize, page * pageSize) : [order],
      meta: matching ? { page, page_size: pageSize, total: matching.length, total_pages: Math.ceil(matching.length / pageSize) }
        : { page, page_size: 25, total: 100, total_pages: 4 },
      summary: { total: 100, no_empezada: 20, en_proceso: 70, terminado: 10, fuera_de_fecha: 5 },
    }), { headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
  const router = createMemoryRouter([
    { path: '/orders', element: <SessionProvider user={user}><OrdersPage /></SessionProvider> },
    { path: '/orders/:id', element: <Detail /> },
  ], { initialEntries: [entry] })
  render(<RouterProvider router={router} />)
  return { router, fetchMock, actor: userEvent.setup({ delay: null }) }
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

describe('contexto del catálogo de OT', () => {
  it('restaura una consulta compartida y la conserva al abrir y volver de una OT', async () => {
    const entry = '/orders?search=Cliente&status=En+Proceso&start_from=2026-10-01&start_to=2026-10-31&page=3&view=cards'
    const { router, actor } = setup(entry)
    await screen.findByRole('link', { name: /^2026-0007/ })
    expect((screen.getByLabelText('Buscar órdenes de trabajo') as HTMLInputElement).value).toBe('Cliente')
    expect(screen.getByRole('button', { name: /Tarjetas/ }).getAttribute('aria-pressed')).toBe('true')
    await actor.click(screen.getByRole('link', { name: /^2026-0007/ }))
    await screen.findByRole('heading', { name: 'Detalle de la orden' })
    await actor.click(screen.getByRole('button', { name: 'Volver al listado' }))
    await screen.findByRole('link', { name: /^2026-0007/ })
    expect(router.state.location.search).toBe(entry.slice(entry.indexOf('?')))
    expect(screen.getByRole('button', { name: /Tarjetas/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('Paginación de órdenes').textContent).toContain('Página 3 de 4')
  })

  it('actualiza la URL y reinicia la página cuando cambia un filtro', async () => {
    const { router, actor } = setup('/orders?page=3&start_from=2026-10-01&source=dashboard')
    const summary = await screen.findByLabelText('Resumen del catálogo de órdenes')
    await actor.click(within(summary).getByRole('button', { name: /^En proceso/ }))
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get('status')).toBe('En Proceso'))
    const params = new URLSearchParams(router.state.location.search)
    expect(params.get('page')).toBeNull()
    expect(params.get('start_from')).toBe('2026-10-01')
    expect(params.get('source')).toBe('dashboard')
  })

  it('el enlace Volver al catálogo recibe la consulta de origen', async () => {
    const { actor, router } = setup('/orders?status=En+Proceso&page=2&view=table')
    await actor.click(await screen.findByRole('link', { name: /^2026-0007/ }))
    const back = await screen.findByRole('link', { name: 'Volver al catálogo' })
    expect(back.getAttribute('href')).toBe('/orders?status=En+Proceso&page=2&view=table')
    await actor.click(back)
    await screen.findByLabelText('Resumen del catálogo de órdenes')
    expect(new URLSearchParams(router.state.location.search).get('page')).toBe('2')
  })

  it('Atrás restaura la búsqueda previa y los datos solicitados', async () => {
    const { router, actor, fetchMock } = setup('/orders?search=Anterior')
    await screen.findByLabelText('Resumen del catálogo de órdenes')
    const input = screen.getByLabelText('Buscar órdenes de trabajo')
    await actor.clear(input)
    await actor.type(input, 'Nueva')
    await actor.click(screen.getByRole('button', { name: /^Buscar$/ }))
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get('search')).toBe('Nueva'))
    await router.navigate(-1)
    await waitFor(() => expect((screen.getByLabelText('Buscar órdenes de trabajo') as HTMLInputElement).value).toBe('Anterior'))
    await waitFor(() => expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain('search=Anterior'))
  })

  it('ignora páginas, estados y fechas inválidos sin romper el listado', async () => {
    const { fetchMock } = setup('/orders?page=-5&status=invalid&start_from=2026-02-31&start_to=no-es-fecha')
    await screen.findByLabelText('Resumen del catálogo de órdenes')
    const params = new URL(String(fetchMock.mock.calls.at(-1)?.[0]), 'http://localhost').searchParams
    expect(params.get('page')).toBe('1')
    expect(params.get('status')).toBeNull()
    expect(params.get('start_from')).toBeNull()
    expect(params.get('start_to')).toBeNull()
  })

  it('recuerda Lista/Tarjetas y da prioridad a la vista explícita de una URL', async () => {
    localStorage.setItem('tsm.orders.view', 'cards')
    const { actor } = setup('/orders?view=table')
    await screen.findByLabelText('Resumen del catálogo de órdenes')
    expect(screen.getByRole('button', { name: /Lista/ }).getAttribute('aria-pressed')).toBe('true')
    await actor.click(screen.getByRole('button', { name: /Tarjetas/ }))
    expect(localStorage.getItem('tsm.orders.view')).toBe('cards')
  })

  it('pide páginas consecutivas de doce OT y métricas para el modo lista', async () => {
    const { actor, fetchMock } = setup('/orders?view=table')
    await screen.findByRole('table')
    const query = () => new URL(String(fetchMock.mock.calls.at(-1)?.[0]), 'http://localhost').searchParams
    expect(query().get('page_size')).toBe('12')
    expect(query().get('include')).toBe('operational')
    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() => expect(query().get('page')).toBe('2'))
    expect(query().get('page_size')).toBe('12')
  })

  it('al volver de Terminadas a Todas, Siguiente continúa el catálogo completo', async () => {
    const catalog = Array.from({ length: 30 }, (_, index) => ({
      ...order, id: 170 - index, number: `2026-${String(170 - index).padStart(4, '0')}`,
      status: index % 2 === 0 ? 'En Proceso' : 'Terminado',
    }))
    const { actor, router, fetchMock } = setup('/orders?status=Terminado&view=table', catalog)
    await screen.findByRole('link', { name: '2026-0169' })
    await actor.click(screen.getByRole('button', { name: /^Todas/ }))
    await screen.findByRole('link', { name: '2026-0170' })
    expect(screen.getAllByRole('rowheader').at(-1)?.textContent).toBe('2026-0159')

    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    const firstOrder = await screen.findByRole('link', { name: '2026-0158' })
    expect(screen.getAllByRole('rowheader')[0]?.textContent).toBe('2026-0158')
    expect(firstOrder.closest('tr')?.textContent).toContain('En Proceso')
    expect(screen.getByRole('button', { name: /^Todas/ }).getAttribute('aria-pressed')).toBe('true')
    expect(new URLSearchParams(router.state.location.search).get('status')).toBeNull()
    expect(new URL(String(fetchMock.mock.calls.at(-1)?.[0]), 'http://localhost').searchParams.get('status')).toBeNull()
  })
})
