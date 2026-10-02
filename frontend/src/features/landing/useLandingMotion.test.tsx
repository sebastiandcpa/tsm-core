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
  it('muestra todas las etapas sin fijar la sección con movimiento reducido', () => {
    reduced = true
    const { container } = render(<Fixture />)
    expect(container.querySelector('.landing--story-motion')).toBeNull()
    expect(container.querySelector('.landing--motion')).toBeNull()
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(true)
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

  it('responde a cambios de la preferencia del sistema sin recargar', () => {
    const { container } = render(<Fixture />)
    expect(container.querySelector('.landing--story-motion')).toBeTruthy()
    changePreference(true)
    expect(container.querySelector('.landing--story-motion')).toBeNull()
    expect(container.querySelector('.landing--motion')).toBeNull()
    expect(container.querySelector('[data-story]')?.classList.contains('is-step-3')).toBe(true)
    changePreference(false)
    expect(container.querySelector('.landing--story-motion')).toBeTruthy()
    expect(container.querySelector('[data-step].is-active')?.textContent).toBe('Paso 0')
  })

  it('identifica la sección actual también en la navegación móvil', () => {
    const { container } = render(<Fixture />)
    const links = container.querySelectorAll('nav a')
    expect([...links].every((link) => link.getAttribute('aria-current') === 'location')).toBe(true)
  })

  it('retira observadores, preferencias y frames pendientes al desmontarse', () => {
    const { unmount } = render(<StrictMode><Fixture /></StrictMode>)
    expect(preferenceListeners.size).toBe(1)
    act(() => window.dispatchEvent(new Event('scroll')))
    expect(frameCallbacks.size).toBe(1)
    unmount()
    expect(preferenceListeners.size).toBe(0)
    expect(frameCallbacks.size).toBe(0)
    expect(disconnect).toHaveBeenCalled()
  })
})
