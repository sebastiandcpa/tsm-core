// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrderFormPage } from './OrderFormPage'

/**
 * La anticipación del aviso de vencimiento se edita junto a la OT, pero es un
 * recurso aparte (docs/NOTIFICATIONS_CONTRACT.md §2.7): se guarda primero y no
 * versiona la OT.
 */

const order = {
  id: 7,
  number: '2026-0133',
  client: 'MORA HOUSE CONSTRUCTOR S.A.C.',
  description: 'ADECUACION EN POSTES',
  dates: { start: '2026-09-11', end: '2026-09-13' },
  status: 'No Empezado',
  version: 4,
}

const reminder = {
  order_id: 7, fin_doc: '2026-10-15', fin_doc_uncertain: false, enabled: true, days: null,
  effective_days: 3, default_days: 3, source: 'DEFAULT', updated_at: null, updated_by: null,
}

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stub(edit: boolean, reminderStatus = 200) {
  const calls: { url: string; method: string; body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null })
    if (url.endsWith('/due-reminder') && method === 'PUT') return respond({ data: { ...reminder, days: 5, source: 'ORDER' } })
    if (url.endsWith('/due-reminder')) {
      if (reminderStatus !== 200) return respond({ error: { code: 'NOTIFICATIONS_SCHEMA_REQUIRED', message: 'Falta la revisión.' } }, reminderStatus)
      return respond({ data: reminder, capabilities: { edit } })
    }
    return respond({ data: order })
  }))
  return calls
}

function renderEditForm() {
  render(
    <MemoryRouter initialEntries={[`/orders/${order.number}/edit`]}>
      <Routes>
        <Route path="/orders/:orderId/edit" element={<OrderFormPage mode="edit" />} />
        <Route path="/orders/:orderId" element={<p>Detalle</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('aviso de vencimiento en Editar OT', () => {
  it('guarda la anticipación antes que la OT', async () => {
    const calls = stub(true)
    const actor = userEvent.setup({ delay: null })
    renderEditForm()
    const days = await screen.findByLabelText('Días de anticipación') as HTMLInputElement
    expect(days.placeholder).toBe('3 (por defecto)')
    expect(screen.getByText(/Fin doc\. 15\/10\/2026/)).toBeTruthy()
    await actor.type(days, '5')
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Detalle')).toBeTruthy()

    const put = calls.findIndex((call) => call.method === 'PUT')
    const patch = calls.findIndex((call) => call.method === 'PATCH')
    expect(calls[put]).toMatchObject({ url: '/api/v1/orders/7/due-reminder', body: { enabled: true, days: 5 } })
    expect(put).toBeLessThan(patch)
  })

  it('no toca el aviso si no cambió', async () => {
    const calls = stub(true)
    const actor = userEvent.setup({ delay: null })
    renderEditForm()
    await screen.findByLabelText('Días de anticipación')
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Detalle')).toBeTruthy()
    expect(calls.some((call) => call.method === 'PUT')).toBe(false)
  })

  it('rechaza una anticipación fuera de 0–60 sin guardar nada', async () => {
    const calls = stub(true)
    const actor = userEvent.setup({ delay: null })
    renderEditForm()
    const days = await screen.findByLabelText('Días de anticipación') as HTMLInputElement
    await actor.type(days, '61')
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    // El propio campo lo impide antes de enviar; el formulario lo vuelve a comprobar.
    expect(days.validity.rangeOverflow).toBe(true)
    expect(calls.some((call) => call.method === 'PUT' || call.method === 'PATCH')).toBe(false)
  })

  it('sin permiso de edición del aviso o sin la migración, la sección no aparece', async () => {
    stub(false)
    renderEditForm()
    await screen.findByRole('button', { name: 'Guardar cambios' })
    await waitFor(() => expect(screen.queryByText('Aviso de vencimiento')).toBeNull())
    cleanup()

    stub(true, 409)
    renderEditForm()
    await screen.findByRole('button', { name: 'Guardar cambios' })
    await waitFor(() => expect(screen.queryByLabelText('Días de anticipación')).toBeNull())
  })
})
