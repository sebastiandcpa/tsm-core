// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { orderEditPath, orderPath, productionOrderPath, useOrderRef, warehouseOrderPath } from './orderRef'

function json(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function Probe() {
  const location = useLocation()
  const { id, loading, error } = useOrderRef(orderPath)
  return <>
    <span data-testid="pathname">{location.pathname}</span>
    <span data-testid="id">{id === null ? '' : String(id)}</span>
    <span data-testid="state">{error ? 'error' : loading ? 'loading' : 'ready'}</span>
  </>
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes><Route path="/orders/:orderId" element={<Probe />} /></Routes>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('Constructores de URL de una OT', () => {
  it('usan el número de OT, nunca la clave interna', () => {
    expect(orderPath('2026-0010')).toBe('/orders/2026-0010')
    expect(orderEditPath('2026-0010')).toBe('/orders/2026-0010/edit')
    expect(productionOrderPath('2026-0010')).toBe('/production/orders/2026-0010')
    expect(warehouseOrderPath('2026-0010')).toBe('/warehouse/orders/2026-0010')
  })
})


describe('Resolución de la referencia de la URL', () => {
  it('resuelve el número de OT a su clave interna sin mover la URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { id: 90, number: '2026-0010' } }))
    vi.stubGlobal('fetch', fetchMock)
    renderAt('/orders/2026-0010')

    await waitFor(() => expect(screen.getByTestId('id').textContent).toBe('90'))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/orders/2026-0010/identity')
    expect(screen.getByTestId('pathname').textContent).toBe('/orders/2026-0010')
  })

  it('una URL antigua por id se reemplaza por la canónica', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: { id: 90, number: '2026-0010' } })))
    renderAt('/orders/90')

    await waitFor(() => expect(screen.getByTestId('pathname').textContent).toBe('/orders/2026-0010'))
    expect(screen.getByTestId('id').textContent).toBe('90')
  })

  it('un enlace antiguo sigue abriendo la OT aunque falle la resolución', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: { code: 'X', message: 'no' } }, 500)))
    renderAt('/orders/90')

    // La clave interna ya venía en la URL: la pantalla funciona, sólo se queda
    // sin reescribir la barra de direcciones.
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ready'))
    expect(screen.getByTestId('id').textContent).toBe('90')
  })

  it('un número de OT inexistente no abre nada', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      json({ error: { code: 'ORDER_NOT_FOUND', message: 'La orden solicitada no existe.' } }, 404),
    ))
    renderAt('/orders/2026-9999')

    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('error'))
    expect(screen.getByTestId('id').textContent).toBe('')
  })
})
