// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhotoLightbox } from './components/PhotoLightbox'
import type { WorkspacePhoto } from './types'
import { ICON_PATHS } from '../../shared/ui/icon-paths'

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
  vi.unstubAllGlobals()
})

describe('inline photo viewer', () => {
  it('shows the loading cascade, not a small preview, until the large photo is ready', () => {
    const requested: string[] = []
    class MockImage {
      decoding = ''
      set src(value: string) { requested.push(value) }
    }
    vi.stubGlobal('Image', MockImage)
    renderLightbox()

    const dialog = screen.getByRole('dialog', { name: 'izaje.jpg' })
    const full = dialog.querySelector<HTMLImageElement>('.photo-lightbox__full')
    expect(dialog.querySelector('.photo-lightbox__preview')).toBeNull()
    expect(dialog.querySelectorAll('img')).toHaveLength(1)
    expect(full?.getAttribute('src')).toBe('/seguimiento/fotos/91/imagen')
    expect(full?.className).not.toContain('is-ready')
    const waiting = screen.getByRole('status', { name: 'Preparando fotografía' })
    expect(waiting.className).toContain('cascade-loader')
    expect(waiting.querySelectorAll('i')).toHaveLength(3)
    expect(waiting.closest('.photo-lightbox__loading')?.textContent).toContain('Cargando fotografía')
    // Ni miniaturas ni originales de las fotos vecinas se piden por adelantado.
    expect(requested).toEqual([])

    fireEvent.load(full as HTMLImageElement)
    expect(dialog.querySelector('.photo-lightbox__full')?.className).toContain('is-ready')
    expect(screen.queryByRole('status', { name: 'Preparando fotografía' })).toBeNull()
    expect(document.querySelectorAll('.cascade-loader')).toHaveLength(0)
  })

  it('goes back to the loading cascade when moving to another photo', async () => {
    const actor = userEvent.setup()
    renderLightbox()
    fireEvent.load(screen.getByAltText('izaje.jpg'))
    expect(screen.queryByRole('status', { name: 'Preparando fotografía' })).toBeNull()

    await actor.click(screen.getByRole('button', { name: 'Fotografía siguiente' }))
    expect(screen.getByRole('status', { name: 'Preparando fotografía' })).toBeTruthy()
    fireEvent.load(screen.getByAltText('armado.jpg'))
    expect(screen.queryByRole('status', { name: 'Preparando fotografía' })).toBeNull()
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

  it('closes on a click outside the photograph, like Google Drive, but not on the photo itself', () => {
    const { onClose, container } = renderLightbox()
    fireEvent.mouseDown(container.ownerDocument.querySelector('.photo-lightbox__full')!)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(container.ownerDocument.querySelector('.photo-lightbox__stage')!)
    expect(onClose).toHaveBeenCalledTimes(1)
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
    expect(prev.className.replace('--prev', '')).toBe(next.className.replace('--next', ''))
    expect(prev.className).toContain('photo-lightbox__step')

    const paths = [prev, next].map((button) => button.querySelector('path')?.getAttribute('d'))
    expect(paths).toEqual([firstPathD(ICON_PATHS.chevronLeft), firstPathD(ICON_PATHS.chevron)])
    const [prevSvg, nextSvg] = [prev, next].map((button) => button.querySelector('svg'))
    expect(prevSvg?.getAttribute('stroke-width')).toBe(nextSvg?.getAttribute('stroke-width'))
    expect(dialog.querySelectorAll('.photo-lightbox__step')).toHaveLength(2)
  })

  it('anchors the arrows to the media rather than the viewport edge', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')

    expect(css).toContain('.photo-lightbox__stage { position: relative; display: flex;')
    expect(css).toContain('justify-content: center; gap: 10px;')
    expect(css).not.toContain('flex: 0 1 min(78%, 1120px)')
    expect(css).toContain('.photo-lightbox__frame { position: relative; display: grid; min-width: 240px;')
  })

  it('bounds the viewer panel instead of filling the screen', () => {
    const css = readFileSync('src/features/orders/orders.css', 'utf8')
    const dialog = css.slice(css.indexOf('.photo-lightbox__dialog {'))
    const rule = dialog.slice(0, dialog.indexOf('}') + 1)

    expect(rule).toContain('width: fit-content')
    expect(rule).toContain('max-width: min(1180px, calc(100vw - 32px))')
    expect(rule).toContain('max-height: min(880px, calc(100dvh - 32px))')
    expect(rule).not.toContain('height: min(920px')
    expect(rule).not.toContain('width: min(1360px')

    expect(css).toContain('max-height: min(72vh, 700px)')
    expect(css).not.toContain('max-height: calc(100dvh - 98px)')
  })
})
