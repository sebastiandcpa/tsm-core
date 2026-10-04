// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PhotoReportStudio } from './PhotoReportStudio'
import { MAX_REPORT_IMAGES } from './api'
import { MAX_LOCAL_PHOTOS, isCrossOrigin, renderEdit, sniffImageMime } from './photoEditing'
import { draftKey } from './usePhotoReportDraft'

/**
 * Recargar Drive, añadir fotografías del equipo y editarlas para el reporte.
 *
 * Nada de esto se sube a Drive, se registra como documento de la OT ni llega
 * a la base de datos. Los derivados viajan dentro de la propia petición de
 * generación; mientras tanto viven en el borrador de este navegador.
 */

const order = { id: 184, number: '2026-0184', client: 'Cliente Andino', description: 'Nave principal' }

const DRIVE_A = { id: 'drive-a', nombre: 'habilitado-01.jpg', thumbnail: 'https://drive/a=s600', imagen: 'https://drive/a=s1600' }
const DRIVE_B = { id: 'drive-b', nombre: 'armado-01.jpg', thumbnail: 'https://drive/b=s600', imagen: 'https://drive/b=s1600' }
const DRIVE_C = { id: 'drive-c', nombre: 'armado-02.jpg', thumbnail: 'https://drive/c=s600', imagen: 'https://drive/c=s1600' }

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

interface Posted { selected_images: Array<{ process_name: string; image_id: string; image_label: string; data_uri?: string }> }

function stubBackend(pages: Array<Array<typeof DRIVE_A>>) {
  const posts: Posted[] = []
  const listUrls: string[] = []
  let listCall = 0
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/reporte/api/fotos/')) listUrls.push(url)
    if (url.includes(`/reporte/api/fotos/${order.id}`)) {
      const page = pages[Math.min(listCall, pages.length - 1)]
      listCall += 1
      return json({ success: true, fotos: page })
    }
    if (url.endsWith('/photo-report') && init?.method === 'POST') {
      posts.push(JSON.parse(String(init?.body)) as Posted)
      return json({ data: { html_report: '<html></html>', image_count: 1, generated_at: '2026-09-11T10:00:00' } })
    }
    throw new Error(`Solicitud inesperada: ${init?.method || 'GET'} ${url}`)
  })
  vi.stubGlobal('fetch', mock)
  return { posts, listUrls, listCalls: () => listCall }
}

/** jsdom no pinta: el lienzo y la decodificación de imágenes se simulan. */
function stubImagePipeline() {
  const drawn: unknown[] = []
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    crossOrigin: string | null = null
    naturalWidth = 1200
    naturalHeight = 900
    width = 1200
    height = 900
    set src(_value: string) {
      queueMicrotask(() => this.onload?.())
    }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    save: vi.fn(), restore: vi.fn(), scale: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
    drawImage: vi.fn((...args: unknown[]) => drawn.push(args)),
  } as unknown as CanvasRenderingContext2D))
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/jpeg;base64,ZWRpdGFkYQ==')
  return drawn
}

function jpegFile(name = 'obra.jpg', size = 2048) {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]
  const bytes = new Uint8Array(size)
  bytes.set(head)
  return new File([bytes], name, { type: 'image/jpeg' })
}

/** Abre el estudio con la plantilla por proceso y las fotos de MATERIA PRIMA. */
async function renderDialog() {
  const actor = userEvent.setup()
  render(<PhotoReportStudio order={order} />)
  await actor.click(await screen.findByRole('button', { name: /Reporte fotográfico por proceso/ }))
  await actor.click(screen.getAllByRole('button', { name: /Elegir fotos/ })[0])
  return screen.findByRole('dialog')
}

async function selectPhoto(name: RegExp) {
  const actor = userEvent.setup()
  await actor.click(await screen.findByRole('button', { name }))
}

async function openEditor(label: string) {
  const actor = userEvent.setup()
  await actor.click(await screen.findByRole('button', { name: `Editar ${label}` }))
  return screen.findByRole('dialog', { name: /Editar para este reporte|obra|habilitado|armado/ })
}

/** Arrastra un recorte sobre el marco del editor. */
function dragCrop(from = { x: 40, y: 30 }, to = { x: 200, y: 180 }) {
  const frame = screen.getByTestId('photo-editor-frame')
  frame.getBoundingClientRect = () => ({
    left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300, x: 0, y: 0, toJSON: () => ({}),
  })
  fireEvent.pointerDown(frame, { clientX: from.x, clientY: from.y, pointerId: 1 })
  fireEvent.pointerMove(frame, { clientX: to.x, clientY: to.y, pointerId: 1 })
  fireEvent.pointerUp(frame, { clientX: to.x, clientY: to.y, pointerId: 1 })
}

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:report') })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  vi.stubGlobal('open', vi.fn())
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})


describe('Reporte fotográfico · recargar Drive', () => {
  it('trae las fotografías nuevas sin duplicar las que ya estaban', async () => {
    stubBackend([[DRIVE_A, DRIVE_B], [DRIVE_A, DRIVE_B, DRIVE_C]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })

    await actor.click(screen.getByRole('button', { name: /Recargar Drive/ }))

    expect(await screen.findByText('1 fotografía nueva desde Drive.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^armado-02\.jpg$/ })).toHaveLength(1)
    // La que ya estaba no se repite.
    expect(screen.getAllByRole('button', { name: /^habilitado-01\.jpg$/ })).toHaveLength(1)
  })

  it('recorre la carpeta de Drive, no sólo lo ya publicado', async () => {
    // Una fotografía subida a la carpeta de la OT sin pasar por TSM Core no
    // existe en `fotos_seguimiento`: si la recarga no pide el recorrido, el
    // selector responde «ya está al día» y esa foto nunca aparece.
    const { listUrls } = stubBackend([[DRIVE_A], [DRIVE_A, DRIVE_B]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: 'habilitado-01.jpg' })

    expect(listUrls[0]).not.toContain('sync=1')
    await actor.click(screen.getByRole('button', { name: /Recargar Drive/ }))

    await screen.findByText('1 fotografía nueva desde Drive.')
    expect(listUrls[1]).toContain('sync=1')
  })

  it('dice que no hay novedades cuando Drive devuelve lo mismo', async () => {
    stubBackend([[DRIVE_A, DRIVE_B]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })

    await actor.click(screen.getByRole('button', { name: /Recargar Drive/ }))
    expect(await screen.findByText('La galería ya está al día con Drive.')).toBeTruthy()
  })

  it('conserva selección, fotografías del equipo y ediciones', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A], [DRIVE_A, DRIVE_B]])
    const actor = userEvent.setup()
    await renderDialog()

    await selectPhoto(/^habilitado-01\.jpg$/)
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), jpegFile())
    await screen.findByText('1 fotografía añadida a MATERIA PRIMA.')

    await openEditor('obra.jpg')
    await actor.click(screen.getByRole('button', { name: /Girar derecha/ }))
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull())

    await actor.click(screen.getByRole('button', { name: /Recargar Drive/ }))
    await screen.findByText('1 fotografía nueva desde Drive.')

    // Dos seleccionadas (Drive + equipo), la del equipo sigue ahí y editada.
    expect(screen.getByText(`2 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^obra\.jpg$/ })).toBeTruthy()
    expect(screen.getByText('Del equipo · editada')).toBeTruthy()
  })

  it('informa del fallo de Drive sin vaciar la galería', async () => {
    const mock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes(`/reporte/api/fotos/${order.id}`)) {
        return mock.mock.calls.length === 1
          ? json({ success: true, fotos: [DRIVE_A] })
          : json({ success: false, error: 'Drive no responde.' }, 503)
      }
      throw new Error('inesperado')
    })
    vi.stubGlobal('fetch', mock)
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })

    await actor.click(screen.getByRole('button', { name: /Recargar Drive/ }))
    expect(await screen.findByText(/Drive no responde/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^habilitado-01\.jpg$/ })).toBeTruthy()
  })
})


describe('Reporte fotográfico · fotografía del equipo', () => {
  it('la añade al proceso abierto, marcada como temporal y ya seleccionada', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })

    await actor.click(screen.getByRole('tab', { name: /ARMADO/ }))
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), jpegFile())

    expect(await screen.findByText('1 fotografía añadida a ARMADO.')).toBeTruthy()
    expect(screen.getByText('Del equipo')).toBeTruthy()
    expect(screen.getByText(`1 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
    const armado = screen.getByRole('tab', { name: /ARMADO/ })
    expect(armado.textContent).toContain('1')
  })

  it('se puede deseleccionar como cualquier otra', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), jpegFile())
    await screen.findByText(`1 / ${MAX_REPORT_IMAGES}`)

    await actor.click(screen.getByRole('button', { name: /^obra\.jpg$/ }))
    expect(screen.getByText(`0 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
  })

  it('rechaza un archivo que no es una imagen real, pese a su extensión', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })

    const fake = new File([new Uint8Array(64)], 'virus.jpg', { type: 'image/jpeg' })
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), fake)

    expect(await screen.findByText(/no es una imagen JPEG, PNG o WEBP/)).toBeTruthy()
    expect(screen.getByText(`0 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
  })

  it('no admite más fotografías del equipo que el límite del backend', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })

    const files = Array.from({ length: MAX_LOCAL_PHOTOS + 1 }, (_, index) => jpegFile(`obra-${index}.jpg`))
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), files)

    await waitFor(() => expect(screen.getAllByText('Del equipo')).toHaveLength(MAX_LOCAL_PHOTOS))
    expect((screen.getByRole('button', { name: /Agregar foto/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('respeta el límite de imágenes del reporte', async () => {
    const many = Array.from({ length: MAX_REPORT_IMAGES + 1 }, (_, index) => ({
      id: `drive-${index}`, nombre: `foto-${index}.jpg`,
      thumbnail: `https://drive/${index}=s600`, imagen: `https://drive/${index}=s1600`,
    }))
    stubBackend([many])
    await renderDialog()
    await screen.findByRole('button', { name: /^foto-0\.jpg$/ })

    // Lo que se verifica es el tope, no el gesto ni la búsqueda. Cada
    // `getByRole` recalcula el nombre accesible de toda la rejilla; cuarenta
    // seguidas tardaban 7 s en una laptop en batería y, con la suite completa
    // en paralelo, pasaban de 20 s: la prueba fallaba por lenta, no por el
    // comportamiento. Se ubican las fotos una vez y se pulsan en orden.
    const photos = new Map(screen.getAllByRole('button', { name: /^foto-\d+\.jpg$/ })
      .map((button) => [button.title, button]))
    for (let index = 0; index < MAX_REPORT_IMAGES; index += 1) {
      fireEvent.click(photos.get(`foto-${index}.jpg`)!)
    }
    expect(screen.getByText(`${MAX_REPORT_IMAGES} / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
    // La siguiente ya no es seleccionable.
    expect((photos.get(`foto-${MAX_REPORT_IMAGES}.jpg`) as HTMLButtonElement).disabled).toBe(true)
    // Cuarenta renders en jsdom tienen más coste que en el navegador.
    // El margen es local a este caso; las comprobaciones del límite se conservan.
  }, 15000)
})


describe('Reporte fotográfico · editor', () => {
  it('gira, recorta y aplica sin tocar la selección ni el proceso abierto', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A, DRIVE_B]])
    const actor = userEvent.setup()
    await renderDialog()

    await selectPhoto(/^habilitado-01\.jpg$/)
    await actor.click(screen.getByRole('tab', { name: /ARMADO/ }))

    await openEditor('armado-01.jpg')
    await actor.click(screen.getByRole('button', { name: /Girar izquierda/ }))
    dragCrop()
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull())
    expect(screen.getByText('Editada')).toBeTruthy()
    // Ni la selección previa ni el proceso abierto se movieron.
    expect(screen.getByText(`1 / ${MAX_REPORT_IMAGES}`)).toBeTruthy()
    expect(screen.getByRole('tab', { name: /ARMADO/ }).getAttribute('aria-selected')).toBe('true')
  })

  it('edita sobre la imagen grande, no sobre la miniatura', async () => {
    // Recortar un trozo de la miniatura y ampliarlo es lo que salía pixelado.
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    await renderDialog()

    await openEditor('habilitado-01.jpg')
    const frame = screen.getByTestId('photo-editor-frame')
    const img = frame.querySelector('img')
    expect(img?.getAttribute('src')).toBe('https://drive/a=s1600')
  })

  it('cancelar deja la fotografía exactamente como estaba', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()

    await openEditor('habilitado-01.jpg')
    await actor.click(screen.getByRole('button', { name: /Girar derecha/ }))
    dragCrop()
    await actor.click(screen.getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull())
    expect(screen.queryByText('Editada')).toBeNull()
  })

  it('restaurar original descarta la edición temporal', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()

    await openEditor('habilitado-01.jpg')
    await actor.click(screen.getByRole('button', { name: /Girar derecha/ }))
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(screen.getByText('Editada')).toBeTruthy())

    await openEditor('habilitado-01.jpg')
    await actor.click(screen.getByRole('button', { name: 'Restaurar original' }))
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))

    await waitFor(() => expect(screen.queryByText('Editada')).toBeNull())
  })

  it('girar descarta un recorte que ya no significa lo mismo', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()

    await openEditor('habilitado-01.jpg')
    dragCrop()
    expect((screen.getByRole('button', { name: 'Quitar recorte' }) as HTMLButtonElement).disabled).toBe(false)
    await actor.click(screen.getByRole('button', { name: /Girar derecha/ }))
    expect((screen.getByRole('button', { name: 'Quitar recorte' }) as HTMLButtonElement).disabled).toBe(true)
  })
})


describe('Reporte fotográfico · generación', () => {
  it('envía los derivados junto a las imágenes de Drive intactas', async () => {
    stubImagePipeline()
    const { posts } = stubBackend([[DRIVE_A, DRIVE_B]])
    const actor = userEvent.setup()
    await renderDialog()

    await selectPhoto(/^habilitado-01\.jpg$/)
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), jpegFile())
    await screen.findByText('1 fotografía añadida a MATERIA PRIMA.')

    await openEditor('armado-01.jpg')
    await actor.click(screen.getByRole('button', { name: /Girar derecha/ }))
    await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(screen.getByText('Editada')).toBeTruthy())
    await actor.click(screen.getByRole('button', { name: /^armado-01\.jpg$/ }))

    await actor.click(screen.getByRole('button', { name: /Generar reporte/ }))
    await waitFor(() => expect(posts).toHaveLength(1))

    const sent = posts[0].selected_images
    const byId = Object.fromEntries(sent.map((item) => [item.image_id, item]))
    // Drive sin editar viaja como referencia: el backend baja el original.
    expect(byId['drive-a'].data_uri).toBeUndefined()
    // Drive editada y foto del equipo viajan como derivado temporal.
    expect(byId['drive-b'].data_uri).toMatch(/^data:image\/jpeg;base64,/)
    const local = sent.find((item) => item.image_id.startsWith('local_'))
    expect(local?.data_uri).toMatch(/^data:image\/jpeg;base64,/)
    expect(local?.process_name).toBe('MATERIA PRIMA')
  })

  it('imprime la estructura y la fecha que el usuario escribió', async () => {
    const { posts } = stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()

    await selectPhoto(/^habilitado-01\.jpg$/)
    const estructura = screen.getByLabelText('Estructura')
    await actor.clear(estructura)
    await actor.type(estructura, 'Monopolo de 29.50m galvanizado')
    await actor.type(screen.getByLabelText('Fecha de inicio'), '01/09/2026')

    await actor.click(screen.getByRole('button', { name: /Generar reporte/ }))
    await waitFor(() => expect(posts).toHaveLength(1))

    const body = posts[0] as unknown as Record<string, string>
    expect(body.structure_custom).toBe('Monopolo de 29.50m galvanizado')
    expect(body.date_custom).toBe('01/09/2026')
  })

  it('sin fecha escrita no se inventa ninguna: manda la de la OT', async () => {
    const { posts } = stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()

    await selectPhoto(/^habilitado-01\.jpg$/)
    await actor.click(screen.getByRole('button', { name: /Generar reporte/ }))
    await waitFor(() => expect(posts).toHaveLength(1))

    const body = posts[0] as unknown as Record<string, string>
    expect('date_custom' in body).toBe(false)
    // La descripción de la OT llega precargada y se envía tal cual.
    expect(body.structure_custom).toBe(order.description)
  })

  it('la foto del equipo sigue en el borrador al volver, y se va al empezar de nuevo', async () => {
    stubImagePipeline()
    stubBackend([[DRIVE_A]])
    const actor = userEvent.setup()
    await renderDialog()
    await screen.findByRole('button', { name: '(habilitado-01.jpg)'.slice(1, -1) })
    await actor.upload(screen.getByLabelText('Agregar fotografía del equipo'), jpegFile())
    await screen.findByText('Del equipo')
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(draftKey(order.id)) || '{}') as {
        localPhotos?: Array<{ id: string }>
        processes?: Array<{ photos: string[] }>
      }
      expect(stored.localPhotos).toHaveLength(1)
      expect(stored.processes?.some((process) => process.photos.includes(stored.localPhotos![0].id))).toBe(true)
    }, { timeout: 3000 })

    cleanup()
    render(<PhotoReportStudio order={order} />)
    await actor.click(await screen.findByRole('button', { name: 'Continuar con el reporte' }))
    await waitFor(() => expect(screen.getByText(`1 / ${MAX_REPORT_IMAGES} fotos`)).toBeTruthy(), { timeout: 3000 })

    await actor.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    await actor.click(screen.getByRole('button', { name: 'Sí, empezar de nuevo' }))
    expect(localStorage.length).toBe(0)
  })
})


describe('Reporte fotográfico · validación de archivos', () => {
  it('lee el tipo real de los primeros bytes, no de la extensión', async () => {
    expect(await sniffImageMime(jpegFile('cualquiera.png'))).toBe('image/jpeg')
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13])], 'x.jpg')
    expect(await sniffImageMime(png)).toBe('image/png')
    expect(await sniffImageMime(new File([new Uint8Array(32)], 'x.jpg'))).toBeNull()
  })

  it('sólo pide CORS a lo que viene de fuera', () => {
    // Las miniaturas propias viajan con la sesión del usuario: pedirles CORS
    // no aporta nada y arriesga la cookie.
    expect(isCrossOrigin('/seguimiento/fotos/1/miniatura')).toBe(false)
    expect(isCrossOrigin('data:image/jpeg;base64,AAA')).toBe(false)
    expect(isCrossOrigin('https://lh3.googleusercontent.com/x')).toBe(true)
  })

  it('el derivado se recorta sobre la imagen rotada sin tocar la fuente', () => {
    stubImagePipeline()
    const image = { naturalWidth: 1200, naturalHeight: 900, width: 1200, height: 900 } as HTMLImageElement
    const encoded = renderEdit(image, { rotation: 90, crop: { x: 0, y: 0, width: 0.5, height: 0.5 } })
    expect(encoded).toMatch(/^data:image\/jpeg;base64,/)
    // La fuente sigue siendo la misma: el editor sólo dibuja en un lienzo nuevo.
    expect(image.naturalWidth).toBe(1200)
  })
})
