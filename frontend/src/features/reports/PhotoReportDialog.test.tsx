// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhotoReportDialog } from './components/PhotoReportDialog'
import { MAX_REPORT_IMAGES } from './api'
import { ICON_PATHS } from '../../shared/ui/icon-paths'

const order = {
  id: 184,
  number: '2026-0184',
  client: 'Cliente Andino',
  description: 'Estructura nave principal',
}

const photos = [
  { id: 'drive-a', nombre: 'habilitado-01.jpg', thumbnail: '/seguimiento/fotos/1/miniatura' },
  { id: 'drive-b', nombre: 'armado-01.jpg', thumbnail: '/seguimiento/fotos/2/miniatura' },
  { id: 'drive-c', nombre: 'armado-02.jpg', thumbnail: '/seguimiento/fotos/3/miniatura' },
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
    if (url.includes(`/reporte/api/fotos/${order.id}`)) return json({ success: true, fotos: photos })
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

function renderDialog(onClose = vi.fn()) {
  render(<PhotoReportDialog order={order} onClose={onClose} />)
  return onClose
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('photographic report selector', () => {
  it('opens as a dialog in the SPA with a process strip over a photo grid', async () => {
    stubBackend()
    renderDialog()

    const dialog = await screen.findByRole('dialog', { name: /OT 2026-0184/ })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(dialog)

    // The strip carries the real TSM processes, the first one already active.
    const tabs = within(dialog).getAllByRole('tab').map((tab) => tab.textContent)
    expect(tabs.slice(0, 5)).toEqual(['MATERIA PRIMA', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA'])
    expect(screen.getByRole('tab', { name: 'MATERIA PRIMA' }).getAttribute('aria-selected')).toBe('true')

    expect(await screen.findByRole('button', { name: 'habilitado-01.jpg' })).toBeTruthy()
    const addPhoto = screen.getByRole('button', { name: 'Agregar foto' })
    expect(addPhoto.classList.contains('report-add-photo')).toBe(true)
    expect(addPhoto.querySelector('svg')?.innerHTML).toContain(ICON_PATHS.documentAdd.match(/<path d="([^"]+)"/)![1]!)
    // The interface teaches the flow by itself; no wizard instructions.
    expect(screen.queryByText(/Asigna el proceso y luego elige/)).toBeNull()
  })

  it('deja vacía la fecha opcional sin sugerir texto de la OT', async () => {
    stubBackend()
    renderDialog()

    const date = await screen.findByLabelText('Fecha de inicio') as HTMLInputElement

    expect(date.value).toBe('')
    expect(date.getAttribute('placeholder')).toBeNull()
    expect(screen.queryByText('La de la OT')).toBeNull()
  })

  it('reads only previews, never the original photographs', async () => {
    const calls = stubBackend()
    renderDialog()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    for (const image of document.querySelectorAll('img')) {
      expect(image.getAttribute('src')).toContain('/miniatura')
      expect(image.getAttribute('src')).not.toContain('/imagen')
      expect(image.getAttribute('loading')).toBe('lazy')
    }
    expect(calls.filter(([url]) => url.includes('/imagen'))).toHaveLength(0)
  })

  it('numbers each selection in the order it was made, per process', async () => {
    stubBackend()
    const actor = userEvent.setup()
    renderDialog()
    const first = await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(screen.getByRole('tab', { name: 'HABILITADO' }))
    await actor.click(first)
    expect(within(first).getByText('1')).toBeTruthy()
    expect(first.getAttribute('aria-pressed')).toBe('true')

    const second = screen.getByRole('button', { name: 'armado-01.jpg' })
    await actor.click(second)
    expect(within(second).getByText('2')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(`2 / ${MAX_REPORT_IMAGES}`)

    // Deselecting renumbers what is left, so the badges always read 1..n.
    await actor.click(first)
    expect(within(second).getByText('1')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(`1 / ${MAX_REPORT_IMAGES}`)
  })

  it('binds a photograph to exactly one process and shows which one owns it', async () => {
    stubBackend()
    const actor = userEvent.setup()
    renderDialog()
    const photo = await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(screen.getByRole('tab', { name: 'HABILITADO' }))
    await actor.click(photo)
    expect(within(photo).getByText('1')).toBeTruthy()

    await actor.click(screen.getByRole('tab', { name: 'ARMADO' }))
    // The owning process is now part of the card, so it names itself.
    const taken = screen.getByRole('button', { name: /^habilitado-01\.jpg/ })
    expect(taken.hasAttribute('disabled')).toBe(true)
    expect(within(taken).getByText('HABILITADO')).toBeTruthy()
    // Its badge belongs to the process that owns it, not to the active one.
    expect(within(taken).queryByText('1')).toBeNull()
  })

  it('sends every photograph under the process it was assigned to', async () => {
    const calls = stubBackend()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const actor = userEvent.setup()
    renderDialog()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(screen.getByRole('tab', { name: 'HABILITADO' }))
    await actor.click(screen.getByRole('button', { name: 'habilitado-01.jpg' }))
    await actor.click(screen.getByRole('tab', { name: 'ARMADO' }))
    await actor.click(screen.getByRole('button', { name: 'armado-01.jpg' }))
    await actor.click(screen.getByRole('button', { name: 'armado-02.jpg' }))

    await actor.click(screen.getByRole('button', { name: 'Generar reporte (3)' }))
    expect(await screen.findByText(/Reporte generado/)).toBeTruthy()

    const request = calls.find(([url, init]) => url.endsWith('/photo-report') && init?.method === 'POST')
    expect(JSON.parse(String(request?.[1]?.body)).selected_images).toEqual([
      { process_name: 'HABILITADO', image_id: 'drive-a', image_label: 'habilitado-01.jpg' },
      { process_name: 'ARMADO', image_id: 'drive-b', image_label: 'armado-01.jpg' },
      { process_name: 'ARMADO', image_id: 'drive-c', image_label: 'armado-02.jpg' },
    ])
    expect(open).toHaveBeenCalledWith('blob:report', '_blank', 'noopener')
    open.mockRestore()
  })

  it('lets the operator add a process the catalogue does not name', async () => {
    stubBackend()
    const actor = userEvent.setup()
    renderDialog()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    await actor.click(screen.getByRole('button', { name: 'Añadir proceso' }))
    // El diálogo tiene además los campos de cabecera del documento, así que el
    // del nombre del proceso se pide por su etiqueta.
    const input = screen.getByLabelText(/Nombre del proceso/)
    await actor.clear(input)
    await actor.type(input, 'montaje en obra')
    await actor.tab()

    expect(screen.getByRole('tab', { name: 'MONTAJE EN OBRA' }).getAttribute('aria-selected')).toBe('true')
  })

  it('refuses to submit twice and surfaces a backend validation error', async () => {
    const failing = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes(`/reporte/api/fotos/${order.id}`)) return json({ success: true, fotos: photos })
      return json({ error: { code: 'INVALID_IMAGE_TYPE', message: 'Uno de los archivos seleccionados no es una imagen.' } }, 422)
    })
    vi.stubGlobal('fetch', failing)
    const actor = userEvent.setup()
    renderDialog()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })
    await actor.click(screen.getByRole('button', { name: 'habilitado-01.jpg' }))

    const generate = screen.getByRole('button', { name: 'Generar reporte (1)' })
    await actor.click(generate)

    expect(await screen.findByText('Uno de los archivos seleccionados no es una imagen.')).toBeTruthy()
    const posts = failing.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
    expect(posts).toHaveLength(1)
  })

  it('closes on Escape and gives focus back to the control that opened it', async () => {
    stubBackend()
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    const onClose = vi.fn()
    const actor = userEvent.setup()
    const view = render(<PhotoReportDialog order={order} returnFocus={trigger} onClose={onClose} />)
    await screen.findByRole('dialog')

    await actor.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()

    view.unmount()
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    trigger.remove()
  })
})
