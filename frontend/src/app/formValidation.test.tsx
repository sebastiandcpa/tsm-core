// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataMemoryRouter } from '../test/DataMemoryRouter'
import { OrderFormPage } from '../features/orders/OrderFormPage'
import { RequirementFormPage } from '../features/requirements/RequirementFormPage'

function setup(kind: 'order' | 'requirement') {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [] }), {
    headers: { 'Content-Type': 'application/json' },
  }))
  vi.stubGlobal('fetch', fetchMock)
  render(<DataMemoryRouter initialEntries={['/form']}><Routes>
    <Route path="/form" element={kind === 'order' ? <OrderFormPage mode="create" /> : <RequirementFormPage mode="create" />} />
  </Routes></DataMemoryRouter>)
  return { actor: userEvent.setup({ delay: null }), fetchMock }
}

function input(name: string | RegExp) { return screen.getByLabelText(name) as HTMLInputElement }

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('corrección accesible de formularios', () => {
  it('OT señala ambos datos obligatorios y enfoca el primero sin borrar lo escrito', async () => {
    const { actor, fetchMock } = setup('order')
    await actor.type(input('Estructura / descripción'), 'Una descripción que debe conservarse')
    await actor.click(screen.getByRole('button', { name: 'Crear OT' }))
    const summary = await screen.findByRole('alert')
    const code = input('Código OT')
    const client = input('Cliente')
    expect(document.activeElement).toBe(code)
    expect(code.getAttribute('aria-invalid')).toBe('true')
    expect(client.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(client.getAttribute('aria-describedby') || '')?.textContent).toContain('cliente')
    await actor.click(within(summary).getByRole('button', { name: 'Escribe el nombre del cliente.' }))
    expect(document.activeElement).toBe(client)
    await actor.type(client, 'Cliente corregido')
    expect(client.hasAttribute('aria-invalid')).toBe(false)
    expect(code.getAttribute('aria-invalid')).toBe('true')
    expect(input('Estructura / descripción').value).toBe('Una descripción que debe conservarse')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('OT muestra junto a la fecha un intervalo de fabricación inválido', async () => {
    const { actor, fetchMock } = setup('order')
    fireEvent.change(input('Código OT'), { target: { value: '2026-0010' } })
    fireEvent.change(input('Cliente'), { target: { value: 'Cliente de prueba' } })
    fireEvent.change(input('Inicio de fabricación'), { target: { value: '2026-10-20' } })
    fireEvent.change(input('Término de fabricación'), { target: { value: '2026-10-19' } })
    await actor.click(screen.getByRole('button', { name: 'Crear OT' }))
    expect(document.activeElement).toBe(input('Término de fabricación'))
    expect(input('Término de fabricación').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toContain('2026-10-20')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requerimientos marca solo la cantidad incorrecta de una fila', async () => {
    const { actor, fetchMock } = setup('requirement')
    fireEvent.change(input('Número'), { target: { value: 'REQ-010' } })
    fireEvent.change(input('Producto de la fila 1'), { target: { value: 'Plancha' } })
    fireEvent.change(input('Cantidad de la fila 1'), { target: { value: '0' } })
    await actor.click(screen.getByRole('button', { name: 'Guardar requerimiento' }))
    const quantity = input('Cantidad de la fila 1')
    expect(document.activeElement).toBe(quantity)
    expect(quantity.getAttribute('aria-invalid')).toBe('true')
    expect(input('Producto de la fila 1').hasAttribute('aria-invalid')).toBe(false)
    expect(input('Descripción de la fila 1').hasAttribute('aria-invalid')).toBe(false)
    const errorId = quantity.getAttribute('aria-describedby') || ''
    expect(document.getElementById(errorId)?.textContent).toContain('mayor que cero')
    const summary = screen.getByRole('alert')
    input('Número').focus()
    await actor.click(within(summary).getByRole('button', { name: /cantidad de la fila 1/ }))
    expect(document.activeElement).toBe(quantity)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requerimientos elimina referencias de error que ya no corresponden tras quitar una fila', async () => {
    const { actor } = setup('requirement')
    fireEvent.change(input('Número'), { target: { value: 'REQ-011' } })
    fireEvent.change(input('Producto de la fila 1'), { target: { value: 'Plancha' } })
    fireEvent.change(input('Cantidad de la fila 1'), { target: { value: '2' } })
    await actor.click(screen.getByRole('button', { name: 'Agregar producto' }))
    fireEvent.change(input('Producto de la fila 2'), { target: { value: 'Tubo' } })
    await actor.click(screen.getByRole('button', { name: 'Guardar requerimiento' }))
    expect(input('Cantidad de la fila 2').getAttribute('aria-invalid')).toBe('true')
    await actor.click(screen.getByRole('button', { name: 'Eliminar la fila 1' }))
    expect(screen.queryByRole('alert')).toBeNull()
    await actor.click(screen.getByRole('button', { name: 'Guardar requerimiento' }))
    expect(document.activeElement).toBe(input('Cantidad de la fila 1'))
    expect(screen.getByRole('alert').textContent).toContain('fila 1')
    expect(screen.getByRole('alert').textContent).not.toContain('fila 2')
  })
})
