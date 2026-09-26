// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfilePage } from './ProfilePage'

const PROFILE = {
  id: 17,
  nombre: 'Sebastian DC',
  username: 'sebastian',
  roles: ['administrador_sistema', 'calidad'],
  activo: true,
}

function response(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ProfilePage', () => {
  it('prioriza identidad, estado y datos esenciales sin el mosaico anterior', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ data: PROFILE })))
    const { container } = render(<MemoryRouter><ProfilePage /></MemoryRouter>)

    expect(await screen.findByRole('heading', { name: 'Sebastian DC' })).toBeTruthy()
    expect(screen.getByText('@sebastian · Administrador del sistema')).toBeTruthy()
    expect(screen.getByText('Activo')).toBeTruthy()
    expect(screen.getByText('#17')).toBeTruthy()
    expect(screen.getByText('Calidad')).toBeTruthy()
    expect(container.querySelector('.summary-strip')).toBeNull()
    expect(container.querySelector('.profile-meta-chips')).toBeNull()
  })

  it('habilita el cambio de contraseña sólo cuando cumple todos los requisitos', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ data: PROFILE }))
      .mockResolvedValueOnce(response({ success: true }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<MemoryRouter><ProfilePage /></MemoryRouter>)

    // La contraseña vive en su propia pestaña, fuera de la información general.
    const tab = await screen.findByRole('tab', { name: /^Cambiar contraseña/ })
    expect(screen.queryByLabelText('Contraseña actual')).toBeNull()
    await actor.click(tab)
    const current = await screen.findByLabelText('Contraseña actual')
    const next = screen.getByLabelText('Nueva contraseña')
    const confirmation = screen.getByLabelText('Confirmar nueva contraseña')
    const submit = screen.getByRole('button', { name: 'Actualizar contraseña' }) as HTMLButtonElement

    expect(submit.disabled).toBe(true)
    await actor.type(current, 'Anterior1!')
    await actor.type(next, 'NuevaClave1!')
    await actor.type(confirmation, 'NuevaClave1!')
    expect(screen.getByText('Excelente')).toBeTruthy()
    expect(screen.getAllByRole('listitem').filter((item) => item.classList.contains('is-met'))).toHaveLength(5)
    expect(submit.disabled).toBe(false)

    await actor.click(submit)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Contraseña actualizada correctamente.')).toBeTruthy()
  })

  it('al salir de la pestaña de contraseña no conserva lo escrito', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ data: PROFILE })))
    const actor = userEvent.setup()
    render(<MemoryRouter><ProfilePage /></MemoryRouter>)
    await actor.click(await screen.findByRole('tab', { name: /^Cambiar contraseña/ }))
    await actor.type(screen.getByLabelText('Contraseña actual'), 'Secreta1!')
    await actor.click(screen.getByRole('tab', { name: /^Información general/ }))
    expect(screen.getByLabelText('Nombre')).toBeTruthy()
    await actor.click(screen.getByRole('tab', { name: /^Cambiar contraseña/ }))
    expect((screen.getByLabelText('Contraseña actual') as HTMLInputElement).value).toBe('')
  })

  it('?section=security abre directamente Cambiar contraseña', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ data: PROFILE })))
    render(<MemoryRouter initialEntries={['/profile?section=security']}><ProfilePage /></MemoryRouter>)
    const tab = await screen.findByRole('tab', { name: /^Cambiar contraseña/ })
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByLabelText('Contraseña actual')).toBeTruthy()
  })

  it('conserva roles con la respuesta parcial y confirma el guardado en una notificación', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ data: PROFILE }))
      .mockResolvedValueOnce(response({ data: { id: 17, nombre: 'Sebastian DC Jr.', username: 'sebastian' } }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    render(<MemoryRouter><ProfilePage /></MemoryRouter>)

    await screen.findByRole('heading', { name: 'Sebastian DC' })
    const save = screen.getByRole('button', { name: 'Guardar cambios' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    await actor.type(screen.getByLabelText('Nombre'), ' Jr.')
    expect(save.disabled).toBe(false)
    await actor.click(save)

    expect((await screen.findByRole('status')).textContent).toContain('Los cambios se hicieron correctamente.')
    expect(screen.getByRole('heading', { name: 'Sebastian DC Jr.' })).toBeTruthy()
    expect(screen.getByText('Administrador del sistema')).toBeTruthy()
    expect(screen.queryByText('No pudimos cargar esta vista')).toBeNull()
  })
  it('?section=support abre Ayuda y reportes con los reportes propios', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/v1/support/reports/mine')) {
        return response({ data: [{
          id: 3, type: 'LENTITUD', state: 'RESUELTO', description: 'La lista de OT tarda.',
          module: 'Órdenes de trabajo', path: '/orders', created_at: '2026-09-26T15:00:00Z',
          updated_at: '2026-09-26T16:00:00Z', response: 'Ya quedó.', responded_at: '2026-09-26T16:00:00Z',
          responded_by: { name: 'Admin' },
        }] })
      }
      return response({ data: PROFILE })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<MemoryRouter initialEntries={['/profile?section=support']}><ProfilePage /></MemoryRouter>)

    const tab = await screen.findByRole('tab', { name: /^Ayuda y reportes/ })
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('La lista de OT tarda.')).toBeTruthy()
    expect(screen.getByText('Ya quedó.')).toBeTruthy()
    expect(screen.getByText('Resuelto')).toBeTruthy()
  })
})
