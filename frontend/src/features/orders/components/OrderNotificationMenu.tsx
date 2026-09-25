import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiClientError } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import { clearSubscription, getDueReminder, getSubscriptions, setSubscription } from '../../notifications/api'
import type { DueReminder, SubscriptionCategory } from '../../notifications/types'

function isSchemaError(reason: unknown) {
  return reason instanceof ApiClientError && reason.code === 'NOTIFICATIONS_SCHEMA_REQUIRED'
}

function isAbort(reason: unknown) {
  return reason instanceof DOMException && reason.name === 'AbortError'
}

/** `2026-10-15` → `15/10/2026` */
function day(value: string | null) {
  return value ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : null
}

function reminderText(reminder: DueReminder) {
  if (!reminder.fin_doc) return 'Esta OT no tiene Fin doc.; no hay recordatorio.'
  if (!reminder.enabled) return `Recordatorio desactivado en esta OT (Fin doc. ${day(reminder.fin_doc)}).`
  const days = reminder.effective_days
  const when = days === 0 ? 'el mismo día del' : `${days} ${days === 1 ? 'día' : 'días'} antes del`
  return `Se avisa ${when} Fin doc. ${day(reminder.fin_doc)}${reminder.fin_doc_uncertain ? ' (fecha por confirmar)' : ''}.`
}

/**
 * «Avisos de esta OT»: qué llega a la campana sobre esta orden. Las
 * categorías obligatorias sólo se nombran; las opcionales se pueden activar
 * o silenciar para esta OT sin tocar el ajuste general. Nada de esto amplía
 * permisos: el servidor sólo ofrece lo que la sesión ya puede ver.
 */
export function OrderNotificationMenu({ orderId, orderNumber, editPath }: {
  orderId: number
  orderNumber: string
  editPath: string | null
}) {
  const [open, setOpen] = useState(false)
  const [categories, setCategories] = useState<SubscriptionCategory[] | null>(null)
  const [reminder, setReminder] = useState<{ data: DueReminder; edit: boolean } | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'schema' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setStatus('loading')
    setError(null)
    Promise.all([
      getSubscriptions(controller.signal),
      // El recordatorio es un recurso aparte: si falla, las suscripciones siguen.
      getDueReminder(orderId, controller.signal).catch((reason: unknown) => {
        if (isSchemaError(reason) || isAbort(reason)) throw reason
        return null
      }),
    ])
      .then(([list, due]) => {
        setCategories(list.filter((category) => category.scope === 'order'))
        setReminder(due ? { data: due.data, edit: due.capabilities.edit } : null)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (isAbort(reason)) return
        if (isSchemaError(reason)) { setStatus('schema'); return }
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los avisos de esta OT.')
        setStatus('error')
      })
    return () => controller.abort()
  }, [open, orderId])

  async function update(category: SubscriptionCategory, enabled: boolean | null) {
    setBusy(category.category)
    setError(null)
    try {
      if (enabled === null) {
        await clearSubscription(category.category, orderId)
        setCategories((current) => current?.map((item) => (item.category === category.category
          ? { ...item, orders: item.orders.filter((entry) => entry.order.id !== orderId) }
          : item)) ?? null)
      } else {
        const updated = await setSubscription(category.category, orderId, enabled)
        setCategories((current) => current?.map((item) => (item.category === category.category ? updated : item)) ?? null)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el aviso.')
    } finally {
      setBusy(null)
    }
  }

  const mandatory = categories?.filter((category) => category.mandatory) ?? []
  const optional = categories?.filter((category) => !category.mandatory) ?? []

  return <div className="order-notify" ref={rootRef}>
    <button
      ref={triggerRef}
      type="button"
      className={`button button--secondary${open ? ' is-active' : ''}`}
      aria-expanded={open}
      aria-controls={panelId}
      onClick={() => setOpen((value) => !value)}
    ><Icon name="bell" /> Avisos</button>
    {open && <section id={panelId} className="order-notify__panel" aria-label={`Avisos de la OT ${orderNumber}`}>
      <header>
        <h2>Avisos de esta OT</h2>
        <p>Qué llega a tu campana sobre la OT {orderNumber}.</p>
      </header>
      {status === 'loading' && <p className="order-notify__state" role="status">Cargando…</p>}
      {status === 'schema' && <p className="order-notify__state">Los avisos todavía no están activos en este servidor.</p>}
      {status === 'error' && <p className="order-notify__state order-notify__state--error" role="alert">{error}</p>}
      {status === 'ready' && <>
        {error && <p className="order-notify__state order-notify__state--error" role="alert">{error}</p>}
        {optional.length > 0 && <ul className="order-notify__list">
          {optional.map((category) => {
            const override = category.orders.find((entry) => entry.order.id === orderId)
            const checked = override ? override.enabled : category.global_enabled
            return <li key={category.category}>
              <span>
                <strong>{category.label}</strong>
                <small>{override ? 'Ajustado solo para esta OT.' : 'Como en tus preferencias generales.'}</small>
              </span>
              {override && <button type="button" className="order-notify__reset" disabled={busy === category.category}
                onClick={() => void update(category, null)}>Restablecer</button>}
              <label className="notifications__switch">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy === category.category}
                  aria-label={`${category.label} en esta OT`}
                  onChange={(event) => void update(category, event.target.checked)}
                />
                <span aria-hidden="true" />
              </label>
            </li>
          })}
        </ul>}
        {mandatory.length > 0 && <p className="order-notify__fixed">
          Siempre te llegan: {mandatory.map((category) => category.label.charAt(0).toLowerCase() + category.label.slice(1)).join(', ')}.
        </p>}
        {!optional.length && !mandatory.length && <p className="order-notify__state">No hay avisos de OT disponibles para tus permisos.</p>}
        {reminder && <div className="order-notify__reminder">
          <Icon name="calendar" />
          <p>{reminderText(reminder.data)}</p>
          {reminder.edit && editPath && <Link to={editPath}>Cambiar anticipación</Link>}
        </div>}
      </>}
    </section>}
  </div>
}
