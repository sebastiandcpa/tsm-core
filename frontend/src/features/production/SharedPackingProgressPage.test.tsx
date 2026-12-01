// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import SharedPackingProgressPage from './SharedPackingProgressPage'
import SharedOrderProgressPage from './SharedOrderProgressPage'
import { OrderProgressAccessPanel } from './components/OrderProgressAccessPanel'
import { SessionProvider } from '../../shared/session'
import { plantDate, summarizeDraft, type SharedPackingProgress, type SharedProgressRow } from './packingProgress'

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals() })

const row: SharedProgressRow = { id: '3', code: 'MA-01', description: 'Base de mástil', location: '', profile: 'Tubo 4',
  quantity: 20, weight: '100', counts: { pending: 20, enabled: 0, process: 0, ready: 0, galvanized: 0, complete: 0 } }
function fixture(mode: 'plant' | 'view'): SharedPackingProgress {
  return { mode, can_edit: mode === 'plant', order: '2026-0161', packing_name: '10 mástiles', packing_version: 1, version: 1,
    site: '', exists_at_date: true, start_date: plantDate(), updated_at: null, rows: [row], reports: [], days: [],
    summary: summarizeDraft([row]) }
}
function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })
}

it('actualiza porcentajes al editar la hoja y manda solo los códigos modificados', async () => {
  const initial = fixture('plant')
  const other = { ...row, id: '4', code: 'MA-02', weight: '300' }
  initial.rows.push(other)
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === 'GET') return json({ data: initial })
    const payload = JSON.parse(String(init.body))
    const rows = [{ ...row, counts: payload.rows[0].counts }, other]
    return json({ data: { ...initial, rows, summary: summarizeDraft(rows), version: 2 } })
  })
  vi.stubGlobal('fetch', fetch)
  render(<MemoryRouter initialEntries={['/avance-compartido#planta-demo']}><SharedPackingProgressPage /></MemoryRouter>)
  const field = await screen.findByLabelText('Listo MA-01')
  fireEvent.change(field, { target: { value: '16' } })
  const quantities = screen.getByRole('region', { name: 'Distribución por cantidad' })
  const weight = screen.getByRole('region', { name: 'Distribución por peso' })
  expect(within(quantities).getByText('40.00 %')).toBeTruthy()
  expect(within(weight).getByText('20.00 %')).toBeTruthy()
  expect(screen.getByLabelText('Pendiente MA-01').textContent).toBe('4')
  fireEvent.change(field, { target: { value: '21' } })
  expect(screen.getByRole('alert').textContent).toMatch(/MA-01: la distribución debe sumar 20/)
  expect((screen.getByRole('button', { name: 'Guardar avance' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(field, { target: { value: '16' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar avance' }))
  await screen.findByText('Avance guardado.')
  const request = fetch.mock.calls.find(([, init]) => init.method === 'POST')?.[1]
  expect(request?.credentials).toBe('omit')
  expect(JSON.parse(String(request?.body))).toMatchObject({ action: 'save', rows: [{ id: '3', counts: { ready: 16, pending: 4 } }] })
})

it('pide el nombre antes de mostrar el avance y usa una autorización distinta de la invitación', async () => {
  const rows = [{ ...row, section: 'MASTILES' as const, counts: { ...row.counts, pending: 16, galvanized: 4 } },
    { ...row, id: '4', code: 'MA-02', section: 'EEMM_CERCO' as const, weight: '300' }]
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(init.headers).toMatchObject({ 'X-OT-Invitation': 'invitacion' })
    expect(init.credentials).toBe('same-origin')
    expect(init.headers).not.toHaveProperty('Authorization')
    if (url.endsWith('/session')) {
      return JSON.parse(String(init.body)).name === 'María' ? json({ data: {} }, 201)
        : json({ error: { code: 'DENIED', message: 'Ese nombre no tiene autorización para ver los detalles de esta OT.' } }, 403)
    }
    if (url.endsWith('/detail')) return json({ data: {
      number: '2026-0161', description: 'Diez mástiles', client: 'TSM Demo', status: 'En Proceso',
      progress: 20, lots: 1, total: 2, completed: 0, packing: { quantity: 10, weight: 25 },
      cover: null, personnel: [], labor: null, documents: [],
      photos: [
        { id: 1, name: 'Soldadura.jpg', date: '2026-11-26T02:00:00Z', url: 'https://drive.google.com/file/d/PHOTO_1/view', uploaded_by: 'Sebastian' },
        { id: 2, name: 'Montaje.jpg', date: '2026-11-25T18:00:00Z', url: 'https://drive.google.com/file/d/PHOTO_2/view' },
        { id: 3, name: 'Corte.jpg', date: '2026-11-24T16:00:00Z', url: 'https://drive.google.com/file/d/PHOTO_3/view' },
      ],
      incidents: [], history: [],
      messages: [{ id: 1, text: 'Revisión de planta', date: null, author: 'Oficina', important: true }],
    } })
    return json({ data: { name: 'María', order: '2026-0161', selected_id: 1,
      packings: [{ id: 1, name: '10 mástiles' }], progress: { ...fixture('view'), rows, structures: 10, summary: summarizeDraft(rows) },
      reports: [{ date: plantDate(), url: 'https://drive.google.com/file/d/FOTO_ACTUAL/view' },
        { date: '2026-11-25', url: 'https://drive.google.com/file/d/FOTO_ANTERIOR/view' }] } })
  })
  vi.stubGlobal('fetch', fetch)
  sessionStorage.setItem('tsm:order-progress:invitacion', 'sesion-anterior')
  render(<MemoryRouter initialEntries={['/o#invitacion']}><SharedOrderProgressPage /></MemoryRouter>)
  const field = screen.getByLabelText('Ingresa tu nombre real')
  expect(screen.getByText('¿Tienes una cuenta activa?')).toBeTruthy()
  expect(screen.queryByText(/dirección IP/)).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: 'Pedro' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la OT' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Ese nombre no tiene autorización para ver los detalles de esta OT.')
  fireEvent.change(field, { target: { value: 'María' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la OT' }))
  await screen.findByRole('heading', { name: 'OT 2026-0161' })
  expect(sessionStorage.getItem('tsm:order-progress:invitacion')).toBeNull()
  expect(sessionStorage.getItem('tsm:ot-guest-invitation')).toBe('invitacion')
  expect(screen.getAllByRole('tab')).toHaveLength(8)
  expect(screen.getAllByRole('progressbar')).toHaveLength(1)
  expect(screen.queryByRole('link', { name: 'Volver al catálogo' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/login')
  expect(screen.getByText('Invitado', { exact: true })).toBeTruthy()
  expect(screen.getByRole('columnheader', { name: '×10' })).toBeTruthy()
  expect(screen.getByRole('rowheader', { name: /Mástiles/ })).toBeTruthy()
  expect(screen.getByRole('rowheader', { name: /EEMM y cerco/ })).toBeTruthy()
  expect(within(screen.getByRole('row', { name: /MA-02/ })).getByText('30 kg')).toBeTruthy()
  const lot = within(screen.getByRole('complementary', { name: 'Resumen del lote' }))
  expect(lot.getAllByText('Galvanizado').map(label => label.nextElementSibling?.lastElementChild?.textContent)).toEqual(['10 %', '5 %'])
  fireEvent.click(screen.getByRole('button', { name: 'Estadísticas' }))
  const statistics = screen.getByRole('dialog', { name: 'Estadísticas' })
  expect(within(statistics).getByRole('progressbar', { name: 'Peso listo' }).getAttribute('aria-valuenow')).toBe('25')
  fireEvent.click(within(statistics).getByRole('button', { name: 'Cerrar' }))
  fireEvent.click(screen.getByRole('button', { name: 'Historial de cambios' }))
  const history = screen.getByRole('dialog', { name: 'Historial de cambios' })
  expect(within(history).getByText('Sin cambios registrados.')).toBeTruthy()
  fireEvent.click(within(history).getByRole('button', { name: 'Cerrar' }))
  expect(screen.queryByRole('button', { name: 'Avisos' })).toBeNull()
  fireEvent.click(lot.getByRole('button', { name: 'Mensajería' }))
  const messages = screen.getByRole('dialog', { name: 'Mensajería' })
  expect(within(messages).getByText('Revisión de planta')).toBeTruthy()
  expect(within(messages).queryByRole('textbox')).toBeNull()
  fireEvent.click(within(messages).getByRole('button', { name: 'Cerrar' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Fotografías' }))
  expect(screen.getAllByText('25/11/2026')).toHaveLength(1)
  expect(screen.getByText('2 fotos')).toBeTruthy()
  expect(screen.getByText('24/11/2026')).toBeTruthy()
  // Igual que con sesión: tarjetas con vista previa y quién la subió, leídas con la invitación.
  expect(screen.getByRole('button', { name: 'Ver Soldadura.jpg' })).toBeTruthy()
  expect(screen.getByText(/^Sebastian · /)).toBeTruthy()
  expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/photos/1/thumbnail'))).toBe(true)
  expect(screen.queryByRole('heading', { name: 'Reportes fotográficos' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Otros documentos' }))
  expect(screen.getByRole('heading', { name: 'Reportes fotográficos' })).toBeTruthy()
  expect(screen.getAllByRole('link', { name: /Abrir en Drive/ })).toHaveLength(2)
  expect(screen.queryByRole('spinbutton')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Avance de producción' }))
  fireEvent.change(screen.getByLabelText('Avance al día'), { target: { value: '2026-11-25' } })
  fireEvent.click(screen.getByRole('tab', { name: 'Otros documentos' }))
  expect(screen.getByRole('link', { name: /Abrir en Drive/ }).getAttribute('href')).toContain('FOTO_ANTERIOR')
  fireEvent.click(screen.getByRole('tab', { name: 'Avance de producción' }))
  fireEvent.change(screen.getByLabelText('Avance al día'), { target: { value: '2026-11-24' } })
  fireEvent.click(screen.getByRole('tab', { name: 'Otros documentos' }))
  expect(screen.getByText('No hay reporte fotográfico para esta fecha.')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: 'Avance de producción' }))
  fireEvent.click(screen.getByRole('button', { name: 'Ver avance actual' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Otros documentos' }))
  expect(screen.getAllByRole('link', { name: /Abrir en Drive/ })).toHaveLength(2)
  expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull()
})

it('permite al administrador guardar nombres y consultar los ingresos de la OT', async () => {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/ingresos')) return json({ data: [{ id: 1, name: 'Juan', ip: '203.0.113.34', user_agent: 'Navegador demo',
      started_at: '2026-11-27T15:00:00Z', expires_at: '2026-11-28T03:00:00Z', ended_at: null }] })
    if (init.method === 'POST') {
      expect(JSON.parse(String(init.body))).toEqual({ action: 'save', names: ['Juan', 'María', 'Julián'] })
      return json({ data: { active: true, expired: false, expires_at: '2026-11-30T15:00:00Z', names: ['Juan', 'María', 'Julián'], token: 'unico' } })
    }
    return json({ data: { active: false, expired: true, expires_at: '2026-11-27T15:00:00Z', names: ['Juan'], token: null } })
  })
  vi.stubGlobal('fetch', fetch)
  render(<SessionProvider user={{ id: 1, display_name: 'Administrador', roles: ['administrador_sistema'], permissions: ['audit.view', 'ot.view'] }}>
    <OrderProgressAccessPanel orderId={161} />
  </SessionProvider>)
  const field = screen.getByLabelText('Nombres autorizados')
  const generate = await screen.findByRole('button', { name: 'Generar nuevo enlace' }) as HTMLButtonElement
  expect(screen.getByText(/El enlace anterior venció/)).toBeTruthy()
  expect(await screen.findByRole('button', { name: 'Quitar a Juan' })).toBeTruthy()
  fireEvent.change(field, { target: { value: 'María, Julián' } })
  await waitFor(() => expect(generate.disabled).toBe(false))
  fireEvent.click(generate)
  expect((await screen.findByRole('link', { name: 'Abrir consulta' })).getAttribute('href')).toMatch(/\/o#unico$/)
  expect(screen.getByText(/Vence el/).querySelector('time')?.dateTime).toBe('2026-11-30T15:00:00Z')
  fireEvent.click(screen.getByText('Registro de ingresos'))
  expect(await screen.findByText(/203\.0\.113\.34/)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Dispositivos que ingresaron' })).toBeTruthy()
})
