import { useEffect, useRef } from 'react'
import { mutationHeaders } from '../api/client'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export const VISIBLE_HEARTBEAT_MS = 2 * 60 * 1000
export const HIDDEN_HEARTBEAT_MS = 5 * 60 * 1000

const MIN_GAP_MS = 60 * 1000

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

const VALUE_EVENTS = ['input', 'change'] as const

let lastSentAt = 0

export function usePresenceHeartbeat(enabled = true, route = '') {
  const lastInteraction = useRef(0)

  const lastRoute = useRef(route)
  useEffect(() => {
    if (route === lastRoute.current) return
    lastRoute.current = route
    lastInteraction.current = Date.now()
  }, [route])

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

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
          if (response.status === 401) stopped = true
        })
        .catch(() => {   })
      schedule()
    }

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
