// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

it('solo reproduce notas al activar el sonido y distingue ingreso de salida', async () => {
  const frequencies: number[] = []
  let starts = 0
  class FakeAudioContext {
    state = 'running'
    currentTime = 10
    destination = {}
    resume = async () => {}
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime: (value: number) => frequencies.push(value) },
        connect: () => {}, start: () => { starts++ }, stop: () => {},
      }
    }
    createGain() {
      return { gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }, connect: () => {} }
    }
  }
  vi.stubGlobal('AudioContext', FakeAudioContext)
  vi.resetModules()
  const { enableMovementSound, playMovementSound } = await import('./movementSound')

  playMovementSound('IN')
  expect(starts).toBe(0)
  expect(await enableMovementSound()).toBe(true)
  playMovementSound('IN')
  playMovementSound('OUT')
  expect(frequencies).toEqual([660, 880, 520, 392])
  expect(starts).toBe(4)
})
