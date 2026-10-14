// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { DataMemoryRouter } from '../test/DataMemoryRouter'
import { AppShell } from './layouts/AppShell'
import { OrderFormPage } from '../features/orders/OrderFormPage'

const user = { id: 1, display_name: 'Revisión local', roles: [], permissions: ['ot.view', 'ot.create'] }
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
function setup(shell = false) {
  const content = <Routes><Route path="/orders/new" element={<OrderFormPage mode="create" />} />
    <Route path="/orders/:id" element={<h1>OT guardada</h1>} /></Routes>
  render(<DataMemoryRouter initialEntries={['/orders/new']}>{shell ? <AppShell user={user}>{content}</AppShell> : content}</DataMemoryRouter>)
  return userEvent.setup({ delay: null })
}
function pendingUnload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('bloquea todos los campos de OT durante el guardado, conserva los datos al fallar y permite reintentar', async () => {
  const pending = deferred<Response>()
  const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response({ data: { number: '2026-0010' } }))
  vi.stubGlobal('fetch', fetchMock)
  const actor = setup()
  const client = screen.getByLabelText('Cliente') as HTMLInputElement
  fireEvent.change(screen.getByLabelText('Código OT'), { target: { value: '2026-0010' } })
  fireEvent.change(client, { target: { value: 'Cliente conservado' } })
  await actor.click(screen.getByRole('button', { name: 'Crear OT' }))
  expect(client.matches(':disabled')).toBe(true)
  expect(screen.getByRole('button', { name: 'Crear OT sin documento' }).matches(':disabled')).toBe(true)
  await actor.type(client, ' Edición tardía')
  expect(client.value).toBe('Cliente conservado')
  await actor.click(screen.getByRole('button', { name: 'Guardando…' }))
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await actor.click(screen.getByRole('link', { name: 'Cancelar' }))
  expect(await screen.findByRole('dialog', { name: 'Guardado en curso' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Descartar cambios y salir' })).toBeNull()
  await actor.click(screen.getByRole('button', { name: 'Volver al formulario' }))
  await act(async () => pending.resolve(response({ error: { code: 'UNAVAILABLE', message: 'No se pudo guardar ahora.' } }, 503)))
  await waitFor(() => expect(client.matches(':disabled')).toBe(false))
  expect(client.value).toBe('Cliente conservado')
  expect(pendingUnload()).toBe(true)
  await actor.click(screen.getByRole('button', { name: 'Crear OT' }))
  expect(await screen.findByRole('heading', { name: 'OT guardada' })).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(pendingUnload()).toBe(false)
})

it.each(['barra', 'cuenta móvil'])('consulta los cambios antes de cerrar sesión desde %s y mantiene la protección si el cierre falla', async (entry) => {
  const pending = deferred<Response>()
  const logout = vi.fn(() => pending.promise)
  vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/auth/logout') ? logout() : Promise.resolve(response({ data: [] }))))
  const actor = setup(true)
  const client = screen.getByLabelText('Cliente') as HTMLInputElement
  fireEvent.change(client, { target: { value: 'Trabajo pendiente' } })
  async function leave() {
    if (entry === 'cuenta móvil') {
      await actor.click(screen.getByRole('button', { name: /^Tu perfil:/ }))
      await actor.click(within(screen.getByRole('dialog', { name: 'Tu perfil' })).getByRole('button', { name: 'Cerrar sesión' }))
    } else await actor.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
  }
  await leave()
  expect(await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })).toBeTruthy()
  expect(logout).not.toHaveBeenCalled()
  await actor.keyboard('{Escape}')
  expect(client.value).toBe('Trabajo pendiente')
  expect(pendingUnload()).toBe(true)
  await leave()
  await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
  expect(logout).toHaveBeenCalledTimes(1)
  await act(async () => pending.resolve(response({ error: { code: 'NETWORK', message: 'No se pudo cerrar sesión.' } }, 503)))
  expect(await screen.findByText('No se pudo cerrar sesión.')).toBeTruthy()
  expect(client.value).toBe('Trabajo pendiente')
  expect(pendingUnload()).toBe(true)
})
