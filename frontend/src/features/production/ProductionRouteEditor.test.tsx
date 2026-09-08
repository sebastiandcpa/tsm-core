// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProductionRouteEditor } from './components/ProductionRouteEditor'
import type { ProductionRouteConfiguration } from './types'

const catalog = [
  { id: 1, code: 'hab', name: 'Habilitado' },
  { id: 2, code: 'arm', name: 'Armado' },
]

function configuration(weights: [number, number]): ProductionRouteConfiguration {
  const steps = catalog.map((process, index) => ({
    process_id: process.id,
    code: process.code,
    name: process.name,
    order: index,
    weight: weights[index],
  }))
  return {
    mode: 'MANUAL',
    schema_ready: true,
    state: 'DRAFT',
    route_id: 9,
    code: 'OTM-77',
    name: 'Ruta manual',
    steps,
    total_weight: weights[0] + weights[1],
    active_version: null,
    draft_version: {
      id: 10,
      number: 1,
      state: 'BORRADOR',
      total_weight: weights[0] + weights[1],
      steps,
    },
    active_route_code: null,
    executable: false,
    locked: false,
    lock_reason: null,
    catalog,
  }
}

function json(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ProductionRouteEditor', () => {
  it('saves a partial draft without normalizing and keeps activation disabled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { state: 'BORRADOR' } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<ProductionRouteEditor orderId={77} orderNumber="2026-0077"
      configuration={configuration([35.25, 44.7])} returnFocus={null}
      onChanged={() => undefined} onClose={() => undefined} />)

    expect(screen.getByText('79.95%')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Activar ruta' }).hasAttribute('disabled')).toBe(true)
    await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/production/orders/77/route',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          name: 'Ruta manual',
          steps: [
            { process_id: 1, weight: '35.25' },
            { process_id: 2, weight: '44.70' },
          ],
        }),
      }),
    )
  })

  it('persists the visible order before activating an exact 100 percent route', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { state: 'PUBLICADA' } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    const onClose = vi.fn()
    render(<ProductionRouteEditor orderId={77} orderNumber="2026-0077"
      configuration={configuration([60, 40])} returnFocus={null}
      onChanged={() => undefined} onClose={onClose} />)

    await actor.click(screen.getAllByRole('button', { name: 'Bajar' })[0])
    await actor.click(screen.getByRole('button', { name: 'Activar ruta' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const draft = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(draft.steps).toEqual([
      { process_id: 2, weight: '40.00' },
      { process_id: 1, weight: '60.00' },
    ])
    expect(fetchMock.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([
      ['/api/v1/production/orders/77/route', 'PUT'],
      ['/api/v1/production/orders/77/route/activate', 'POST'],
    ])
    expect(onClose).toHaveBeenCalled()
  })

  it('blocks both persistence and activation when the visible total exceeds 100', async () => {
    const actor = userEvent.setup()
    render(<ProductionRouteEditor orderId={77} orderNumber="2026-0077"
      configuration={configuration([60, 40])} returnFocus={null}
      onChanged={() => undefined} onClose={() => undefined} />)

    const weight = screen.getByLabelText('Peso de Armado')
    await actor.clear(weight)
    await actor.type(weight, '50.01')

    expect(screen.getByText('110.01%')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Guardar borrador' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Activar ruta' }).hasAttribute('disabled')).toBe(true)
  })

  it('shows total and remaining as separate Decimal-safe values', async () => {
    const actor = userEvent.setup()
    render(<ProductionRouteEditor orderId={77} orderNumber="2026-0077"
      configuration={configuration([35.25, 44.7])} returnFocus={null}
      onChanged={() => undefined} onClose={() => undefined} />)

    expect(screen.getByText('20.05%')).toBeTruthy()

    const weight = screen.getByLabelText('Peso de Armado')
    await actor.clear(weight)
    await actor.type(weight, '64.75')
    expect(screen.getByText('0.00%')).toBeTruthy()

    await actor.clear(weight)
    await actor.type(weight, '90.00')
    expect(screen.getByText('-25.25%')).toBeTruthy()
  })

  it('removes an unchecked process from the ordered draft payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { state: 'BORRADOR' } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<ProductionRouteEditor orderId={77} orderNumber="2026-0077"
      configuration={configuration([60, 40])} returnFocus={null}
      onChanged={() => undefined} onClose={() => undefined} />)

    await actor.click(screen.getByRole('checkbox', { name: /Armado/ }))
    expect(screen.queryByLabelText('Peso de Armado')).toBeNull()
    await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const payload = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(payload.steps).toEqual([{ process_id: 1, weight: '60.00' }])
  })

  it('closes with Escape and restores focus to its launcher', async () => {
    const launcher = document.createElement('button')
    launcher.textContent = 'Abrir editor'
    document.body.appendChild(launcher)
    launcher.focus()
    const onClose = vi.fn()
    const actor = userEvent.setup()
    const { unmount } = render(<ProductionRouteEditor orderId={77} orderNumber="2026-0077"
      configuration={configuration([60, 40])} returnFocus={launcher}
      onChanged={() => undefined} onClose={onClose} />)

    await actor.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
    unmount()
    expect(document.activeElement).toBe(launcher)
    launcher.remove()
  })
})
