// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhotoReportStudio } from './PhotoReportStudio'
import { MAX_REPORT_IMAGES } from './api'
import { draftKey, usePhotoReportDraft } from './usePhotoReportDraft'
import { ICON_PATHS } from '../../shared/ui/icon-paths'

const order = {
  id: 184,
  number: '2026-0184',
  client: 'Cliente Andino',
  description: 'Estructura nave principal',
  site: 'Site Norte',
}

const photos = [
  { id: 'drive-a', nombre: 'habilitado-01.jpg', thumbnail: '/reporte/api/fotos/184/drive/drive-a' },
  { id: 'drive-b', nombre: 'armado-01.jpg', thumbnail: '/reporte/api/fotos/184/drive/drive-b' },
  { id: 'drive-c', nombre: 'armado-02.jpg', thumbnail: '/reporte/api/fotos/184/drive/drive-c' },
]

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function stubBackend() {
  const calls: Array<[string, RequestInit | undefined]> = []
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push([url, init])
    if (url.startsWith(`/reporte/api/fotos/${order.id}`)) return json({ success: true, fotos: photos })
    if (url.endsWith('/photo-report') && init?.method === 'POST') {
      return json({ data: { html_report: '<html><body>Reporte</body></html>', image_count: 2, generated_at: '2026-09-08T10:00:00' } })
    }
    throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
  })
  vi.stubGlobal('fetch', mock)
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:report') })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  return calls
}

async function openPicker(templateLabel = /Reporte fotográfico por proceso/) {
  const actor = userEvent.setup()
  render(<PhotoReportStudio order={order} />)
  await actor.click(await screen.findByRole('button', { name: templateLabel }))
  await actor.click(screen.getAllByRole('button', { name: /Elegir fotos/ })[0])
  return screen.findByRole('dialog')
}

function lastReport(calls: Array<[string, RequestInit | undefined]>) {
  const request = calls.find(([url, init]) => url.endsWith('/photo-report') && init?.method === 'POST')
  return JSON.parse(String(request?.[1]?.body))
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('estudio del reporte fotográfico', () => {
  it('empieza por elegir la plantilla y abre la hoja con los datos de la OT', async () => {
    stubBackend()
    const actor = userEvent.setup()
    render(<PhotoReportStudio order={order} />)

    const cards = await screen.findAllByRole('button', { name: /Usar esta plantilla/ })
    expect(cards).toHaveLength(3)
    await actor.click(screen.getByRole('button', { name: /Avance de producción · Mosaico/ }))

    const sheet = screen.getByRole('article', { name: 'Hoja del reporte' })
    expect(within(sheet).getByDisplayValue('2026-0184')).toBeTruthy()
    expect((within(sheet).getByLabelText('Site impreso en el reporte') as HTMLInputElement).value).toBe('Site Norte')
    expect(within(sheet).getByText('TSM-PR-FOR-03')).toBeTruthy()
    expect(within(sheet).getByRole('button', { name: /Toca para elegir las fotos de HABILITADO/ })).toBeTruthy()
    expect(screen.getByText('Avance de producción · Mosaico')).toBeTruthy()
  })

  it('edita los seis datos, los conserva al cambiar de plantilla y restaurar, y los envía al documento', async () => {
    const calls = stubBackend()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const actor = userEvent.setup()
    await openPicker()
    await actor.click(await screen.findByRole('button', { name: 'habilitado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: /Listo/ }))

    const fields = [
      ['Cliente impreso en el reporte', 'Cliente del documento'],
      ['Site impreso en el reporte', 'Planta norte'],
      ['Estructura', 'Monopolo de prueba'],
      ['Orden (OT) impresa en el reporte', 'OT documental 126'],
      ['Proceso impreso en el reporte', 'CONTROL DE GALVANIZADO'],
      ['Fecha de inicio', '19/10/2026'],
    ]
    for (const [label, value] of fields) {
      await actor.clear(screen.getByLabelText(label))
      await actor.paste(value)
    }
    const change = screen.getByRole('button', { name: 'Cambiar plantilla' })
    expect(change.closest('aside')).toBeNull()
    await actor.click(change)
    await actor.click(screen.getByRole('button', { name: /Avance de producción · Mosaico/ }))
    for (const [label, value] of fields) expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value)

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(draftKey(order.id)) || '{}')
      expect(stored.template).toBe('avance_mosaico')
      expect(stored.client).toBe(fields[0][1])
      expect(stored.orderNumber).toBe(fields[3][1])
      expect(stored.processLabel).toBe(fields[4][1])
    })
    cleanup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: 'Continuar con el reporte' }))
    for (const [label, value] of fields) expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value)
    await actor.click(screen.getByRole('button', { name: 'Generar reporte (1)' }))
    await screen.findByText(/Reporte generado/)
    expect(lastReport(calls)).toMatchObject({
      client_custom: fields[0][1], site_custom: fields[1][1], structure_custom: fields[2][1],
      order_number_custom: fields[3][1], process_custom: fields[4][1], date_custom: fields[5][1],
      template: 'avance_mosaico',
    })
    expect(calls.some(([url, init]) => url.includes(`/orders/${order.id}/photo-report`) && init?.method === 'POST')).toBe(true)
    for (const [label] of fields) await actor.clear(screen.getByLabelText(label))
    await actor.click(screen.getByRole('button', { name: 'Generar reporte (1)' }))
    await waitFor(() => {
      const posts = calls.filter(([url, init]) => url.endsWith('/photo-report') && init?.method === 'POST')
      expect(posts).toHaveLength(2)
      expect(JSON.parse(String(posts[1][1]?.body))).toMatchObject({
        client_custom: '', site_custom: '', structure_custom: '',
        order_number_custom: '', process_custom: '', date_custom: '',
      })
    })
    open.mockRestore()
  }, 15_000)

  it('adapta el proceso predeterminado al formato y respeta un borrador anterior sin los campos nuevos', async () => {
    stubBackend()
    localStorage.setItem(draftKey(order.id), JSON.stringify({
      v: 1, template: 'proceso', structure: 'Estructura anterior', site: 'Site anterior',
      reportDate: '', processes: [], savedAt: '2026-10-19T10:00:00Z',
    }))
    const actor = userEvent.setup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: 'Continuar con el reporte' }))
    expect((screen.getByLabelText('Cliente impreso en el reporte') as HTMLInputElement).value).toBe(order.client)
    expect((screen.getByLabelText('Orden (OT) impresa en el reporte') as HTMLInputElement).value).toBe(order.number)
    expect((screen.getByLabelText('Proceso impreso en el reporte') as HTMLInputElement).value).toBe('REPORTE DE PROCESOS')
    await actor.click(screen.getByRole('button', { name: 'Cambiar plantilla' }))
    await actor.click(screen.getByRole('button', { name: /Avance de producción · Formato controlado/ }))
    expect((screen.getByLabelText('Proceso impreso en el reporte') as HTMLInputElement).value).toBe('AVANCE DE PRODUCCIÓN')
    expect((screen.getByLabelText('Estructura') as HTMLInputElement).value).toBe('Estructura anterior')
  })

  it('opens the process photos as a dialog with a process strip over a photo grid', async () => {
    stubBackend()
    const dialog = await openPicker()

    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(dialog)
    expect(within(dialog).getByRole('heading', { name: 'MATERIA PRIMA' })).toBeTruthy()
    const tabs = within(dialog).getAllByRole('tab').map((tab) => tab.textContent)
    expect(tabs.slice(0, 5)).toEqual(['MATERIA PRIMA', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA'])
    expect(screen.getByRole('tab', { name: 'MATERIA PRIMA' }).getAttribute('aria-selected')).toBe('true')

    expect(await screen.findByRole('button', { name: 'habilitado-01.jpg' })).toBeTruthy()
    const addPhoto = screen.getByRole('button', { name: 'Agregar foto' })
    expect(addPhoto.querySelector('svg')?.innerHTML).toContain(ICON_PATHS.documentAdd.match(/<path d="([^"]+)"/)![1]!)
  })

  it('deja vacía la fecha opcional sin sugerir texto de la OT', async () => {
    stubBackend()
    const actor = userEvent.setup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: /Reporte fotográfico por proceso/ }))

    const date = screen.getByLabelText('Fecha de inicio') as HTMLInputElement
    expect(date.value).toBe('')
    expect(date.getAttribute('placeholder')).toBeNull()
    expect(screen.queryByText('La de la OT')).toBeNull()
  })

  it('reads only previews, never the original photographs', async () => {
    const calls = stubBackend()
    const dialog = await openPicker()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    for (const image of dialog.querySelectorAll('img')) {
      expect(image.getAttribute('src')).toContain('/reporte/api/fotos/184/drive/')
      expect(image.getAttribute('src')).not.toContain('uso=editar')
      expect(image.getAttribute('loading')).toBe('lazy')
    }
    expect(calls.filter(([url]) => url.includes('uso=editar'))).toHaveLength(0)
  })

  it('numbers each selection in the order it was made, per process', async () => {
    stubBackend()
    const actor = userEvent.setup()
    await openPicker()
    const first = await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(screen.getByRole('tab', { name: 'HABILITADO' }))
    await actor.click(first)
    expect(within(first).getByText('1')).toBeTruthy()
    expect(first.getAttribute('aria-pressed')).toBe('true')

    const second = screen.getByRole('button', { name: 'armado-01.jpg' })
    await actor.click(second)
    expect(within(second).getByText('2')).toBeTruthy()
    expect(screen.getByText(`2 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()

    await actor.click(first)
    expect(within(second).getByText('1')).toBeTruthy()
    expect(screen.getByText(`1 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
  })

  it('binds a photograph to exactly one process and shows which one owns it', async () => {
    stubBackend()
    const actor = userEvent.setup()
    await openPicker()
    const photo = await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(screen.getByRole('tab', { name: 'HABILITADO' }))
    await actor.click(photo)
    await actor.click(screen.getByRole('tab', { name: 'ARMADO' }))

    const taken = screen.getByRole('button', { name: /^habilitado-01\.jpg/ })
    expect(taken.hasAttribute('disabled')).toBe(true)
    expect(within(taken).getByText('HABILITADO')).toBeTruthy()
    expect(within(taken).queryByText('1')).toBeNull()
  })

  it('no cruza una foto entre procesos cuando llegan selecciones antes de actualizar la pantalla', async () => {
    stubBackend()
    const { result } = renderHook(() => usePhotoReportDraft(order))
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.setActiveKey('seed-1'))
    const selectHabilitado = result.current.toggle
    act(() => result.current.setActiveKey('seed-2'))
    const selectArmado = result.current.toggle

    act(() => {
      selectHabilitado('drive-a')
      selectArmado('drive-a')
    })

    expect(result.current.processes.find((process) => process.name === 'HABILITADO')?.photos).toEqual(['drive-a'])
    expect(result.current.processes.find((process) => process.name === 'ARMADO')?.photos).toEqual([])
    expect(result.current.selectedCount).toBe(1)
  })

  it('las fotos elegidas aparecen en la hoja, numeradas como en el PDF', async () => {
    stubBackend()
    const actor = userEvent.setup()
    await openPicker()
    await actor.click(screen.getByRole('tab', { name: 'ARMADO' }))
    await actor.click(await screen.findByRole('button', { name: 'armado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: /Listo/ }))

    const sheet = screen.getByRole('article', { name: 'Hoja del reporte' })
    const armado = within(sheet).getByRole('region', { name: 'Proceso ARMADO' })
    expect(within(armado).getByRole('button', { name: 'Cambiar las fotos de ARMADO' }).querySelectorAll('img')).toHaveLength(1)
    expect(armado.textContent).toContain('01.')
    expect(within(sheet).getByRole('region', { name: 'Proceso HABILITADO' }).textContent).toContain('no sale en el reporte')
  })

  it('sends every photograph under its process, with the template, site and descriptions', async () => {
    const calls = stubBackend()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const actor = userEvent.setup()
    await openPicker(/Avance de producción · Formato controlado/)

    await actor.click(screen.getByRole('tab', { name: 'HABILITADO' }))
    await actor.click(await screen.findByRole('button', { name: 'habilitado-01.jpg' }))
    await actor.click(screen.getByRole('tab', { name: 'ARMADO' }))
    await actor.click(screen.getByRole('button', { name: 'armado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: 'armado-02.jpg' }))
    await actor.click(screen.getByRole('button', { name: /Listo/ }))

    await actor.type(screen.getByPlaceholderText(/¿Qué se ve en ARMADO\?/), 'Tramo 1 armado.')
    expect(screen.queryByPlaceholderText(/¿Qué se ve en SOLDADO\?/)).toBeNull()
    await actor.click(screen.getByRole('button', { name: 'Generar reporte (3)' }))
    expect(await screen.findByText(/Reporte generado/)).toBeTruthy()

    const body = lastReport(calls)
    expect(body.selected_images).toEqual([
      { process_name: 'HABILITADO', image_id: 'drive-a', image_label: 'habilitado-01.jpg' },
      { process_name: 'ARMADO', image_id: 'drive-b', image_label: 'armado-01.jpg' },
      { process_name: 'ARMADO', image_id: 'drive-c', image_label: 'armado-02.jpg' },
    ])
    expect(body.template).toBe('avance_formato')
    expect(body.site_custom).toBe('Site Norte')
    expect(body.process_descriptions).toEqual({ ARMADO: 'Tramo 1 armado.' })
    expect(open).toHaveBeenCalledWith('blob:report', '_blank', 'noopener')
    open.mockRestore()
  })

  it('lets the operator add a process the catalogue does not name', async () => {
    stubBackend()
    const actor = userEvent.setup()
    const dialog = await openPicker()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(within(dialog).getByRole('button', { name: 'Añadir proceso' }))
    const input = within(dialog).getByLabelText(/Nombre del proceso/)
    await actor.clear(input)
    await actor.type(input, 'montaje en obra')
    await actor.tab()

    expect(screen.getByRole('tab', { name: 'MONTAJE EN OBRA' }).getAttribute('aria-selected')).toBe('true')
  })

  it('refuses to submit twice and surfaces a backend validation error', async () => {
    const failing = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith(`/reporte/api/fotos/${order.id}`)) return json({ success: true, fotos: photos })
      return json({ error: { code: 'INVALID_IMAGE_TYPE', message: 'Uno de los archivos seleccionados no es una imagen.' } }, 422)
    })
    vi.stubGlobal('fetch', failing)
    const actor = userEvent.setup()
    await openPicker()
    await actor.click(await screen.findByRole('button', { name: 'habilitado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: /Listo/ }))

    await actor.click(screen.getByRole('button', { name: 'Generar reporte (1)' }))

    expect(await screen.findByText('Uno de los archivos seleccionados no es una imagen.')).toBeTruthy()
    const posts = failing.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
    expect(posts).toHaveLength(1)
  })

  it('closes the photos on Escape and gives focus back to what opened them', async () => {
    stubBackend()
    const actor = userEvent.setup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: /Reporte fotográfico por proceso/ }))
    const trigger = screen.getAllByRole('button', { name: /Elegir fotos/ })[0]
    await actor.click(trigger)
    await screen.findByRole('dialog')

    await actor.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })

  it('retira las fotos repetidas de un borrador anterior y genera sólo las asignaciones originales', async () => {
    const calls = stubBackend()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    localStorage.setItem(draftKey(order.id), JSON.stringify({
      v: 1, template: 'proceso', structure: '', site: '', reportDate: '', savedAt: '',
      processes: [
        { key: 'hab', name: 'HABILITADO', photos: ['drive-a', 'drive-a'], description: '' },
        { key: 'arm', name: 'ARMADO', photos: ['drive-a', 'drive-b'], description: 'Armado conservado.' },
      ],
    }))
    const actor = userEvent.setup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: 'Continuar con el reporte' }))

    const sheet = screen.getByRole('article', { name: 'Hoja del reporte' })
    const habilitado = within(sheet).getByRole('region', { name: 'Proceso HABILITADO' })
    const armado = within(sheet).getByRole('region', { name: 'Proceso ARMADO' })
    await waitFor(() => expect(habilitado.querySelectorAll('img')).toHaveLength(1))
    expect(armado.querySelectorAll('img')).toHaveLength(1)
    expect((screen.getByPlaceholderText(/¿Qué se ve en ARMADO\?/) as HTMLTextAreaElement).value).toBe('Armado conservado.')
    expect(screen.getByText(/Se retiraron fotos repetidas del borrador/)).toBeTruthy()

    await actor.click(screen.getByRole('button', { name: 'Generar reporte (2)' }))
    await screen.findByText(/Reporte generado/)
    expect(lastReport(calls).selected_images).toEqual([
      { process_name: 'HABILITADO', image_id: 'drive-a', image_label: 'habilitado-01.jpg' },
      { process_name: 'ARMADO', image_id: 'drive-b', image_label: 'armado-01.jpg' },
    ])
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(draftKey(order.id)) || '{}')
      expect(stored.processes.map((process: { photos: string[] }) => process.photos)).toEqual([['drive-a'], ['drive-b']])
    })
    open.mockRestore()
  })

  it('guarda el borrador en el navegador y lo retoma al volver', async () => {
    stubBackend()
    const actor = userEvent.setup()
    await openPicker(/Avance de producción · Mosaico/)
    await actor.click(await screen.findByRole('button', { name: 'habilitado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: /Listo/ }))
    await actor.type(screen.getByPlaceholderText(/¿Qué se ve en MATERIA PRIMA\?/), 'Planchas recibidas.')
    await waitFor(() => expect(localStorage.getItem(draftKey(order.id))).toContain('Planchas recibidas.'), { timeout: 3000 })

    cleanup()
    render(<PhotoReportStudio order={order} />)

    expect(await screen.findByText('Tienes un reporte en curso')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Avance de producción · Mosaico/ }).getAttribute('aria-pressed')).toBe('true')
    await actor.click(screen.getByRole('button', { name: 'Continuar con el reporte' }))

    expect(await screen.findByText('Avance de producción · Mosaico')).toBeTruthy()
    expect((screen.getByPlaceholderText(/¿Qué se ve en MATERIA PRIMA\?/) as HTMLTextAreaElement).value).toBe('Planchas recibidas.')
    await waitFor(() => expect(screen.getByText(`1 / ${MAX_REPORT_IMAGES} fotos`)).toBeTruthy(), { timeout: 3000 })
    expect(screen.getByText(/Seguiste donde lo dejaste/)).toBeTruthy()
  })

  it('ofrece sólo los procesos que la OT lleva, también sobre un borrador viejo', async () => {
    const scope = [
      { process_id: 11, code: 'hab', name: 'Habilitado', order: 10 },
      { process_id: 12, code: 'arm', name: 'Armado', order: 20 },
      { process_id: 13, code: 'sol', name: 'Soldado', order: 30 },
      { process_id: 14, code: 'lim', name: 'Limpieza', order: 40 },
      { process_id: 15, code: 'gal', name: 'Galvanizado', order: 50 },
    ]
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith(`/reporte/api/fotos/${order.id}`)) return json({ success: true, fotos: photos })
      if (url.endsWith('/process-plan')) return json({ data: { items: scope } })
      throw new Error(`Solicitud inesperada: ${url}`)
    }))
    const names = ['MATERIA PRIMA', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA', 'LIBERACION', 'GALVANIZADO', 'ARENADO', 'PINTADO', 'DESPACHO']
    localStorage.setItem(draftKey(order.id), JSON.stringify({
      v: 1, template: 'proceso', structure: '', site: '', reportDate: '', savedAt: '',
      processes: names.map((name, index) => ({
        key: `seed-${index}`, name, description: '',
        photos: name === 'MATERIA PRIMA' ? ['drive-a'] : name === 'PINTADO' ? ['drive-b'] : [],
      })),
    }))
    const actor = userEvent.setup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: 'Continuar con el reporte' }))
    await actor.click(screen.getAllByRole('button', { name: /Elegir fotos/ })[0])
    const dialog = await screen.findByRole('dialog')

    await waitFor(() => expect(within(dialog).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'MATERIA PRIMA1', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA', 'GALVANIZADO', 'PINTADO1',
    ]))
  })

  it('empezar de nuevo borra el borrador y vuelve a elegir plantilla', async () => {
    stubBackend()
    const actor = userEvent.setup()
    await openPicker()
    await actor.click(await screen.findByRole('button', { name: 'habilitado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: /Listo/ }))
    await waitFor(() => expect(localStorage.getItem(draftKey(order.id))).not.toBeNull(), { timeout: 3000 })

    await actor.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    await actor.click(screen.getByRole('button', { name: 'Sí, empezar de nuevo' }))

    expect(await screen.findAllByRole('button', { name: /Usar esta plantilla/ })).toHaveLength(3)
    expect(localStorage.getItem(draftKey(order.id))).toBeNull()
  })
})
