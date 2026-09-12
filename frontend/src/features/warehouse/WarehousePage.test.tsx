// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WarehousePage } from './WarehousePage'
import type { WarehouseOrder } from './api'

/**
 * El catálogo de almacén se paginó en el servidor.
 *
 * Lo que estas pruebas protegen no es la paginación en sí, sino lo que se
 * rompería sin darse cuenta al introducirla: las tarjetas del resumen y los
 * contadores de las pestañas describen el catálogo COMPLETO. Si alguien
 * volviera a calcularlos sobre `orders`, mostrarían las cifras de la página
 * visible y cambiarían al pasar de página, que es exactamente el tipo de
 * número falso que no debe aparecer en una pantalla de operación.
 */

function order(index: number, state: string): WarehouseOrder {
  return {
    ot_id: index, ot: `2026-${String(index).padStart(4, '0')}`,
    cliente: `CLIENTE ${index}`, description: 'Estructura metalica',
    start: '2026-01-01', end: null, ot_state: 'En Proceso',
    requirements: 4, pending: 1, in_purchase: 0, purchased: 1,
    not_purchased: 0, available: 2, dispatched: 0, in_progress: 1,
    eligible_quantity: 4, advanced_quantity: 2, progress: 50,
    packing_lists: 1, production_progress: 30, warehouse_state: state,
  }
}

function response(rows: WarehouseOrder[], overrides: Record<string, unknown> = {}) {
  return {
    ok: true, status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({
      data: rows,
      meta: {
        page: 1, page_size: 25, total: 204, total_pages: 9, catalog_total: 204,
      },
      // Sumas de las 204 OT, no de las 2 que viajan en `data`.
      summary: {
        requirements: 816, pending: 204, in_progress: 204,
        available: 408, not_purchased: 12,
      },
      facets: {
        states: {
          Pendiente: 150, 'En proceso': 40, 'Con observaciones': 12,
          Completado: 2, 'Sin pernería': 0,
        },
      },
      ...overrides,
    }),
  } as Response
}

function renderPage() {
  return render(
    <MemoryRouter>
      <WarehousePage />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('Almacén · catálogo paginado', () => {
  it('las tarjetas del resumen muestran el catálogo completo, no la página', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response([order(1, 'Pendiente'), order(2, 'Completado')]))
    vi.stubGlobal('fetch', fetchMock)

    renderPage()

    // 816 es la suma de las 204 OT. Sumar las 2 filas de la página daría 8.
    await screen.findByText('816')
    expect(screen.queryByText('8')).toBeNull()
  })

  it('los contadores de las pestañas vienen de las facetas del servidor', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, _init?: RequestInit) => response([order(1, 'Pendiente')])))

    renderPage()

    const tabs = await screen.findByRole('tablist', { name: /estado de almacén/i })
    expect(within(tabs).getByRole('tab', { name: /Todas 204/ })).toBeTruthy()
    expect(within(tabs).getByRole('tab', { name: /Pendiente 150/ })).toBeTruthy()
    expect(within(tabs).getByRole('tab', { name: /Con observaciones 12/ })).toBeTruthy()
  })

  it('la búsqueda viaja al servidor y vuelve a la primera página', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response([order(1, 'Pendiente')]))
    vi.stubGlobal('fetch', fetchMock)
    const person = userEvent.setup()

    renderPage()
    await screen.findByRole('tablist', { name: /estado de almacén/i })

    await person.type(
      screen.getByRole('searchbox', { name: /Buscar órdenes en almacén/i }),
      'chacra{Enter}',
    )

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([url]) => String(url))
      expect(urls.some((url) => url.includes('search=chacra'))).toBe(true)
    })
    const last = String(fetchMock.mock.calls.at(-1)?.[0])
    expect(last).toContain('page=1')
  })

  it('filtrar por estado pide ese estado al servidor', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response([order(1, 'Pendiente')]))
    vi.stubGlobal('fetch', fetchMock)
    const person = userEvent.setup()

    renderPage()
    const tabs = await screen.findByRole('tablist', { name: /estado de almacén/i })
    await person.click(within(tabs).getByRole('tab', { name: /Con observaciones/ }))

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([url]) => String(url))
      expect(urls.some((url) => url.includes('state=Con+observaciones'))).toBe(true)
    })
  })

  it('avanzar de página pide la siguiente al servidor', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response([order(1, 'Pendiente')]))
    vi.stubGlobal('fetch', fetchMock)
    const person = userEvent.setup()

    renderPage()
    await screen.findByRole('navigation', { name: /Paginación de almacén/i })
    await person.click(screen.getByRole('button', { name: /Siguiente/i }))

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([url]) => String(url))
      expect(urls.some((url) => url.includes('page=2'))).toBe(true)
    })
  })

  it('con una sola página no se dibuja el paginador', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, _init?: RequestInit) => response([order(1, 'Pendiente')], {
      meta: { page: 1, page_size: 25, total: 1, total_pages: 1, catalog_total: 1 },
    })))

    renderPage()
    await screen.findByRole('tablist', { name: /estado de almacén/i })
    expect(screen.queryByRole('navigation', { name: /Paginación de almacén/i })).toBeNull()
  })
})
