// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrderFormPage } from '../features/orders/OrderFormPage'
import { RequirementFormPage } from '../features/requirements/RequirementFormPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('salida de formularios operativos', () => {
  it.each([
    ['OT', <OrderFormPage mode="create" />, 'Cliente', '/orders'],
    ['requerimiento', <RequirementFormPage mode="create" />, 'Número', '/requirements'],
  ] as const)('conserva los cambios de %s al cancelar una salida accidental', async (_name, form, field, destination) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [] }), {
      headers: { 'Content-Type': 'application/json' },
    })))
    const router = createMemoryRouter([
      { path: '/form', element: form },
      { path: destination, element: <h1>Listado</h1> },
    ], { initialEntries: ['/form'] })
    render(<RouterProvider router={router} />)
    const actor = userEvent.setup({ delay: null })
    await actor.type(screen.getByLabelText(field, { exact: true }), 'Cambio pendiente')
    await actor.click(screen.getByRole('link', { name: 'Cancelar' }))
    await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })
    await actor.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect((screen.getByLabelText(field, { exact: true }) as HTMLInputElement).value).toBe('Cambio pendiente')
    await actor.click(screen.getByRole('link', { name: 'Cancelar' }))
    await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
    expect(await screen.findByRole('heading', { name: 'Listado' })).toBeTruthy()
  })
})
