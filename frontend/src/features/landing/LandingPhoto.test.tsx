// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LandingPhoto } from './LandingPhoto'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('fotografías de la landing', () => {
  it('espera la decodificación aunque la descarga ya haya terminado', async () => {
    let finishDecode!: () => void
    const decoded = new Promise<void>((resolve) => { finishDecode = resolve })
    const { getByAltText } = render(<LandingPhoto src="/torre.webp" alt="Torre" />)
    const image = getByAltText('Torre') as HTMLImageElement
    Object.defineProperty(image, 'naturalWidth', { value: 1024 })
    image.decode = vi.fn(() => decoded)
    fireEvent.load(image)
    expect(image.getAttribute('data-ready')).toBe('false')
    await act(async () => { finishDecode(); await decoded })
    expect(image.getAttribute('data-ready')).toBe('true')
  })

  it('muestra también una foto que ya estaba en caché antes de montarse', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(768)
    const { getByAltText } = render(<LandingPhoto src="/torre.webp" alt="Torre" />)
    await act(async () => {})
    expect(getByAltText('Torre').getAttribute('data-ready')).toBe('true')
  })

  it('no revela una imagen que el navegador no pudo decodificar', async () => {
    const { getByAltText } = render(<LandingPhoto src="/torre.webp" alt="Torre" />)
    const image = getByAltText('Torre') as HTMLImageElement
    Object.defineProperty(image, 'naturalWidth', { value: 1024 })
    image.decode = vi.fn().mockRejectedValue(new Error('Imagen incompleta'))
    await act(async () => { fireEvent.load(image) })
    expect(image.getAttribute('data-ready')).toBe('false')
  })
})
