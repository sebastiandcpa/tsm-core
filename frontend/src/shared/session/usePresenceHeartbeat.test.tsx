// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function loadHook() {
  vi.resetModules()
  return (await import('./usePresenceHeartbeat')).usePresenceHeartbeat
}

function bodies(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))
}

function lastIdle(fetchMock: ReturnType<typeof vi.fn>) {
  return bodies(fetchMock).at(-1).idle_seconds
}

/** Monta un elemento en la página y devuelve el que se usará como destino. */
function mount(html: string, selector: string) {
  document.body.innerHTML = html
  return document.body.querySelector(selector) as HTMLElement
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('pulso de presencia', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('avisa al abrir y luego sólo cada 2 minutos', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/auth/presence')

    await vi.advanceTimersByTimeAsync(119_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('informa cuánto hace de la última interacción, medida sin red', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    await vi.advanceTimersByTimeAsync(120_000)
    expect(bodies(fetchMock)[1].idle_seconds).toBe(120)

    await vi.advanceTimersByTimeAsync(110_000)
    mount('<button type="button">Guardar</button>', 'button').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(bodies(fetchMock)[2].idle_seconds).toBe(10)
  })

  it('mover el mouse, desplazar, teclear fuera de un campo o hacer clic en un espacio vacío no es uso', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    const empty = mount('<main><p>Detalle de la OT</p></main>', 'p')
    for (let second = 0; second < 240; second += 10) {
      for (const name of ['pointermove', 'mousemove', 'pointerdown', 'wheel', 'scroll', 'keydown', 'touchstart']) {
        window.dispatchEvent(new Event(name))
      }
      empty.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(10_000)
    }
    expect(lastIdle(fetchMock)).toBe(240)
  })

  it('cambiar de módulo o submódulo cuenta como uso', async () => {
    const usePresenceHeartbeat = await loadHook()
    const hook = renderHook(({ route }) => usePresenceHeartbeat(true, route), { initialProps: { route: '/orders' } })
    await vi.advanceTimersByTimeAsync(110_000)
    hook.rerender({ route: '/production' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(lastIdle(fetchMock)).toBe(10)
  })

  it('usar un filtro o un buscador cuenta como uso', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    await vi.advanceTimersByTimeAsync(110_000)
    mount('<div role="listbox"><button type="button" role="option"><span>Liberadas</span></button></div>', 'span')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(lastIdle(fetchMock)).toBe(10)

    await vi.advanceTimersByTimeAsync(100_000)
    mount('<input type="search" />', 'input').dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(lastIdle(fetchMock)).toBe(20)
  })

  it('volver a la pestaña sin hacer nada no es uso', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    const last = bodies(fetchMock).at(-1)
    expect(last.visible).toBe(true)
    expect(last.idle_seconds).toBeGreaterThanOrEqual(7 * 60)
  })

  it('cambiar de pestaña sin parar no dispara pulsos seguidos', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    for (let index = 0; index < 10; index += 1) {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(1_000)
    }
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('un remontaje no duplica el pulso', async () => {
    const usePresenceHeartbeat = await loadHook()
    const first = renderHook(() => usePresenceHeartbeat())
    first.unmount()
    renderHook(() => usePresenceHeartbeat())
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('deja de insistir cuando la sesión ya no existe', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat())
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('apagado no envía nada', async () => {
    const usePresenceHeartbeat = await loadHook()
    renderHook(() => usePresenceHeartbeat(false))
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
