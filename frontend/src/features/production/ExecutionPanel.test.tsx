// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExecutionPanel } from './components/ExecutionPanel'

const execution = {
  progress_id: 903,
  component_code: 'M-6',
  process_name: 'Soldadura',
  state: 'EN_EJECUCION',
  required_quantity: 3,
  completed_quantity: 1,
  packing_list_version: 7,
  assignments: [{ id: 31, personnel_id: 8, personnel_name: 'Miguel Muñoz', role: 'RESPONSABLE', state: 'ACTIVA' }],
  sessions: [{ id: 44, assignment_id: 31, state: 'ABIERTA', started_at: '2026-09-08T14:32:00Z', ended_at: null, observation: null }],
  events: [],
  next_event_cursor: null,
  incidents: [],
  capabilities: { edit: true, assign: true, incident: true },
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

describe('ExecutionPanel progressive operation workflow', () => {
  it('keeps incident fields hidden until requested and collapsing does not mutate', async () => {
    const fetchMock = vi.fn(async () => json({ data: execution }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<ExecutionPanel progressId={903} onChanged={() => undefined} onClose={() => undefined} />)

    await screen.findByRole('heading', { name: 'M-6 · Soldadura' })
    const incidence = screen.getByRole('switch', { name: 'Registrar incidencia' })
    expect(screen.queryByLabelText('Descripción')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await actor.click(incidence)
    expect(screen.getByLabelText('Descripción')).toBeTruthy()
    await actor.type(screen.getByLabelText('Descripción'), 'Falta de material')
    await actor.click(incidence)

    expect(screen.queryByLabelText('Descripción')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('loads personnel only when assignment opens and preserves the assign command contract', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/v1/production/progress/903/execution') return json({ data: execution })
      if (url === '/api/v1/production/personnel?search=') return json({ data: [{ id: 12, name: 'Rosa Quispe' }] })
      if (url.endsWith('/commands/assign') && init?.method === 'POST') return json({ data: execution })
      throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<ExecutionPanel progressId={903} onChanged={() => undefined} onClose={() => undefined} />)

    await screen.findByRole('heading', { name: 'M-6 · Soldadura' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await actor.click(screen.getByRole('button', { name: '+ Asignar personal' }))
    await screen.findByRole('option', { name: 'Rosa Quispe' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await actor.selectOptions(screen.getByLabelText('Persona'), '12')
    await actor.click(screen.getByRole('button', { name: 'Asignar' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(String(fetchMock.mock.calls[2][0])).toBe('/api/v1/production/progress/903/commands/assign')
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toMatchObject({ expected_version: 7, personnel_id: 12, role: 'RESPONSABLE' })
  })

  it('registers quantity against the exact active session', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => (
      init?.method === 'POST' ? json({ data: { ...execution, completed_quantity: 3 } }) : json({ data: execution })
    ))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    const onChanged = vi.fn()
    render(<ExecutionPanel progressId={903} onChanged={onChanged} onClose={() => undefined} />)

    await screen.findByRole('heading', { name: 'M-6 · Soldadura' })
    await actor.type(screen.getByLabelText('Cantidad a registrar'), '2')
    await actor.click(screen.getByRole('button', { name: 'Registrar avance' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce())
    expect(String(fetchMock.mock.calls[1][0])).toBe('/api/v1/production/progress/903/commands/record')
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ expected_version: 7, quantity_delta: 2, session_id: 44 })
  })

  it('keeps mutation controls out of read-only execution details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: {
      ...execution,
      capabilities: { edit: false, assign: false, incident: false },
    } })))
    render(<ExecutionPanel progressId={903} onChanged={() => undefined} onClose={() => undefined} />)

    expect(await screen.findByText('Modo consulta. Tu cuenta no puede registrar fabricación.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Registrar avance' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Finalizar proceso' })).toBeNull()
    expect(screen.queryByRole('switch', { name: 'Registrar incidencia' })).toBeNull()
  })

  it('requires explicit confirmation before finalizing an eligible process', async () => {
    const completeExecution = { ...execution, completed_quantity: 3 }
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => (
      init?.method === 'POST' ? json({ data: { ...completeExecution, state: 'COMPLETADO' } }) : json({ data: completeExecution })
    ))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<ExecutionPanel progressId={903} onChanged={() => undefined} onClose={() => undefined} />)

    await screen.findByRole('heading', { name: 'M-6 · Soldadura' })
    await actor.click(screen.getByRole('button', { name: 'Finalizar proceso' }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await actor.click(screen.getByRole('button', { name: 'Confirmar finalización' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(String(fetchMock.mock.calls[1][0])).toBe('/api/v1/production/progress/903/commands/complete')
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ expected_version: 7, session_id: 44 })
  })
})
