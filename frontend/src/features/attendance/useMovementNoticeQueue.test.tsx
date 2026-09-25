// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useMovementNoticeQueue } from './useMovementNoticeQueue'
import type { AttendanceEvent, AttendancePerson } from './types'

const people = new Map<number, AttendancePerson>([[1, {
  id: 1, hikvisionPersonId: '1001', name: 'Juan Martínez', document: '', group: 'PRODUCTION', active: true,
}]])
const event = (id: string, type: 'IN' | 'OUT', minute: number): AttendanceEvent => ({
  id, personId: 1, deviceId: 1, hikvisionEventId: Number(id),
  occurredAt: `2026-09-23T16:${String(minute).padStart(2, '0')}:00-05:00`,
  eventType: type, receivedAt: `2026-09-23T16:${String(minute).padStart(2, '0')}:01-05:00`,
})

afterEach(() => { cleanup(); vi.useRealTimers() })

it('ignora la carga inicial y muestra las marcaciones nuevas una por vez durante cinco segundos', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-23T16:04:30-05:00'))
  const first = [event('1', 'IN', 0)]
  const { result, rerender } = renderHook(({ events }) => useMovementNoticeQueue('2026-09-23', true, true, events, people), { initialProps: { events: first } })
  expect(result.current.current).toBeNull()

  const next = [...first, event('2', 'OUT', 4), event('3', 'IN', 4)]
  rerender({ events: next })
  expect(result.current.current).toMatchObject({ id: '2', name: 'Juan Martínez', time: '16:04', type: 'OUT' })
  expect(result.current.pending).toBe(1)
  rerender({ events: next })
  expect(result.current.pending).toBe(1)
  act(() => vi.advanceTimersByTime(5_000))
  expect(result.current.current?.id).toBe('3')
  act(() => vi.advanceTimersByTime(5_000))
  expect(result.current.current).toBeNull()
})

it('no anuncia correcciones administrativas como movimientos del terminal', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-23T16:04:30-05:00'))
  const first = [event('1', 'IN', 0)]
  const { result, rerender } = renderHook(({ events }) => useMovementNoticeQueue('2026-09-23', true, true, events, people), { initialProps: { events: first } })
  rerender({ events: [...first, { ...event('2', 'OUT', 4), hikvisionEventId: null }] })
  expect(result.current.current).toBeNull()
})

it('marca como recién llegadas las marcaciones nuevas y las apaga a los ocho segundos', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-23T16:04:30-05:00'))
  const first = [event('1', 'IN', 0)]
  const { result, rerender } = renderHook(({ events }) => useMovementNoticeQueue('2026-09-23', true, true, events, people), { initialProps: { events: first } })
  expect(result.current.fresh.size).toBe(0)
  rerender({ events: [...first, event('2', 'OUT', 4)] })
  expect([...result.current.fresh]).toEqual(['2'])
  act(() => vi.advanceTimersByTime(8_000))
  expect(result.current.fresh.size).toBe(0)
})
