// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import { GeneralProductionReportsPage } from './GeneralProductionReportsPage'
import {
  filterError, generalReportContent, generateGeneralReport, mergeGeneralSource, newGeneralReport, normalizeGeneralReportTitle,
  type GeneralDraft, type GeneralReport, type GeneralSource,
} from './generalProductionReport'

const store = vi.hoisted(() => ({ drafts: [] as GeneralDraft[], fail: false, save: vi.fn() }))
vi.mock('./generalProductionReport', async importOriginal => ({ ...await importOriginal<typeof import('./generalProductionReport')>(),
  listGeneralDrafts: vi.fn(async (id: number) => store.drafts.filter(d => d.userId === id)),
  saveGeneralDraft: vi.fn(async (draft: GeneralDraft) => { if (store.fail) throw new Error('No se pudo guardar el borrador.'); store.save(draft); store.drafts = [draft] }),
}))
vi.mock('./GeneralProductionPreview', () => ({ GeneralProductionPreview: () => <div>Documento de vista previa</div> }))
const source: GeneralSource = {
  orders: [{ id: 11, number: 'EJEMPLO-001', project: 'Soportes de ejemplo', hasActivity: true }, { id: 22, number: 'EJEMPLO-002', project: 'Paneles de ejemplo', hasActivity: true }],
  activities: [11, 22].map((id, index) => ({ id: `event:${id}`, orderId: id, date: '2026-10-20', process: 'Armado', work: `Trabajo de ejemplo ${index + 1}`, status: 'Avance registrado', observations: '', dateBasis: 'registration' })),
  photos: [{ id: 'published:1', imageId: 'drive-1', orderId: 11, date: '2026-10-20', process: 'Soldadura', processOrder: 3,
    name: 'ejemplo.jpg', source: '/reporte/api/fotos/11/drive/drive-1', title: '', description: '', hidden: true }],
  notices: ['Registro sin reparto diario de acumulados.'], example: true,
}
let requests: Array<{ url: string; body: Record<string, unknown> }> = []
beforeEach(() => {
  store.drafts = []; store.fail = false; store.save.mockClear(); requests = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), body = init?.body ? JSON.parse(String(init.body)) : {}
    requests.push({ url, body })
    let data: unknown = source
    if (url.includes('/source?') && url.includes('order_id=11')) data = { ...source, activities: source.activities.filter(a => a.orderId === 11), photos: source.photos }
    if (url.endsWith('/generate')) data = { html_report: '<html><body>PDF</body></html>' }
    return new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
  vi.stubGlobal('open', vi.fn())
  URL.createObjectURL = vi.fn(() => 'blob:example-document')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
function setup() {
  render(<MemoryRouter initialEntries={['/production/informes-generales?start=2026-10-19&end=2026-10-21']}><SessionProvider user={{ id: 7, display_name: 'Oficina', roles: ['produccion_oficina'], permissions: ['reports.generate'] }}><GeneralProductionReportsPage /></SessionProvider></MemoryRouter>)
  return userEvent.setup()
}
const edit = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

it('recupera varias OTs y conserva las correcciones al consultar una selección', async () => {
  const actor = setup()
  await screen.findByText('DATOS DE EJEMPLO · Demostración local. Las actividades y las imágenes son ilustrativas.')
  edit('Trabajo realizado', 'Trabajo corregido por oficina')
  edit('Órdenes de trabajo', 'selected')
  await actor.click(screen.getByLabelText(/OT EJEMPLO-001/))
  await actor.click(screen.getByRole('button', { name: 'Recuperar registros' }))
  await waitFor(() => expect((screen.getByLabelText('Trabajo realizado') as HTMLTextAreaElement).value).toBe('Trabajo corregido por oficina'))
  expect(requests.some(r => r.url.includes('order_id=11'))).toBe(true)
  expect(screen.getAllByRole('option').filter(option => option.textContent?.includes('Trabajo de ejemplo 2'))).toHaveLength(0)
})

it('aplica el parte diario con una sola fecha y valida un período invertido', async () => {
  const actor = setup(); await screen.findByLabelText('Trabajo realizado')
  edit('Fecha final', '2026-10-18')
  await actor.click(screen.getByRole('button', { name: 'Recuperar registros' }))
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'La fecha final debe ser igual o posterior a la inicial.')
  edit('Plantilla', 'daily'); edit('Fecha inicial', '2026-10-20')
  expect((screen.getByLabelText('Fecha final') as HTMLInputElement).disabled).toBe(true)
  await actor.click(screen.getByRole('button', { name: 'Recuperar registros' }))
  await screen.findByRole('heading', { name: 'Parte diario de producción' })
  expect(requests.at(-1)?.url).toContain('start=2026-10-20&end=2026-10-20')
})

it('impide recuperar una selección de OTs vacía', async () => {
  const actor = setup(); await screen.findByLabelText('Trabajo realizado')
  const count = requests.length
  edit('Órdenes de trabajo', 'selected')
  await actor.click(screen.getByRole('button', { name: 'Recuperar registros' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Selecciona al menos una OT')
  expect(requests).toHaveLength(count)
})

it('guarda y recupera un borrador por usuario con contenido corregido', async () => {
  const actor = setup(); await screen.findByLabelText('Trabajo realizado')
  edit('Título del informe', 'Mi informe revisado')
  edit('Trabajo realizado', 'Unión de soportes revisada')
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  await screen.findByText('Borrador guardado en este equipo')
  expect(store.save.mock.calls[0][0].userId).toBe(7)
  await actor.click(screen.getByRole('button', { name: 'Nuevo informe' }))
  edit('Abrir borrador', store.drafts[0].id)
  expect((screen.getByLabelText('Título del informe') as HTMLInputElement).value).toBe('Mi informe revisado')
  expect((screen.getByLabelText('Trabajo realizado') as HTMLTextAreaElement).value).toBe('Unión de soportes revisada')
})

it('avisa si falla el guardado y conserva el contenido en pantalla', async () => {
  const actor = setup(); await screen.findByLabelText('Trabajo realizado')
  edit('Trabajo realizado', 'Conservar este trabajo'); store.fail = true
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  expect((await screen.findByRole('alert')).textContent).toContain('No se pudo guardar')
  expect((screen.getByLabelText('Trabajo realizado') as HTMLTextAreaElement).value).toBe('Conservar este trabajo')
  expect(screen.queryByText('Borrador guardado en este equipo')).toBeNull()
})

it('selecciona fotos opcionales, edita sus textos y permite ocultarlas sin perderlos', async () => {
  const actor = setup(); await screen.findByLabelText('Trabajo realizado')
  await actor.click(screen.getByRole('tab', { name: /Fotografías/ }))
  await actor.click(screen.getByRole('checkbox', { name: /2026-10-20 · OT EJEMPLO-001/ }))
  edit('Título de ejemplo.jpg', 'Armado revisado')
  edit('Descripción de ejemplo.jpg', 'Unión observada en el día')
  await actor.click(screen.getByLabelText('Incluir fotografía'))
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  await screen.findByText('Borrador guardado en este equipo')
  expect(store.drafts[0].report.photos[0]).toMatchObject({ hidden: true, title: 'Armado revisado' })
  await actor.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: /Abrir documento/ })
  const payload = requests.find(r => r.url.endsWith('/generate'))!.body
  expect(payload.images).toEqual({})
  expect((payload.report as GeneralReport).photos[0]).not.toHaveProperty('source')
})

it('filtra los trabajos manuales y no conserva correcciones fuera del nuevo período', () => {
  const report = { ...newGeneralReport(), start: '2026-10-20', end: '2026-10-20', activities: [
    { ...source.activities[0], date: '2026-10-21', work: 'Fuera del período' },
    { ...source.activities[1], id: 'manual:ok', origin: 'manual' },
    { ...source.activities[1], id: 'manual:out', origin: 'manual', date: '2026-10-22' },
  ] }
  const result = mergeGeneralSource(report, source)
  expect(result.activities.map(a => a.work)).not.toContain('Fuera del período')
  expect(result.activities.map(a => a.id)).toContain('manual:ok')
  expect(result.activities.map(a => a.id)).not.toContain('manual:out')
  expect(filterError({ ...report, start: '2026-02-30' })).toBeTruthy()
})

it('la vista previa solo recibe metadatos y nunca copias de imagen', () => {
  const report = { ...newGeneralReport(), photos: [{ ...source.photos[0], dataUri: 'original', editedDataUri: 'edited' }] }
  const body = generalReportContent(report)
  expect(body.photos[0]).not.toHaveProperty('dataUri')
  expect(body.photos[0]).not.toHaveProperty('editedDataUri')
  expect(body.photos[0]).not.toHaveProperty('source')
})

it('bloquea la generación mientras hay cambios de plantilla o filtros sin aplicar', async () => {
  setup(); await screen.findByLabelText('Trabajo realizado')
  expect((screen.getByRole('button', { name: 'Generar PDF' }) as HTMLButtonElement).disabled).toBe(false)
  edit('Fecha inicial', '2026-10-20')
  expect((screen.getByRole('button', { name: 'Generar PDF' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/Hay cambios de plantilla o filtros pendientes/)).toBeTruthy()
})

it('ordena por proceso al seleccionar y permite mover fotos entre días de una misma OT', async () => {
  const photos = [
    { ...source.photos[0], process: 'Armado', processOrder: 1 },
    { ...source.photos[0], id: 'published:2', imageId: 'drive-2', name: 'final.jpg', process: 'Soldadura', processOrder: 2, date: '2026-10-21' },
  ]
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { ...source, photos } }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  const actor = setup(); await screen.findByLabelText('Trabajo realizado')
  await actor.click(screen.getByRole('tab', { name: /Fotografías/ }))
  await actor.click(screen.getByRole('checkbox', { name: /2026-10-21 · OT EJEMPLO-001/ }))
  await actor.click(screen.getByRole('checkbox', { name: /2026-10-20 · OT EJEMPLO-001/ }))
  await actor.click(screen.getByRole('button', { name: 'Subir final.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  await screen.findByText('Borrador guardado en este equipo')
  expect(store.drafts[0].report.photos.map(p => p.id)).toEqual(['published:2', 'published:1'])
})

it('actualiza el título anterior sin cambiar títulos personalizados', () => {
  const legacy = { ...newGeneralReport(), title: 'Informe de producción por período' }
  expect(normalizeGeneralReportTitle(legacy).title).toBe('Informe de avance de producción')
  expect(normalizeGeneralReportTitle({ ...legacy, title: 'Avance de soportes para el cliente' }).title).toBe('Avance de soportes para el cliente')
})

it('genera con la copia recortada y conserva la fuente y los ajustes para reabrir el editor', async () => {
  const original = 'data:image/jpeg;base64,original'
  const edited = 'data:image/jpeg;base64,recortada'
  const report: GeneralReport = { ...newGeneralReport(), photos: [{ ...source.photos[0], hidden: false,
    dataUri: original, editedDataUri: edited, edit: { rotation: 90, crop: { x: .1, y: .2, width: .7, height: .6 } } }] }
  await generateGeneralReport(report)
  expect(requests.at(-1)?.body.images).toEqual({ 'published:1': edited })
  expect(report.photos[0].dataUri).toBe(original)
  expect(report.photos[0].edit).toMatchObject({ rotation: 90, crop: { x: .1, y: .2, width: .7, height: .6 } })
  expect((requests.at(-1)?.body.report as GeneralReport).photos[0]).not.toHaveProperty('edit')
})
