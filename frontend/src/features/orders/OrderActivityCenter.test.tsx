// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { OrderActivityCenter } from './components/OrderActivityCenter'
import { OrderActivityDrawer } from './components/OrderActivityDrawer'
import { readFileSync } from 'node:fs'

const GRANTS = ['messages.view', 'messages.write', 'production.view']

function user(id: number, permissions: string[] = GRANTS): CurrentUser {
  return { id, display_name: 'Sebastian DC', roles: ['produccion_oficina'], permissions }
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const workspace = {
  data: {
    tracking: {
      manual_messages: [
        { id: 11, usuario_id: 7, usuario_nombre: 'Sebastian DC', mensaje: 'Mensaje propio', fecha: '10/09/2026 08:00' },
        { id: 12, usuario_id: 9, usuario_nombre: 'Rosa Quispe', mensaje: 'Mensaje de otra persona', fecha: '10/09/2026 09:00' },
      ],
      audit_events: [
        { id: 21, usuario_nombre: 'Sistema', mensaje: 'Actualizó la fecha de término.', fecha: '09/09/2026 17:00' },
      ],
    },
  },
}

const incidents = {
  data: [{
    id: 31, order_id: 5, lot_id: 1, lot_name: 'PL Nave Principal',
    component_id: 2, component_code: 'M-5', process_name: 'Soldado',
    type: 'Cordón', severity: 'alta', state: 'abierta',
    description: 'Cordón requiere revisión.', reporter: 'Rosa Quispe',
    reported_at: '10/09/2026', resolution: null,
  }],
}

function renderCenter(currentUser: CurrentUser = user(7)) {
  return render(
    <SessionProvider user={currentUser}>
      <MemoryRouter><OrderActivityCenter orderId={5} /></MemoryRouter>
    </SessionProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('Centro de actividad en el espacio de producción', () => {
  it('expone las tres pestañas y abre en Mensajes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(workspace)))
    renderCenter()

    const tabs = await screen.findByRole('tablist', { name: 'Centro de actividad' })
    expect(within(tabs).getByRole('tab', { name: 'Mensajes' })).toBeTruthy()
    expect(within(tabs).getByRole('tab', { name: 'Historial' })).toBeTruthy()
    expect(within(tabs).getByRole('tab', { name: 'Incidencias' })).toBeTruthy()
    expect(within(tabs).getByRole('tab', { name: 'Mensajes' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Mensaje propio')).toBeTruthy()
  })

  it('muestra el historial de auditoría como solo lectura', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(workspace)))
    const actor = userEvent.setup()
    renderCenter()

    await screen.findByText('Mensaje propio')
    await actor.click(screen.getByRole('tab', { name: 'Historial' }))

    // Misma línea de tiempo que el espacio de trabajo de la OT.
    const historial = screen.getByRole('list', { name: 'Historial de auditoría' })
    expect(within(historial).getByText('Actualizó la fecha de término.')).toBeTruthy()
    // Un evento de auditoría nunca ofrece borrado.
    expect(within(historial).queryByRole('button')).toBeNull()
  })

  it('carga las incidencias sólo al abrir su pestaña', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(workspace))
      .mockResolvedValueOnce(json(incidents))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderCenter()

    await screen.findByText('Mensaje propio')
    // Todavía no se pidieron: sólo la carga del espacio de trabajo.
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await actor.click(screen.getByRole('tab', { name: 'Incidencias' }))
    await waitFor(() => {
      expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('/orders/5/incidents')
    })
    expect(await screen.findByText('Cordón requiere revisión.')).toBeTruthy()
    expect(screen.getByText('PL Nave Principal')).toBeTruthy()
  })

  it('publica un mensaje nuevo', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(workspace))
      .mockResolvedValueOnce(json({
        success: true,
        mensaje: { id: 13, usuario_id: 7, usuario_nombre: 'Sebastian DC', mensaje: 'Aviso nuevo' },
      }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderCenter()

    await screen.findByText('Mensaje propio')
    await actor.type(screen.getByLabelText('Nuevo mensaje'), 'Aviso nuevo')
    await actor.click(screen.getByRole('button', { name: 'Enviar mensaje' }))

    expect(await screen.findByText('Aviso nuevo')).toBeTruthy()
  })
})


describe('Eliminar mensaje', () => {
  it('sólo ofrece retirar los mensajes propios', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(workspace)))
    renderCenter(user(7))

    await screen.findByText('Mensaje propio')
    const lista = screen.getByRole('list', { name: 'Mensajes de la OT' })
    const filas = within(lista).getAllByRole('listitem')

    // El primero es mío: tiene control de borrado.
    expect(within(filas[0]).getByRole('button', { name: 'Eliminar mi mensaje' })).toBeTruthy()
    // El segundo es de otra persona: no.
    expect(within(filas[1]).queryByRole('button', { name: 'Eliminar mi mensaje' })).toBeNull()
  })

  it('elimina el mensaje propio y lo retira de la lista', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(workspace))
      .mockResolvedValueOnce(json({ success: true }))
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderCenter(user(7))

    await screen.findByText('Mensaje propio')
    await actor.click(screen.getByRole('button', { name: 'Eliminar mi mensaje' }))

    await waitFor(() => {
      const last = fetchMock.mock.calls.at(-1)
      expect(last?.[0]).toContain('/api/mensajes/eliminar/11')
      expect(last?.[1]?.method).toBe('DELETE')
    })
    await waitFor(() => expect(screen.queryByText('Mensaje propio')).toBeNull())
    // El ajeno sigue ahí.
    expect(screen.getByText('Mensaje de otra persona')).toBeTruthy()
  })

  it('sin permiso de escritura no ofrece borrado', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(workspace)))
    renderCenter(user(7, ['messages.view']))

    await screen.findByText('Mensaje propio')
    expect(screen.queryByRole('button', { name: 'Eliminar mi mensaje' })).toBeNull()
    expect(screen.queryByLabelText('Nuevo mensaje')).toBeNull()
  })
})


describe('Centro de actividad como cajón flotante', () => {
  function renderDrawer(onClose = () => undefined) {
    return render(
      <SessionProvider user={user(7)}>
        <MemoryRouter>
          <OrderActivityDrawer orderId={5} onClose={onClose} />
        </MemoryRouter>
      </SessionProvider>,
    )
  }

  it('reutiliza el mismo centro: las tres pestañas funcionan dentro del cajón', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/incidents')) return json(incidents)
      return json(workspace)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderDrawer()

    const dialog = await screen.findByRole('dialog', { name: 'Centro de actividad' })
    // El cajón aporta la superficie; el centro no repite su propio título.
    expect(within(dialog).getAllByText('Centro de actividad')).toHaveLength(1)
    expect(dialog.querySelector('.order-activity.is-drawer')).toBeTruthy()

    expect(await screen.findByText('Mensaje propio')).toBeTruthy()

    await actor.click(within(dialog).getByRole('tab', { name: 'Historial' }))
    expect(screen.getByText('Actualizó la fecha de término.')).toBeTruthy()

    await actor.click(within(dialog).getByRole('tab', { name: 'Incidencias' }))
    expect(await screen.findByText('Cordón requiere revisión.')).toBeTruthy()
  })

  it('publica un mensaje sin salir del cajón', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        return json({
          success: true,
          mensaje: {
            id: 13, usuario_id: 7, usuario_nombre: 'Sebastian DC',
            mensaje: 'Aviso de planta', fecha: '11/09/2026 10:00',
          },
        }, 201)
      }
      if (url.includes('/incidents')) return json(incidents)
      return json(workspace)
    })
    vi.stubGlobal('fetch', fetchMock)
    const actor = userEvent.setup()
    renderDrawer()

    const dialog = await screen.findByRole('dialog', { name: 'Centro de actividad' })
    await screen.findByText('Mensaje propio')
    await actor.type(within(dialog).getByLabelText(/Nuevo mensaje/i), 'Aviso de planta')
    await actor.click(within(dialog).getByRole('button', { name: /Enviar mensaje/ }))

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true)
    })
    expect(await screen.findByText('Aviso de planta')).toBeTruthy()
  })

  it('cierra con Escape y con el botón, devolviendo el control a quien lo abrió', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(workspace)))
    const actor = userEvent.setup()
    const onClose = vi.fn()
    renderDrawer(onClose)

    const dialog = await screen.findByRole('dialog', { name: 'Centro de actividad' })
    await actor.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)

    await actor.click(within(dialog).getByRole('button', { name: 'Cerrar centro de actividad' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})


describe('Producción por OT y detalle de OT comparten diseño', () => {
  it('el cajón usa las mismas clases de pestañas que el detalle de la OT', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(workspace)))
    render(
      <SessionProvider user={user(7)}>
        <MemoryRouter>
          <OrderActivityDrawer orderId={5} onClose={() => undefined} />
        </MemoryRouter>
      </SessionProvider>,
    )

    const dialog = await screen.findByRole('dialog', { name: 'Centro de actividad' })
    const tablist = within(dialog).getByRole('tablist', { name: 'Centro de actividad' })
    // Mismo contenedor y mismos botones que el cajón del espacio de trabajo.
    expect(tablist.className).toBe('activity-drawer__tabs')
    for (const tab of within(tablist).getAllByRole('tab')) {
      expect(tab.className).toContain('object-tab')
      expect(tab.className).not.toContain('toolbar-tab')
    }
    // Sin tarjeta anidada dentro del cajón.
    expect(dialog.querySelector('.order-activity.surface')).toBeNull()
  })

  it('espera con la ola de tres puntos, no con los puntos genéricos', async () => {
    let resolveWorkspace: (value: Response) => void = () => undefined
    const pending = new Promise<Response>((resolve) => { resolveWorkspace = resolve })
    vi.stubGlobal('fetch', vi.fn(() => pending))
    renderCenter()

    const wave = await screen.findByRole('status', { name: 'Cargando actividad de la OT' })
    expect(wave.className).toContain('cascade-loader')
    expect(wave.querySelectorAll('i')).toHaveLength(3)
    expect(document.querySelector('.loading-dots')).toBeNull()

    resolveWorkspace(json(workspace))
    expect(await screen.findByText('Mensaje propio')).toBeTruthy()
  })

  // La ola es una primitiva compartida: MediaWave la usa también en el splash
  // de sesión, que se pinta sin sesión y sin el chunk autenticado. Por eso su
  // definición vive con los estados de página, no con Órdenes.
  it('la ola es la misma pieza compartida y su ritmo es pausado', () => {
    const css = readFileSync('src/styles/workspace.css', 'utf8')
    expect(css).toContain('animation: tsm-cascade 1.4s cubic-bezier(.42, 0, .32, 1) infinite both')
    expect(css).toContain('.cascade-loader > i:nth-child(2) { animation-delay: .23s; }')
    expect(css).toContain('.cascade-loader > i:nth-child(3) { animation-delay: .46s; }')
    // Una sola definición: el detalle de la OT y Producción por OT la comparten.
    expect(css.split('.cascade-loader > i { display: block').length - 1).toBe(1)
  })
})
