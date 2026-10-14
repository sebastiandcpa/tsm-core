// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { useUnsavedChanges } from './useUnsavedChanges'
import { PendingChangesProvider, usePendingChanges } from './PendingChanges'

function Form() {
  const [text, setText] = useState('')
  const navigate = useNavigate()
  const { allowNavigation, navigationPrompt } = useUnsavedChanges(text !== '')
  return <>{navigationPrompt}<label>Contenido<input value={text} onChange={(event) => setText(event.target.value)} /></label>
    <Link to="/list">Volver</Link>
    <button onClick={() => { allowNavigation(); navigate('/saved') }}>Guardar</button>
  </>
}

function setup() {
  const router = createMemoryRouter([
    { path: '/edit', element: <Form /> },
    { path: '/list', element: <h1>Listado</h1> },
    { path: '/saved', element: <h1>Guardado</h1> },
  ], { initialEntries: ['/list', '/edit'] })
  render(<RouterProvider router={router} />)
  return { router, actor: userEvent.setup() }
}

afterEach(cleanup)

describe('protección de cambios pendientes', () => {
  it('permite salir sin preguntar cuando el formulario no cambió', async () => {
    const { actor } = setup()
    await actor.click(screen.getByRole('link', { name: 'Volver' }))
    expect(await screen.findByRole('heading', { name: 'Listado' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('conserva el texto al continuar editando y descarta solo al elegir salir', async () => {
    const { actor } = setup()
    await actor.type(screen.getByLabelText('Contenido'), 'Trabajo pendiente')
    await actor.click(screen.getByRole('link', { name: 'Volver' }))
    expect(await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect((screen.getByLabelText('Contenido') as HTMLInputElement).value).toBe('Trabajo pendiente')
    await actor.click(screen.getByRole('link', { name: 'Volver' }))
    await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
    expect(await screen.findByRole('heading', { name: 'Listado' })).toBeTruthy()
  })

  it('bloquea Atrás y Escape conserva el formulario', async () => {
    const { router, actor } = setup()
    await actor.type(screen.getByLabelText('Contenido'), 'Pendiente')
    await router.navigate(-1)
    await screen.findByRole('dialog')
    await actor.keyboard('{Escape}')
    expect(router.state.location.pathname).toBe('/edit')
    expect((screen.getByLabelText('Contenido') as HTMLInputElement).value).toBe('Pendiente')
  })

  it('protege la recarga solo mientras hay cambios', async () => {
    const { actor } = setup()
    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)
    await actor.type(screen.getByLabelText('Contenido'), 'Pendiente')
    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
    await actor.clear(screen.getByLabelText('Contenido'))
    const reverted = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(reverted)
    expect(reverted.defaultPrevented).toBe(false)
  })

  it('el guardado correcto navega directamente al resultado', async () => {
    const { actor } = setup()
    await actor.type(screen.getByLabelText('Contenido'), 'Completo')
    await actor.click(screen.getByRole('button', { name: /^Guardar$/ }))
    expect(await screen.findByRole('heading', { name: 'Guardado' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('autoriza acciones locales sin desactivar la protección de las siguientes ediciones', async () => {
    function Draft() {
      const [text, setText] = useState('')
      const { requestAction, navigationPrompt } = useUnsavedChanges(Boolean(text))
      return <>{navigationPrompt}<label>Dato<input value={text} onChange={event => setText(event.target.value)} /></label>
        <button onClick={() => requestAction(() => setText(''))}>Cambiar día</button></>
    }
    const router = createMemoryRouter([{ path: '/', element: <Draft /> }])
    render(<RouterProvider router={router} />)
    const actor = userEvent.setup()
    await actor.type(screen.getByLabelText('Dato'), 'Primera jornada')
    await actor.click(screen.getByRole('button', { name: 'Cambiar día' }))
    await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
    expect((screen.getByLabelText('Dato') as HTMLInputElement).value).toBe('')
    await actor.type(screen.getByLabelText('Dato'), 'Segunda jornada')
    await actor.click(screen.getByRole('button', { name: 'Cambiar día' }))
    expect(await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })).toBeTruthy()
  })

  it('una salida global libera el aviso nativo solo después de autorizar la salida', async () => {
    function GuardedForm() {
      const { navigationPrompt } = useUnsavedChanges(true)
      const shared = usePendingChanges()!
      return <>{navigationPrompt}<button onClick={() => shared.requestAction(() => shared.allowNavigation())}>Cerrar sesión</button></>
    }
    const router = createMemoryRouter([{ path: '/', element: <PendingChangesProvider><GuardedForm /></PendingChangesProvider> }])
    render(<RouterProvider router={router} />)
    const actor = userEvent.setup()
    await actor.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const before = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(before)
    expect(before.defaultPrevented).toBe(true)
    await actor.click(screen.getByRole('button', { name: 'Descartar cambios y salir' }))
    const after = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
