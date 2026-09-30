// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhotoLightbox, resetPhotoPreviewCacheForTests } from './components/PhotoLightbox'
import type { WorkspacePhoto } from './types'
import { ICON_PATHS } from '../../shared/ui/icon-paths'

/** El `d` del primer trazo de un ícono del catálogo: independiente del juego de íconos. */
const firstPathD = (markup: string) => markup.match(/<path d="([^"]+)"/)?.[1]

const FOCUSABLE = ['button:not([disabled])', 'a[href]', '[tabindex]:not([tabindex="-1"])'].join(',')

const photos: WorkspacePhoto[] = [
  {
    id: 91, drive_file_id: 'drive-91', name: 'izaje.jpg',
    image_url: '/seguimiento/fotos/91/imagen',
    thumbnail_url: '/seguimiento/fotos/91/miniatura',
    capture_date: '2026-09-08T10:15:00',
  },
  {
    id: 92, drive_file_id: 'drive-92', name: 'armado.jpg',
    image_url: '/seguimiento/fotos/92/imagen',
    thumbnail_url: '/seguimiento/fotos/92/miniatura',
    capture_date: '2026-09-07T09:00:00',
  },
]

function renderLightbox(overrides: Partial<Parameters<typeof PhotoLightbox>[0]> = {}) {
  const onClose = overrides.onClose || vi.fn()
  const result = render(<PhotoLightbox
    photos={photos}
    startId={91}
    {...overrides}
    onClose={onClose}
  />)
  return { ...result, onClose }
}

afterEach(() => {
  cleanup()
  resetPhotoPreviewCacheForTests()
  vi.unstubAllGlobals()
})

describe('inline photo viewer', () => {
  it('removes media transitions when the user prefers reduced motion', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')
    const reducedMotion = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reducedMotion).toContain('.photo-lightbox__full')
    expect(reducedMotion).toContain('.document-preview__stage iframe')
    expect(reducedMotion).toContain('transition: none')
  })

  it('loads a 1024 preview before revealing the original', () => {
    renderLightbox()

    const dialog = screen.getByRole('dialog', { name: 'izaje.jpg' })
    const preview = dialog.querySelector<HTMLImageElement>('.photo-lightbox__preview')
    const full = dialog.querySelector<HTMLImageElement>('.photo-lightbox__full')

    expect(preview?.getAttribute('src')).toBe('/seguimiento/fotos/91/miniatura?s=1024')
    expect(full?.getAttribute('src')).toBe('/seguimiento/fotos/91/imagen')
    expect(full?.className).not.toContain('is-ready')
    const waiting = screen.getByRole('status', { name: 'Preparando fotografía' })
    // A caption over an animated cascade, sitting on the dark stage: no card,
    // no opaque overlay.
    expect(waiting.className).toContain('cascade-loader')
    expect(waiting.querySelectorAll('i')).toHaveLength(3)
    expect(waiting.closest('.photo-lightbox__loading')?.textContent).toContain('Cargando fotografía')

    fireEvent.load(preview as HTMLImageElement)
    expect(preview?.className).toContain('is-ready')
    expect(screen.queryByRole('status', { name: 'Preparando fotografía' })).toBeNull()

    fireEvent.load(full as HTMLImageElement)
    expect(dialog.querySelector('.photo-lightbox__full')?.className).toContain('is-ready')
  })

  it('preloads only bounded neighbor previews and never neighbor originals', () => {
    const preloaded: string[] = []
    class MockImage {
      decoding = ''
      set src(value: string) { preloaded.push(value) }
    }
    vi.stubGlobal('Image', MockImage)
    const extended = [
      ...photos,
      { ...photos[0], id: 93, name: 'soldadura.jpg', image_url: '/seguimiento/fotos/93/imagen', thumbnail_url: '/seguimiento/fotos/93/miniatura' },
      { ...photos[0], id: 94, name: 'acabado.jpg', image_url: '/seguimiento/fotos/94/imagen', thumbnail_url: '/seguimiento/fotos/94/miniatura' },
    ]

    renderLightbox({ photos: extended })

    expect(preloaded).toEqual([
      '/seguimiento/fotos/94/miniatura?s=1024',
      '/seguimiento/fotos/92/miniatura?s=1024',
    ])
    expect(preloaded.some((url) => url.endsWith('/imagen'))).toBe(false)
  })

  it('stays inside the application and offers the original for download', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    renderLightbox()

    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelectorAll('a[target="_blank"]')).toHaveLength(0)
    expect(screen.getByRole('link', { name: 'Descargar' }).getAttribute('href')).toBe('/seguimiento/fotos/91/imagen')
    expect(open).not.toHaveBeenCalled()
    open.mockRestore()
  })

  it('shows the filename, the capture moment and the position in the set', () => {
    renderLightbox()

    expect(screen.getByRole('dialog', { name: 'izaje.jpg' })).toBeTruthy()
    expect(screen.getByText(/Capturada/)).toBeTruthy()
    expect(screen.getByText(/1 de 2/)).toBeTruthy()
  })

  it('walks the set with the buttons and with the arrow keys', async () => {
    const actor = userEvent.setup()
    renderLightbox()

    await actor.click(screen.getByRole('button', { name: 'Fotografía siguiente' }))
    expect(screen.getByRole('dialog', { name: 'armado.jpg' })).toBeTruthy()
    expect(screen.getByText(/2 de 2/)).toBeTruthy()

    await actor.keyboard('{ArrowRight}')
    // The set wraps rather than dead-ending.
    expect(screen.getByRole('dialog', { name: 'izaje.jpg' })).toBeTruthy()

    await actor.keyboard('{ArrowLeft}')
    expect(screen.getByRole('dialog', { name: 'armado.jpg' })).toBeTruthy()

    await actor.click(screen.getByRole('button', { name: 'Fotografía anterior' }))
    expect(screen.getByRole('dialog', { name: 'izaje.jpg' })).toBeTruthy()
  })

  it('uses one chevron system for both lateral controls', () => {
    renderLightbox()

    const previous = screen.getByRole('button', { name: 'Fotografía anterior' }).querySelector('svg')
    const next = screen.getByRole('button', { name: 'Fotografía siguiente' }).querySelector('svg')
    expect(previous?.querySelectorAll('path')).toHaveLength(1)
    expect(next?.querySelectorAll('path')).toHaveLength(1)
    expect(previous?.querySelectorAll('line')).toHaveLength(0)
    expect(next?.querySelectorAll('line')).toHaveLength(0)
  })

  it('takes focus, keeps it, and closes on Escape', async () => {
    const actor = userEvent.setup()
    const { onClose } = renderLightbox()

    const dialog = screen.getByRole('dialog')
    expect(document.activeElement).toBe(dialog)

    const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
    expect(items.length).toBeGreaterThan(1)
    items[items.length - 1].focus()
    await actor.tab()
    expect(document.activeElement).toBe(items[0])
    await actor.tab({ shift: true })
    expect(document.activeElement).toBe(items[items.length - 1])

    await actor.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('gives focus back to the card that opened it', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    const { unmount } = renderLightbox({ returnFocus: trigger })
    expect(document.activeElement).not.toBe(trigger)

    unmount()

    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it('offers a retry when the original cannot be loaded', async () => {
    const actor = userEvent.setup()
    renderLightbox()
    const dialog = screen.getByRole('dialog')

    fireEvent.error(dialog.querySelector('.photo-lightbox__full') as HTMLImageElement)

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText(/No fue posible cargar la fotografía completa/)).toBeTruthy()

    await actor.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(dialog.querySelector('.photo-lightbox__full')).toBeTruthy())
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('lightbox media stage', () => {
  it('uses the same chevron on both sides, at the same size', () => {
    renderLightbox()
    const dialog = screen.getByRole('dialog')

    const prev = screen.getByRole('button', { name: 'Fotografía anterior' })
    const next = screen.getByRole('button', { name: 'Fotografía siguiente' })
    // Same button class, so identical box, border, background, hover and focus.
    expect(prev.className.replace('--prev', '')).toBe(next.className.replace('--next', ''))
    expect(prev.className).toContain('photo-lightbox__step')

    const paths = [prev, next].map((button) => button.querySelector('path')?.getAttribute('d'))
    // chevronLeft and chevron (right) from the catalog: the same glyph, mirrored.
    expect(paths).toEqual([firstPathD(ICON_PATHS.chevronLeft), firstPathD(ICON_PATHS.chevron)])
    const [prevSvg, nextSvg] = [prev, next].map((button) => button.querySelector('svg'))
    expect(prevSvg?.getAttribute('stroke-width')).toBe(nextSvg?.getAttribute('stroke-width'))
    expect(dialog.querySelectorAll('.photo-lightbox__step')).toHaveLength(2)
  })

  it('anchors the arrows to the media rather than the viewport edge', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')

    // One centred row whose middle item is the photograph itself, so the arrows
    // sit one compact gap from the image on both sides. With the old fixed frame a
    // portrait shot pushed them 235px away and the navigation read as detached.
    expect(css).toContain('.photo-lightbox__stage { position: relative; display: flex;')
    expect(css).toContain('justify-content: center; gap: 10px;')
    expect(css).not.toContain('flex: 0 1 min(78%, 1120px)')
    expect(css).toContain('.photo-lightbox__frame { position: relative; display: grid; min-width: 240px;')
  })

  it('bounds the viewer panel instead of filling the screen', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')
    const dialog = css.slice(css.indexOf('.photo-lightbox__dialog {'))
    const rule = dialog.slice(0, dialog.indexOf('}') + 1)

    // The panel is sized by the photograph it holds, between a floor and a
    // ceiling, so a portrait photo no longer gets a 1360px black canvas.
    expect(rule).toContain('width: fit-content')
    expect(rule).toContain('max-width: min(1180px, calc(100vw - 32px))')
    expect(rule).toContain('max-height: min(880px, calc(100dvh - 32px))')
    expect(rule).not.toContain('height: min(920px')
    expect(rule).not.toContain('width: min(1360px')

    // The media stage grows with the image rather than the image floating in a
    // fixed dark field, and the image itself stays inside 72vh.
    expect(css).toContain('max-height: min(72vh, 700px)')
    expect(css).not.toContain('max-height: calc(100dvh - 98px)')
  })

  it('removes every loading cue as soon as a readable preview is visible', () => {
    renderLightbox()
    const dialog = screen.getByRole('dialog', { name: 'izaje.jpg' })
    const preview = dialog.querySelector<HTMLImageElement>('.photo-lightbox__preview')

    fireEvent.load(preview as HTMLImageElement)
    // The original can keep loading behind the preview without leaving a
    // residual three-dot control over a photograph that is already readable.
    expect(screen.queryByRole('status', { name: 'Preparando fotografía' })).toBeNull()
    expect(screen.queryByRole('status', { name: 'Cargando la fotografía original' })).toBeNull()
    expect(document.querySelectorAll('.cascade-loader')).toHaveLength(0)
    expect(document.querySelector('.photo-lightbox__refining')).toBeNull()

    fireEvent.load(screen.getByAltText('izaje.jpg'))
    expect(screen.queryByRole('status', { name: 'Cargando la fotografía original' })).toBeNull()
  })
})
