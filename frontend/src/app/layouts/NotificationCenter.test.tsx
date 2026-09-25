// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notificationHref } from '../../features/notifications/links'
import type { AlertItem, NotificationItem, NotificationSummary } from '../../features/notifications/types'
import { AppShell } from './AppShell'
import { NotificationCenter } from './NotificationCenter'

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const SUMMARY: NotificationSummary = {
  contract_version: 1,
  unread_count: 1,
  alert_count: 2,
  unseen_alert_count: 1,
  badge_count: 2,
  complete: true,
  unavailable_sources: [],
  server_time: '2026-09-25T20:00:00Z',
}

const MESSAGE: NotificationItem = {
  id: 812,
  type: 'IMPORTANT_MESSAGE',
  category: 'order.important_message',
  severity: 'warning',
  title: 'Aviso importante en la OT 2026-0126',
  body: 'Falta material',
  order: { id: 126, number: '2026-0126' },
  link: { path: '/orders/2026-0126', section: 'messages' },
  actor: { name: 'Rosa Quispe' },
  created_at: '2026-09-25T15:04:05Z',
  read_at: null,
  data: { message_id: 991, label: 'FALTA_MATERIAL', excerpt: 'Faltan planchas de 1/4 para el lote 3' },
}

const OVERDUE: AlertItem = {
  key: 'order.due_reminder:126',
  category: 'order.due_reminder',
  type: 'ORDER_OVERDUE',
  severity: 'critical',
  title: 'OT 2026-0126 vencida',
  body: 'Fin doc. 22/09/2026 · hace 3 días',
  count: 1,
  order: { id: 126, number: '2026-0126' },
  link: { path: '/orders/2026-0126', section: 'dates' },
  since: '2026-09-23',
  fingerprint: 'f-126',
  seen: false,
  data: {},
}

const PERIOD: AlertItem = {
  ...OVERDUE,
  key: 'attendance.period_review:4',
  category: 'attendance.period_review',
  type: 'ATTENDANCE_PERIOD_IN_REVIEW',
  severity: 'warning',
  title: 'Periodo de tareo en revisión',
  body: '01/09 – 15/09 · Obreros',
  order: null,
  link: { path: '/attendance?attendance=timesheet', section: null },
  fingerprint: 'f-4',
  seen: true,
}

/** Un servidor falso por ruta; registra cada llamada para comprobar qué se pidió. */
function server(routes: Record<string, (init?: RequestInit) => Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    const method = init?.method || 'GET'
    const key = Object.keys(routes).find((route) => {
      const [routeMethod, path] = route.split(' ')
      return routeMethod === method && url.split('?')[0].endsWith(path)
    })
    if (!key) throw new Error(`Sin ruta para ${method} ${url}`)
    return routes[key](init)
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}

function renderCenter(path = '/dashboard') {
  return render(<MemoryRouter initialEntries={[path]}><NotificationCenter /></MemoryRouter>)
}

const ROUTES = {
  'GET /api/v1/notifications/summary': () => json({ data: SUMMARY }),
  'GET /api/v1/notifications': () => json({ data: [MESSAGE], meta: { limit: 20, next_before_id: null, unread_count: 1 } }),
  'GET /api/v1/notifications/alerts': () => json({
    data: [OVERDUE, PERIOD],
    meta: { total: 2, limit: 100, complete: true, sources: [{ source: 'order.due_reminder', status: 'ok' }] },
  }),
  'POST /api/v1/notifications/read': () => json({ data: { updated: 1, unread_count: 0 } }),
  'POST /api/v1/notifications/alerts/seen': () => json({ data: { updated: 1, unseen_alert_count: 0 } }),
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('campana global', () => {
  it.each([
    'administrador_sistema', 'produccion_oficina', 'produccion_planta',
    'planeamiento', 'almacen', 'logistica', 'calidad', 'comercial',
    'gerencia', 'administracion', 'recursos_humanos',
  ])('en el shell de %s sólo consulta el resumen de la campana', async (role) => {
    const calls = server(ROUTES)
    render(<MemoryRouter><AppShell user={{ id: 1, display_name: 'Usuario', roles: [role], permissions: [] }}>
      <p>Contenido</p>
    </AppShell></MemoryRouter>)
    // El contador viene del servidor, ya filtrado por permisos: la campana no
    // descarga datos de otros módulos para contarlos en el navegador.
    expect(await screen.findByRole('button', { name: 'Avisos, 2 pendientes' })).toBeTruthy()
    const bellCalls = calls.filter((call) => call.url.includes('/notifications'))
    expect(bellCalls.map((call) => call.url)).toEqual(['/api/v1/notifications/summary'])
  })

  it('abrir la campana no marca nada como leído ni visto', async () => {
    const calls = server(ROUTES)
    const actor = userEvent.setup()
    renderCenter()
    await actor.click(await screen.findByRole('button', { name: 'Avisos, 2 pendientes' }))
    expect(await screen.findByRole('link', { name: /Aviso importante/ })).toBeTruthy()
    await actor.click(screen.getByRole('tab', { name: /Alertas vigentes/ }))
    expect(await screen.findByRole('link', { name: /OT 2026-0126 vencida/ })).toBeTruthy()
    expect(calls.some((call) => call.init?.method === 'POST')).toBe(false)
  })

  it('una notificación no muestra el texto del mensaje y al abrirla se marca leída', async () => {
    const calls = server(ROUTES)
    const actor = userEvent.setup()
    renderCenter()
    await actor.click(await screen.findByRole('button', { name: /Avisos/ }))
    const link = await screen.findByRole('link', { name: /Aviso importante/ })
    expect(link.getAttribute('href')).toBe('/orders/2026-0126?section=messages')
    expect(within(link).getByText('Falta material')).toBeTruthy()
    // La OT va como referencia propia, no repetida en el título.
    expect(within(link).getByText('OT 2026-0126')).toBeTruthy()
    expect(within(link).queryByText(/en la OT/)).toBeNull()
    // El extracto existe en el contrato, pero la tarjeta no lo enseña.
    expect(screen.queryByText(/Faltan planchas/)).toBeNull()

    await actor.click(link)
    await waitFor(() => expect(calls.some((call) => call.url.endsWith('/notifications/read'))).toBe(true))
    const read = calls.find((call) => call.url.endsWith('/notifications/read'))
    expect(JSON.parse(String(read?.init?.body))).toEqual({ ids: [812] })
  })

  it('distingue la alerta vigente de lo no leído y marcar vistas envía su huella', async () => {
    const calls = server(ROUTES)
    const actor = userEvent.setup()
    renderCenter()
    await actor.click(await screen.findByRole('button', { name: /Avisos/ }))
    await actor.click(screen.getByRole('tab', { name: /Alertas vigentes/ }))
    const overdue = await screen.findByRole('link', { name: /Crítica, nueva: OT 2026-0126 vencida/ })
    expect(overdue.getAttribute('href')).toBe('/orders/2026-0126?section=dates')
    expect(screen.getByRole('link', { name: /Atención: Periodo de tareo en revisión/ }).getAttribute('href'))
      .toBe('/attendance?attendance=timesheet')
    expect(screen.getByText(/se quita sola cuando se resuelve/)).toBeTruthy()

    await actor.click(screen.getByRole('button', { name: 'Marcar todas como vistas' }))
    await waitFor(() => expect(calls.some((call) => call.url.endsWith('/alerts/seen'))).toBe(true))
    const seen = calls.find((call) => call.url.endsWith('/alerts/seen'))
    expect(JSON.parse(String(seen?.init?.body))).toEqual({ alerts: [{ key: 'order.due_reminder:126', fingerprint: 'f-126' }] })
    expect(await screen.findByRole('button', { name: 'Avisos, 1 pendiente' })).toBeTruthy()
  })

  it('una fuente caída se dice, no se convierte en «sin alertas»', async () => {
    server({
      ...ROUTES,
      'GET /api/v1/notifications/summary': () => json({ data: {
        ...SUMMARY, complete: false,
        unavailable_sources: [{ source: 'attendance.incident', status: 'unavailable', code: 'SOURCE_UNAVAILABLE' }],
      } }),
      'GET /api/v1/notifications/alerts': () => json({
        data: [],
        meta: { total: 0, limit: 100, complete: false, sources: [
          { source: 'attendance.incident', status: 'unavailable', code: 'SOURCE_UNAVAILABLE' },
        ] },
      }),
    })
    const actor = userEvent.setup()
    renderCenter()
    await actor.click(await screen.findByRole('button', { name: 'Avisos, 2 pendientes, conteo parcial' }))
    await actor.click(screen.getByRole('tab', { name: /Alertas vigentes/ }))
    expect((await screen.findByText(/Lista incompleta/)).closest('[role="status"]')?.textContent)
      .toContain('Incidencias de asistencia')
    expect(screen.queryByText('No hay alertas vigentes.')).toBeNull()
    expect(screen.getByText('Ninguna alerta en las fuentes que respondieron.')).toBeTruthy()
  })

  it('sin la migración la campana queda apagada, no «sin avisos»', async () => {
    const calls = server({
      'GET /api/v1/notifications/summary': () => json({ error: { code: 'NOTIFICATIONS_SCHEMA_REQUIRED', message: 'Falta la revisión.' } }, 409),
    })
    const actor = userEvent.setup()
    renderCenter()
    await waitFor(() => expect(calls).toHaveLength(1))
    const bell = screen.getByRole('button', { name: 'Avisos' })
    await waitFor(() => expect(bell.classList.contains('is-muted')).toBe(true))
    await actor.click(bell)
    expect(screen.getByText('Los avisos todavía no están activos en este servidor.')).toBeTruthy()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('si el resumen falla ofrece reintentar', async () => {
    let fail = true
    server({
      ...ROUTES,
      'GET /api/v1/notifications/summary': () => (fail
        ? json({ error: { code: 'INTERNAL_ERROR', message: 'Error.' } }, 500)
        : json({ data: SUMMARY })),
    })
    const actor = userEvent.setup()
    renderCenter()
    const bell = screen.getByRole('button', { name: 'Avisos' })
    await actor.click(bell)
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudieron consultar los avisos')
    fail = false
    await actor.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('tab', { name: /Notificaciones/ })).toBeTruthy()
  })

  it('mueve el foco al panel y lo devuelve a la campana con Escape', async () => {
    server(ROUTES)
    const actor = userEvent.setup()
    renderCenter()
    const bell = await screen.findByRole('button', { name: /Avisos, 2/ })
    await actor.click(bell)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Avisos' }))
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Avisos' })).toBeNull()
    expect(document.activeElement).toBe(bell)
  })

  it('cambiar de usuario cierra el panel y descarta lo que tenía', async () => {
    const calls = server(ROUTES)
    const actor = userEvent.setup()
    const first = { id: 1, display_name: 'Primera persona', roles: ['gerencia'], permissions: [] }
    const second = { id: 2, display_name: 'Segunda persona', roles: ['comercial'], permissions: [] }
    const { rerender } = render(<MemoryRouter><AppShell user={first}><p>Contenido</p></AppShell></MemoryRouter>)
    await actor.click(await screen.findByRole('button', { name: /Avisos, 2/ }))
    expect(screen.getByRole('region', { name: 'Avisos' })).toBeTruthy()
    const before = calls.filter((call) => call.url.endsWith('/summary')).length
    rerender(<MemoryRouter><AppShell user={second}><p>Contenido</p></AppShell></MemoryRouter>)
    expect(screen.queryByRole('region', { name: 'Avisos' })).toBeNull()
    // La campana nueva vuelve a pedir su propio resumen.
    await waitFor(() => expect(calls.filter((call) => call.url.endsWith('/summary')).length).toBe(before + 1))
  })
})

describe('enlaces de un aviso', () => {
  it('sólo acepta rutas propias y lleva la sección', () => {
    expect(notificationHref({ path: '/orders/2026-0126', section: 'photos' })).toBe('/orders/2026-0126?section=photos')
    expect(notificationHref({ path: '/orders/2026-0126', section: 'documents' }, { document_category: 'otros' }))
      .toBe('/orders/2026-0126?section=documents&category=otros')
    expect(notificationHref({ path: '/attendance?attendance=devices', section: null })).toBe('/attendance?attendance=devices')
    expect(notificationHref({ path: '//evil.example/x', section: null })).toBeNull()
    expect(notificationHref({ path: 'https://evil.example', section: null })).toBeNull()
    expect(notificationHref(null)).toBeNull()
  })
})
