import { useCallback, useEffect, useRef, useState } from 'react'
import type { AttendanceDevice, AttendanceEvent, AttendancePerson } from './types'
import { DEMO_DEVICE_ID, DEMO_START, atDay, buildSeed, pickNextMark } from './mockData'

/** Intervalo de actualización previsto contra la API real. */
export const REFRESH_INTERVAL_MS = 30_000

const FIRST_LIVE_DELAY_MS = 2_500
const LIVE_INTERVAL_MS = 9_000

export interface AttendanceToday {
  people: AttendancePerson[]
  events: AttendanceEvent[]
  /** Eventos llegados después de la carga inicial (disparan avisos). */
  seedCount: number
  device: AttendanceDevice
  now: Date
  lastSyncAt: Date
  running: boolean
  setRunning: (running: boolean) => void
  simulateNext: () => void
}

/**
 * Fuente de datos del día.
 *
 * PROTOTIPO: simula el agente local (Hikvision → agente → API) sobre una hora
 * de demostración que avanza en tiempo real. La versión conectada consultará
 * `GET /api/v1/attendance/today` cada REFRESH_INTERVAL_MS y devolverá la misma
 * forma, de modo que la página no cambia.
 */
export function useAttendanceToday(): AttendanceToday {
  const [origin] = useState(() => {
    const base = atDay(new Date(), DEMO_START)
    return { base: base.getTime(), mountedAt: Date.now(), seed: buildSeed(base) }
  })
  const demoNow = useCallback(
    () => new Date(origin.base + (Date.now() - origin.mountedAt)),
    [origin],
  )

  const [now, setNow] = useState(() => new Date(origin.base))
  const [events, setEvents] = useState<AttendanceEvent[]>(origin.seed.events)
  const [lastSyncAt, setLastSyncAt] = useState(() => new Date(origin.base))
  const [running, setRunning] = useState(true)

  const eventsRef = useRef(events)
  const scriptIndex = useRef(0)
  const nextHikvisionId = useRef(origin.seed.nextHikvisionId)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(demoNow()), 1000)
    return () => window.clearInterval(timer)
  }, [demoNow])

  const simulateNext = useCallback(() => {
    const at = demoNow()
    const next = pickNextMark(origin.seed.people, eventsRef.current, at, scriptIndex.current)
    setLastSyncAt(at)
    if (!next) return
    scriptIndex.current = next.scriptIndex
    const hikvisionEventId = nextHikvisionId.current
    nextHikvisionId.current += 1
    const event: AttendanceEvent = {
      id: `live-${hikvisionEventId}`,
      personId: next.person.id,
      deviceId: DEMO_DEVICE_ID,
      hikvisionEventId,
      occurredAt: at.toISOString(),
      eventType: next.type,
      receivedAt: at.toISOString(),
    }
    // Deduplicación equivalente a UNIQUE(device_id, hikvision_event_id).
    if (eventsRef.current.some((item) => item.deviceId === event.deviceId && item.hikvisionEventId === event.hikvisionEventId)) return
    eventsRef.current = [...eventsRef.current, event]
    setEvents(eventsRef.current)
  }, [demoNow, origin])

  useEffect(() => {
    if (!running) return
    let interval = 0
    const first = window.setTimeout(() => {
      simulateNext()
      interval = window.setInterval(simulateNext, LIVE_INTERVAL_MS)
    }, FIRST_LIVE_DELAY_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
    }
  }, [running, simulateNext])

  return {
    people: origin.seed.people,
    events,
    seedCount: origin.seed.events.length,
    device: { ...origin.seed.device, lastSeenAt: lastSyncAt.toISOString() },
    now,
    lastSyncAt,
    running,
    setRunning,
    simulateNext,
  }
}
