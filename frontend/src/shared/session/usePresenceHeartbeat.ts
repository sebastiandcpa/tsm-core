import { useEffect } from 'react'
import { mutationHeaders } from '../api/client'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

/**
 * Cadencias del pulso. Deben coincidir con
 * backend/services/user_presence_service.py (VISIBLE/HIDDEN_HEARTBEAT).
 */
export const VISIBLE_HEARTBEAT_MS = 2 * 60 * 1000
export const HIDDEN_HEARTBEAT_MS = 5 * 60 * 1000

/** Nunca dos pulsos más juntos que esto, aunque se cambie de pestaña sin parar. */
const MIN_GAP_MS = 60 * 1000

const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

// A nivel de módulo: sobrevive a un remontaje del shell (StrictMode, cambio de
// sesión) para que no dispare un pulso duplicado.
let lastSentAt = 0

/**
 * Avisa al servidor, de forma muy espaciada, que la aplicación sigue abierta y
 * cuánto hace que la persona la usó por última vez.
 *
 * Es deliberadamente barato: un POST sin respuesta cada 2 min con la pestaña a
 * la vista (5 min en segundo plano), nada sin conexión, y la interacción se
 * mide en memoria sin tocar la red ni provocar renders. El servidor responde
 * 204 y no renueva la sesión con este pulso.
 */
export function usePresenceHeartbeat(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    let lastInteraction = Date.now()
    let timer: number | undefined
    let stopped = false

    const markInteraction = () => { lastInteraction = Date.now() }
    const isVisible = () => document.visibilityState === 'visible'

    function schedule() {
      window.clearTimeout(timer)
      if (stopped) return
      timer = window.setTimeout(beat, isVisible() ? VISIBLE_HEARTBEAT_MS : HIDDEN_HEARTBEAT_MS)
    }

    function beat() {
      if (stopped) return
      if (navigator.onLine === false || Date.now() - lastSentAt < MIN_GAP_MS) { schedule(); return }
      lastSentAt = Date.now()
      fetch(`${API_BASE_URL}/api/v1/auth/presence`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: mutationHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          idle_seconds: Math.max(0, Math.round((Date.now() - lastInteraction) / 1000)),
          visible: isVisible(),
        }),
      })
        .then((response) => {
          // Sesión vencida o cerrada en otra pestaña: no insistir.
          if (response.status === 401) stopped = true
        })
        .catch(() => { /* la presencia es informativa; se reintenta en el próximo pulso */ })
      schedule()
    }

    function onVisibilityChange() {
      if (isVisible()) markInteraction()
      beat()
    }

    for (const name of INTERACTION_EVENTS) {
      window.addEventListener(name, markInteraction, { passive: true, capture: true })
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    beat()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      for (const name of INTERACTION_EVENTS) {
        window.removeEventListener(name, markInteraction, { capture: true })
      }
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled])
}
