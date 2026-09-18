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

describe('pulso de presencia', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    cleanup()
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
    window.dispatchEvent(new Event('keydown'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(bodies(fetchMock)[2].idle_seconds).toBe(10)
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
