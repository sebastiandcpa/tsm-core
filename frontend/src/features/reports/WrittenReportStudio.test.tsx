// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { WrittenReportStudio } from './WrittenReportStudio'
import { OrderReportsPage } from './OrderReportsPage'
import { newWrittenReport, restoreWrittenReport, writtenDraftKey } from './writtenReport'
import { useWrittenReportDraft } from './useWrittenReportDraft'

const order = { id: 184, number: '2026-0184', client: 'Cliente Andino', description: 'Monopolo 24 m' }
const gallery = [
  { id: 'drive-a', nombre: 'material.jpg', thumbnail: '/reporte/api/fotos/184/drive/drive-a' },
  { id: 'drive-b', nombre: 'trabajo.jpg', thumbnail: '/reporte/api/fotos/184/drive/drive-b' },
]
function backend() {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    requests.push({ url, body })
    let data: unknown = {}
    if (url.endsWith('/identity')) data = { data: { id: order.id, number: order.number } }
    else if (url.endsWith(`/api/v1/orders/${order.id}`)) data = { data: order }
    else if (url.includes('/reporte/api/fotos/')) data = { success: true, fotos: gallery }
    else if (url.endsWith('/report-preview')) data = { data: { html_report: '<html><body><article>Vista previa</article></body></html>' } }
    else if (url.endsWith('/production-report') || url.endsWith('/progress-report')) data = { data: { html_report: '<html><body><button data-photo-report-print>PDF</button>Informe</body></html>', image_count: 0, generated_at: '2026-10-20T12:00:00Z' } }
    else throw new Error(`Solicitud inesperada ${url}`)
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } })
  }))
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:written') })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  vi.spyOn(window, 'open').mockImplementation(() => null)
  return requests
}
const edit = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear() })

it('separa los tres tipos y conserva el acceso a los tres formatos actuales', async () => {
  backend()
  const actor = userEvent.setup()
  render(<MemoryRouter initialEntries={['/orders/2026-0184/informes']}><Routes><Route path="/orders/:orderId/informes" element={<OrderReportsPage />} /></Routes></MemoryRouter>)
  const groups = await screen.findByRole('region', { name: 'Tipos de informe' })
  expect(screen.getByRole('link', { name: 'Volver a la OT' }).getAttribute('href')).toBe('/orders/2026-0184')
  for (const [title, path, content] of [
    ['Fabricación por proceso', '/orders/2026-0184/reporte-fotografico', 'Fotografías por proceso'],
    ['Avance fotográfico', '/orders/2026-0184/informes/avance-fotografico', 'Fotos con título y explicación'],
    ['Informe de producción', '/orders/2026-0184/informes/produccion', 'Trabajos realizados y estado'],
  ]) {
    const choice = within(groups).getByRole('button', { name: new RegExp(title) })
    await actor.click(choice)
    expect(choice.getAttribute('aria-pressed')).toBe('true')
    expect(within(groups).getAllByRole('button').filter(button => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
    expect(within(groups).getByRole('heading', { name: title })).toBeTruthy()
    expect(within(groups).getByText(content)).toBeTruthy()
    expect(within(groups).getByRole('link', { name: 'Preparar informe' }).getAttribute('href')).toBe(path)
  }
})

it('edita producción sin consultar fotos y respeta los responsables opcionales', async () => {
  const requests = backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><WrittenReportStudio order={order} kind="production" /></MemoryRouter>)
  edit('Resumen del avance', 'Se avanzó con las bridas y la unión de planchas.')
  await actor.click(screen.getByRole('tab', { name: 'Trabajos' }))
  await actor.click(screen.getByRole('button', { name: 'Agregar trabajo' }))
  edit('Trabajo / componente 1', 'Bridas')
  edit('Qué se avanzó 1', 'Preparación para unión')
  edit('Estado 1', 'En proceso')
  await actor.click(screen.getByRole('tab', { name: 'Firmas' }))
  edit('Informado por · Responsable del informe', 'María')
  edit('Validado por · Jefe de producción', 'Luis')
  await actor.click(screen.getByRole('checkbox', { name: 'Incluir «Informado por»' }))
  await actor.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: 'Abrir para imprimir o guardar PDF' })
  const payload = requests.find((r) => r.url.endsWith('/production-report'))!.body.report as Record<string, unknown>
  expect(payload.summary).toBe('Se avanzó con las bridas y la unión de planchas.')
  expect(payload.showPreparedBy).toBe(false)
  expect(payload.preparedBy).toBe('María')
  expect(payload.validatedBy).toBe('Luis')
  expect(payload.activities).toEqual([{ item: 'Bridas', detail: 'Preparación para unión', status: 'En proceso' }])
  expect(requests.some((r) => r.url.includes('/reporte/api/fotos/'))).toBe(false)
  expect(requests.some((r) => r.body.selected_images)).toBe(false)
})

it('conserva fotos, orden y explicaciones al cambiar de diseño y restaurar', async () => {
  const requests = backend()
  const actor = userEvent.setup()
  const view = render(<MemoryRouter><WrittenReportStudio order={order} kind="progress" /></MemoryRouter>)
  await actor.click(await screen.findByRole('button', { name: 'material.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'trabajo.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  await actor.selectOptions(screen.getByLabelText('Foto a editar'), 'drive-a')
  edit('Título de la foto 1', 'Material para bridas')
  edit('Descripción de la foto 1', 'Para unir los tramos.')
  await actor.selectOptions(screen.getByLabelText('Foto a editar'), 'drive-b')
  edit('Título de la foto 2', 'Preparación de planchas')
  await actor.click(screen.getByRole('button', { name: 'Subir foto 2' }))
  await actor.click(screen.getByRole('tab', { name: 'Diseño' }))
  await actor.click(screen.getByRole('button', { name: /Dossier de campo/ }))
  await actor.click(screen.getByRole('tab', { name: 'Fotos' }))
  expect((screen.getByLabelText('Título de la foto 1') as HTMLInputElement).value).toBe('Preparación de planchas')
  view.unmount()
  render(<MemoryRouter><WrittenReportStudio order={order} kind="progress" /></MemoryRouter>)
  await actor.click(screen.getByRole('tab', { name: 'Diseño' }))
  expect(screen.getByRole('button', { name: /Dossier de campo/ }).getAttribute('aria-pressed')).toBe('true')
  await actor.click(screen.getByRole('tab', { name: 'Fotos' }))
  await actor.selectOptions(screen.getByLabelText('Foto a editar'), 'drive-a')
  expect((screen.getByLabelText('Descripción de la foto 2') as HTMLTextAreaElement).value).toBe('Para unir los tramos.')
  await actor.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: 'Abrir para imprimir o guardar PDF' })
  const payload = requests.find((r) => r.url.endsWith('/progress-report'))!.body as { report: { template: string }; selected_images: Array<{ image_id: string; process_name: string }> }
  expect(payload.report.template).toBe('avance_dossier')
  expect(payload.selected_images.map((p) => p.image_id)).toEqual(['drive-b', 'drive-a'])
  expect(payload.selected_images.every((p) => p.process_name === 'AVANCE')).toBe(true)
})

it('guarda un borrador por OT y tipo sin tocar el fotográfico anterior', async () => {
  backend()
  localStorage.setItem('tsm.reporte-fotografico.v1.184', 'anterior')
  const production = renderHook(() => useWrittenReportDraft(order, 'production'))
  act(() => production.result.current.setReport((r) => ({ ...r, summary: 'Producción de esta semana' })))
  const progress = renderHook(() => useWrittenReportDraft(order, 'progress'))
  act(() => progress.result.current.setReport((r) => ({ ...r, summary: 'Fotos de esta semana' })))
  const other = renderHook(() => useWrittenReportDraft({ ...order, id: 185 }, 'production'))
  expect(other.result.current.report.summary).toBe('')
  expect(JSON.parse(localStorage.getItem(writtenDraftKey(184, 'production'))!).report.summary).toBe('Producción de esta semana')
  expect(JSON.parse(localStorage.getItem(writtenDraftKey(184, 'progress'))!).report.summary).toBe('Fotos de esta semana')
  expect(localStorage.getItem('tsm.reporte-fotografico.v1.184')).toBe('anterior')
  await waitFor(() => expect(progress.result.current.loadingPhotos).toBe(false))
})

it('restaura selecciones únicas, descarta locales sin datos y no inventa avance', () => {
  expect(newWrittenReport(order).summary).toBe('')
  expect(newWrittenReport(order).activities).toEqual([])
  const restored = restoreWrittenReport(JSON.stringify({ version: 1, report: { photos: [
    { id: 'drive-a', title: 'Primera' }, { id: 'drive-a', title: 'Duplicada' }, { id: 'local_broken' },
  ], activities: 'incorrecto', template: 'inexistente' } }), order)
  expect(restored.photos.map((p) => p.id)).toEqual(['drive-a'])
  expect(restored.photos[0].title).toBe('Primera')
  expect(restored.template).toBe('avance_fichas')
})

it('avisa al recuperar un borrador que no pudo conservar fotos del equipo', () => {
  backend()
  localStorage.setItem(writtenDraftKey(order.id, 'production'), JSON.stringify({ version: 1, localPhotosOmitted: true, report: { summary: 'Texto conservado' } }))
  render(<MemoryRouter><WrittenReportStudio order={order} kind="production" /></MemoryRouter>)
  expect(screen.getByText(/Vuelve a agregar las fotos del equipo/)).toBeTruthy()
  expect((screen.getByLabelText('Resumen del avance') as HTMLTextAreaElement).value).toBe('Texto conservado')
})

it('limita las selecciones a 40 incluso en una tanda rápida', async () => {
  backend()
  const { result } = renderHook(() => useWrittenReportDraft(order, 'progress'))
  act(() => { for (let i = 0; i < 45; i++) result.current.togglePhoto({ id: `drive-${i}`, nombre: `Foto ${i}`, thumbnail: '' }) })
  expect(result.current.report.photos).toHaveLength(40)
  act(() => result.current.togglePhoto({ id: 'drive-0', nombre: 'Foto 0', thumbnail: '' }))
  expect(result.current.report.photos).toHaveLength(39)
  await waitFor(() => expect(result.current.loadingPhotos).toBe(false))
})

it('conserva el borrador y bloquea el reinicio mientras se genera', async () => {
  backend()
  let rejectGeneration: (reason: Error) => void = () => undefined
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((_resolve, reject) => { rejectGeneration = reject })))
  const { result } = renderHook(() => useWrittenReportDraft(order, 'production'))
  act(() => result.current.setReport((r) => ({ ...r, summary: 'Avance confirmado' })))
  let generating: Promise<void>
  act(() => { generating = result.current.generate() })
  expect(result.current.generating).toBe(true)
  act(() => result.current.startOver())
  expect(result.current.report.summary).toBe('Avance confirmado')
  await act(async () => { rejectGeneration(new Error('Sin conexión')); await generating! })
  expect(result.current.generating).toBe(false)
  expect(result.current.error).toBeTruthy()
  expect(result.current.report.summary).toBe('Avance confirmado')
})


it('navega por teclado entre secciones y conserva los trabajos al editar uno a la vez', async () => {
  backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><WrittenReportStudio order={order} kind="production" /></MemoryRouter>)
  edit('Resumen del avance', 'Avance conservado')
  const avance = screen.getByRole('tab', { name: 'Avance' })
  avance.focus()
  await actor.keyboard('{ArrowRight}')
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Trabajos' }))
  expect(screen.queryByRole('textbox', { name: 'Resumen del avance' })).toBeNull()
  await actor.click(screen.getByRole('button', { name: 'Agregar trabajo' }))
  edit('Trabajo / componente 1', 'Bridas')
  await actor.click(screen.getByRole('button', { name: 'Agregar trabajo' }))
  edit('Trabajo / componente 2', 'Planchas')
  expect(screen.queryByRole('textbox', { name: 'Trabajo / componente 1' })).toBeNull()
  await actor.selectOptions(screen.getByLabelText('Trabajo a editar'), '0')
  expect((screen.getByLabelText('Trabajo / componente 1') as HTMLInputElement).value).toBe('Bridas')
  await actor.click(screen.getByRole('tab', { name: 'Avance' }))
  expect((screen.getByLabelText('Resumen del avance') as HTMLInputElement).value).toBe('Avance conservado')
})

it('reemplaza una foto conservando su explicación y evita duplicar otra seleccionada', async () => {
  backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><WrittenReportStudio order={order} kind="progress" /></MemoryRouter>)
  await actor.click(await screen.findByRole('button', { name: 'material.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  edit('Título de la foto 1', 'Unión de tramos')
  edit('Descripción de la foto 1', 'Preparación de las piezas.')
  await actor.click(screen.getByRole('button', { name: 'Cambiar foto' }))
  await actor.click(screen.getByRole('button', { name: 'trabajo.jpg' }))
  expect((screen.getByLabelText('Título de la foto 1') as HTMLInputElement).value).toBe('Unión de tramos')
  expect((screen.getByLabelText('Descripción de la foto 1') as HTMLInputElement).value).toBe('Preparación de las piezas.')
  await actor.click(screen.getByRole('button', { name: 'Agregar fotos' }))
  await actor.click(screen.getByRole('button', { name: 'material.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  await actor.click(screen.getByRole('button', { name: 'Cambiar foto' }))
  expect((screen.getByRole('button', { name: 'trabajo.jpg' }) as HTMLButtonElement).disabled).toBe(true)
})


it('permite agregar fotos después de reiniciar mientras se elegía un reemplazo', async () => {
  backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><WrittenReportStudio order={order} kind="progress" /></MemoryRouter>)
  await actor.click(await screen.findByRole('button', { name: 'material.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  await actor.click(screen.getByRole('button', { name: 'Cambiar foto' }))
  await actor.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
  await actor.click(screen.getByRole('button', { name: 'Sí, empezar de nuevo' }))
  await actor.click(screen.getByRole('button', { name: 'trabajo.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  expect((screen.getByLabelText('Foto a editar') as HTMLSelectElement).value).toBe('drive-b')
  expect((screen.getByLabelText('Foto a editar') as HTMLSelectElement).options.length).toBe(1)
})
