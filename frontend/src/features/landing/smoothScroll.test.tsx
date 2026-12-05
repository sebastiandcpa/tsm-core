// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { easeInOutCubic, frameSection, scrollDuration, useInPageLinks } from './smoothScroll'

function Page() {
  const ref = useRef<HTMLDivElement>(null)
  useInPageLinks(ref)
  return <div ref={ref}>
    <a href="#soluciones">Módulos</a>
    <a href="https://mes.tsmcore.com/login">Ingresar</a>
    <section id="soluciones">Módulos</section>
  </div>
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('enlaces internos de la landing', () => {
  it('bajan sin dejar el #sección en la dirección', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    history.replaceState(null, '', '/')
    render(<Page />)
    await userEvent.click(screen.getByRole('link', { name: 'Módulos' }))

    expect(window.location.hash).toBe('')
    expect(window.location.href.endsWith('/')).toBe(true)
    await vi.waitFor(() => expect(scrollTo).toHaveBeenCalled())
    expect(document.activeElement?.id).toBe('soluciones')
  })

  it('no se mete con enlaces a otras páginas', async () => {
    render(<Page />)
    const link = screen.getByRole('link', { name: 'Ingresar' })
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    link.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('tarda más cuanto más lejos, sin pasar de 1,6 s ni bajar de 0,7 s', () => {
    expect(scrollDuration(50)).toBe(700)
    expect(scrollDuration(1200)).toBe(970)
    expect(scrollDuration(-1200)).toBe(970)
    expect(scrollDuration(9000)).toBe(1600)
  })

  // Pantalla de 850 con encabezado de 81: quedan 769 libres.
  it('deja el título a 40 px del encabezado si la sección es más alta que la pantalla', () => {
    expect(frameSection({ top: 3912, bottom: 5000, contentTop: 4000 }, 850, 81)).toBe(4000 - 81 - 40)
  })

  it('no sube tanto que asome la sección siguiente', () => {
    // Desde 3879 la pantalla llega hasta 4729, justo el final de la sección.
    expect(frameSection({ top: 3912, bottom: 4729, contentTop: 4000 }, 850, 81)).toBe(4729 - 850)
  })

  it('una sección que justo llena la pantalla queda pegada al encabezado', () => {
    expect(frameSection({ top: 3912, bottom: 3912 + 769, contentTop: 4000 }, 850, 81)).toBe(3912 - 81)
  })

  it('no baja tanto que asome la sección anterior', () => {
    expect(frameSection({ top: 3990, bottom: 5000, contentTop: 4000 }, 850, 81)).toBe(3990 - 81)
  })

  it('arranca y frena suave', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.5)).toBe(0.5)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1)
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9)
  })
})
