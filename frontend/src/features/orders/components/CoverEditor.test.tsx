// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CoverEditor, type HeaderCover } from './OrderEditorialHeader'

const photo: HeaderCover = { src: '/referencia.jpg', name: 'Soldadura.jpg', x: 50, y: 50, zoom: 120, illustrative: false, driveFileId: 'ot-photo' }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Encuadre de referencia', () => {
  it('ajusta por teclado, centra y publica únicamente el borrador elegido', async () => {
    const save = vi.fn()
    render(<CoverEditor photo={photo} number="2026-0138" onClose={vi.fn()} onSave={save} />)
    const preview = screen.getByRole('group', { name: 'Encuadre de la foto' })
    await userEvent.click(preview)
    await userEvent.keyboard('{ArrowLeft}{Shift>}{ArrowDown}{/Shift}')
    expect((screen.getByRole('slider', { name: 'Posición horizontal' }) as HTMLInputElement).value).toBe('52')
    expect((screen.getByRole('slider', { name: 'Posición vertical' }) as HTMLInputElement).value).toBe('40')
    expect(save).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Centrar' }))
    expect((screen.getByRole('slider', { name: 'Acercamiento' }) as HTMLInputElement).value).toBe('100')
    await userEvent.click(screen.getByRole('button', { name: 'Publicar referencia' }))
    expect(save).toHaveBeenCalledWith({ ...photo, x: 50, y: 50, zoom: 100 })
  })

  it('limita el arrastre al marco y deja de moverlo al soltar', () => {
    vi.stubGlobal('PointerEvent', MouseEvent)
    render(<CoverEditor photo={photo} number="2026-0138" onClose={vi.fn()} onSave={vi.fn()} />)
    const preview = screen.getByRole('group', { name: 'Encuadre de la foto' })
    const image = preview.querySelector('img')!
    Object.defineProperties(image, { naturalWidth: { value: 1000 }, naturalHeight: { value: 1000 } })
    Object.defineProperty(preview, 'setPointerCapture', { value: vi.fn() })
    vi.spyOn(preview, 'getBoundingClientRect').mockReturnValue({ width: 400, height: 200 } as DOMRect)
    fireEvent.pointerDown(preview, { button: 0, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(preview, { clientX: 2000, clientY: -2000 })
    expect((screen.getByRole('slider', { name: 'Posición horizontal' }) as HTMLInputElement).value).toBe('0')
    expect((screen.getByRole('slider', { name: 'Posición vertical' }) as HTMLInputElement).value).toBe('100')
    fireEvent.pointerUp(preview)
    fireEvent.pointerMove(preview, { clientX: -2000, clientY: 2000 })
    expect((screen.getByRole('slider', { name: 'Posición horizontal' }) as HTMLInputElement).value).toBe('0')
  })
})
