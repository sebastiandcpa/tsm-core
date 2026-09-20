// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { ProductionPersonnelPage } from './ProductionPersonnelPage'

const admin: CurrentUser = {
  id: 1,
  display_name: 'Administrador de prueba',
  roles: ['administrador_sistema'],
  permissions: ['users.manage', 'production.personnel.rate.manage'],
}

/** The accidental catalog entry from the reported incident. */
const usedPosition = {
  id: 1, codigo: 'MIGUEL', nombre: 'Miguel Munoz', activo: true,
  can_delete: false, references: { principal_of: 1, secondary_of: 0, tareo: 0 },
}
const unusedPosition = {
  id: 2, codigo: 'ARM', nombre: 'Armador', activo: true,
  can_delete: true, references: { principal_of: 0, secondary_of: 0, tareo: 0 },
}

const cleanPerson = {
  id: 10, nombre: 'Miguel Munoz', activo: true,
  puesto_principal: usedPosition, puestos_secundarios: [],
  can_delete: true, references: { assignments: 0, work_sessions: 0, tareo: 0 },
}
const historicPerson = {
  id: 11, nombre: 'Rosa Medina', activo: true,
  puesto_principal: null, puestos_secundarios: [],
  can_delete: false, references: { assignments: 2, work_sessions: 1, tareo: 5 },
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function mountWith(people: unknown[], positionList: unknown[], handlers: {
  onDelete?: (url: string) => Response
  onPatch?: (url: string, body: unknown) => Response
} = {}) {
  const calls: { method: string; url: string; body: unknown }[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method || 'GET'
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null })
    if (method === 'GET' && url.endsWith('/positions')) return json({ data: positionList })
    if (method === 'GET' && url.endsWith('/personnel')) return json({ data: people })
    if (method === 'DELETE') return handlers.onDelete?.(url) ?? json({ data: { deleted: true } })
    if (method === 'PATCH') {
      const last = calls[calls.length - 1]
      return handlers.onPatch?.(url, last.body) ?? json({ data: { ...cleanPerson, activo: false } })
    }
    throw new Error('Solicitud inesperada: ' + method + ' ' + url)
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<SessionProvider user={admin}><ProductionPersonnelPage /></SessionProvider>)
  return { calls, fetchMock }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function openPersonActions(
  actor: ReturnType<typeof userEvent.setup>,
  row: HTMLElement,
  name: string,
) {
  await actor.click(within(row).getByRole('button', { name: `Acciones para ${name}` }))
  return screen.findByRole('menu', { name: `Acciones para ${name}` })
}

describe('acciones seguras sobre personal y puestos', () => {
  it('ofrece eliminar solo a quien no tiene historial de produccion', async () => {
    const actor = userEvent.setup()
    mountWith([cleanPerson, historicPerson], [usedPosition, unusedPosition])
    const clean = await screen.findByRole('row', { name: /Miguel Munoz/ })
    const historic = await screen.findByRole('row', { name: /Rosa Medina/ })

    const cleanMenu = await openPersonActions(actor, clean, 'Miguel Munoz')
    expect(within(cleanMenu).getByRole('menuitem', { name: 'Eliminar' })).toBeTruthy()

    const historicMenu = await openPersonActions(actor, historic, 'Rosa Medina')
    expect(within(historicMenu).queryByRole('menuitem', { name: 'Eliminar' })).toBeNull()
    expect(within(historicMenu).getByText('Historial protegido')).toBeTruthy()
    expect(within(historicMenu).getByRole('menuitem', { name: 'Desactivar' })).toBeTruthy()
  })

  it('exige confirmacion explicita y explica la consecuencia antes de eliminar', async () => {
    const actor = userEvent.setup()
    const { calls } = mountWith([cleanPerson], [unusedPosition])
    const row = await screen.findByRole('row', { name: /Miguel Munoz/ })

    const actions = await openPersonActions(actor, row, 'Miguel Munoz')
    await actor.click(within(actions).getByRole('menuitem', { name: 'Eliminar' }))
    const dialog = await screen.findByRole('dialog', { name: /Confirmar/ })
    expect(within(dialog).getByText(/se eliminará de forma permanente/)).toBeTruthy()
    expect(within(dialog).getByText(/no se pierde ningún historial/)).toBeTruthy()
    // Nothing was sent while the dialog was merely open.
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)

    await actor.click(within(dialog).getByRole('button', { name: 'Eliminar definitivamente' }))
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true))
    const removal = calls.find((call) => call.method === 'DELETE')
    expect(removal?.url).toContain('/api/v1/production/labor/personnel/10')
  })

  it('cancelar no envia ninguna peticion destructiva', async () => {
    const actor = userEvent.setup()
    const { calls } = mountWith([cleanPerson], [unusedPosition])
    const row = await screen.findByRole('row', { name: /Miguel Munoz/ })

    const actions = await openPersonActions(actor, row, 'Miguel Munoz')
    await actor.click(within(actions).getByRole('menuitem', { name: 'Eliminar' }))
    const dialog = await screen.findByRole('dialog', { name: /Confirmar/ })
    await actor.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
  })

  it('recorre el menú compacto con flechas y devuelve el foco al cerrarlo', async () => {
    const actor = userEvent.setup()
    mountWith([cleanPerson], [unusedPosition])
    const row = await screen.findByRole('row', { name: /Miguel Munoz/ })
    const trigger = within(row).getByRole('button', { name: 'Acciones para Miguel Munoz' })

    await actor.click(trigger)
    const menu = await screen.findByRole('menu', { name: 'Acciones para Miguel Munoz' })
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Editar personal' }))
    await actor.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Desactivar' }))
    await actor.keyboard('{Escape}')

    expect(screen.queryByRole('menu', { name: 'Acciones para Miguel Munoz' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('desactivar envia activo=false y anuncia que se conserva el historial', async () => {
    const actor = userEvent.setup()
    const { calls } = mountWith([historicPerson], [unusedPosition], {
      onPatch: () => json({ data: { ...historicPerson, activo: false } }),
    })
    const row = await screen.findByRole('row', { name: /Rosa Medina/ })

    const actions = await openPersonActions(actor, row, 'Rosa Medina')
    await actor.click(within(actions).getByRole('menuitem', { name: 'Desactivar' }))
    const dialog = await screen.findByRole('dialog', { name: /Confirmar/ })
    expect(within(dialog).getByText(/historial de producción se conserva/)).toBeTruthy()

    await actor.click(within(dialog).getByRole('button', { name: 'Desactivar' }))
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true))
    const patch = calls.find((call) => call.method === 'PATCH')
    expect(patch?.body).toEqual({ activo: false })
    expect(patch?.url).toContain('/personnel/11')
  })

  it('muestra el motivo devuelto por el backend cuando rechaza la eliminacion', async () => {
    const actor = userEvent.setup()
    mountWith([cleanPerson], [unusedPosition], {
      onDelete: () => json({
        error: {
          code: 'PERSONNEL_HAS_HISTORY',
          message: 'Tiene historial de produccion registrado (5 registros de tareo). Desactivalo.',
        },
      }, 409),
    })
    const row = await screen.findByRole('row', { name: /Miguel Munoz/ })
    const actions = await openPersonActions(actor, row, 'Miguel Munoz')
    await actor.click(within(actions).getByRole('menuitem', { name: 'Eliminar' }))
    const dialog = await screen.findByRole('dialog', { name: /Confirmar/ })
    await actor.click(within(dialog).getByRole('button', { name: 'Eliminar definitivamente' }))

    expect(await within(dialog).findByText(/historial de produccion registrado/)).toBeTruthy()
  })

  it('en el catalogo de puestos, solo el puesto sin uso ofrece eliminar', async () => {
    const actor = userEvent.setup()
    const { calls } = mountWith([cleanPerson], [usedPosition, unusedPosition])
    await actor.click(await screen.findByRole('button', { name: /Gestionar puestos/ }))

    const catalog = await screen.findByLabelText('Puestos registrados')
    const used = within(catalog).getByText('Miguel Munoz').closest('.personnel-position-row') as HTMLElement
    const unused = within(catalog).getByText('Armador').closest('.personnel-position-row') as HTMLElement

    expect(within(used).queryByRole('button', { name: 'Eliminar' })).toBeNull()
    expect(within(used).getByText('En uso')).toBeTruthy()

    await actor.click(within(unused).getByRole('button', { name: 'Eliminar' }))
    const dialog = await screen.findByRole('dialog', { name: /Confirmar/ })
    await actor.click(within(dialog).getByRole('button', { name: 'Eliminar puesto' }))
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true))
    expect(calls.find((call) => call.method === 'DELETE')?.url).toContain('/positions/2')
  })
})
