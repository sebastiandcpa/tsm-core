// @vitest-environment jsdom
import { StrictMode, useRef } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLandingMotion } from './useLandingMotion'

function Fixture() {
  const rootRef = useRef<HTMLDivElement>(null)
  useLandingMotion(rootRef)
  return (
    <div className="landing" ref={rootRef} style={{ '--landing-sticky-top': '106px' } as React.CSSProperties}>
      <div className="landing__progress" />
      {[0, 1].map((index) => <nav key={index} data-spy-nav><a href="#flow-test">Cómo funciona</a></nav>)}
      <p data-reveal="up">Contenido público</p>
      <section id="flow-test" data-story data-scrub="pin">
        <div className="landing__story-grid">
          {[0, 1, 2, 3].map((step) => <p data-step key={step}>Paso {step}</p>)}
        </div>
      </section>
    </div>
  )
}

let reduced = false
let gridHeight = 500
let storyTop = 0
let preferenceListeners: Set<() => void>
let frameCallbacks: Map<number, FrameRequestCallback>
let nextFrame = 0
let disconnect: ReturnType<typeof vi.fn>

function flushFrame() {
  act(() => {
    const pending = [...frameCallbacks.values()]
    frameCallbacks.clear()
    pending.forEach((callback) => callback(0))
  })
}

function changePreference(value: boolean) {
  reduced = value
  act(() => preferenceListeners.forEach((callback) => callback()))
  flushFrame()
}

beforeEach(() => {
  reduced = false
  gridHeight = 500
  storyTop = 0
  preferenceListeners = new Set()
  frameCallbacks = new Map()
  nextFrame = 0
  disconnect = vi.fn()
  vi.stubGlobal('innerHeight', 900)
  vi.stubGlobal('innerWidth', 1280)
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return reduced },
    addEventListener: (_: string, callback: () => void) => preferenceListeners.add(callback),
    removeEventListener: (_: string, callback: () => void) => preferenceListeners.delete(callback),
  }))
  vi.stubGlobal('IntersectionObserver', class {
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = disconnect
  })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frameCallbacks.set(++nextFrame, callback)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frameCallbacks.delete(id))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const height = this.classList.contains('landing__story-grid') ? gridHeight : 3600
    const top = this.hasAttribute('data-story') ? storyTop : 0
    return { top, bottom: top + height, height, width: 400, left: 0, right: 400, x: 0, y: top, toJSON: () => ({}) }
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('recorrido público de la OT', () => {
  // Decisión de producto: la landing se anima aunque el sistema pida menos
  // movimiento (ver src/styles/motionPolicy.test.ts).
  it('anima el recorrido aunque el sistema pida reducir el movimiento', () => {
    reduced = true
    const { container } = render(<Fixture />)
    expect(container.querySelector('.landing--story-motion')).toBeTruthy()
    expect(container.querySelector('.landing--motion')).toBeTruthy()
    expect(container.querySelector('[data-step].is-active')?.textContent).toBe('Paso 0')
    expect(preferenceListeners.size).toBe(0)
  })

  it('libera la sección cuando no cabe, y restaura el recorrido al ampliar la pantalla', () => {
    vi.stubGlobal('innerHeight', 600)
    const { container } = render(<Fixture />)
    expect(container.querySelector('.landing--story-motion')).toBeNull()
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(true)
    vi.stubGlobal('innerHeight', 900)
    act(() => window.dispatchEvent(new Event('resize')))
    flushFrame()
    expect(container.querySelector('.landing--story-motion')).toBeTruthy()
    expect(container.querySelector('[data-step].is-active')?.textContent).toBe('Paso 0')
  })

  it('avanza y retrocede por etapas al desplazar la página', () => {
    const { container } = render(<Fixture />)
    storyTop = -2100
    act(() => window.dispatchEvent(new Event('scroll')))
    flushFrame()
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(true)
    storyTop = -800
    act(() => window.dispatchEvent(new Event('scroll')))
    flushFrame()
    expect(container.querySelector('[data-step].is-active')?.textContent).toBe('Paso 1')
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(false)
  })

  it('no se apaga si la preferencia del sistema cambia con la página abierta', () => {
    const { container } = render(<Fixture />)
    expect(container.querySelector('.landing--story-motion')).toBeTruthy()
    changePreference(true)
    expect(container.querySelector('.landing--story-motion')).toBeTruthy()
    expect(container.querySelector('.landing--motion')).toBeTruthy()
  })

  it('identifica la sección actual también en la navegación móvil', () => {
    const { container } = render(<Fixture />)
    const links = container.querySelectorAll('nav a')
    expect([...links].every((link) => link.getAttribute('aria-current') === 'location')).toBe(true)
  })

  it('en celular muestra los cuatro pasos sin retener el scroll, y restaura las etapas en escritorio', () => {
    vi.stubGlobal('innerWidth', 390)
    const { container } = render(<Fixture />)
    const root = container.querySelector('.landing')!
    expect(root.classList.contains('landing--story-motion')).toBe(false)
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(true)
    storyTop = -800
    act(() => window.dispatchEvent(new Event('scroll')))
    flushFrame()
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(true)
    expect(container.querySelector('[data-story]')?.getAttribute('style')).toBeNull()

    vi.stubGlobal('innerWidth', 1280)
    act(() => window.dispatchEvent(new Event('resize')))
    flushFrame()
    expect(root.classList.contains('landing--story-motion')).toBe(true)
    expect(container.querySelector('[data-step].is-active')?.textContent).toBe('Paso 1')
  })

  it('actualiza el progreso sin heredar una variable por toda la landing', () => {
    const { container } = render(<Fixture />)
    expect(container.querySelector('.landing')?.getAttribute('style')).not.toContain('--landing-progress')
    expect(container.querySelector('.landing__progress')?.getAttribute('style')).toContain('--landing-progress')
  })

  it('retira observadores y frames pendientes al desmontarse', () => {
    const { unmount } = render(<StrictMode><Fixture /></StrictMode>)
    act(() => window.dispatchEvent(new Event('scroll')))
    expect(frameCallbacks.size).toBe(1)
    unmount()
    expect(frameCallbacks.size).toBe(0)
    expect(disconnect).toHaveBeenCalled()
  })
})
