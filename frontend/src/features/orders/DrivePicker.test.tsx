// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DrivePicker, fileTypeLabel, groupByDay } from './components/DrivePicker'

const FOCUSABLE = [
  'button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])',
  'textarea:not([disabled])', 'a[href]', '[tabindex]:not([tabindex="-1"])',
].join(',')

const photoListing = {
  success: true, category: 'fotos', label: 'Fotografías', presentation: 'gallery',
  expected_folders: ['FOTOGRAFIAS'], folder_found: true, ot_folder_found: true,
  category_folder_found: true, folder_id: 'ot-folder', folder_name: 'OT_2026-0042',
  source_folders: [{ id: 'ot-folder', name: 'OT_2026-0042', location_label: 'OT_2026-0042' }],
  max_photos: 2,
  files: [
    {
      id: 'photo-a', name: 'izaje.jpg', mime_type: 'image/jpeg', size: 48211,
      capture_date: '2026-09-08T10:15:00', thumbnail_url: 'https://drive.example/izaje',
      folder_id: 'ot-folder', folder_name: 'OT_2026-0042', published: false,
    },
    {
      id: 'photo-b', name: 'armado.jpg', mime_type: 'image/jpeg', size: 31004,
      capture_date: '2026-09-07T09:00:00', thumbnail_url: 'https://drive.example/armado',
      folder_id: 'ot-folder', folder_name: 'OT_2026-0042', published: true,
    },
    {
      id: 'photo-c', name: 'sin-fecha.jpg', mime_type: 'image/jpeg', size: 12000,
      capture_date: null, thumbnail_url: null,
      folder_id: 'ot-folder', folder_name: 'OT_2026-0042', published: false,
    },
  ],
}

const documentListing = {
  success: true, category: 'planos', label: 'Planos', presentation: 'documents',
  expected_folders: ['PLANOS'], folder_found: true, ot_folder_found: true,
  category_folder_found: true, folder_id: 'ot-folder', folder_name: 'OT_2026-0042',
  source_folders: [{ id: 'plans-folder', name: 'PLANOS', location_label: 'PLANOS' }],
  files: [
    {
      id: 'plan-a', name: 'plano-montaje.pdf', mime_type: 'application/pdf', size: 120400,
      capture_date: null, modified_time: '2026-09-04T10:00:00Z', previewable: true,
      folder_id: 'plans-folder', folder_name: 'PLANOS', location_label: 'PLANOS', published: false,
    },
    {
      id: 'plan-b', name: 'estructura.dwg', mime_type: 'application/acad', size: 540300,
      capture_date: null, modified_time: '2026-09-03T09:00:00Z', previewable: false,
      folder_id: 'plans-folder', folder_name: 'PLANOS', location_label: 'PLANOS', published: true,
    },
    {
      id: 'plan-c', name: 'revision-02.pdf', mime_type: 'application/pdf', size: 140300,
      capture_date: null, modified_time: '2026-09-05T09:00:00Z', previewable: true,
      folder_id: 'plans-folder', folder_name: 'PLANOS', location_label: 'PLANOS', published: false,
    },
  ],
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function renderPicker(overrides: Partial<Parameters<typeof DrivePicker>[0]> = {}) {
  const onCancel = overrides.onCancel || vi.fn()
  const onConfirm = overrides.onConfirm || vi.fn()
  const result = render(<DrivePicker
    orderId={7}
    orderNumber="2026-0042"
    mode="photos"
    publishedIds={[]}
    busy={false}
    {...overrides}
    onCancel={onCancel}
    onConfirm={onConfirm}
  />)
  return { ...result, onCancel, onConfirm }
}

function stubDrive(body: unknown, status = 200) {
  const mock = vi.fn().mockResolvedValue(json(body, status))
  vi.stubGlobal('fetch', mock)
  return mock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DrivePicker accessibility', () => {
  it('moves focus into the dialog and names it after the tab and the OT', async () => {
    stubDrive(photoListing)
    renderPicker()

    const dialog = await screen.findByRole('dialog', { name: /Fotografías en Google Drive.*OT 2026-0042/ })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(dialog)
  })

  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    stubDrive(photoListing)
    const actor = userEvent.setup()
    renderPicker()
    const dialog = await screen.findByRole('dialog')
    await screen.findByRole('button', { name: /izaje\.jpg/ })

    const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
    expect(items.length).toBeGreaterThan(2)
    const first = items[0]
    const last = items[items.length - 1]

    last.focus()
    await actor.tab()
    expect(document.activeElement).toBe(first)

    first.focus()
    await actor.tab({ shift: true })
    expect(document.activeElement).toBe(last)
  })

  it('closes on Escape', async () => {
    stubDrive(photoListing)
    const actor = userEvent.setup()
    const { onCancel } = renderPicker()
    await screen.findByRole('dialog')

    await actor.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalled()
  })

  it('returns focus to the control that opened it', async () => {
    stubDrive(photoListing)
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    const { unmount } = renderPicker({ returnFocus: trigger })
    await screen.findByRole('dialog')
    expect(document.activeElement).not.toBe(trigger)

    unmount()
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })
})

describe('DrivePicker states', () => {
  it('shows a compact wave and locks selected cards while publication is pending', async () => {
    stubDrive(photoListing)
    renderPicker({ publishedIds: ['photo-b'], busy: true })

    const selected = await screen.findByRole('button', { name: /armado\.jpg/ })
    expect(selected.className).toContain('is-selected')
    expect(selected.hasAttribute('disabled')).toBe(true)
    expect(screen.getAllByRole('status', { name: 'Publicando selección' })).toHaveLength(1)
    // Exactly one loader, on the left of the label, and no dots after it.
    const publishing = screen.getByRole('button', { name: /Publicando/ })
    const loaders = publishing.querySelectorAll('.cascade-loader')
    expect(loaders).toHaveLength(1)
    expect(loaders[0].className).toContain('cascade-loader--compact')
    expect(loaders[0].querySelectorAll('i')).toHaveLength(3)
    expect(publishing.firstElementChild).toBe(loaders[0])
  })

  it('reports that it is consulting Drive before answering', async () => {
    let resolveRequest: (value: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { resolveRequest = resolve })))
    renderPicker()

    // Three dots rising in sequence, not a shimmer bar or a skeleton grid.
    const loading = await screen.findByRole('status', { name: 'Consultando Google Drive' })
    expect(loading.className).toContain('cascade-loader')
    expect(loading.querySelectorAll('i')).toHaveLength(3)
    expect(loading.querySelectorAll('.skeleton-shimmer')).toHaveLength(0)
    // One small centred unit — caption above the dots — and nothing else: the
    // same loader the publish button uses, never a second implementation.
    const unit = loading.closest('.drive-picker__loading')
    expect(unit?.textContent).toContain('Consultando Google Drive')
    expect(unit?.firstElementChild?.tagName).toBe('SPAN')
    expect(unit?.querySelectorAll('.cascade-loader')).toHaveLength(1)
    expect(document.querySelectorAll('.cascade-loader')).toHaveLength(1)
    resolveRequest(json(photoListing))
    expect(await screen.findByRole('button', { name: /izaje\.jpg/ })).toBeTruthy()
    expect(screen.queryByRole('status', { name: 'Consultando Google Drive' })).toBeNull()
  })

  it('states that the folder holds no compatible file', async () => {
    stubDrive({ ...photoListing, files: [] })
    renderPicker()

    expect(await screen.findByText('Sin archivos compatibles')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Publicar 0 fotografías' }).hasAttribute('disabled')).toBe(true)
  })

  it('says when the OT has no Drive folder at all', async () => {
    stubDrive({ ...photoListing, ot_folder_found: false, folder_found: false, files: [] })
    renderPicker()

    expect(await screen.findByText('Sin carpeta de Drive')).toBeTruthy()
    expect(screen.getByText(/No se encontró la carpeta de la OT 2026-0042/)).toBeTruthy()
  })

  it('surfaces a Drive failure and asks again when retried', async () => {
    const mock = vi.fn()
      .mockResolvedValueOnce(json({ error: { code: 'DRIVE_UNAVAILABLE', message: 'No fue posible conectar con Google Drive.' } }, 503))
      .mockResolvedValueOnce(json(photoListing))
    vi.stubGlobal('fetch', mock)
    const actor = userEvent.setup()
    renderPicker()

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('No fue posible conectar con Google Drive.')).toBeTruthy()

    await actor.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: /izaje\.jpg/ })).toBeTruthy()
    expect(mock).toHaveBeenCalledTimes(2)
  })
})

describe('DrivePicker sin tope de fotografías', () => {
  it('deja seleccionar todas y cuenta sin máximo', async () => {
    // El backend deja de enviar `max_photos` cuando no hay tope: una OT
    // documenta lo que hizo falta, y la galería ya agrupa por día.
    const { max_photos: _sinTope, ...sinLimite } = photoListing
    stubDrive(sinLimite)
    const actor = userEvent.setup()
    renderPicker()

    await screen.findByRole('button', { name: /izaje\.jpg/ })
    await actor.click(screen.getByRole('button', { name: /izaje\.jpg/ }))
    await actor.click(screen.getByRole('button', { name: /sin-fecha\.jpg/ }))
    await actor.click(screen.getByRole('button', { name: /armado\.jpg/ }))

    // Las tres entran: con el tope de 2 la tercera se quedaba fuera.
    expect(screen.getByText('3 seleccionadas')).toBeTruthy()
    expect(screen.queryByText(/Máximo alcanzado/)).toBeNull()
    expect(screen.queryByText(/\/ \d+ seleccionadas/)).toBeNull()
  })

  it('sigue respetando el tope cuando el backend lo impone', async () => {
    stubDrive(photoListing)
    const actor = userEvent.setup()
    renderPicker()

    await screen.findByRole('button', { name: /izaje\.jpg/ })
    await actor.click(screen.getByRole('button', { name: /izaje\.jpg/ }))
    await actor.click(screen.getByRole('button', { name: /sin-fecha\.jpg/ }))
    await actor.click(screen.getByRole('button', { name: /armado\.jpg/ }))

    expect(screen.getByText('Máximo alcanzado: 2 / 2')).toBeTruthy()
  })
})

describe('DrivePicker photo gallery', () => {
  it('replaces a thumbnail Drive cannot serve without losing the photograph', async () => {
    stubDrive(photoListing)
    const actor = userEvent.setup()
    renderPicker()
    const card = await screen.findByRole('button', { name: /izaje\.jpg/ })
    const image = card.querySelector('img')
    expect(image).toBeTruthy()

    fireEvent.error(image as HTMLImageElement)

    await waitFor(() => expect(card.querySelector('img')).toBeNull())
    expect(screen.getByTestId('drive-thumb-placeholder-photo-a')).toBeTruthy()
    // The file is still a real Drive file: name and selection survive.
    expect(within(card).getByText('izaje.jpg')).toBeTruthy()
    await actor.click(card)
    expect(card.getAttribute('aria-pressed')).toBe('true')
  })

  it('shows a neutral placeholder for a photograph Drive gave no thumbnail for', async () => {
    stubDrive(photoListing)
    renderPicker()
    await screen.findByRole('button', { name: /izaje\.jpg/ })

    expect(screen.getByTestId('drive-thumb-placeholder-photo-c')).toBeTruthy()
    expect(screen.getAllByText('Vista previa no disponible').length).toBeGreaterThan(0)
  })

  it('marks what is already published and counts the selection up to the limit', async () => {
    stubDrive(photoListing)
    const actor = userEvent.setup()
    renderPicker({ publishedIds: ['photo-b'] })
    const first = await screen.findByRole('button', { name: /izaje\.jpg/ })
    const published = screen.getByRole('button', { name: /armado\.jpg/ })
    const third = screen.getByRole('button', { name: /sin-fecha\.jpg/ })

    expect(within(published).getByText('Publicada')).toBeTruthy()
    expect(published.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('status').textContent).toBe('1 / 2 seleccionadas')

    await actor.click(first)
    expect(first.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('status').textContent).toBe('Máximo alcanzado: 2 / 2')
    // At the cap the remaining cards can no longer be chosen, but what is
    // already selected stays deselectable.
    expect(third.hasAttribute('disabled')).toBe(true)
    expect(published.hasAttribute('disabled')).toBe(false)

    await actor.click(published)
    expect(screen.getByRole('status').textContent).toBe('1 / 2 seleccionadas')
    expect(screen.getByRole('button', { name: 'Publicar 1 fotografía' })).toBeTruthy()
  })

  it('heads each capture day with its date and count, newest first', async () => {
    stubDrive(photoListing)
    renderPicker()
    await screen.findByRole('button', { name: /izaje\.jpg/ })

    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getAllByRole('heading', { level: 3 }).map((node) => node.textContent))
      .toEqual(['08/09/2026', '07/09/2026', 'Sin fecha registrada'])
    const undated = screen.getByText('Sin fecha registrada').closest('header')
    expect(undated?.className).toContain('is-undated')
  })
})

describe('DrivePicker document list', () => {
  it('selects and deselects different plans independently while disabling an existing link', async () => {
    stubDrive(documentListing)
    const actor = userEvent.setup()
    renderPicker({ mode: 'drawings' })
    const plan = await screen.findByRole('button', { name: /plano-montaje\.pdf/ })
    const drawing = screen.getByRole('button', { name: /estructura\.dwg/ })
    const revision = screen.getByRole('button', { name: /revision-02\.pdf/ })

    expect(within(plan).getByText('PDF')).toBeTruthy()
    expect(within(drawing).getByText('DWG')).toBeTruthy()
    expect(within(plan).getByText(/118 KB/)).toBeTruthy()
    expect(within(drawing).getByText('Publicado')).toBeTruthy()
    expect(drawing.hasAttribute('disabled')).toBe(true)
    // A document list is never chronological.
    expect(within(screen.getByRole('dialog')).queryAllByRole('heading', { level: 3 })).toHaveLength(0)
    // The known folder adds nothing when every file comes from it.
    expect(screen.queryAllByText('PLANOS')).toHaveLength(0)

    expect(plan.getAttribute('aria-pressed')).toBe('false')
    await actor.click(plan)
    expect(plan.getAttribute('aria-pressed')).toBe('true')
    // V2 document selection is additive and can be confirmed as one batch.
    await actor.click(revision)
    expect(plan.getAttribute('aria-pressed')).toBe('true')
    expect(revision.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Publicar 2 planos' })).toBeTruthy()

    await actor.click(plan)
    expect(plan.getAttribute('aria-pressed')).toBe('false')
    expect(revision.getAttribute('aria-pressed')).toBe('true')
  })

  it('selects two generic documents and publishes both IDs in one confirmation', async () => {
    stubDrive({
      ...documentListing,
      category: 'otros',
      files: documentListing.files.map((file) => ({ ...file, published: false })),
    })
    const actor = userEvent.setup()
    const onConfirm = vi.fn()
    renderPicker({ mode: 'documents', onConfirm })
    const first = await screen.findByRole('button', { name: /plano-montaje\.pdf/ })
    const second = screen.getByRole('button', { name: /estructura\.dwg/ })

    await actor.click(first)
    await actor.click(second)
    expect(first.getAttribute('aria-pressed')).toBe('true')
    expect(second.getAttribute('aria-pressed')).toBe('true')
    await actor.click(screen.getByRole('button', { name: 'Publicar 2 documentos' }))

    expect(onConfirm).toHaveBeenCalledWith(['plan-a', 'plan-b'])
  })

  it('keeps the intentional single-selection behavior before revision 0030', async () => {
    stubDrive(documentListing)
    const actor = userEvent.setup()
    renderPicker({ mode: 'drawings', documentsV2: false })
    const first = await screen.findByRole('button', { name: /plano-montaje\.pdf/ })
    const second = screen.getByRole('button', { name: /revision-02\.pdf/ })

    await actor.click(first)
    await actor.click(second)
    expect(first.getAttribute('aria-pressed')).toBe('false')
    expect(second.getAttribute('aria-pressed')).toBe('true')
  })

  it('names the source folder only when it is not the expected one', async () => {
    stubDrive({
      ...documentListing,
      category_folder_found: false,
      source_folders: [{ id: 'ot-folder', name: 'OT_2026-0042', location_label: 'Carpeta principal de la OT (estructura anterior)' }],
      files: [{ ...documentListing.files[0], location_label: 'Carpeta principal de la OT (estructura anterior)' }],
    })
    renderPicker({ mode: 'drawings' })
    await screen.findByRole('button', { name: /plano-montaje\.pdf/ })

    expect(screen.getAllByText(/estructura anterior/).length).toBeGreaterThan(0)
  })
})

describe('DrivePicker helpers', () => {
  it('labels a file by its extension, its Google kind, or honestly not at all', () => {
    expect(fileTypeLabel({ name: 'plano.pdf', mime_type: 'application/pdf' })).toBe('PDF')
    expect(fileTypeLabel({ name: 'metrados.xlsx', mime_type: 'application/octet-stream' })).toBe('XLSX')
    expect(fileTypeLabel({ name: 'Memoria', mime_type: 'application/vnd.google-apps.document' })).toBe('DOC')
    expect(fileTypeLabel({ name: 'sin-extension', mime_type: 'application/octet-stream' })).toBe('ARCHIVO')
  })

  it('keeps undated items in their own last group', () => {
    const groups = groupByDay(
      [{ at: null }, { at: '2026-09-07T09:00:00' }, { at: '2026-09-08T10:00:00' }],
      (item) => item.at,
    )
    expect(groups.map((group) => group.label)).toEqual(['08/09/2026', '07/09/2026', 'Sin fecha registrada'])
    expect(groups.map((group) => group.dated)).toEqual([true, true, false])
  })
})

describe('cascade loader', () => {
  it('staggers three dots and holds them still under reduced motion', () => {
    // La primitiva vive con los estados de página: el splash "Validando
    // sesión" la usa antes de que exista el chunk autenticado.
    const css = readFileSync('src/styles/workspace.css', 'utf8')

    // A dot must travel far enough, and late enough after the one before it,
    // to read as a wave. The earlier 5px rise with a .12s stagger looked static
    // in the real browser even though the animation was running.
    expect(css).toContain('@keyframes tsm-cascade')
    // Ciclo completo y continuo: `alternate` frenaba cada punto al invertir.
    expect(css).toContain('animation: tsm-cascade 1.4s cubic-bezier(.42, 0, .32, 1) infinite both')
    expect(css).not.toContain('infinite alternate')
    // Desfase de un sexto de ciclo: es lo que dibuja la ola.
    expect(css).toContain('.cascade-loader > i:nth-child(2) { animation-delay: .23s; }')
    expect(css).toContain('.cascade-loader > i:nth-child(3) { animation-delay: .46s; }')
    expect(css).toContain('--cascade-rise: -8px')
    expect(css).toContain('translateY(var(--cascade-rise))')
    // The bar the operator asked us to drop is gone from the stylesheet.
    expect(css).not.toContain('.media-wave')
    expect(css).not.toContain('.drive-picker-skeleton')

    // Reduced motion keeps a cascade. The dots stop travelling, but they still
    // fade and swell one after another, because `animation: none` left the user
    // staring at three dead dots and reading the application as frozen.
    const reducedMotion = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reducedMotion).toContain('.cascade-loader > i { animation-name: tsm-cascade-quiet; }')
    expect(reducedMotion).not.toContain('.cascade-loader > i { animation: none')

    const quiet = css.slice(css.indexOf('@keyframes tsm-cascade-quiet'))
    const quietBody = quiet.slice(0, quiet.indexOf('@media'))
    expect(quietBody).toContain('opacity: .3')
    expect(quietBody).toContain('opacity: 1')
    expect(quietBody).toContain('scale(.82)')
    // No meaningful travel: that is the whole point of honouring the preference.
    expect(quietBody).not.toContain('translateY')
    // The duration, the stagger and the loop are inherited from the base rule,
    // so both motion levels tell the same 1-2-3 story.
    expect(reducedMotion).not.toContain('animation-delay')
    expect(reducedMotion).not.toContain('animation-duration')

    // A stray closing brace once ended the stylesheet early, which silently
    // dropped the reduced-motion block the browser never got to apply.
    let depth = 0
    let unbalanced = 0
    for (const character of css) {
      if (character === '{') depth += 1
      else if (character === '}') { depth -= 1; if (depth < 0) { unbalanced += 1; depth = 0 } }
    }
    expect({ unbalanced, depth }).toEqual({ unbalanced: 0, depth: 0 })
  })
})
