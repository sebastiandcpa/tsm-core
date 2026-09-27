import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { businessDayKey, formatBusinessDay, BUSINESS_TIME_ZONE } from '../../shared/businessTime'
import { Icon, type IconName } from '../../shared/ui/Icon'
import {
  clearSubscription, getNotificationSummary, getSubscriptions, listAlerts, listNotifications,
  markAlertsSeen, markNotificationsRead, setSubscription,
} from '../../features/notifications/api'
import { notificationHref, SOURCE_LABELS } from '../../features/notifications/links'
import type {
  AlertItem, NotificationItem, NotificationSeverity, NotificationSource, NotificationSummary, SubscriptionCategory,
} from '../../features/notifications/types'

/** El contrato propone consultar el resumen cada minuto y al volver a la pestaña. */
const POLL_MS = 60_000
const MIN_REFRESH_GAP_MS = 20_000

type SummaryState =
  | { status: 'loading' }
  | { status: 'ready'; summary: NotificationSummary }
  | { status: 'error'; error: Error; summary: NotificationSummary | null }
  /** La base todavía no tiene la migración de avisos: campana apagada, no «sin avisos». */
  | { status: 'schema' }
  /** Sesión vencida o contraseña temporal: la campana no insiste. */
  | { status: 'off' }

type PanelTab = 'alerts' | 'notifications'

function asError(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason : new Error(fallback)
}

function isAbort(reason: unknown) {
  return reason instanceof DOMException && reason.name === 'AbortError'
}

function isSchemaError(reason: unknown) {
  return reason instanceof ApiClientError && reason.code === 'NOTIFICATIONS_SCHEMA_REQUIRED'
}

function stopsPolling(reason: unknown) {
  return reason instanceof ApiClientError && (reason.status === 401 || reason.code === 'PASSWORD_CHANGE_REQUIRED')
}

/** `2026-09-23` → `23/09/2026`: días de planta, sin pasar por el huso del navegador. */
function plantDay(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`
}

const SEVERITY_TEXT: Record<NotificationSeverity, string> = {
  critical: 'Crítica',
  warning: 'Atención',
  info: 'Información',
}

function sourceNames(sources: NotificationSource[]) {
  return sources.map((source) => SOURCE_LABELS[source.source] || source.source).join(', ')
}

/**
 * «Incidencia de producción en la OT 2026-0122» → «Incidencia de producción».
 * La OT ya va en su propia línea, como referencia; repetirla alarga el título.
 */
function shortTitle(title: string, orderNumber?: string | null) {
  if (!orderNumber) return title
  const suffix = ` en la OT ${orderNumber}`
  return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title
}

const CLOCK = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE })

/** La hora dentro de su grupo de día: «ahora», «12 min», «3 h» o «16:02». */
function rowTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (businessDayKey(date) === businessDayKey(new Date()) && minutes >= 0) {
    if (minutes < 1) return 'ahora'
    if (minutes < 60) return `${minutes} min`
    if (minutes < 6 * 60) return `${Math.floor(minutes / 60)} h`
  }
  return CLOCK.format(date)
}

/** «Hoy», «Ayer» o la fecha, para agrupar por día de planta. */
function dayLabel(value: string) {
  const key = businessDayKey(value)
  if (!key) return 'Sin fecha'
  if (key === businessDayKey(new Date())) return 'Hoy'
  if (key === businessDayKey(new Date(Date.now() - 86400000))) return 'Ayer'
  return formatBusinessDay(value) || key
}

/**
 * El resumen que alimenta el contador. Se pide al montar, cada minuto con la
 * pestaña a la vista y al volver a ella; un error no borra el último conteo
 * bueno ni lo convierte en cero.
 */
function useNotificationSummary() {
  const [state, setState] = useState<SummaryState>({ status: 'loading' })
  const lastFetch = useRef(0)
  const stopped = useRef(false)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    if (stopped.current) return
    lastFetch.current = Date.now()
    try {
      const summary = await getNotificationSummary()
      if (alive.current) setState({ status: 'ready', summary })
    } catch (reason) {
      if (!alive.current) return
      if (isSchemaError(reason)) { stopped.current = true; setState({ status: 'schema' }); return }
      if (stopsPolling(reason)) { stopped.current = true; setState({ status: 'off' }); return }
      setState((current) => ({
        status: 'error',
        error: asError(reason, 'No se pudieron consultar los avisos.'),
        summary: current.status === 'ready' || current.status === 'error' ? current.summary : null,
      }))
    }
  }, [])

  useEffect(() => {
    alive.current = true
    let timer = 0
    function tick() {
      if (document.visibilityState === 'visible') void refresh()
      timer = window.setTimeout(tick, POLL_MS)
    }
    function onReturn() {
      if (document.visibilityState === 'visible' && Date.now() - lastFetch.current > MIN_REFRESH_GAP_MS) void refresh()
    }
    void refresh()
    timer = window.setTimeout(tick, POLL_MS)
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      alive.current = false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [refresh])

  const patch = useCallback((change: Partial<NotificationSummary>) => {
    setState((current) => {
      if (current.status !== 'ready') return current
      const summary = { ...current.summary, ...change }
      summary.badge_count = summary.unread_count + summary.unseen_alert_count
      return { status: 'ready', summary }
    })
  }, [])

  return { state, refresh, patch }
}

/**
 * Campana global: avisos del MES y de asistencia en un solo lugar.
 *
 * Todo lo que llega ya viene filtrado por los permisos de la sesión; la
 * campana no descarga datos de otros módulos para esconderlos después. Abrirla
 * no marca nada: leer una notificación o dar por vista una alerta es siempre
 * un gesto de la persona, y nunca resuelve lo que avisa.
 */
export function NotificationCenter() {
  const { state, refresh, patch } = useNotificationSummary()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<PanelTab>('notifications')
  const [settings, setSettings] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const panelId = useId()
  const location = useLocation()
  const previousPath = useRef(location.pathname)

  useEffect(() => {
    if (previousPath.current !== location.pathname) {
      previousPath.current = location.pathname
      setOpen(false)
    }
  }, [location.pathname])

  useEffect(() => {
    if (!open) return
    titleRef.current?.focus({ preventScroll: true })
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, settings])

  const summary = state.status === 'ready' ? state.summary : state.status === 'error' ? state.summary : null
  const badge = summary?.badge_count ?? 0
  const partial = Boolean(summary && !summary.complete)
  const muted = state.status === 'schema' || state.status === 'off'
  const triggerLabel = summary
    ? `Avisos, ${badge} ${badge === 1 ? 'pendiente' : 'pendientes'}${partial ? ', conteo parcial' : ''}`
    : 'Avisos'

  function toggle() {
    if (open) { setOpen(false); return }
    // Se abre donde hay algo nuevo; si no, en las notificaciones.
    setTab(summary && summary.unseen_alert_count > 0 && summary.unread_count === 0 ? 'alerts' : 'notifications')
    setSettings(false)
    setOpen(true)
    void refresh()
  }

  function close() {
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="notifications">
      <button
        ref={triggerRef}
        type="button"
        className={`appbar__icon notifications__trigger${muted ? ' is-muted' : ''}`}
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        <Icon name="bell" />
        {badge > 0 && <span className="notifications__count" aria-hidden="true">{badge > 99 ? '99+' : badge}</span>}
      </button>
      {open && (
        <section ref={panelRef} id={panelId} className="notifications__panel" role="region" aria-labelledby={`${panelId}-title`}>
          <header className="notifications__header">
            {settings && <button type="button" className="notifications__icon-button" aria-label="Volver a los avisos" onClick={() => setSettings(false)}>
              <Icon name="back" />
            </button>}
            <h2 ref={titleRef} id={`${panelId}-title`} tabIndex={-1}>{settings ? 'Preferencias' : 'Avisos'}</h2>
            {!settings && partial && <span className="notifications__partial-mark" title={sourceNames(summary?.unavailable_sources || [])}>Conteo parcial</span>}
            <div className="notifications__header-actions">
              {!settings && summary && <button type="button" className="notifications__icon-button" aria-label="Preferencias de avisos" title="Preferencias" onClick={() => setSettings(true)}>
                <Icon name="settings" />
              </button>}
              <button type="button" className="notifications__icon-button" aria-label="Cerrar avisos" onClick={close}><Icon name="close" /></button>
            </div>
          </header>

          {state.status === 'schema' && <PanelState icon="bell">Los avisos todavía no están activos en este servidor.</PanelState>}
          {state.status === 'off' && <PanelState icon="bell">Los avisos no están disponibles en esta sesión.</PanelState>}
          {state.status === 'loading' && <PanelState status>Cargando avisos…</PanelState>}
          {state.status === 'error' && !summary && <PanelState alert action={<button type="button" className="notifications__quiet" onClick={() => void refresh()}>Reintentar</button>}>
            No se pudieron consultar los avisos.
          </PanelState>}

          {summary && settings && <SubscriptionSettings />}
          {summary && !settings && <>
            {state.status === 'error' && <p className="notifications__banner is-warning" role="status">No se pudo actualizar; se muestra el último conteo.</p>}
            <div className="notifications__tabs" role="tablist" aria-label="Tipo de aviso">
              <PanelTabButton id="notifications" current={tab} onSelect={setTab} label="Notificaciones" count={summary.unread_count} />
              <PanelTabButton id="alerts" current={tab} onSelect={setTab} label="Alertas vigentes" count={summary.alert_count} />
            </div>
            <div key={tab} className="notifications__body" role="tabpanel" aria-label={tab === 'alerts' ? 'Alertas vigentes' : 'Notificaciones'}>
              {tab === 'notifications' && <NotificationList
                onNavigate={() => setOpen(false)}
                onUnreadCount={(unread_count) => patch({ unread_count })}
              />}
              {tab === 'alerts' && <AlertList
                onNavigate={() => setOpen(false)}
                onUnseenCount={(unseen_alert_count) => patch({ unseen_alert_count })}
              />}
            </div>
          </>}
        </section>
      )}
    </div>
  )
}

function PanelState({ icon, status, alert, action, children }: {
  icon?: IconName
  status?: boolean
  alert?: boolean
  action?: ReactNode
  children: ReactNode
}) {
  return <div className="notifications__state" role={alert ? 'alert' : status ? 'status' : undefined}>
    {icon && <span className="notifications__state-icon" aria-hidden="true"><Icon name={icon} /></span>}
    <p>{children}</p>
    {action}
  </div>
}

function PanelTabButton({ id, current, onSelect, label, count }: {
  id: PanelTab
  current: PanelTab
  onSelect: (tab: PanelTab) => void
  label: string
  count: number
}) {
  const selected = id === current
  return <button
    type="button"
    role="tab"
    aria-selected={selected}
    className={`notifications__tab${selected ? ' is-active' : ''}`}
    onClick={() => onSelect(id)}
  >
    {label}{count > 0 && <span className="notifications__tab-count">{count}</span>}
  </button>
}

/**
 * Una fila de aviso: título, detalle y referencia; la hora a la derecha. Sólo
 * lo que pide atención lleva color, un cuadro ámbar o rojo junto al título.
 */
function Row({ href, severity, title, body, meta, time, unread, srPrefix, onOpen }: {
  href: string | null
  severity: NotificationSeverity
  title: string
  body: string | null
  meta: ReactNode
  time: string
  unread: boolean
  srPrefix: string
  onOpen: () => void
}) {
  const content = <>
    <span className={`notifications__glyph is-${severity}`} aria-hidden="true">
      <Icon name={severity === 'critical' ? 'alert' : severity === 'warning' ? 'warning' : 'bell'} />
    </span>
    <span className="notifications__main">
      <span className="notifications__title">
        {srPrefix && <span className="sr-only">{srPrefix}</span>}{srPrefix && ' '}
        {title}
      </span>
      {/* Espacios reales entre partes: el nombre accesible del enlace no los inventa. */}
      {body && <>{' '}<span className="notifications__detail">{body}</span></>}
      {meta && <>{' '}<span className="notifications__meta">{meta}</span></>}
    </span>
    {(time || unread) && <span className="notifications__aside" aria-hidden="true">
      {time && <span className="notifications__time">{time}</span>}
      {unread && <span className="notifications__dot" />}
    </span>}
  </>
  return href
    ? <Link to={href} className="notifications__row" onClick={onOpen}>{content}</Link>
    : <div className="notifications__row">{content}</div>
}

function NotificationList({ onNavigate, onUnreadCount }: {
  onNavigate: () => void
  onUnreadCount: (count: number) => void
}) {
  const [items, setItems] = useState<NotificationItem[]>([])
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<Error | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)
  // El padre pasa una función nueva en cada render; la lista sólo se pide al abrir.
  const reportUnread = useRef(onUnreadCount)
  reportUnread.current = onUnreadCount

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    listNotifications(null, controller.signal)
      .then((page) => {
        setItems(page.data)
        setNextBefore(page.meta.next_before_id)
        reportUnread.current(page.meta.unread_count)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (isAbort(reason)) return
        setError(asError(reason, 'No se pudieron cargar las notificaciones.'))
        setStatus('error')
      })
    return () => controller.abort()
  }, [reload])

  async function loadMore() {
    if (!nextBefore) return
    setLoadingMore(true)
    try {
      const page = await listNotifications(nextBefore)
      setItems((current) => [...current, ...page.data.filter((item) => !current.some((known) => known.id === item.id))])
      setNextBefore(page.meta.next_before_id)
    } catch (reason) {
      setActionError(asError(reason, 'No se pudieron cargar más notificaciones.'))
    } finally {
      setLoadingMore(false)
    }
  }

  async function markRead(ids: number[] | 'all') {
    setActionError(null)
    const now = new Date().toISOString()
    const previous = items
    setItems((current) => current.map((item) => (
      (ids === 'all' || ids.includes(item.id)) && !item.read_at ? { ...item, read_at: now } : item
    )))
    try {
      const result = await markNotificationsRead(ids)
      onUnreadCount(result.unread_count)
    } catch (reason) {
      setItems(previous)
      setActionError(asError(reason, 'No se pudo marcar como leída.'))
    }
  }

  if (status === 'loading') return <PanelState status>Cargando notificaciones…</PanelState>
  if (status === 'error') return <PanelState alert action={<button type="button" className="notifications__quiet" onClick={() => setReload((value) => value + 1)}>Reintentar</button>}>
    {error?.message || 'No se pudieron cargar las notificaciones.'}
  </PanelState>

  const unread = items.filter((item) => !item.read_at).length
  const groups: { label: string; items: NotificationItem[] }[] = []
  for (const item of items) {
    const label = dayLabel(item.created_at)
    const group = groups[groups.length - 1]
    if (group && group.label === label) group.items.push(item)
    else groups.push({ label, items: [item] })
  }

  return <>
    <div className="notifications__toolbar">
      <span>{unread ? `${unread} sin leer` : 'Todo leído'}</span>
      {unread > 0 && <button type="button" className="notifications__quiet" onClick={() => void markRead('all')}>Marcar todas como leídas</button>}
    </div>
    {actionError && <p className="notifications__banner is-error" role="alert">{actionError.message}</p>}
    {items.length === 0
      ? <PanelState icon="bell">No tienes notificaciones.</PanelState>
      : groups.map((group) => <section key={group.label} className="notifications__group" aria-label={group.label}>
          <h3 className="notifications__day">{group.label}</h3>
          <ul className="notifications__list">
            {group.items.map((item) => <li key={item.id} className={item.read_at ? undefined : 'is-unread'}>
              <Row
                href={notificationHref(item.link, item.data)}
                severity={item.severity}
                title={shortTitle(item.title, item.order?.number)}
                body={item.body}
                meta={<>
                  {item.order && <b>OT {item.order.number}</b>}
                  {item.order && item.actor && ' · '}
                  {item.actor?.name}
                </>}
                time={rowTime(item.created_at)}
                unread={!item.read_at}
                srPrefix={[item.read_at ? '' : 'Sin leer.', item.severity !== 'info' ? `${SEVERITY_TEXT[item.severity]}:` : ''].filter(Boolean).join(' ')}
                onOpen={() => {
                  // Abrir el aviso es leerlo; el contenido de la OT se lee allí.
                  if (!item.read_at) void markRead([item.id])
                  onNavigate()
                }}
              />
            </li>)}
          </ul>
        </section>)}
    {nextBefore && <div className="notifications__footer">
      <button type="button" className="notifications__quiet" disabled={loadingMore} onClick={() => void loadMore()}>
        {loadingMore ? 'Cargando…' : 'Ver anteriores'}
      </button>
    </div>}
  </>
}

function AlertList({ onNavigate, onUnseenCount }: {
  onNavigate: () => void
  onUnseenCount: (count: number) => void
}) {
  const [items, setItems] = useState<AlertItem[]>([])
  const [sources, setSources] = useState<NotificationSource[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<Error | null>(null)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    listAlerts(controller.signal)
      .then((page) => {
        setItems(page.data)
        setSources(page.meta.sources)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (isAbort(reason)) return
        setError(asError(reason, 'No se pudieron cargar las alertas.'))
        setStatus('error')
      })
    return () => controller.abort()
  }, [reload])

  async function markSeen(alerts: AlertItem[]) {
    if (!alerts.length) return
    setActionError(null)
    const keys = new Set(alerts.map((alert) => alert.key))
    const previous = items
    setItems((current) => current.map((alert) => (keys.has(alert.key) ? { ...alert, seen: true } : alert)))
    try {
      const result = await markAlertsSeen(alerts)
      onUnseenCount(result.unseen_alert_count)
    } catch (reason) {
      setItems(previous)
      setActionError(asError(reason, 'No se pudo marcar como vista.'))
    }
  }

  if (status === 'loading') return <PanelState status>Cargando alertas…</PanelState>
  if (status === 'error') return <PanelState alert action={<button type="button" className="notifications__quiet" onClick={() => setReload((value) => value + 1)}>Reintentar</button>}>
    {error?.message || 'No se pudieron cargar las alertas.'}
  </PanelState>

  const down = sources.filter((source) => source.status !== 'ok')
  const unseen = items.filter((alert) => !alert.seen)
  return <>
    <div className="notifications__toolbar">
      <span>{unseen.length ? `${unseen.length} ${unseen.length === 1 ? 'nueva' : 'nuevas'}` : 'Sin alertas nuevas'}</span>
      {unseen.length > 0 && <button type="button" className="notifications__quiet" onClick={() => void markSeen(unseen)}>Marcar todas como vistas</button>}
    </div>
    {down.length > 0 && <div className="notifications__banner is-warning" role="status">
      <p><strong>Lista incompleta.</strong> No respondió: {sourceNames(down)}.</p>
      <button type="button" className="notifications__quiet" onClick={() => setReload((value) => value + 1)}>Reintentar</button>
    </div>}
    {actionError && <p className="notifications__banner is-error" role="alert">{actionError.message}</p>}
    {items.length === 0
      ? <PanelState icon="check">{down.length ? 'Ninguna alerta en las fuentes que respondieron.' : 'No hay alertas vigentes.'}</PanelState>
      : <ul className="notifications__list">
          {items.map((alert) => {
            const since = plantDay(alert.since)
            return <li key={alert.key} className={alert.seen ? undefined : 'is-unread'}>
              <Row
                href={notificationHref(alert.link, alert.data)}
                severity={alert.severity}
                title={alert.title}
                body={alert.body}
                // La OT ya va en el título; repetirla abajo sólo alargaba la
                // fila. La fecha de inicio pasa a la columna derecha.
                meta={alert.order && !alert.title.includes(alert.order.number)
                  ? <b>OT {alert.order.number}</b>
                  : !since ? 'Vigente' : null}
                time={since ? `Desde ${since.slice(0, 5)}` : ''}
                unread={!alert.seen}
                srPrefix={`${SEVERITY_TEXT[alert.severity]}${alert.seen ? '' : ', nueva'}:`}
                onOpen={() => {
                  if (!alert.seen) void markSeen([alert])
                  onNavigate()
                }}
              />
            </li>
          })}
        </ul>}
    <p className="notifications__hint">Una alerta se quita sola cuando se resuelve. Marcarla como vista solo la saca del contador.</p>
  </>
}

function SubscriptionSettings() {
  const [categories, setCategories] = useState<SubscriptionCategory[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    getSubscriptions(controller.signal)
      .then((list) => { setCategories(list); setStatus('ready') })
      .catch((reason: unknown) => {
        if (isAbort(reason)) return
        setError(asError(reason, 'No se pudieron cargar las preferencias.'))
        setStatus('error')
      })
    return () => controller.abort()
  }, [reload])

  async function run(key: string, operation: () => Promise<SubscriptionCategory | null>, category: string) {
    setBusy(key)
    setActionError(null)
    try {
      const updated = await operation()
      if (updated) setCategories((current) => current.map((item) => (item.category === category ? updated : item)))
      else setReload((value) => value + 1)
    } catch (reason) {
      setActionError(asError(reason, 'No se pudo guardar la preferencia.'))
    } finally {
      setBusy(null)
    }
  }

  if (status === 'loading') return <PanelState status>Cargando preferencias…</PanelState>
  if (status === 'error') return <PanelState alert action={<button type="button" className="notifications__quiet" onClick={() => setReload((value) => value + 1)}>Reintentar</button>}>
    {error?.message || 'No se pudieron cargar las preferencias.'}
  </PanelState>
  if (!categories.length) return <PanelState icon="bell">No hay avisos disponibles para tus permisos.</PanelState>

  const optional = categories.filter((category) => !category.mandatory)
  const mandatory = categories.filter((category) => category.mandatory)
  return <div key="settings" className="notifications__body">
    {actionError && <p className="notifications__banner is-error" role="alert">{actionError.message}</p>}
    {optional.length > 0 && <section className="notifications__group" aria-label="Opcionales">
      <h3 className="notifications__day">Puedes activarlos o silenciarlos</h3>
      <ul className="notifications__prefs">
        {optional.map((category) => {
          const key = `${category.category}:global`
          return <li key={category.category}>
            <div className="notifications__pref-row">
              <span>
                <strong>{category.label}</strong>
                <small>{category.scope === 'order' ? 'En todas las OT que puedes ver' : 'Aviso general'}</small>
              </span>
              <label className="notifications__switch">
                <input
                  type="checkbox"
                  checked={category.global_enabled}
                  disabled={busy === key}
                  aria-label={`Recibir ${category.label.toLowerCase()}`}
                  onChange={(event) => {
                    const enabled = event.target.checked
                    void run(key, () => setSubscription(category.category, null, enabled), category.category)
                  }}
                />
                <span aria-hidden="true" />
              </label>
            </div>
            {category.orders.length > 0 && <ul className="notifications__pref-orders" aria-label={`Excepciones de ${category.label}`}>
              {category.orders.map(({ order, enabled }) => {
                const orderKey = `${category.category}:${order.id}`
                return <li key={order.id}>
                  <span>OT {order.number} · {enabled ? 'activado' : 'silenciado'}</span>
                  <button
                    type="button"
                    disabled={busy === orderKey}
                    aria-label={`Quitar la excepción de la OT ${order.number}`}
                    onClick={() => void run(orderKey, async () => { await clearSubscription(category.category, order.id); return null }, category.category)}
                  ><Icon name="close" /></button>
                </li>
              })}
            </ul>}
          </li>
        })}
      </ul>
    </section>}
    {mandatory.length > 0 && <section className="notifications__group" aria-label="Obligatorios">
      <h3 className="notifications__day">Siempre te llegan</h3>
      <ul className="notifications__prefs">
        {mandatory.map((category) => <li key={category.category}>
          <div className="notifications__pref-row">
            <span><strong>{category.label}</strong></span>
            <span className="notifications__pref-fixed">Obligatorio</span>
          </div>
        </li>)}
      </ul>
    </section>}
    <p className="notifications__hint">Para seguir una sola OT, usa <b>Avisos</b> dentro de la OT.</p>
  </div>
}
