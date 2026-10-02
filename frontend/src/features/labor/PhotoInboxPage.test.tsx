// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { PhotoInboxPage } from './PhotoInboxPage'

const user = { id: 7, display_name: 'Administrador', roles: ['administrador_sistema'], permissions: ['production.labor.view', 'production.labor.manage', 'photos.view'] }
const photo = { id: 1, nombre: 'ejemplo.png', captura: '2026-09-21T14:00:00+00:00', dia_carpeta: '2026-09-21', envio_autorizado: false, origen_captura: 'manual', almacenada: true, revisar_pendiente: false, estado: 'LISTA', motivo: 'Destino listo.', version: 1, personal: [{ id: 11, nombre: 'Ana Ejemplo' }], ot_id: 42, ot: 'DEMO-0001', proceso: 'Armado', tramos: [{ tramo_id: 7, version: 1, personal_id: 11 }], foto_publicada_id: null, miniatura_url: null }
function json(data: unknown, status = 200) { return { ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => data } as Response }
function setup(options: { failUpload?: boolean; storagePending?: boolean; readonly?: boolean; scope?: boolean; dayWork?: boolean; failDay?: boolean } = {}) {
  const mutations: { url: string; init: RequestInit }[] = []
  const displayed = options.scope ? { ...photo, estructuras: [{ id: 81, ot_id: 42, codigo: 'M01', alcance_id: 91, sub_ot_id: 12, sub_ot: 'DEMO-0001-1', descripcion: 'Mástil', tipo_id: 3, tipo: 'A', tipo_nombre: 'Mástil 1.8 m', site_id: 4, site: 'Site A' }] } : photo
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes('/roster')) return json({ data: { personal: [{ id: 11, nombre: 'Ana Ejemplo', codigo_trabajador: 'DEMO-001', puesto_principal: null, puestos_secundarios: [] }], ots: [{ id: 42, ot: '2026-0100' }], procesos: [], centros_costo: [] } })
    if (url.includes('/daily?')) return options.failDay ? json({ error: { message: 'Consulta no disponible' } }, 503) : json({ data: { registros: options.dayWork ? [{ ot_id: 42, proceso_nombre: 'Armado', personal: { id: 11, nombre: 'Ana Ejemplo' } }, { ot_id: 42, proceso_nombre: 'Armado', personal: { id: 11, nombre: 'Ana Ejemplo' } }] : [], tramos: [], totales_por_persona: [] } })
    if (url.includes('/calendar')) return json({ data: { dias: [{ fecha: '2026-09-21', total: 1, listas: 1, publicadas: 0 }] } })
    if (init.method !== 'GET') {
      mutations.push({ url, init })
      if (options.failUpload && mutations.length === 1) throw new Error('Respuesta perdida')
      if (options.storagePending && mutations.length === 1) return json({ data: { ...photo, almacenada: false, estado: 'ALMACENAMIENTO', motivo: 'Reenvía el archivo.' } }, 202)
      if (url.endsWith('/identify')) return json({ data: { fotos: [photo] } })
      if (url.endsWith('/send')) return json({ data: { fotos: [{ ...photo, estado: 'PUBLICADA' }] } })
      return json({ data: photo })
    }
    return json({ data: { fotos: [displayed], hay_mas: false, total: 1, next_offset: null } })
  }))
  render(<MemoryRouter><SessionProvider user={options.readonly ? { ...user, permissions: ['production.labor.view', 'photos.view'] } : user}><PhotoInboxPage /></SessionProvider></MemoryRouter>)
  return mutations
}
beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('sube varias fotos sin pedir personas ni OT y reintenta únicamente archivos pendientes', async () => {
  const requests = setup({ failUpload: true })
  await screen.findByRole('heading', { name: 'Identificar personas' })
  await userEvent.upload(screen.getByLabelText('Fotografías del día'), [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })])
  fireEvent.click(screen.getByRole('button', { name: 'Subir 2 fotos' }))
  await screen.findByText(/1 de 2 fotos almacenadas/)
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar pendientes' }))
  await waitFor(() => expect(requests).toHaveLength(3))
  const first = requests[0].init.body as FormData
  const retry = requests[2].init.body as FormData
  expect(first.get('idempotency_key')).toBe(retry.get('idempotency_key'))
  expect(first.get('personal_ids')).toBe('[]')
  expect(first.get('dia_carpeta')).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  expect(first.has('ot_id')).toBe(false)
  expect((requests[1].init.body as FormData).get('file')).toHaveProperty('name', 'b.png')
  expect(retry.get('file')).toHaveProperty('name', 'a.png')
})

it('conserva bytes y clave si la respuesta confirma almacenamiento pendiente', async () => {
  const requests = setup({ storagePending: true })
  await screen.findByRole('heading', { name: 'Identificar personas' })
  await userEvent.upload(screen.getByLabelText('Fotografías del día'), new File(['sample'], 'ejemplo.png', { type: 'image/png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Subir 1 foto' }))
  await screen.findByText(/0 de 1 fotos almacenadas/)
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar pendientes' }))
  await waitFor(() => expect(requests).toHaveLength(2))
  expect((requests[0].init.body as FormData).get('idempotency_key')).toBe((requests[1].init.body as FormData).get('idempotency_key'))
})

it('identifica la selección con versiones sin sustituir las horas de captura', async () => {
  const requests = setup()
  await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Ejemplo/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Asignar personas a selección' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(requests[0].url).toMatch(/identify$/)
  const values = JSON.parse(String(requests[0].init.body))
  expect(values).toMatchObject({ fotos: [{ id: 1, version: 1 }], personal_ids: [11] })
  expect(values).not.toHaveProperty('captura')
})

it('exige revisar OT y proceso antes de autorizar el envío', async () => {
  const requests = setup()
  await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Revisar envío · 1 lista' }))
  expect(requests).toHaveLength(0)
  expect(screen.getByRole('table').textContent).toContain('DEMO-0001')
  fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 foto a las OT' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(JSON.parse(String(requests[0].init.body))).toMatchObject({ fotos: [{ id: 1, version: 1, tramos: photo.tramos }] })
})

it('corrige en hora de Perú con versión sin mover la fecha de carpeta', async () => {
  const requests = setup()
  await screen.findByRole('button', { name: 'Corregir datos' })
  HTMLElement.prototype.scrollIntoView = vi.fn()
  fireEvent.click(screen.getByRole('button', { name: 'Corregir datos' }))
  const input = screen.getByLabelText(/Fecha y hora de la foto/) as HTMLInputElement
  expect(input.value).toBe('2026-09-21T09:00')
  fireEvent.change(input, { target: { value: '2026-09-21T09:30' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar corrección' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(requests[0].init.method).toBe('PATCH')
  expect(JSON.parse(String(requests[0].init.body))).toMatchObject({ version: 1, captura: '2026-09-21T09:30', personal_ids: [11] })
})

it('mantiene sólo la galería para quien no puede registrar', async () => {
  setup({ readonly: true })
  await screen.findByText('ejemplo.png')
  expect(screen.queryByRole('button', { name: 'Corregir datos' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Subir fotos del día' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Identificar personas' })).toBeNull()
})

it('muestra la estructura identificada por el tareo aunque todavía no exista un PL', async () => {
  setup({ scope: true })
  await screen.findByText(/Alcance identificado; PL pendiente/)
  expect(screen.getByText(/M01 · Site A/).textContent).toContain('Sub-OT: DEMO-0001-1 · Tipo: A')
})

it('consulta las OT trabajadas en el día sin asignar ese destino a las fotos y sin duplicar personas', async () => {
  const requests = setup({ dayWork: true })
  await screen.findByRole('heading', { name: 'OT con tareo del día · 1' })
  const context = screen.getByRole('region', { name: 'OT con tareo del día · 1' })
  expect(context.textContent?.match(/Ana Ejemplo/g)).toHaveLength(1)
  expect(context.textContent).toContain('Horas sin horario')
  expect(context.textContent).toContain('2026-0100')
  expect(screen.getByText(/DEMO-0001 · Armado/)).toBeTruthy()
  expect(requests).toHaveLength(0)
})

it('permite subir sin OT del día y consulta de nuevo al cambiar de carpeta', async () => {
  setup()
  await screen.findByText(/No hay OT con tareo en esta fecha/)
  fireEvent.change(screen.getByLabelText('Día de la carpeta'), { target: { value: '2026-10-02' } })
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/production/labor/daily?fecha=2026-10-02', expect.anything()))
  expect(screen.getByLabelText('Fotografías del día')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Consultar tareo' }).getAttribute('href')).toBe('/labor?date=2026-10-02')
})

it('un fallo de la consulta diaria no bloquea la carga ni la galería', async () => {
  setup({ failDay: true })
  await screen.findByText(/No se pudo consultar el tareo/)
  expect(screen.getByText('ejemplo.png')).toBeTruthy()
  expect(screen.getByLabelText('Fotografías del día')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Reintentar consulta' })).toBeTruthy()
})
