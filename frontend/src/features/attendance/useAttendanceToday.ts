import { useCallback, useEffect, useRef, useState } from 'react'
import { getAttendanceToday, type AttendanceSnapshot } from './api'
import { pollWhileVisible } from './polling'

/** Cada cuánto se vuelve a pedir la jornada. */
export const REFRESH_INTERVAL_MS = 30_000

const EMPTY: AttendanceSnapshot = {
  date: '',
  serverTime: '',
  people: [],
  events: [],
  devices: [],
  justifications: [],
}

export interface AttendanceToday {
  snapshot: AttendanceSnapshot
  /** Reloj de pared: avanza solo, sin depender de la red. */
  now: Date
  /** Momento de la última respuesta aceptada del servidor. */
  lastSyncAt: Date | null
  loading: boolean
  /** Fallo de la carga inicial: la pantalla no tiene nada que mostrar. */
  error: Error | null
  /**
   * Fallo de una actualización posterior. Se separa del anterior a propósito:
   * perder un sondeo no debe borrar el tablero que ya está en pantalla, sólo
   * avisar de que lo que se ve puede haber envejecido.
   */
  staleError: Error | null
  refreshing: boolean
  refresh: () => void
}

/**
 * Jornada en curso, leída de `/api/v1/attendance/today`.
 *
 * Sondea en vez de mantener una conexión abierta: las marcaciones llegan al
 * servidor por el agente del terminal, que ya entrega en lotes de segundos, y
 * media docena de pantallas abiertas no justifican un canal permanente.
 */
export function useAttendanceToday(): AttendanceToday {
  const [snapshot, setSnapshot] = useState<AttendanceSnapshot>(EMPTY)
  const [now, setNow] = useState(() => new Date())
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [staleError, setStaleError] = useState<Error | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const loaded = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    async function load(initial: boolean) {
      if (!active) return
      if (initial) setLoading(true)
      else setRefreshing(true)
      try {
        const data = await getAttendanceToday(controller.signal)
        if (!active) return
        setSnapshot(data)
        setLastSyncAt(new Date())
        setError(null)
        setStaleError(null)
        loaded.current = true
      } catch (reason) {
        if (!active || (reason instanceof DOMException && reason.name === 'AbortError')) return
        const failure = reason instanceof Error
          ? reason
          : new Error('No se pudo consultar el control de asistencia.')
        if (loaded.current) setStaleError(failure)
        else setError(failure)
      } finally {
        if (active) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    load(!loaded.current)
    const stopPolling = pollWhileVisible(() => load(false), REFRESH_INTERVAL_MS)
    return () => {
      active = false
      controller.abort()
      stopPolling()
    }
  }, [reloadKey])

  const refresh = useCallback(() => setReloadKey((value) => value + 1), [])

  return { snapshot, now, lastSyncAt, loading, error, staleError, refreshing, refresh }
}
