// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { PhotoEditor } from './PhotoEditor'
import { NO_EDIT } from '../photoEditing'

const photo = { id: 'drive-a', name: 'Fabricación.jpg', source: '/foto-completa.jpg', remote: true }

function imagePipeline() {
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null
    naturalWidth = 1600; naturalHeight = 900; width = 1600; height = 900
    set src(_value: string) { queueMicrotask(() => this.onload?.()) }
  })
  vi.stubGlobal('PointerEvent', MouseEvent)
  vi.stubGlobal('ResizeObserver', undefined)
  const draw = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    save: vi.fn(), restore: vi.fn(), scale: vi.fn(), translate: vi.fn(), rotate: vi.fn(), drawImage: draw,
  } as unknown as CanvasRenderingContext2D))
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,ZWRpdGFkYQ==')
  return draw
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('ajusta la imagen al área disponible, recalcula al girar y redimensionar, y aplica el recorte sobre el original', async () => {
  const draw = imagePipeline()
  const actor = userEvent.setup()
  const apply = vi.fn()
  let area = { width: 1000, height: 620 }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('photo-editor__viewport')) return new DOMRect(0, 0, area.width, area.height)
    return new DOMRect(0, 0, Number.parseFloat(this.style.width) || 0, Number.parseFloat(this.style.height) || 0)
  })
  render(<PhotoEditor photo={photo} edit={NO_EDIT} onApply={apply} onCancel={vi.fn()} />)
  const frame = await screen.findByTestId('photo-editor-frame')
  expect(Number.parseFloat(frame.style.width)).toBeGreaterThan(900)
  expect(Number.parseFloat(frame.style.width)).toBeLessThanOrEqual(area.width)
  expect(Number.parseFloat(frame.style.height) / Number.parseFloat(frame.style.width)).toBeCloseTo(9 / 16, 2)
  expect(frame.querySelector('img')?.getAttribute('src')).toBe(photo.source)
  await actor.click(screen.getByRole('button', { name: 'Girar derecha' }))
  expect(Number.parseFloat(frame.style.height)).toBeGreaterThan(550)
  expect(Number.parseFloat(frame.style.width) / Number.parseFloat(frame.style.height)).toBeCloseTo(9 / 16, 2)
  area = { width: 640, height: 420 }
  act(() => window.dispatchEvent(new Event('resize')))
  expect(Number.parseFloat(frame.style.height)).toBeGreaterThan(350)
  expect(Number.parseFloat(frame.style.height)).toBeLessThanOrEqual(area.height)
  await actor.click(screen.getByRole('button', { name: 'Restaurar original' }))
  const width = Number.parseFloat(frame.style.width)
  const height = Number.parseFloat(frame.style.height)
  expect(width).toBeGreaterThan(550)
  expect(width).toBeLessThanOrEqual(area.width)
  fireEvent.pointerDown(frame, { clientX: width * 0.1, clientY: height * 0.1, pointerId: 1 })
  fireEvent.pointerMove(frame, { clientX: width * 0.9, clientY: height * 0.8, pointerId: 1 })
  fireEvent.pointerUp(frame, { clientX: width * 0.9, clientY: height * 0.8, pointerId: 1 })
  expect(screen.getByRole('group', { name: /Recorte de 1280 por 630 píxeles/ })).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Aplicar' }))
  const [applied, encoded] = apply.mock.calls[0]
  expect(applied.rotation).toBe(0)
  for (const [key, expected] of Object.entries({ x: 0.1, y: 0.1, width: 0.8, height: 0.7 })) expect(applied.crop[key]).toBeCloseTo(expected)
  expect(encoded).toBe('data:image/jpeg;base64,ZWRpdGFkYQ==')
  expect(draw).toHaveBeenCalled()
  expect(NO_EDIT).toEqual({ rotation: 0, crop: null })
})

it('mantiene el teclado en el editor y Escape cancela sin aplicar los cambios', async () => {
  imagePipeline()
  const actor = userEvent.setup()
  const cancel = vi.fn()
  const apply = vi.fn()
  const view = render(<PhotoEditor photo={photo} edit={NO_EDIT} onApply={apply} onCancel={cancel} />)
  await waitFor(() => expect((screen.getByRole('button', { name: 'Girar derecha' }) as HTMLButtonElement).disabled).toBe(false))
  await actor.click(screen.getByRole('button', { name: 'Encuadre centrado' }))
  screen.getByRole('button', { name: 'Aplicar' }).focus()
  await actor.tab()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cerrar editor' }))
  await actor.keyboard('{Escape}')
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(apply).not.toHaveBeenCalled()
  view.unmount()
  expect(document.body.style.overflow).toBe('')
})
