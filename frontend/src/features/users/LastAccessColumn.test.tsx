// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { SettingsPage } from './SettingsPage'
import { formatRelativeBusinessTime } from '../../shared/businessTime'

/**
 * Último acceso en Administración → Usuarios.
 *
 * Es el inicio de sesión de la cuenta, no una señal de «en línea» ni la sesión
 * de fabricación de un operario. Una cuenta que nunca entró se dice así:
 * «Nunca», sin fecha inventada.
 */

function user(): CurrentUser {
  return {
    id: 1,
    display_name: 'Sebastian DC',
    roles: ['administrador_sistema'],
    permissions: ['users.manage'],
  }
}

function json(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60000).toISOString()
}

function stub(users: unknown[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.startsWith('/api/v1/users')) {
      return json({
        data: {
          users,
          roles: [{ clave: 'administrador_sistema', nombre: 'Administrador del sistema' }],
          stats: { total: users.length, active: users.length, admins: 1, office: 0, plant: 0 },
        },
      })
    }
    if (url.includes('password-reset-requests')) return json({ data: { requests: [] } })
    return json({ data: {} })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function person(overrides: Record<string, unknown>) {
  return {
    id: 1, nombre: 'Sebastian DC', username: 'sebastian',
    roles: ['administrador_sistema'], activo: true, ultimo_acceso: null,
    ...overrides,
  }
}

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <SessionProvider user={user()}><SettingsPage /></SessionProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('Último acceso en Administración', () => {
  it('añade la columna sin alterar el resto de la tabla', async () => {
    stub([person({ ultimo_acceso: isoMinutesAgo(5) })])
    renderSettings()

    const headers = (await screen.findAllByRole('columnheader')).map((node) => node.textContent)
    expect(headers).toEqual(['Nombre', 'Usuario', 'Roles', 'Conexión', 'Último ingreso', 'Estado', 'Acción'])
  })

  it('dice «Nunca» cuando la cuenta jamás inició sesión', async () => {
    stub([person({ nombre: 'Usuario nuevo', username: 'nuevo', ultimo_acceso: null })])
    renderSettings()

    const row = (await screen.findByRole('row', { name: /Usuario nuevo/ }))
    expect(within(row).getByText('Nunca')).toBeTruthy()
    // Sin fecha no hay tooltip que prometa un instante inexistente.
    expect(within(row).getByText('Nunca').getAttribute('title')).toBeNull()
  })

  it('presenta el acceso reciente en forma relativa y con el instante exacto en el título', async () => {
    const moment = isoMinutesAgo(3)
    stub([person({ ultimo_acceso: moment })])
    renderSettings()

    const row = await screen.findByRole('row', { name: /Sebastian DC/ })
    const cell = within(row).getByText('Hace 3 min')
    expect(cell).toBeTruthy()
    expect(cell.getAttribute('title')).toBeTruthy()
  })

  it('usa el mismo formateador del proyecto para cada distancia', () => {
    // Una sola implementación de formato: la de shared/businessTime.
    expect(formatRelativeBusinessTime(isoMinutesAgo(2))).toBe('Hace 2 min')
    // Dos horas pueden caer ayer si la suite corre después de medianoche en Lima.
    expect(formatRelativeBusinessTime(isoMinutesAgo(120))).toMatch(/^(Hace 2 h|Ayer, )/)
    expect(formatRelativeBusinessTime(null)).toBeNull()
    const older = formatRelativeBusinessTime(new Date(Date.now() - 5 * 86400000))
    expect(older).toMatch(/^\d{2}\/\d{2}\/\d{4} /)
  })

  it('el detalle del usuario muestra el instante exacto, no un campo editable', async () => {
    stub([person({ ultimo_acceso: isoMinutesAgo(90) })])
    const actor = userEvent.setup()
    renderSettings()

    const row = await screen.findByRole('row', { name: /Sebastian DC/ })
    await actor.click(within(row).getByRole('button', { name: /Acciones de/ }))
    await actor.click(screen.getByRole('button', { name: /Editar/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar usuario' })
    const line = within(dialog).getByText(/Último inicio de sesión/)
    expect(line.textContent).toMatch(/\d{4}/)
    // No es un campo del formulario: no hay entrada editable para esa fecha.
    expect(within(dialog).queryByLabelText(/Último/i)).toBeNull()
  })

  it('el detalle dice «Nunca» si la cuenta no ha entrado', async () => {
    stub([person({ nombre: 'Usuario nuevo', ultimo_acceso: null })])
    const actor = userEvent.setup()
    renderSettings()

    const row = await screen.findByRole('row', { name: /Usuario nuevo/ })
    await actor.click(within(row).getByRole('button', { name: /Acciones de/ }))
    await actor.click(screen.getByRole('button', { name: /Editar/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar usuario' })
    expect(within(dialog).getByText('Nunca')).toBeTruthy()
  })

  it('no presenta el último acceso como estado de conexión', async () => {
    stub([person({ ultimo_acceso: isoMinutesAgo(1) })])
    renderSettings()

    await screen.findByRole('row', { name: /Sebastian DC/ })
    expect(screen.queryByText(/En línea/i)).toBeNull()
    expect(screen.queryByText(/Conectado/i)).toBeNull()
  })

  it('distingue a quien usa el sistema de quien sólo dejó la página abierta', async () => {
    const offlineSince = isoMinutesAgo(120)
    stub([
      person({ id: 1, nombre: 'Ana Activa', username: 'ana', presencia: { estado: 'activo', desde: isoMinutesAgo(1) } }),
      person({ id: 2, nombre: 'Iván Inactivo', username: 'ivan', presencia: { estado: 'inactivo', desde: isoMinutesAgo(40) } }),
      person({ id: 3, nombre: 'Dora Desconectada', username: 'dora', ultimo_acceso: isoMinutesAgo(300), presencia: { estado: 'desconectado', desde: offlineSince } }),
    ])
    renderSettings()

    const active = await screen.findByRole('row', { name: /Ana Activa/ })
    expect(within(active).getByText('Activo ahora')).toBeTruthy()

    const idle = screen.getByRole('row', { name: /Iván Inactivo/ })
    expect(within(idle).getByText('Ausente')).toBeTruthy()
    expect(within(idle).getByText('· hace 40 min')).toBeTruthy()

    // Desconectado: su última señal, no el último inicio de sesión.
    const offline = screen.getByRole('row', { name: /Dora Desconectada/ })
    expect(within(offline).getByText(formatRelativeBusinessTime(offlineSince)!)).toBeTruthy()

    expect(screen.getByText('1 activo ahora')).toBeTruthy()
    expect(screen.getByText('1 ausente')).toBeTruthy()
  })
})
