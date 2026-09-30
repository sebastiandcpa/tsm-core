// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { PhotoInboxPage } from './PhotoInboxPage'

const user = { id: 7, display_name: 'Planta', roles: ['produccion_planta'], permissions: ['production.labor.view', 'production.labor.manage'] }
const photo = { id: 1, nombre: 'ejemplo.png', captura: '2026-09-21T14:00:00+00:00', dia_carpeta: '2026-09-21', envio_autorizado: false, origen_captura: 'manual', almacenada: true, revisar_pendiente: false, estado: 'LISTA', motivo: 'Destino listo.', version: 1, personal: [{ id: 11, nombre: 'Ana Ejemplo' }], ot_id: 42, ot: 'DEMO-0001', proceso: 'Armado', tramos: [{ tramo_id: 7, version: 1, personal_id: 11 }], foto_publicada_id: null, miniatura_url: null }
function json(data: unknown, status = 200) { return { ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => data } as Response }
function setup(options: { failUpload?: boolean; storagePending?: boolean; readonly?: boolean } = {}) {
  const mutations: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes('/roster')) return json({ data: { personal: [{ id: 11, nombre: 'Ana Ejemplo', codigo_trabajador: 'DEMO-001', puesto_principal: null, puestos_secundarios: [] }], ots: [], procesos: [], centros_costo: [] } })
    if (url.includes('/calendar')) return json({ data: { dias: [{ fecha: '2026-09-21', total: 1, listas: 1, publicadas: 0 }] } })
    if (init.method !== 'GET') {
      mutations.push({ url, init })
      if (options.failUpload && mutations.length === 1) throw new Error('Respuesta perdida')
      if (options.storagePending && mutations.length === 1) return json({ data: { ...photo, almacenada: false, estado: 'ALMACENAMIENTO', motivo: 'Reenvía el archivo.' } }, 202)
      if (url.endsWith('/identify')) return json({ data: { fotos: [photo] } })
      if (url.endsWith('/send')) return json({ data: { fotos: [{ ...photo, estado: 'PUBLICADA' }] } })
      return json({ data: photo })
    }
    return json({ data: { fotos: [photo], hay_mas: false, total: 1, next_offset: null } })
  }))
  render(<MemoryRouter><SessionProvider user={options.readonly ? { ...user, permissions: ['production.labor.view'] } : user}><PhotoInboxPage /></SessionProvider></MemoryRouter>)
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
