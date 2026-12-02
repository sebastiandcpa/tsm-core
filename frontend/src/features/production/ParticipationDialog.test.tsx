// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ParticipationDialog } from './components/ParticipationDialog'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function stub() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('/api/v1/production/personnel')) {
      const search = new URL(url, 'http://test').searchParams.get('search') ?? ''
      const all = [{ id: 1, name: 'Ana Torres' }, { id: 2, name: 'Luis Pérez' }, { id: 3, name: 'Marta Díaz' }]
      return json({ data: all.filter(person => person.name.toLowerCase().includes(search.toLowerCase())) })
    }
    if (url.endsWith('/participaciones') && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { people: Array<{ personnel_id: number; quantity: number }> }
      const names: Record<number, string> = { 1: 'Ana Torres', 2: 'Luis Pérez', 3: 'Marta Díaz' }
      return json({ data: { date: '2026-12-02', row_id: '101', people: body.people.map(person => ({ ...person, name: names[person.personnel_id], active: true })) } })
    }
    return json({ error: { message: 'no' } }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const row = { id: '101', code: 'M-6', description: 'Placa base', quantity: 4 }

describe('ParticipationDialog', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('searches production personnel, adds several people with their pieces and saves them for the code', async () => {
    const fetchMock = stub()
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(<ParticipationDialog orderId={7} lotId={9} date="2026-12-02" dateLabel="02/12/2026" row={row}
      people={[{ personnel_id: 2, name: 'Luis Pérez', active: true, quantity: 1 }]} onSaved={onSaved} onClose={() => {}} />)

    // Luis ya está en el código, así que no vuelve a ofrecerse en la lista.
    const results = screen.getByRole('list', { name: 'Personal disponible' })
    await waitFor(() => expect(within(results).getByRole('button', { name: /Ana Torres/ })).toBeTruthy())
    expect(within(results).queryByRole('button', { name: /Luis Pérez/ })).toBeNull()

    await user.type(screen.getByRole('searchbox'), 'mar')
    await waitFor(() => expect(within(results).queryByRole('button', { name: /Ana Torres/ })).toBeNull())
    await user.click(within(results).getByRole('button', { name: /Marta Díaz/ }))

    // Por defecto todas las piezas del código; se ajusta a lo que trabajó.
    const pieces = screen.getByRole('spinbutton', { name: 'Piezas de Marta Díaz' }) as HTMLInputElement
    expect(pieces.value).toBe('4')
    await user.clear(pieces)
    await user.type(pieces, '5')
    expect(screen.getByRole('alert').textContent).toContain('entre 1 y 4')
    expect((screen.getByRole('button', { name: 'Guardar personal' }) as HTMLButtonElement).disabled).toBe(true)
    await user.clear(pieces)
    await user.type(pieces, '3')

    await user.click(screen.getByRole('button', { name: 'Guardar personal' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls.find(([, request]) => request?.method === 'PUT')!
    expect(String(url)).toBe('/api/v1/production/orders/7/packing-lists/9/participaciones')
    expect(JSON.parse(String(init!.body))).toEqual({ date: '2026-12-02', row_id: '101', people: [
      { personnel_id: 2, quantity: 1 }, { personnel_id: 3, quantity: 3 }] })
    expect(onSaved.mock.calls[0][0].map((person: { name: string }) => person.name)).toEqual(['Luis Pérez', 'Marta Díaz'])
  })

  it('removes a person from the code before saving', async () => {
    const fetchMock = stub()
    const user = userEvent.setup()
    render(<ParticipationDialog orderId={7} lotId={9} date="2026-12-02" dateLabel="02/12/2026" row={row}
      people={[{ personnel_id: 1, name: 'Ana Torres', active: true, quantity: 4 }, { personnel_id: 2, name: 'Luis Pérez', active: true, quantity: 2 }]}
      onSaved={() => {}} onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Quitar a Ana Torres' }))
    await user.click(screen.getByRole('button', { name: 'Guardar personal' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, request]) => request?.method === 'PUT')).toBe(true))
    const [, init] = fetchMock.mock.calls.find(([, request]) => request?.method === 'PUT')!
    expect(JSON.parse(String(init!.body)).people).toEqual([{ personnel_id: 2, quantity: 2 }])
  })
})
