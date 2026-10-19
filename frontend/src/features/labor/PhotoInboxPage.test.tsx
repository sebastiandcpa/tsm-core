// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { PhotoInboxPage } from './PhotoInboxPage'
import type { InboxPhoto } from './photoApi'
import { businessDayKey } from '../../shared/businessTime'

const user = { id: 7, display_name: 'Administrador', roles: ['administrador_sistema'], permissions: ['production.labor.view', 'production.labor.manage', 'photos.view', 'ot.view'] }
const photo: InboxPhoto = { id: 1, nombre: 'ejemplo.png', captura: '2026-09-21T14:00:00+00:00', dia_carpeta: '2026-09-21', envio_autorizado: false, origen_captura: 'manual', almacenada: true, revisar_pendiente: false, estado: 'LISTA', motivo: 'Destino listo.', version: 1, personal: [{ id: 11, nombre: 'Ana Ejemplo' }], ot_id: 42, ot: 'DEMO-0001', proceso: 'Armado', tramos: [{ tramo_id: 7, version: 1, personal_id: 11 }], foto_publicada_id: null, miniatura_url: null as string | null, supports_material: false, es_material: false, ot_material_id: null as number | null }
function json(data: unknown, status = 200) { return { ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => data } as Response }
function setup(options: { failUpload?: boolean; storagePending?: boolean; readonly?: boolean; scope?: boolean; dayWork?: boolean; dayIntervals?: boolean; failDay?: boolean; manyPeople?: boolean; desktop?: boolean; drive?: boolean; published?: boolean; material?: boolean; thumbnail?: boolean; failedCopy?: boolean; manyPhotos?: boolean; accentPerson?: boolean; failIdentify?: boolean; pagination?: boolean; actionsClosed?: boolean; route?: string; unidentified?: boolean; initialManual?: boolean; unsupportedManual?: boolean } = {}) {
  if (options.desktop) vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  let published = !!options.published
  const mutations: { url: string; init: RequestInit }[] = []
  let displayed = options.scope ? { ...photo, estructuras: [{ id: 81, ot_id: 42, codigo: 'M01', alcance_id: 91, sub_ot_id: 12, sub_ot: 'DEMO-0001-1', descripcion: 'Mástil', tipo_id: 3, tipo: 'A', tipo_nombre: 'Mástil 1.8 m', site_id: 4, site: 'Site A' }] } : photo
  displayed = { ...displayed, ...(options.material ? { supports_material: true } : {}), ...(options.thumbnail ? { miniatura_url: '/api/v1/production/photo-inbox/1/thumbnail?token=demo' } : {}) }
  displayed = { ...displayed, supports_manual_destination: !options.unsupportedManual, ...(options.unidentified ? { captura: null, estado: 'IDENTIFICAR', personal: [], ot_id: null, ot: null, proceso: null, tramos: [] } : {}), ...(options.initialManual ? { destino_manual: true, ot_manual_id: 42, proceso_manual_id: 9, tramos: [] } : {}) }
  if (options.failedCopy) displayed = { ...displayed, estado: 'REINTENTAR' }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes('/roster')) return json({ data: { personal: options.manyPeople ? Array.from({ length: 14 }, (_, i) => ({ id: i + 11, nombre: `Persona ${i + 1}`, codigo_trabajador: `DEMO-${i + 1}`, linea: i === 13 ? 'GRATING' : 'TELECOM', puesto_principal: null, puestos_secundarios: [] })) : [{ id: 11, nombre: options.accentPerson ? 'Ángela Pérez' : 'Ana Ejemplo', codigo_trabajador: 'DEMO-001', puesto_principal: null, puestos_secundarios: [] }], ots: [{ id: 42, ot: '2026-0100' }], procesos: [{ id: 9, codigo: 'ARM', nombre: 'Armado' }], centros_costo: [] } })
    if (url.includes('/daily?')) return options.failDay ? json({ error: { message: 'Consulta no disponible' } }, 503) : json({ data: { registros: options.dayWork ? [{ ot_id: 42, proceso_nombre: 'Armado', personal: { id: 11, nombre: 'Ana Ejemplo' } }, { ot_id: 42, proceso_nombre: 'Armado', personal: { id: 11, nombre: 'Ana Ejemplo' } }] : [], tramos: options.dayIntervals ? [{ id: 71, personal_id: 11, ot_id: 42, activo: true, hora_inicio: '22:00', hora_fin: '02:00', fin_dia_siguiente: true, horas: '4', proceso_id: null }, { id: 72, personal_id: 11, ot_id: 42, activo: false, hora_inicio: '10:00', hora_fin: '11:00', fin_dia_siguiente: false, horas: '1', proceso_id: null }] : [], totales_por_persona: [] } })
    if (url.includes('/drive?')) return json({ data: { enabled: !!options.drive, supports_sync: !!options.drive, reason: null, folders: options.drive ? [{ id: 'day', name: '21/9/2026', fecha: '2026-09-21', url: '/drive-day' }] : [], root_url: options.drive ? '/drive-root' : null } })
    if (url.endsWith('/drive/sync')) { mutations.push({ url, init }); return json({ data: { imported: 0, existing: 1, has_more: false, errors: [], folder_count: 1 } }) }
    if (url.endsWith('/drive/day')) { mutations.push({ url, init }); return json({ data: { id: 'new-day', name: '21/9/2026', fecha: '2026-09-21', url: '/drive-day' } }) }
    if (url.includes('/calendar')) return json({ data: { dias: [{ fecha: '2026-09-21', total: 1, listas: 1, publicadas: 0 }] } })
    if (init.method !== 'GET') {
      mutations.push({ url, init })
      if (options.failUpload && mutations.length === 1) throw new Error('Respuesta perdida')
      if (options.storagePending && mutations.length === 1) return json({ data: { ...photo, almacenada: false, estado: 'ALMACENAMIENTO', motivo: 'Reenvía el archivo.' } }, 202)
      if (init.method === 'PATCH' && options.material) { const body = JSON.parse(String(init.body)); displayed = { ...displayed, es_material: body.es_material, ot_material_id: body.ot_material_id, ot_id: body.ot_material_id, ot: '2026-0100', personal: [], proceso: null as unknown as string, tramos: [], version: displayed.version + 1 }; return json({ data: displayed }) }
      if (url.endsWith('/identify') && !options.failIdentify) {
        const body = JSON.parse(String(init.body))
        if (body.destino_manual || displayed.destino_manual) {
          displayed = { ...displayed, destino_manual: body.destino_manual, ot_manual_id: body.destino_manual ? body.ot_manual_id : null, proceso_manual_id: body.destino_manual ? body.proceso_manual_id : null, ot_id: 42, ot: '2026-0100', proceso: 'Armado', estado: 'LISTA', personal: body.personal_ids.map((id: number) => ({ id, nombre: 'Ana Ejemplo' })), tramos: body.destino_manual ? [] : photo.tramos, version: displayed.version + 1 }
          return json({ data: { fotos: [displayed] } })
        }
      }
      if (url.endsWith('/identify')) return options.failIdentify ? json({ error: { message: 'No se pudo guardar' } }, 409) : json({ data: { fotos: [photo] } })
      if (url.endsWith('/send')) { published = true; return json({ data: { fotos: [{ ...photo, estado: 'PUBLICADA', foto_publicada_id: 1 }] } }) }
      return json({ data: photo })
    }
    if (options.pagination) {
      const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset') || 0)
      const all = Array.from({ length: 18 }, (_, index) => ({ ...displayed, id: index + 1, nombre: index ? `planta-${index + 1}.png` : displayed.nombre }))
      return json({ data: { fotos: all.slice(offset, offset + 8), hay_mas: offset + 8 < all.length, total: all.length, next_offset: offset + 8 < all.length ? offset + 8 : null } })
    }
    return json({ data: { fotos: options.manyPhotos ? [displayed, { ...photo, id: 2, nombre: 'segunda.png', estado: 'IDENTIFICAR', personal: [] }, { ...photo, id: 3, nombre: 'tercera.png', estado: 'IDENTIFICAR', personal: [] }] : [published ? { ...displayed, estado: 'PUBLICADA', foto_publicada_id: 1 } : displayed], hay_mas: !!options.pagination, total: options.manyPhotos ? 3 : 1, next_offset: null } })
  }))
  render(<MemoryRouter initialEntries={[options.route || '/labor/photos']}><SessionProvider user={options.readonly ? { ...user, permissions: ['production.labor.view', 'photos.view'] } : user}><PhotoInboxPage /></SessionProvider></MemoryRouter>)
  if (!options.desktop && !options.actionsClosed) fireEvent.click(screen.getByText('Acciones', { selector: 'summary' }))
  return mutations
}
beforeEach(() => { HTMLElement.prototype.scrollIntoView = vi.fn() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each([true, false])('guarda OT y proceso sin tareo ni personas y requiere revisar el envío (escritorio %s)', async desktop => {
  const requests = setup({ desktop, unidentified: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  expect((screen.getByRole('radio', { name: /Cruzar con tareo/ }) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('radio', { name: /Ingresar OT y proceso/ }))
  const save = screen.getByRole('button', { name: 'Guardar OT y proceso' })
  expect(save.hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /Orden de trabajo:/ }))
  fireEvent.click(screen.getByRole('option', { name: '2026-0100' }))
  expect(save.hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /Proceso:/ }))
  fireEvent.click(screen.getByRole('option', { name: 'Armado' }))
  expect(save.hasAttribute('disabled')).toBe(false)
  fireEvent.click(save)
  await screen.findByText('OT y proceso guardados manualmente en 1 foto. Revisa el envío para publicarlas.')
  expect(requests).toHaveLength(1)
  expect(JSON.parse(String(requests[0].init.body))).toMatchObject({ destino_manual: true, ot_manual_id: 42, proceso_manual_id: 9, personal_ids: [], fotos: [{ id: 1, version: 1 }] })
  await waitFor(() => expect(screen.getByRole('button', { name: desktop ? 'Realizar envíos · 1' : 'Revisar envío · 1 lista' }).hasAttribute('disabled')).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: desktop ? 'Realizar envíos · 1' : 'Revisar envío · 1 lista' }))
  expect(screen.getByRole('table').textContent).toContain('Asignación manual · Sin cruce con tareo')
  expect(requests).toHaveLength(1)
})

it('vuelve al cruce con tareo y permite descartar un cambio de modo', async () => {
  const requests = setup({ desktop: true, initialManual: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  expect((screen.getByRole('radio', { name: /Ingresar OT y proceso/ }) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('radio', { name: /Cruzar con tareo/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  expect((screen.getByRole('radio', { name: /Ingresar OT y proceso/ }) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('radio', { name: /Cruzar con tareo/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Asignar personas' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(JSON.parse(String(requests[0].init.body))).toMatchObject({ destino_manual: false, personal_ids: [11] })
  expect(JSON.parse(String(requests[0].init.body))).not.toHaveProperty('ot_manual_id')
})

it('mantiene el cruce disponible cuando falta la actualización de asignación manual', async () => {
  setup({ desktop: true, unsupportedManual: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  expect(screen.getByRole('radio', { name: /Ingresar OT y proceso/ }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('radio', { name: /Cruzar con tareo/ }).hasAttribute('disabled')).toBe(false)
  expect(screen.getByText(/actualiza la aplicación y su base de datos/)).toBeTruthy()
})

it('abre un solo calendario y vuelve al control de fecha con Escape', async () => {
  setup({ desktop: true })
  await screen.findByRole('button', { name: 'Corregir datos' })
  const user = userEvent.setup()
  screen.getByLabelText('Día de la carpeta').focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('dialog', { name: 'Elegir día de fotografías' })).toBeTruthy()
  expect(screen.queryByLabelText('Mes')).toBeNull()
  expect(screen.queryByRole('navigation', { name: 'Días del mes' })).toBeNull()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByLabelText('Día de la carpeta'))
})

it('conserva el día de trabajo al pasar de la planilla a fotografías y volver al registro escrito', async () => {
  setup({ desktop: true, route: '/labor/photos?date=2026-10-05' })
  await screen.findByRole('button', { name: 'Corregir datos' })
  expect((screen.getByLabelText('Día de la carpeta') as HTMLInputElement).value).toBe('2026-10-05')
  expect(screen.getByRole('link', { name: 'Registrar tareo' }).getAttribute('href')).toBe('/labor?date=2026-10-05')
})

it('abre hoy por defecto con una sola fecha y sin desplegar el archivo de carpetas', async () => {
  setup({ desktop: true })
  await screen.findByRole('button', { name: 'Corregir datos' })
  expect(screen.getByLabelText('Día de la carpeta')).toHaveProperty('value', businessDayKey(new Date()))
  expect(screen.getByLabelText('Día de la carpeta').textContent).toContain('Hoy')
  expect(screen.queryByRole('dialog', { name: 'Elegir día de fotografías' })).toBeNull()
  expect(screen.queryByLabelText('Mes')).toBeNull()
  expect(screen.queryByRole('navigation', { name: 'Días del mes' })).toBeNull()
})

it('marca la carpeta confirmada en verde y muestra las fotos del día elegido', async () => {
  setup({ desktop: true, drive: true, route: '/labor/photos?date=2026-09-21' })
  await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' })
  expect(screen.queryByText('Carpeta disponible')).toBeNull()
  expect(screen.queryByRole('group', { name: 'Carpeta y fotos del día' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Abrir carpeta del día' })).toBeNull()
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  expect(screen.getByRole('link', { name: 'Abrir carpeta del día' }).getAttribute('href')).toBe('/drive-day')
  expect(screen.getByRole('gridcell', { name: /^21 de setiembre de 2026, carpeta disponible, 1 foto/ }).classList.contains('has-folder')).toBe(true)
})

it('elegir de nuevo el día activo conserva las fotos y termina la selección del calendario', async () => {
  setup({ desktop: true, route: '/labor/photos?date=2026-09-21' })
  await screen.findByRole('button', { name: 'Corregir datos' })
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('gridcell', { name: /^21 de setiembre de 2026/ }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('region', { name: 'Galería del día' }).getAttribute('aria-busy')).toBe('false')
  expect(screen.getByRole('button', { name: 'Ver fotografía ejemplo.png' })).toBeTruthy()
})

it('descarta una fecha de enlace que no existe en el calendario', async () => {
  setup({ desktop: true, route: '/labor/photos?date=2026-02-31' })
  await screen.findByRole('button', { name: 'Corregir datos' })
  expect((screen.getByLabelText('Día de la carpeta') as HTMLInputElement).value).not.toBe('2026-02-31')
})

it('mantiene la corrección abierta al intentar ir al tareo con cambios pendientes', async () => {
  setup({ desktop: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Corregir datos' }))
  fireEvent.click(screen.getByRole('link', { name: 'Registrar tareo' }))
  expect(screen.getByRole('heading', { name: 'Corregir fotografía' })).toBeTruthy()
  expect(screen.getByText(/Finaliza la operación pendiente/)).toBeTruthy()
})

it('revisa un envío fallido antes de autorizar el movimiento con versión y destino', async () => {
  const requests = setup({ desktop: true, failedCopy: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Revisar cruce' }))
  await screen.findByRole('heading', { name: 'Revisar envío a las OT' })
  expect(requests).toHaveLength(0)
  expect(screen.getByText(/Se moverán los archivos/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 foto a las OT' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(requests[0].url).toMatch(/\/send$/)
  expect(JSON.parse(String(requests[0].init.body))).toMatchObject({ tipo_envio: 'movimiento', fotos: [{ id: 1, version: 1, tramos: photo.tramos }] })
})

it('relee la cámara sin guardar hasta confirmar la corrección', async () => {
  const requests = setup({ desktop: true })
  const existingFetch = window.fetch
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/capture-details')) return Promise.resolve(json({ data: {
      foto_id: 1, version: 1, captura: '2026-09-21T13:15:30+00:00', origen_captura: 'exif_plant',
    } }))
    return existingFetch(input, init)
  }))
  fireEvent.click(await screen.findByRole('button', { name: 'Corregir datos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Leer hora del original' }))
  await screen.findByText(/Hora original recuperada/)
  expect((screen.getByLabelText('Fecha y hora de la foto') as HTMLInputElement).value).toMatch(/^2026-09-21T08:15:30(?:\.000)?$/)
  expect(requests).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar corrección' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(JSON.parse(String(requests[0].init.body)).captura).toBe('2026-09-21T08:15:30')
})

it('abre el tareo desde el menú lateral y vuelve conservando la selección', async () => {
  setup({ desktop: true, dayWork: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: /^Tareo del día/ }))
  await screen.findByRole('heading', { name: 'Tareo del día y cruce automático' })
  expect(screen.queryByRole('region', { name: 'Galería del día' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Volver a las fotos' }))
  expect(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png' })).toHaveProperty('checked', true)
})

it('sube varias fotos sin pedir personas ni OT y reintenta únicamente archivos pendientes', async () => {
  const requests = setup({ failUpload: true })
  await screen.findByRole('button', { name: 'Subir fotos' })
  fireEvent.click(screen.getByRole('button', { name: 'Subir fotos' }))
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
  await screen.findByRole('button', { name: 'Subir fotos' })
  fireEvent.click(screen.getByRole('button', { name: 'Subir fotos' }))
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
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  expect(screen.getByRole('checkbox', { name: /Ana Ejemplo/ })).toHaveProperty('checked', true)
  fireEvent.click(screen.getByRole('button', { name: 'Asignar a las fotos' }))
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
  expect(JSON.parse(String(requests[0].init.body)).tipo_envio).toBe('movimiento')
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
  await screen.findByText('ejemplo.png')
  fireEvent.click(screen.getByRole('button', { name: /^Tareo del día/ }))
  await screen.findByRole('heading', { name: 'OT con tareo del día · 1' })
  const context = screen.getByRole('region', { name: 'OT con tareo del día · 1' })
  expect(context.textContent?.match(/Ana Ejemplo/g)).toHaveLength(1)
  expect(context.textContent).toContain('Horas sin horario')
  expect(context.textContent).toContain('2026-0100')
  expect(screen.getByText(/DEMO-0001 · Armado/)).toBeTruthy()
  expect(requests).toHaveLength(0)
})

it('permite subir sin OT del día y consulta de nuevo al cambiar de carpeta', async () => {
  setup({ route: '/labor/photos?date=2026-10-01' })
  await screen.findByText('ejemplo.png')
  fireEvent.click(screen.getByRole('button', { name: /^Tareo del día/ }))
  await screen.findByText(/No hay OT con tareo en esta fecha/)
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('gridcell', { name: /^2 de octubre de 2026/ }))
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/production/labor/daily?fecha=2026-10-02', expect.anything()))
  expect(screen.getByRole('button', { name: 'Subir fotos' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Consultar tareo' }).getAttribute('href')).toBe('/labor?date=2026-10-02')
})

it('muestra los horarios activos con trabajador y duración, conservando el aviso de día siguiente', async () => {
  const requests = setup({ desktop: true, dayIntervals: true })
  await screen.findByText('ejemplo.png')
  fireEvent.click(screen.getByRole('button', { name: /^Tareo del día/ }))
  const context = await screen.findByRole('region', { name: 'OT con tareo del día · 1' })
  expect(within(context).getByText('1 tramo con horario')).toBeTruthy()
  expect(within(context).getByText('22:00–02:00 · día siguiente')).toBeTruthy()
  expect(within(context).getByText('4 h')).toBeTruthy()
  expect(within(context).queryByText('10:00–11:00')).toBeNull()
  expect(requests).toHaveLength(0)
})

it('un fallo de la consulta diaria no bloquea la carga ni la galería', async () => {
  setup({ failDay: true })
  await screen.findByText('ejemplo.png')
  fireEvent.click(screen.getByRole('button', { name: /^Tareo del día/ }))
  await screen.findByText(/No se pudo consultar el tareo/)
  expect(screen.getByText('ejemplo.png')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Subir fotos' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Reintentar consulta' })).toBeTruthy()
})

it('conserva la identificación al filtrar, tocar fuera y volver a abrir, con límite de doce personas', async () => {
  const requests = setup({ manyPeople: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  const dialog = screen.getByRole('dialog', { name: 'Identificar personas' })
  const picker = within(dialog).getByRole('group', { name: 'Personas en las fotos' })
  within(picker).getAllByRole('checkbox').slice(0, 12).filter(control => !(control as HTMLInputElement).checked).forEach(control => fireEvent.click(control))
  expect(within(picker).getByRole('checkbox', { name: /Persona 13.*DEMO-13/ })).toHaveProperty('disabled', true)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Producción Grating' }))
  expect(within(dialog).getByRole('checkbox', { name: /Persona 14.*DEMO-14/ })).toHaveProperty('disabled', true)
  fireEvent.mouseDown(dialog.parentElement!)
  expect(screen.getByRole('dialog')).toBe(dialog)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar identificación' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  expect(screen.getByText('12 personas seleccionadas · Máximo 12')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
  expect(within(screen.getByRole('group', { name: 'Personas en las fotos' })).getByRole('checkbox', { name: /Persona 1 .*DEMO-1$/ })).toHaveProperty('checked', true)
  fireEvent.change(screen.getByLabelText('Buscar trabajador'), { target: { value: 'Persona 13' } })
  expect(screen.getByText('12 personas seleccionadas · Máximo 12')).toBeTruthy()
  expect(requests).toHaveLength(0)
})

it('conserva la cola al cerrar la carga y reabrirla sin sustituir archivos ni claves', async () => {
  const requests = setup()
  await screen.findByText('ejemplo.png')
  fireEvent.click(screen.getByRole('button', { name: 'Subir fotos' }))
  await userEvent.upload(screen.getByLabelText('Fotografías del día'), new File(['local'], 'local.png', { type: 'image/png' }))
  fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar carga' }))
  expect(screen.getByLabelText('Día de la carpeta')).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Continuar carga' }))
  expect(screen.getByLabelText('Fotografías del día')).toHaveProperty('disabled', true)
  expect(screen.getByText('local.png')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Subir 1 foto' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect((requests[0].init.body as FormData).get('file')).toHaveProperty('name', 'local.png')
})

it('en escritorio identifica junto a la foto completa y revisa el envío antes de mover los archivos', async () => {
  const requests = setup({ desktop: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  const inspector = screen.getByRole('complementary', { name: 'Identificación y envío' })
  expect(screen.getByRole('region', { name: 'Vista completa de la fotografía' }).textContent).toContain('DEMO-0001 · Armado')
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(within(inspector).getByRole('button', { name: 'Asignar personas' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Realizar envíos · 1' })).toHaveProperty('disabled', false))
  fireEvent.click(screen.getByRole('button', { name: 'Realizar envíos · 1' }))
  expect(requests).toHaveLength(1)
  expect(screen.getByRole('dialog', { name: 'Revisar envío a las OT' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 foto a las OT' }))
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[1].url).toMatch(/send$/)
  expect(JSON.parse(String(requests[1].init.body)).fotos).toEqual([{ id: 1, version: 1, tramos: photo.tramos }])
})

it('sincroniza sólo con el botón, sin importar al abrir, cambiar día o volver a la ventana', async () => {
  const requests = setup({ drive: true, route: '/labor/photos?date=2026-09-20' })
  await screen.findByRole('link', { name: /Bandeja de fotografías/ })
  expect(requests).toHaveLength(0)
  window.dispatchEvent(new Event('focus'))
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('gridcell', { name: /^21 de setiembre de 2026/ }))
  await screen.findByText('ejemplo.png')
  expect(requests).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Sincronizar Drive' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(requests[0].url).toMatch(/drive\/sync$/)
  expect(JSON.parse(String(requests[0].init.body)).fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(screen.getByRole('link', { name: /Bandeja de fotografías/ }).getAttribute('href')).toBe('/drive-root')
  await waitFor(() => expect(screen.getByLabelText('Día de la carpeta')).toHaveProperty('disabled', false))
  fireEvent.click(screen.getByRole('button', { name: 'Día siguiente' }))
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Crear carpeta del día' })).toHaveProperty('disabled', false))
  fireEvent.click(screen.getByRole('button', { name: 'Crear carpeta del día' }))
  await waitFor(() => expect(requests.some(r => r.url.endsWith('/drive/day'))).toBe(true))
})

it('amplía la foto en móvil y conserva el diálogo al tocar fuera', async () => {
  setup({ readonly: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  const dialog = screen.getByRole('dialog', { name: 'Fotografía del día' })
  expect(within(dialog).getByText('Captura: 09:00')).toBeTruthy()
  fireEvent.mouseDown(dialog.parentElement!)
  expect(screen.getByRole('dialog')).toBe(dialog)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar fotografía' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('no envía una identificación anterior mientras haya personas en preparación', async () => {
  const requests = setup({ desktop: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Ejemplo/ }))
  expect(screen.getByRole('button', { name: 'Realizar envíos · 1' })).toHaveProperty('disabled', true)
  expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy()
  expect(requests).toHaveLength(0)
})

it('habilita el enlace directo a Fotografías de la OT sólo después de publicar', async () => {
  const requests = setup()
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  expect(screen.queryByRole('link', { name: 'Ver fotografías de la OT DEMO-0001' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Revisar envío · 1 lista' }))
  fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 foto a las OT' }))
  const link = await screen.findByRole('link', { name: 'Ver fotografías de la OT DEMO-0001' })
  expect(link.getAttribute('href')).toBe('/orders/DEMO-0001?section=photos')
  expect(requests).toHaveLength(1)
})

it('la tarjeta y el inspector conservan el enlace a la misma OT publicada', async () => {
  setup({ desktop: true, published: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  const links = screen.getAllByRole('link', { name: 'Ver fotografías de la OT DEMO-0001' })
  expect(links).toHaveLength(2)
  links.forEach(link => expect(link.getAttribute('href')).toBe('/orders/DEMO-0001?section=photos'))
})

it('no muestra un acceso a la OT cuando el usuario no tiene permiso para verla', async () => {
  setup({ readonly: true, published: true })
  await screen.findByText('ejemplo.png')
  expect(screen.queryByRole('link', { name: 'Ver fotografías de la OT DEMO-0001' })).toBeNull()
})


it.each([true, false])('asigna material sin personas y bloquea el envío hasta guardar la OT (escritorio %s)', async desktop => {
  const requests = setup({ desktop, material: true })
  await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Fotografía de material/ }))
  expect(screen.queryByRole('checkbox', { name: /Ana Ejemplo/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'Guardar OT del material' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /Orden de trabajo:/ }))
  fireEvent.click(screen.getByRole('option', { name: '2026-0100' }))
  expect(screen.queryByRole('listbox')).toBeNull()
  if (desktop) expect(screen.getByRole('button', { name: 'Realizar envíos · 1' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Guardar OT del material' }))
  await screen.findByText('OT del material guardada. La foto está lista para moverla a su OT.')
  expect(requests).toHaveLength(1)
  expect(requests[0].init.method).toBe('PATCH')
  const values = JSON.parse(String(requests[0].init.body))
  expect(values).toMatchObject({ es_material: true, ot_material_id: 42, personal_ids: [], version: 1 })
  expect(values).not.toHaveProperty('captura')
  await waitFor(() => expect(screen.getByRole('button', { name: desktop ? 'Realizar envíos · 1' : 'Revisar envío · 1 lista' }).hasAttribute('disabled')).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: desktop ? 'Realizar envíos · 1' : 'Revisar envío · 1 lista' }))
  expect(screen.getByRole('table').textContent).toContain('Material')
  expect(requests).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 foto a las OT' }))
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(JSON.parse(String(requests[1].init.body))).toMatchObject({ fotos: [{ id: 1, version: 2, tramos: [] }] })
})

it('solicita miniaturas nítidas para la galería y la inspección sin perder parámetros existentes', async () => {
  setup({ desktop: true, thumbnail: true })
  const gallery = await screen.findByAltText('Vista previa de ejemplo.png')
  expect(gallery.getAttribute('src')).toBe('/api/v1/production/photo-inbox/1/thumbnail?token=demo&size=640')
  fireEvent.click(screen.getByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  expect(screen.getByAltText('Foto completa: ejemplo.png').getAttribute('src')).toContain('&size=1024')
})


it('busca trabajadores por palabras sin tildes con Telecom como línea inicial', async () => {
  setup({ desktop: true, accentPerson: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  expect(screen.getByRole('button', { name: 'Producción Telecom' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.change(screen.getByLabelText('Buscar trabajador'), { target: { value: 'perez angela' } })
  expect(screen.getByRole('checkbox', { name: /Ángela Pérez/ })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Buscar trabajador'), { target: { value: 'demo-001' } })
  expect(screen.getByRole('checkbox', { name: /Ángela Pérez/ })).toBeTruthy()
})

it('inicia en Telecom y permite consultar Grating y Todos sin perder las personas elegidas', async () => {
  setup({ desktop: true, manyPeople: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  expect(screen.getByRole('button', { name: 'Producción Telecom' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByRole('checkbox', { name: /Persona 14.*DEMO-14/ })).toBeNull()
  fireEvent.click(screen.getByRole('checkbox', { name: /Persona 2 .*DEMO-2$/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Producción Grating' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Persona 14.*DEMO-14/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
  expect(screen.getByRole('checkbox', { name: /Persona 2 .*DEMO-2$/ })).toHaveProperty('checked', true)
  expect(screen.getByRole('checkbox', { name: /Persona 14.*DEMO-14/ })).toHaveProperty('checked', true)
})

it('protege el borrador al volver a la galería sin mostrar un aviso que desplace el contenido', async () => {
  const requests = setup({ desktop: true, manyPhotos: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Ejemplo/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Volver a la galería' }))
  const otherPhoto = screen.getByRole('button', { name: 'Ver fotografía segunda.png' })
  expect(otherPhoto).toHaveProperty('disabled', true)
  fireEvent.click(otherPhoto)
  expect(screen.queryByText('Guarda o descarta los cambios antes de abrir otra foto.')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  expect(screen.getByRole('checkbox', { name: /Ana Ejemplo/ })).toHaveProperty('checked', false)
  expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  fireEvent.click(screen.getByRole('button', { name: 'Volver a la galería' }))
  expect(screen.getByRole('button', { name: 'Ver fotografía segunda.png' })).toHaveProperty('disabled', false)
  expect(requests).toHaveLength(0)
})

it('abrir otra foto conserva la selección múltiple y la asignación incluye sólo esas versiones', async () => {
  const requests = setup({ desktop: true, manyPhotos: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar segunda.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Ver fotografía tercera.png' }))
  expect(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png', hidden: true })).toHaveProperty('checked', true)
  expect(screen.getByRole('checkbox', { name: 'Seleccionar segunda.png', hidden: true })).toHaveProperty('checked', true)
  expect(screen.getByRole('checkbox', { name: 'Seleccionar tercera.png', hidden: true })).toHaveProperty('checked', false)
  expect(screen.getByText(/Esta vista previa está fuera de la selección/)).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Ejemplo/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Asignar personas' }))
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(JSON.parse(String(requests[0].init.body))).toMatchObject({ fotos: [{ id: 1, version: 1 }, { id: 2, version: 1 }], personal_ids: [11] })
})

it('Mayús selecciona un rango completo sin añadir fotos fuera del rango', async () => {
  setup({ desktop: true, manyPhotos: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar tercera.png' }), { shiftKey: true })
  for (const name of ['ejemplo.png', 'segunda.png', 'tercera.png']) expect(screen.getByRole('checkbox', { name: `Seleccionar ${name}` })).toHaveProperty('checked', true)
})

it('guarda y avanza a la siguiente pendiente; reutilizar el equipo requiere otra confirmación', async () => {
  const requests = setup({ desktop: true, manyPhotos: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar y siguiente' }))
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Seleccionar segunda.png', hidden: true })).toHaveProperty('checked', true))
  expect(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png', hidden: true })).toHaveProperty('checked', false)
  expect(requests).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Usar último equipo · 1' }))
  expect(screen.getByRole('checkbox', { name: /Ana Ejemplo/ })).toHaveProperty('checked', true)
  expect(requests).toHaveLength(1)
  expect(screen.getByLabelText('Día de la carpeta')).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  expect(screen.getByRole('checkbox', { name: /Ana Ejemplo/ })).toHaveProperty('checked', false)
  expect(screen.getByLabelText('Día de la carpeta')).toHaveProperty('disabled', false)
})

it('un fallo al guardar conserva la foto y las personas sin avanzar ni publicar', async () => {
  const requests = setup({ desktop: true, manyPhotos: true, failIdentify: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar y siguiente' }))
  await screen.findByRole('alert')
  expect(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png', hidden: true })).toHaveProperty('checked', true)
  expect(screen.getByRole('checkbox', { name: 'Seleccionar segunda.png', hidden: true })).toHaveProperty('checked', false)
  expect(screen.getByRole('checkbox', { name: /Ana Ejemplo/ })).toHaveProperty('checked', true)
  expect(requests).toHaveLength(1)
})

it('filtra fotos por persona u OT y cambia de día sin sincronizar ni escribir', async () => {
  const requests = setup({ desktop: true, manyPhotos: true })
  await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' })
  fireEvent.change(screen.getByLabelText('Buscar en las fotos'), { target: { value: 'ana ejemplo' } })
  expect(screen.queryByRole('checkbox', { name: 'Seleccionar segunda.png' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Buscar en las fotos'), { target: { value: 'DEMO-0001' } })
  expect(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png' })).toBeTruthy()
  const previous = (screen.getByLabelText('Día de la carpeta') as HTMLInputElement).value
  fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }))
  expect((screen.getByLabelText('Día de la carpeta') as HTMLInputElement).value < previous).toBe(true)
  expect(screen.getByLabelText('Buscar en las fotos')).toHaveProperty('value', '')
  expect(requests).toHaveLength(0)
})


it('pagina de ocho en ocho, muestra el total de páginas y limpia la selección al navegar', async () => {
  const writes = setup({ desktop: true, pagination: true })
  await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' })
  expect(within(screen.getByRole('region', { name: 'Galería del día' })).getAllByRole('article')).toHaveLength(8)
  expect(screen.getByText('Página 1 de 3')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Anterior' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await screen.findByRole('button', { name: 'Ver fotografía planta-9.png' })
  expect(screen.getByText('Página 2 de 3')).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Selección de fotografías' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Ver fotografía ejemplo.png' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await screen.findByRole('button', { name: 'Ver fotografía planta-17.png' })
  expect(screen.getAllByRole('article')).toHaveLength(2)
  expect(screen.getByText('Página 3 de 3')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Siguiente' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Anterior' }))
  await screen.findByRole('button', { name: 'Ver fotografía planta-9.png' })
  expect(screen.getByText('Página 2 de 3')).toBeTruthy()
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('offset=8'), expect.anything())
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('offset=16'), expect.anything())
  expect(writes).toHaveLength(0)
})

it('protege los cambios de personas y la corrección al intentar cambiar de página', async () => {
  const requests = setup({ desktop: true, pagination: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Ejemplo/ }))
  expect(screen.getByRole('button', { name: /^Siguiente$/, hidden: true })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  expect(screen.getByRole('button', { name: /^Siguiente$/, hidden: true })).toHaveProperty('disabled', false)
  fireEvent.click(screen.getByRole('button', { name: 'Volver a la galería' }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Corregir datos' })[0])
  expect(screen.getByRole('button', { name: /^Siguiente$/, hidden: true })).toHaveProperty('disabled', true)
  expect(requests).toHaveLength(0)
})

it('seleccionar varias fotos mantiene la galería abierta hasta iniciar la identificación', async () => {
  const requests = setup({ desktop: true, manyPhotos: true })
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar segunda.png' }))
  expect(screen.getByRole('region', { name: 'Galería del día' })).toBeTruthy()
  expect(screen.queryByRole('complementary', { name: 'Identificación y envío' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Identificar personas' }))
  expect(screen.queryByRole('region', { name: 'Galería del día' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Identificar 2 fotos' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Volver a la galería' }))
  expect(screen.getByRole('checkbox', { name: 'Seleccionar segunda.png' })).toHaveProperty('checked', true)
  expect(requests).toHaveLength(0)
})

it('ampliar la fotografía conserva las personas en preparación sin guardar ni enviar', async () => {
  const requests = setup({ desktop: true, thumbnail: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Ejemplo/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Ampliar fotografía' }))
  const dialog = screen.getByRole('dialog', { name: 'Fotografía del día' })
  expect(within(dialog).getByAltText('ejemplo.png').getAttribute('src')).toContain('&size=1024')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar fotografía' }))
  expect(screen.getByRole('checkbox', { name: /Ana Ejemplo/ })).toHaveProperty('checked', false)
  expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy()
  expect(requests).toHaveLength(0)
})

it('la consulta de solo lectura permite ver y ampliar la foto completa', async () => {
  const requests = setup({ desktop: true, readonly: true, thumbnail: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Ver fotografía ejemplo.png' }))
  expect(screen.getByAltText('Foto completa: ejemplo.png')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Asignar personas' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Ampliar fotografía' }))
  expect(screen.getByRole('dialog', { name: 'Fotografía del día' })).toBeTruthy()
  expect(requests).toHaveLength(0)
})

it('en móvil abre las acciones secundarias sin desplazar el día ni sincronizar automáticamente', async () => {
  const requests = setup({ drive: true, actionsClosed: true })
  await screen.findByText('ejemplo.png')
  const actions = screen.getByText('Acciones', { selector: 'summary' })
  expect(actions.parentElement).toHaveProperty('open', false)
  expect(screen.getByLabelText('Día de la carpeta')).toBeTruthy()
  fireEvent.click(actions)
  expect(actions.parentElement).toHaveProperty('open', true)
  expect(screen.getByRole('button', { name: 'Sincronizar Drive' })).toHaveProperty('disabled', false)
  expect(screen.getByRole('button', { name: 'Subir fotos' })).toBeTruthy()
  expect(requests).toHaveLength(0)
})
