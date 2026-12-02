// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ControlReportStudio } from './ControlReportStudio'
import { OrderReportsPage } from './OrderReportsPage'
import { CONTROL_REPORTS, newWrittenReport, restoreWrittenReport, writtenDraftKey } from './writtenReport'

const order = { id: 184, number: '2026-0184', client: 'Cliente Andino', description: 'Torres' }
const components = [
  { mark: 'S-1', quantity: '4', detail: 'Ángulo / Castillo', profile: 'L 2 x 2 x 3/16', status: 'Por confirmar' },
  { mark: 'S-28', quantity: '8', detail: 'Empalme / Castillo', profile: 'PL 6 x 64', status: 'Por confirmar' },
]
function backend() {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    requests.push({ url, body })
    let data: unknown
    if (url.endsWith('/identity')) data = { data: { id: order.id, number: order.number } }
    else if (url.endsWith(`/api/v1/orders/${order.id}`)) data = { data: order }
    else if (url.includes('/control-report-source')) data = { data: { packing_lists: [{ id: 31, name: 'PL de prueba', version: 2 }], packing_name: 'PL de prueba', components: url.includes('?') ? components : [] } }
    else if (url.includes('/reporte/api/fotos/')) data = { success: true, fotos: [{ id: 'drive-a', nombre: 'pieza.jpg', thumbnail: '/photo.jpg' }] }
    else if (url.endsWith('/report-preview')) data = { data: { html_report: '<html><body><article>Documento de prueba</article></body></html>' } }
    else if (url.includes('/control-report/')) data = { data: { html_report: '<html><body><button data-photo-report-print>PDF</button>Informe</body></html>', image_count: 0, generated_at: '2026-10-21T12:00:00Z' } }
    else throw new Error(`Solicitud inesperada ${url}`)
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } })
  }))
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:control') })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  vi.spyOn(window, 'open').mockImplementation(() => null)
  return requests
}
const edit = (label: string, value: string) => fireEvent.change(screen.getByRole(label === 'Recorte inferior (%)' ? 'spinbutton' : label === 'Buscar marca o perfil' ? 'searchbox' : 'textbox', { name: label }), { target: { value } })
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('ofrece los cuatro formatos en cada OT y conserva los informes anteriores', async () => {
  backend()
  render(<MemoryRouter initialEntries={['/orders/2026-0184/informes']}><Routes><Route path="/orders/:orderId/informes" element={<OrderReportsPage />} /></Routes></MemoryRouter>)
  const region = await screen.findByRole('region', { name: 'Tipos de informe' })
  for (const [index, path] of ['semanal', 'evidencia', 'fabricacion', 'logistica'].entries()) {
    expect(within(region).getByRole('link', { name: new RegExp(CONTROL_REPORTS[index].label) }).getAttribute('href')).toBe(`/orders/2026-0184/informes/control/${path}`)
  }
  expect(within(region).getAllByRole('link')).toHaveLength(7)
  expect(within(region).queryByRole('button', { name: 'Otros formatos' })).toBeNull()
  expect(within(region).getByRole('link', { name: /Fabricación por proceso/ })).toBeTruthy()
  expect(within(region).getByRole('link', { name: /Avance fotográfico/ })).toBeTruthy()
  expect(within(region).getByRole('link', { name: /Informe de producción/ })).toBeTruthy()
  const photos = within(region).getByRole('region', { name: 'Con fotografías' })
  expect(within(photos).getAllByRole('link')).toHaveLength(4)
  expect(within(photos).getByRole('link', { name: /Reporte semanal de avance/ }).textContent).toContain('Texto · avance % · fotos')
  const text = within(region).getByRole('region', { name: 'Solo texto' })
  expect(within(text).getAllByRole('link')).toHaveLength(3)
  expect(within(text).getByRole('link', { name: /Informe de producción/ }).textContent).toContain('Empezar')
})

it('genera el estado de fabricación con datos manuales y sin consultar fotos ni producción', async () => {
  const requests = backend()
  render(<MemoryRouter><ControlReportStudio order={order} kind="manufacturing" /></MemoryRouter>)
  expect((screen.getByRole('button', { name: 'Generar PDF' }) as HTMLButtonElement).disabled).toBe(true)
  edit('Período del informe', 'Del 13 al 18 de noviembre de 2026')
  fireEvent.click(screen.getByRole('tab', { name: 'Avance' }))
  edit('Resumen del informe', 'Se continúa con el agujereado.')
  edit('Avance general (%)', '101')
  expect((screen.getByRole('button', { name: 'Generar PDF' }) as HTMLButtonElement).disabled).toBe(true)
  edit('Avance general (%)', '80')
  fireEvent.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: 'Abrir para imprimir o guardar PDF' })
  const request = requests.find(item => item.url.endsWith('/control-report/manufacturing'))!
  expect(request.body.report).toMatchObject({ order: '2026-0184', summary: 'Se continúa con el agujereado.', progressPercent: '80' })
  expect(request.body.selected_images).toBeUndefined()
  expect(requests.some(item => item.url.includes('/reporte/api/fotos/') || item.url.includes('control-report-source'))).toBe(false)
})

it('selecciona fotos con descripción y envía el recorte sin convertirlas en otra fecha', async () => {
  const requests = backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><ControlReportStudio order={order} kind="evidence" /></MemoryRouter>)
  await actor.click(await screen.findByRole('tab', { name: /Fotos/ }))
  await actor.click(await screen.findByRole('button', { name: 'pieza.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  edit('Recorte inferior (%)', '15')
  edit('Título de la foto 1', 'Perfiles en máquina')
  edit('Descripción de la foto 1', 'Agujereado de los componentes.')
  await actor.click(screen.getByRole('tab', { name: 'Datos' }))
  edit('Período del informe', 'Del 13 al 18 de noviembre de 2026')
  await actor.click(screen.getByRole('tab', { name: 'Objeto' }))
  edit('Objeto y contexto de las fotografías', 'Fotografías de referencia.')
  await actor.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: 'Abrir para imprimir o guardar PDF' })
  const request = requests.find(item => item.url.endsWith('/control-report/evidence'))!
  expect(request.body.report).toMatchObject({ cropBottom: 15, photoContext: 'Fotografías de referencia.', photos: [{ id: 'drive-a', title: 'Perfiles en máquina', description: 'Agujereado de los componentes.' }] })
  expect(request.body.selected_images).toEqual([{ process_name: 'AVANCE', image_id: 'drive-a', image_label: 'pieza.jpg' }])
})

it('importa el packing list como borrador y aplica disponibilidad solo a los perfiles filtrados', async () => {
  const requests = backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><ControlReportStudio order={order} kind="logistics" /></MemoryRouter>)
  edit('Período del informe', 'Del 13 al 18 de noviembre de 2026')
  fireEvent.click(screen.getByRole('tab', { name: 'Situación' }))
  edit('Resumen del informe', 'Materiales revisados para fabricación.')
  await actor.click(screen.getByRole('tab', { name: /Packing list/ }))
  await waitFor(() => expect((screen.getByRole('button', { name: 'Importar componentes' }) as HTMLButtonElement).disabled).toBe(false))
  await actor.click(screen.getByRole('button', { name: 'Importar componentes' }))
  await screen.findByLabelText('Buscar marca o perfil')
  expect((screen.getByLabelText('Disponibilidad de material') as HTMLSelectElement).value).toBe('Por confirmar')
  edit('Buscar marca o perfil', 'PL 6')
  await actor.click(screen.getByText('Actualizar disponibilidad por grupo'))
  await actor.click(screen.getByRole('button', { name: 'Aplicar a 1 componentes' }))
  edit('Buscar marca o perfil', 'L 2 x')
  await actor.selectOptions(screen.getByLabelText('Disponibilidad de material'), 'Pendiente')
  await actor.click(screen.getByRole('button', { name: 'Importar componentes' }))
  expect(screen.getByRole('button', { name: 'Reemplazar listado' })).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Cancelar' }))
  await actor.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: 'Abrir para imprimir o guardar PDF' })
  const report = requests.find(item => item.url.endsWith('/control-report/logistics'))!.body.report as Record<string, unknown>
  expect(report.components).toEqual([{ ...components[0], status: 'Pendiente' }, { ...components[1], status: 'Disponible' }])
  expect(report.summary).toBe('Materiales revisados para fabricación.')
  expect(requests.some(item => item.url.endsWith('control-report-source?packing_list_id=31'))).toBe(true)
  expect(requests.filter(item => item.url.includes('control-report-source')).every(item => !Object.keys(item.body).length)).toBe(true)
})

it('mantiene los cuatro borradores separados por tipo y OT sin copiar el avance de la OT 138', () => {
  const keys = CONTROL_REPORTS.flatMap(item => [writtenDraftKey(1, item.id), writtenDraftKey(2, item.id)])
  expect(new Set(keys).size).toBe(8)
  const initial = newWrittenReport(order)
  expect(initial.progressPercent).toBe('')
  expect(initial.period).toBe('')
  const restored = restoreWrittenReport(JSON.stringify({ version: 1, report: { ...initial, cropBottom: 15, components, progressPercent: '50' } }), order)
  expect(restored.cropBottom).toBe(15)
  expect(restored.components).toEqual(components)
  expect(restored.progressPercent).toBe('50')
})

it('abre el editor existente, gira, guarda y restaura la fotografía sin cambiar su explicación', async () => {
  const requests = backend()
  const actor = userEvent.setup()
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null
    naturalWidth = 1200; naturalHeight = 900; width = 1200; height = 900
    set src(_value: string) { queueMicrotask(() => this.onload?.()) }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    save: vi.fn(), restore: vi.fn(), scale: vi.fn(), translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D))
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,ZWRpdGFkYQ==')
  render(<MemoryRouter><ControlReportStudio order={order} kind="evidence" /></MemoryRouter>)
  await actor.click(await screen.findByRole('tab', { name: /Fotos/ }))
  await actor.click(await screen.findByRole('button', { name: 'pieza.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  edit('Descripción de la foto 1', 'Explicación conservada')
  await actor.click(screen.getByRole('button', { name: 'Recortar / girar' }))
  const dialog = await screen.findByRole('dialog')
  await waitFor(() => expect((within(dialog).getByRole('button', { name: 'Girar derecha' }) as HTMLButtonElement).disabled).toBe(false))
  await actor.click(within(dialog).getByRole('button', { name: 'Girar derecha' }))
  await actor.click(within(dialog).getByRole('button', { name: 'Aplicar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect((screen.getByLabelText('Descripción de la foto 1') as HTMLTextAreaElement).value).toBe('Explicación conservada')
  const stored = JSON.parse(localStorage.getItem(writtenDraftKey(order.id, 'evidence'))!).report.photos[0]
  expect(stored.edit.rotation).toBe(90)
  expect(stored.editedDataUri).toBe('data:image/jpeg;base64,ZWRpdGFkYQ==')
  expect(restoreWrittenReport(JSON.stringify({ version: 1, report: { photos: [stored] } }), order).photos[0].edit?.rotation).toBe(90)
  await actor.click(screen.getByRole('tab', { name: 'Datos' }))
  edit('Período del informe', 'Del 13 al 18 de noviembre de 2026')
  await actor.click(screen.getByRole('button', { name: 'Generar PDF' }))
  await screen.findByRole('link', { name: 'Abrir para imprimir o guardar PDF' })
  const sent = requests.find(item => item.url.endsWith('/control-report/evidence'))!.body
  expect(sent.selected_images).toEqual([{ process_name: 'AVANCE', image_id: 'drive-a', image_label: 'pieza.jpg', data_uri: stored.editedDataUri }])
  expect((sent.report as { photos: Array<{ prepared: boolean }> }).photos[0].prepared).toBe(true)
  await actor.click(screen.getByRole('tab', { name: 'Fotos' }))
  await actor.click(screen.getByRole('button', { name: 'Restaurar foto original' }))
  expect(JSON.parse(localStorage.getItem(writtenDraftKey(order.id, 'evidence'))!).report.photos[0].editedDataUri).toBeUndefined()
})

it('la barra dice qué falta para generar y lleva al paso donde se completa', async () => {
  backend()
  const actor = userEvent.setup()
  render(<MemoryRouter><ControlReportStudio order={order} kind="weekly" /></MemoryRouter>)
  expect(screen.getByRole('tab', { name: 'Datos' }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByText(/Para generar el PDF falta/)).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'el resumen o alguna actividad' }))
  expect(screen.getByRole('tab', { name: 'Avance' }).getAttribute('aria-selected')).toBe('true')
  // El período se pide una sola vez, en Datos.
  expect(screen.getAllByRole('textbox', { name: 'Período del informe', hidden: true })).toHaveLength(1)
})
