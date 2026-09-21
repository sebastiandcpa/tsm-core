// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderFormPage } from './OrderFormPage'

/**
 * Reprogramar el término exige una explicación; corregir el inicio permite una
 * nota opcional. En ambos casos el formulario conserva visible la fecha previa.
 */

const order = {
  id: 7,
  number: '2026-0133',
  client: 'MORA HOUSE CONSTRUCTOR S.A.C.',
  description: 'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV.',
  dates: { start: '2026-09-11', end: '2026-09-13' },
  status: 'No Empezado',
  version: 4,
}

let sent: Array<Record<string, unknown>> = []
let responseOrder: Record<string, unknown> = order

beforeEach(() => {
  sent = []
  responseOrder = order
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') sent.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify({ data: responseOrder }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })
  }))
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement

async function renderEditForm(expectedEnd = '2026-09-13') {
  render(
    <MemoryRouter initialEntries={[`/orders/${order.number}/edit`]}>
      <Routes>
        <Route path="/orders/:orderId/edit" element={<OrderFormPage mode="edit" />} />
        <Route path="/orders/:orderId" element={<p>Detalle</p>} />
      </Routes>
    </MemoryRouter>,
  )
  await waitFor(() => expect(field('Término de fabricación').value).toBe(expectedEnd))
  return userEvent.setup({ delay: null })
}

async function retype(actor: ReturnType<typeof userEvent.setup>, label: string, value: string) {
  await actor.clear(field(label))
  await actor.type(field(label), value)
}

describe('motivo del cambio de fecha', () => {
  it('muestra el regreso como botón al final de la cabecera', async () => {
    await renderEditForm()

    const header = screen.getByRole('heading', { name: 'Editar OT' }).closest('header') as HTMLElement
    const back = within(header).getByRole('link', { name: 'Volver a la OT' })

    expect(back.classList.contains('button--secondary')).toBe(true)
    expect(header.lastElementChild).toBe(back)
  })

  it('no pide motivo mientras las fechas no se muevan', async () => {
    const actor = await renderEditForm()

    await retype(actor, 'Estructura / descripción', 'Otra descripción')

    expect(screen.queryByLabelText(/^Motivo/)).toBeNull()
  })

  it('pide el motivo en cuanto se mueve la fecha de término', async () => {
    const actor = await renderEditForm()

    await retype(actor, 'Término de fabricación', '2026-09-16')

    const reason = await screen.findByLabelText('Motivo de la reprogramación')
    expect(reason.hasAttribute('required')).toBe(true)
    // La fecha anterior se nombra: es la que el motivo está explicando.
    expect(screen.getByText(/2026-09-13/)).toBeTruthy()
  })

  it('distingue corregir el inicio de reprogramar el término', async () => {
    const actor = await renderEditForm()

    await retype(actor, 'Inicio de fabricación', '2026-09-10')

    expect(screen.getByLabelText('Motivo del cambio de fecha').hasAttribute('required')).toBe(false)
    expect(screen.queryByLabelText('Motivo de la reprogramación')).toBeNull()
  })

  it('envía el motivo al servidor junto al cambio', async () => {
    const actor = await renderEditForm()

    await retype(actor, 'Término de fabricación', '2026-09-16')
    await actor.type(
      await screen.findByLabelText('Motivo de la reprogramación'),
      'Ampliación de alcance autorizada por el cliente.',
    )
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].motivo).toBe('Ampliación de alcance autorizada por el cliente.')
    expect(sent[0].fecha_termino).toBe('2026-09-16')
    expect(sent[0].expected_version).toBe(4)
  })

  it('deja de pedirlo si la fecha vuelve a su valor original', async () => {
    const actor = await renderEditForm()

    await retype(actor, 'Término de fabricación', '2026-09-16')
    expect(await screen.findByLabelText('Motivo de la reprogramación')).toBeTruthy()

    await retype(actor, 'Término de fabricación', '2026-09-13')

    await waitFor(() => expect(screen.queryByLabelText(/^Motivo/)).toBeNull())
  })

  it('permite dejar el término vacío sin exigir motivo', async () => {
    const actor = await renderEditForm()

    await actor.clear(field('Término de fabricación'))
    const reason = await screen.findByLabelText('Motivo del cambio de fecha')

    expect(reason.hasAttribute('required')).toBe(false)
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].fecha_termino).toBe('')
  })

  it('abre con el inicio configurado y el término documental vacío', async () => {
    responseOrder = {
      ...order,
      fechas: {
        fecha_inicio_fabricacion_configurada: '2026-09-09',
        fecha_fin_fabricacion_configurada: null,
      },
    }

    await renderEditForm('')

    expect(field('Inicio de fabricación').value).toBe('2026-09-09')
    expect(field('Término de fabricación').value).toBe('')
  })
})
