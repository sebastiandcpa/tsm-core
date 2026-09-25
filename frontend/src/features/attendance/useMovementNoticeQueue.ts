import { useEffect, useRef, useState } from 'react'
import { formatTime } from './presence'
import type { AttendanceEvent, AttendancePerson } from './types'

export interface MovementNotice {
  id: string
  name: string
  time: string
  type: 'IN' | 'OUT'
}

const NOTICE_MS = 5_000
const RECENT_MS = 5 * 60_000
/** Cuánto se resalta una marcación nueva dentro de «Movimientos de hoy». */
const FRESH_MS = 8_000

/** Solo anuncia marcaciones nuevas mientras Hoy está a la vista. La primera
 * carga establece el punto de partida y nunca repite el historial del día. */
export function useMovementNoticeQueue(
  day: string,
  ready: boolean,
  enabled: boolean,
  events: AttendanceEvent[],
  people: Map<number, AttendancePerson>,
) {
  const seen = useRef<{ day: string; ids: Set<string> } | null>(null)
  const [queue, setQueue] = useState<MovementNotice[]>([])
  const [fresh, setFresh] = useState<string[]>([])

  useEffect(() => {
    if (!ready || !day) return
    const ids = new Set(events.map(event => event.id))
    if (!seen.current || seen.current.day !== day) {
      seen.current = { day, ids }
      setQueue([])
      return
    }

    const recent = events.filter(event => !seen.current!.ids.has(event.id) && event.hikvisionEventId !== null)
      .filter(event => {
        const age = Date.now() - Date.parse(event.occurredAt)
        return age >= -60_000 && age <= RECENT_MS
      })
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .flatMap(event => {
        const person = people.get(event.personId)
        return person ? [{ id: event.id, name: person.name, time: formatTime(event.occurredAt), type: event.eventType }] : []
      })
    seen.current.ids = ids
    if (!enabled) {
      setQueue([])
      return
    }
    if (recent.length) {
      setQueue(current => [...current, ...recent])
      const ids = recent.map(notice => notice.id)
      setFresh(current => [...current, ...ids])
      window.setTimeout(() => setFresh(current => current.filter(id => !ids.includes(id))), FRESH_MS)
    }
  }, [day, ready, enabled, events, people])

  useEffect(() => {
    if (!enabled && queue.length) setQueue([])
  }, [enabled, queue.length])

  const current = queue[0] ?? null
  useEffect(() => {
    if (!current) return
    const timer = window.setTimeout(() => setQueue(items => items.slice(1)), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [current?.id])

  return { current, pending: Math.max(0, queue.length - 1), fresh: new Set(fresh) }
}
