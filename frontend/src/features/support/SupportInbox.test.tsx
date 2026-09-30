// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SupportInbox } from './SupportInbox'

const REPORT = {
  id: 12, type: 'PROBLEMA', state: 'NUEVO', description: 'No guarda el tareo del turno noche.',
  module: 'Tareo de producción', path: '/labor', created_at: '2026-09-26T14:00:00Z',
  updated_at: '2026-09-26T14:00:00Z', response: null, responded_at: null, responded_by: null,
  author: { id: 4, name: 'Luis Rojas' },
  context: {
    module: 'Tareo de producción', path: '/labor', viewport: { width: 390, height: 844 }, theme: 'light',
    recent_requests: [{ method: 'POST', path: '/api/v1/production/labor', status: 500, code: 'LABOR_FAILED', request_id: 'req-77', duration_ms: 812, at: '2026-09-26T14:00:00Z' }],
  },
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('bandeja de soporte', () => {
  it('muestra el contexto técnico y exige responder antes de cerrar', async () => {
    const patches: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body))
        patches.push(body)
        return json({ data: { ...REPORT, state: body.state, response: body.response } })
      }
      expect(String(input)).toContain('/api/v1/support/reports?state=NUEVO')
      return json({ data: [REPORT], meta: { limit: 30, next_before_id: null, counts: { NUEVO: 1, EN_REVISION: 0, RESUELTO: 0, DESCARTADO: 0 } } })
    }))
    const actor = userEvent.setup()
    render(<SupportInbox />)

    expect(await screen.findByText('No guarda el tareo del turno noche.')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Nuevos/ }).textContent).toContain('1')
    await actor.click(screen.getByRole('button', { name: 'Abrir' }))

    const dialog = screen.getByRole('dialog', { name: 'Algo no funciona · #12' })
    expect(within(dialog).getByText('req-77')).toBeTruthy()
    expect(within(dialog).getByText('500 · LABOR_FAILED')).toBeTruthy()

    await actor.selectOptions(within(dialog).getByLabelText('Estado'), 'RESUELTO')
    const save = within(dialog).getByRole('button', { name: 'Guardar y avisar' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText(/Respuesta para Luis Rojas/), 'Corregido en la versión de hoy.')
    expect(save.disabled).toBe(false)
    await actor.click(save)

    await waitFor(() => expect(patches).toEqual([{ state: 'RESUELTO', response: 'Corregido en la versión de hoy.' }]))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('sin la migración lo dice en vez de mostrar un error genérico', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: { code: 'SUPPORT_SCHEMA_REQUIRED', message: 'Falta 0071.' } }, 409)))
    render(<SupportInbox />)
    expect(await screen.findByText('El buzón todavía no está activo')).toBeTruthy()
  })
})
