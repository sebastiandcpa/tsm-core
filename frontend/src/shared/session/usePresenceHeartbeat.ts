import { useEffect, useRef } from 'react'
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

/**
 * Uso real de la aplicación: pulsar un control (botón, enlace, pestaña, opción
 * de un filtro) o cambiar el valor de un campo (buscador, filtro, formulario).
 * Pasar o mover el mouse, desplazar la página, hacer clic en un espacio vacío o
 * sólo volver a la pestaña no cuentan: no prueban que alguien esté trabajando.
 */
const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'select',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="combobox"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
].join(', ')

/** Sólo los dispara la persona: un cambio de valor hecho por código no los emite. */
const VALUE_EVENTS = ['input', 'change'] as const

// A nivel de módulo: sobrevive a un remontaje del shell (StrictMode, cambio de
// sesión) para que no dispare un pulso duplicado.
let lastSentAt = 0

/**
 * Avisa al servidor, de forma muy espaciada, que la aplicación sigue abierta y
 * cuánto hace que la persona la usó por última vez. `route` es la ruta actual:
 * cambiar de módulo o submódulo también cuenta como uso.
 *
 * Es deliberadamente barato: un POST sin respuesta cada 2 min con la pestaña a
 * la vista (5 min en segundo plano), nada sin conexión, y la interacción se
 * mide en memoria sin tocar la red ni provocar renders. El servidor responde
 * 204 y no renueva la sesión con este pulso.
 */
export function usePresenceHeartbeat(enabled = true, route = '') {
  const lastInteraction = useRef(0)

  // Cambiar de módulo o submódulo es uso, venga de un enlace, del botón «Atrás»
  // del navegador o de la redirección que sigue a guardar.
  const lastRoute = useRef(route)
  useEffect(() => {
    if (route === lastRoute.current) return
    lastRoute.current = route
    lastInteraction.current = Date.now()
  }, [route])

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    // Abrir la aplicación cuenta como uso.
    lastInteraction.current = Date.now()
    let timer: number | undefined
    let stopped = false

    const markInteraction = () => { lastInteraction.current = Date.now() }
    const markControlUse = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(CONTROL_SELECTOR)) markInteraction()
    }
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
          idle_seconds: Math.max(0, Math.round((Date.now() - lastInteraction.current) / 1000)),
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

    // Sólo informa si la pestaña quedó a la vista u oculta; volver a ella sin
    // hacer nada no es uso.
    function onVisibilityChange() {
      beat()
    }

    window.addEventListener('click', markControlUse, { passive: true, capture: true })
    for (const name of VALUE_EVENTS) {
      window.addEventListener(name, markInteraction, { passive: true, capture: true })
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    beat()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      window.removeEventListener('click', markControlUse, { capture: true })
      for (const name of VALUE_EVENTS) {
        window.removeEventListener(name, markInteraction, { capture: true })
      }
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled])
}
