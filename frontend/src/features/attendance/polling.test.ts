// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pollWhileVisible } from './polling'

/**
 * Lo que se protege aquí es el gasto: una pantalla olvidada en segundo plano
 * no debe seguir pidiendo la jornada, y al volver a ella el dato tiene que
 * estar al día sin esperar al siguiente turno del reloj.
 */

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true, get: () => state,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => { vi.useFakeTimers(); setVisibility('visible') })
afterEach(() => { vi.useRealTimers() })

describe('pollWhileVisible', () => {
  it('sondea mientras la pestaña está a la vista', () => {
    const run = vi.fn()
    const stop = pollWhileVisible(run, 1000)
    vi.advanceTimersByTime(3000)
    expect(run).toHaveBeenCalledTimes(3)
    stop()
  })

  it('deja de sondear cuando la pestaña pasa a segundo plano', () => {
    const run = vi.fn()
    const stop = pollWhileVisible(run, 1000)
    vi.advanceTimersByTime(1000)
    expect(run).toHaveBeenCalledTimes(1)

    setVisibility('hidden')
    vi.advanceTimersByTime(60_000)
    expect(run).toHaveBeenCalledTimes(1)
    stop()
  })

  it('al volver a la pestaña pide de inmediato, sin esperar al reloj', () => {
    const run = vi.fn()
    const stop = pollWhileVisible(run, 30_000)
    setVisibility('hidden')
    vi.advanceTimersByTime(120_000)
    expect(run).not.toHaveBeenCalled()

    setVisibility('visible')
    expect(run).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(30_000)
    expect(run).toHaveBeenCalledTimes(2)
    stop()
  })

  it('no deja temporizadores ni escuchas detrás', () => {
    const run = vi.fn()
    const stop = pollWhileVisible(run, 1000)
    stop()
    vi.advanceTimersByTime(10_000)
    setVisibility('hidden')
    setVisibility('visible')
    expect(run).not.toHaveBeenCalled()
  })
})
