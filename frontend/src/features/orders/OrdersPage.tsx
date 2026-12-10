import './orders.css'
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { ModuleHeader } from '../../shared/ui/ModuleHeader'
import { Link, useSearchParams } from 'react-router-dom'
import { getOrders, type OrderCatalogSummary } from './api'
import { AnimatedNumber } from '../../shared/ui/AnimatedNumber'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import type { OrderLifecycleDates, OrderListItem, OrderNote } from './types'
import type { PageMeta } from '../../shared/types'
import { recall, remember } from '../../shared/api/memory'

type RememberedOrders = { data: OrderListItem[]; meta: PageMeta; summary: OrderCatalogSummary }
import { useCan } from '../../shared/session'
import { orderPath } from './orderRef'
import { OrderNoteIndicator } from './components/OrderNoteIndicator'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { ordersListState, preferredOrdersView, saveOrdersView, type OrdersView, type StatusFilter } from './ordersListState'

const LIST_PAGE_SIZE = 12
const CARDS_PAGE_SIZE = 25

const pieceColumns = [
  ['pending', 'Pendiente'],
  ['fabrication', 'Fabricación'],
  ['ready', 'Listo'],
  ['galvanized', 'Galvanizado'],
] as const
const countFormatter = new Intl.NumberFormat('es-PE')

function displayCount(value?: number) {
  return value === undefined ? '—' : countFormatter.format(value)
}

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : '—'
}

const shortDateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC',
})

function shortDate(value: string) {
  return shortDateFormatter.format(new Date(`${value}T00:00:00Z`))
}

function DateCell({ value, meaning }: { value: string | null; meaning: string }) {
  if (!value) return <td className="orders-col-date is-empty" title={`${meaning}: no consta`}>—</td>
  return (
    <td className="orders-col-date" title={`${meaning}: ${displayDate(value)}`}>
      <time dateTime={value}>{shortDate(value)}</time>
    </td>
  )
}

function DispatchCell({ fechas }: { fechas?: OrderLifecycleDates }) {
  const real = fechas?.fecha_despacho_real ?? null
  const planned = fechas?.fecha_despacho_planificada ?? null
  const value = real ?? planned
  if (!value) return <td className="orders-col-date is-empty" title="Despacho: no consta">—</td>
  return (
    <td
      className={`orders-col-date orders-col-dispatch${real ? ' is-real' : ''}`}
      title={`${real ? 'Despacho real' : 'Despacho planificado'}: ${displayDate(value)}`}
    >
      <time dateTime={value} aria-label={`${real ? 'Despacho real' : 'Despacho planificado'}: ${displayDate(value)}`}>{shortDate(value)}</time>
      {!real && <small className="is-planned">Plan.</small>}
    </td>
  )
}

function progressState(value: number) {
  if (value >= 99.95) return 'is-complete'
  if (value > 0) return 'is-progress'
  return 'is-zero'
}

function ProgressCell({ value }: { value: number }) {
  const clamped = Math.max(0, Math.min(value ?? 0, 100))
  return (
    <div className="table-progress">
      <strong className={progressState(clamped)}>{clamped.toFixed(1)}%</strong>
      <i aria-hidden="true"><b className={progressState(clamped)} style={{ width: `${clamped}%` }} /></i>
    </div>
  )
}

function CardProgress({ label, value, tone }: { label: string; value: number; tone: 'production' | 'warehouse' }) {
  const clamped = Math.max(0, Math.min(value ?? 0, 100))
  return (
    <div className={`orders-card__progress is-${tone}`}>
      <span>{label}</span>
      <strong>{clamped.toFixed(1)}%</strong>
      <i aria-hidden="true"><b style={{ width: `${clamped}%` }} /></i>
    </div>
  )
}

const previewDateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

function OrderCatalogPreview({ order, onClose, ordersReturnTo }: {
  order: OrderListItem
  onClose: () => void
  ordersReturnTo: string
}) {
  const dates = order.fechas
  const timeline = [
    ['Creación de la OT', dates?.fecha_creacion],
    ['Inicio de fabricación', dates?.fecha_inicio_fabricacion_configurada],
    ['Fin de fabricación', dates?.fecha_fin_fabricacion_configurada],
    ['Fin documental', dates?.fecha_termino_documental],
    [dates?.fecha_despacho_planificada && !dates.fecha_despacho_real ? 'Despacho planificado' : 'Despacho', dates?.fecha_despacho_real ?? dates?.fecha_despacho_planificada],
  ] as const
  return (
    <aside className="orders-preview" id="orders-preview" aria-labelledby="orders-preview-title">
      <header className="orders-preview__header">
        <span>OT {order.number}</span>
        <StatusBadge status={order.status} />
        <button type="button" className="button button--secondary" aria-label="Cerrar ficha de la OT" title="Cerrar ficha" onClick={onClose}><Icon name="close" /></button>
      </header>
      <h2 id="orders-preview-title">{order.description || 'Sin descripción registrada'}</h2>
      <p className="orders-preview__client">{order.client || 'Sin cliente'}</p>
      <section>
        {order.production_mode === 'SIMPLE' ? <p>Entregables terminados · {order.simple_summary?.done ?? 0} / {order.simple_summary?.total ?? 0}</p>
          : <CardProgress label="Avance de fabricación" value={order.progress.production} tone="production" />}
      </section>
      <section>
        <h3>Fechas de la orden</h3>
        <dl className="orders-preview__dates">{timeline.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ? <time dateTime={value}>{previewDateFormatter.format(new Date(`${value}T00:00:00Z`))}</time> : '—'}</dd>
          </div>
        ))}</dl>
      </section>
      {order.nota && <section className="orders-preview__note"><h3><Icon name="message" />Comentario de estado</h3><p>{order.nota.texto}</p></section>}
      <Link className="button button--primary" to={orderPath(order.number)} state={{ ordersReturnTo }}><Icon name="external" />Abrir detalle</Link>
    </aside>
  )
}

interface CatalogKpi {
  id: string
  label: string
  value: number
  filter: StatusFilter
  tone?: string
  dot?: boolean
}

function kpiShare(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : 0
}

function catalogKpis(summary: OrderCatalogSummary): CatalogKpi[] {
  return [
    {
      id: 'total', label: 'Todas', value: summary.total, filter: '',
    },
    {
      id: 'no-empezada', label: 'Por iniciar', value: summary.no_empezada, filter: 'No Empezado',
      tone: 'is-idle', dot: true,
    },
    {
      id: 'en-proceso', label: 'En proceso', value: summary.en_proceso,
      filter: 'En Proceso',
      tone: 'is-progress', dot: true,
    },
    {
      id: 'terminada', label: 'Terminadas', value: summary.terminado, filter: 'Terminado',
      tone: 'is-positive', dot: true,
    },
    {
      id: 'despachada', label: 'Despachadas', value: summary.despachado ?? 0, filter: 'Despachado',
      tone: 'is-positive', dot: true,
    },
    {
      id: 'anulada', label: 'Anuladas', value: summary.anulado ?? 0, filter: 'Anulado',
      tone: 'is-danger', dot: true,
    },
    {
      id: 'fuera-de-fecha', label: 'Fuera de fecha', value: summary.fuera_de_fecha,
      filter: 'fuera_de_fecha',
      tone: summary.fuera_de_fecha > 0 ? 'is-danger' : undefined,
      dot: summary.fuera_de_fecha > 0,
    },
  ]
}

export function OrdersPage() {
  const [params, setParams] = useSearchParams()
  const [preferredView, setPreferredView] = useState(preferredOrdersView)
  const { page, search, status, startFrom, startTo, view } = ordersListState(params, preferredView)
  const pageSize = view === 'table' ? LIST_PAGE_SIZE : CARDS_PAGE_SIZE
  const returnState = { ordersReturnTo: `/orders${params.size ? `?${params}` : ''}` }
  const canCreateOt = useCan('ot.create')
  const canEditNotes = useCan('ot.note.edit')
  const memoryKey = `orders:${JSON.stringify([page, pageSize, view, search, status, startFrom, startTo])}`
  const [orders, setOrders] = useState<OrderListItem[]>(() => recall<RememberedOrders>(memoryKey)?.data ?? [])
  const [meta, setMeta] = useState<PageMeta | null>(() => recall<RememberedOrders>(memoryKey)?.meta ?? null)
  const [summary, setSummary] = useState<OrderCatalogSummary | null>(() => recall<RememberedOrders>(memoryKey)?.summary ?? null)
  const [searchInput, setSearchInput] = useState(search)
  const [reloadKey, setReloadKey] = useState(0)
  const queryKey = JSON.stringify([page, pageSize, view, search, status, startFrom, startTo, reloadKey])
  const [settledQuery, setSettledQuery] = useState<string | null>(() => recall(memoryKey) ? queryKey : null)
  const [error, setError] = useState<Error | null>(null)
  const loading = settledQuery !== queryKey
  const [previewId, setPreviewId] = useState<number | null>(null)
  const previewTrigger = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { setSearchInput(search) }, [search])

  function updateQuery(changes: Record<string, string | number>, replace = false) {
    setPreviewId(null)
    setParams((current) => {
      const next = new URLSearchParams(current)
      Object.entries(changes).forEach(([key, value]) => {
        if (value === '' || (key === 'page' && value === 1)) next.delete(key)
        else next.set(key, String(value))
      })
      return next
    }, { replace })
  }

  function changeView(next: OrdersView) {
    setPreferredView(next)
    saveOrdersView(next)
    updateQuery({ view: next, page: 1 })
  }

  function applyNote(orderId: number, note: OrderNote | null) {
    setOrders((current) => current.map((order) => (
      order.id === orderId ? { ...order, nota: note } : order
    )))
  }

  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    const remembered = recall<RememberedOrders>(memoryKey)
    if (remembered) {
      setOrders(remembered.data)
      setMeta(remembered.meta)
      setSummary(remembered.summary)
      setSettledQuery(queryKey)
    }
    getOrders({ page, pageSize, search, status, startFrom, startTo, includeOperational: view === 'table' }, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return
        remember<RememberedOrders>(memoryKey, { data: response.data, meta: response.meta, summary: response.summary })
        setOrders(response.data)
        setMeta(response.meta)
        setSummary(response.summary)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || (reason instanceof DOMException && reason.name === 'AbortError')) return
        setError(reason instanceof Error
          ? reason
          : new Error('Ocurrió un error inesperado al cargar las órdenes.'))
      })
      .finally(() => { if (!controller.signal.aborted) setSettledQuery(queryKey) })
    return () => controller.abort()
  }, [page, pageSize, view, search, status, startFrom, startTo, queryKey])

  const recentOrders = orders
  const previewOrder = view === 'table' ? recentOrders.find(order => order.id === previewId) : undefined
  const hasCompletePieces = Boolean(previewOrder && recentOrders.some(order => (order.operational?.pieces?.complete ?? 0) > 0))

  function openPreview(id: number, trigger: HTMLButtonElement | null) {
    previewTrigger.current = trigger
    setPreviewId(id)
  }

  function clickPreviewRow(event: MouseEvent<HTMLTableRowElement>, id: number) {
    if (!(event.target instanceof Element) || event.target.closest('a, button, form, [role="dialog"], .order-note')) return
    if (window.getSelection()?.toString()) return
    openPreview(id, event.currentTarget.querySelector('.orders-row-preview'))
  }

  function closePreview() {
    setPreviewId(null)
    previewTrigger.current?.focus({ preventScroll: true })
  }

  function applyStatus(next: StatusFilter) {
    updateQuery({ status: status === next ? '' : next, page: 1 })
  }

  function changePage(next: number) {
    if (window.scrollY > 0) window.scrollTo({ top: 0 })
    updateQuery({ page: next, status })
  }

  const activeKpiLabel = summary
    ? catalogKpis(summary).find((kpi) => kpi.filter === status)?.label ?? ''
    : ''

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    updateQuery({ search: searchInput.trim(), page: 1 })
  }

  function clearSearch() {
    setSearchInput('')
    updateQuery({ search: '', page: 1 })
  }

  function clearDateRange() {
    updateQuery({ start_from: '', start_to: '', page: 1 })
  }

  function resetFilters() {
    setSearchInput('')
    updateQuery({ status: '', search: '', start_from: '', start_to: '', page: 1 })
  }

  const hasActiveFilters = Boolean(status || search || startFrom || startTo)

  return (
    <div className="page orders-page" aria-labelledby="orders-title">
      <ModuleHeader title="Catálogo de órdenes de trabajo" id="orders-title" description={moduleDescription('/orders')} className="orders-header"
        actions={canCreateOt && <Link className="button button--primary" to="/orders/new" state={returnState}>+ Nueva OT</Link>} />
      {!error && summary && (
        <section className="orders-catalog-kpis" aria-label="Resumen del catálogo de órdenes" aria-busy={loading || undefined}>
          {catalogKpis(summary).map((kpi) => {
            const selected = status === kpi.filter
            return (
              <button
                key={kpi.id}
                type="button"
                className={`${kpi.tone ?? ''} ${selected ? 'is-selected' : ''}`}
                aria-label={`${kpi.label}, ${kpi.value}`}
                aria-pressed={selected}
                onClick={() => applyStatus(kpi.filter)}
              >
                <span className="orders-catalog-kpis__label">{kpi.dot && <i aria-hidden="true" />}{kpi.label}</span>
                <strong aria-hidden="true"><AnimatedNumber value={kpi.value} duration={450} /></strong>
                <span className="orders-catalog-kpis__share" aria-hidden="true">
                  <span className="orders-catalog-kpis__meter"><b style={{ width: `${kpiShare(kpi.value, summary.total)}%` }} /></span>
                  <small>{kpi.id === 'total' ? 'en el catálogo' : `${kpiShare(kpi.value, summary.total)}% del total`}</small>
                </span>
              </button>
            )
          })}
        </section>
      )}

      <section className="workspace-panel orders-panel" aria-label="Catálogo de órdenes de trabajo">
        <header className="orders-catalog-header">
          <form className="orders-search-form" onSubmit={submitSearch} role="search">
            <label className="toolbar-search">
              <Icon name="search" />
              <input
                type="text"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por OT, cliente o descripción"
                maxLength={100}
                aria-label="Buscar órdenes de trabajo"
              />
              {searchInput && (
                <button type="button" className="orders-search__clear" onClick={clearSearch} aria-label="Limpiar búsqueda" title="Limpiar búsqueda">
                  <Icon name="close" />
                </button>
              )}
            </label>
            <button className="button button--primary" type="submit">Buscar</button>
          </form>

          <ContextFilterPanel context="Órdenes de trabajo" active={Boolean(status || startFrom || startTo)}>
            <div className="orders-date-range" role="group" aria-label="Filtrar por fecha de inicio">
              <span className="orders-date-range__legend">Inicio OT</span>
              <label className="orders-date-range__field">
                <span>Desde</span>
                <input
                  type="date"
                  value={startFrom}
                  max={startTo || undefined}
                  onChange={(event) => updateQuery({ start_from: event.target.value, page: 1 }, true)}
                />
              </label>
              <label className="orders-date-range__field">
                <span>Hasta</span>
                <input
                  type="date"
                  value={startTo}
                  min={startFrom || undefined}
                  onChange={(event) => updateQuery({ start_to: event.target.value, page: 1 }, true)}
                />
              </label>
              {(startFrom || startTo) && (
                <button
                  type="button"
                  className="orders-date-range__clear"
                  onClick={clearDateRange}
                  aria-label="Limpiar el filtro de fechas"
                  title="Limpiar fechas"
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
          </ContextFilterPanel>
          <div className="orders-view-toggle" role="group" aria-label="Cambiar vista">
            <button type="button" className={view === 'table' ? 'is-active' : ''} aria-pressed={view === 'table'} onClick={() => changeView('table')}><Icon name="menu" /> Lista</button>
            <button type="button" className={view === 'cards' ? 'is-active' : ''} aria-pressed={view === 'cards'} onClick={() => changeView('cards')}><Icon name="dashboard" /> Tarjetas</button>
          </div>
        </header>

        {hasActiveFilters && (
          <div className="orders-active-filters" aria-label="Filtros activos">
            <span className="orders-active-filters__label"><Icon name="filter" /> Filtros activos</span>
            <div className="orders-active-filters__chips">
              {status && (
                <button type="button" onClick={() => applyStatus('')} aria-label={`Quitar filtro ${activeKpiLabel}`}>
                  Estado · {activeKpiLabel}<Icon name="close" />
                </button>
              )}
              {search && (
                <button type="button" onClick={clearSearch} aria-label={`Quitar búsqueda ${search}`}>
                  Búsqueda · {search}<Icon name="close" />
                </button>
              )}
              {(startFrom || startTo) && (
                <button type="button" onClick={clearDateRange} aria-label="Quitar rango de fecha de inicio">
                  Inicio · {startFrom ? displayDate(startFrom) : 'sin límite'} – {startTo ? displayDate(startTo) : 'sin límite'}<Icon name="close" />
                </button>
              )}
            </div>
            <button type="button" className="orders-active-filters__reset" onClick={resetFilters}>Restablecer</button>
          </div>
        )}

        {loading && <div className="table-placeholder"><SkeletonTable rows={10} /></div>}

        {!loading && error && <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && recentOrders.length === 0 && (
          <EmptyState
            icon={hasActiveFilters ? 'search' : 'orders'}
            title={hasActiveFilters ? 'Sin resultados' : 'No hay órdenes para mostrar'}
            message={hasActiveFilters
              ? 'No hay órdenes que coincidan con los filtros aplicados.'
              : 'No se encontraron órdenes registradas en el catálogo.'}
            action={hasActiveFilters
              ? <button type="button" className="button button--secondary" onClick={resetFilters}>Restablecer filtros</button>
              : undefined}
          />
        )}

        {!loading && !error && recentOrders.length > 0 && view === 'cards' && (
          <div className="orders-grid" aria-label="Catálogo de órdenes">
            {recentOrders.map((order) => (
              <Link className="orders-card" to={orderPath(order.number)} state={returnState} key={order.id}>
                <div className="orders-card__top">
                  <strong>{order.number}</strong>
                  <StatusBadge status={order.status} />
                </div>
                <b>{order.client || 'Sin cliente'}</b>
                <p>{order.description || 'Sin descripción registrada'}</p>
                <div className="orders-card__bars">
                  {order.production_mode === 'SIMPLE' ? <p>Seguimiento simple · {order.simple_summary?.done ?? 0} / {order.simple_summary?.total ?? 0} entregables terminados</p> : <CardProgress label="Fabricación" value={order.progress.production} tone="production" />}
                </div>
                <div className="orders-card__foot">
                  <span title="Término declarado en el documento que originó la OT">Fin doc. {displayDate(order.fechas?.fecha_termino_documental ?? null)}</span>
                  <span title="Día en que se declaró terminada la producción">Fin fab. {displayDate(order.fechas?.fecha_fin_fabricacion_real ?? null)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {!loading && !error && recentOrders.length > 0 && view === 'table' && (
          <div className={`orders-catalog-list${previewOrder ? ' has-preview' : ''}`}
            onKeyDown={event => {
              if (previewOrder && event.key === 'Escape' && !event.defaultPrevented && !(event.target instanceof Element && event.target.closest('.order-note'))) closePreview()
            }}>
          <div key={page} className="data-table-scroll orders-catalog-scroll" role="region" tabIndex={0} aria-label="Tabla de órdenes; desplázate horizontalmente para consultar todas las columnas">
            <table className={`data-table orders-table${previewOrder ? ' orders-table--operational' : ''}${hasCompletePieces ? ' has-complete-pieces' : ''}`} aria-label="Catálogo de órdenes de trabajo">
              <colgroup>
                <col className="orders-table__col-ot" />
                {!previewOrder && <col className="orders-table__col-client" />}
                <col className="orders-table__col-description" />
                {previewOrder ? <>
                  <col className="orders-table__col-metric orders-table__col-metric--lots" />
                  <col className="orders-table__col-metric orders-table__col-metric--elements" />
                  <col className="orders-table__col-metric orders-table__col-metric--personnel" />
                  {pieceColumns.map(([key]) => <col key={key} className={`orders-table__col-metric orders-table__col-metric--${key}`} />)}
                  {hasCompletePieces && <col className="orders-table__col-metric" />}
                </> : <>
                  {['creation', 'start', 'finish', 'document', 'dispatch'].map(key =>
                    <col key={key} className={`orders-table__col-date orders-table__col-date--${key}`} />)}
                  <col className="orders-table__col-progress" />
                </>}
                <col className="orders-table__col-status" />
              </colgroup>
              <thead>
                <tr className="orders-table__columns">
                  <th className="col-ot" scope="col" aria-sort="descending" title="De la OT más reciente a la más antigua">OT</th>
                  {!previewOrder && <th className="orders-col-client" scope="col">Cliente</th>}
                  <th className="orders-col-desc" scope="col">Descripción</th>
                  {previewOrder ? <>
                    <th className="orders-col-metric orders-col-metric--lots" scope="col">Lotes</th>
                    <th className="orders-col-metric" scope="col" title="Elementos completos / total">Elementos</th>
                    <th className="orders-col-metric orders-col-metric--personnel" scope="col" title="Personal asignado">Personal</th>
                    {pieceColumns.map(([key, label]) => <th key={key} className={`orders-col-metric orders-col-metric--${key}`} scope="col" title={`${label} · piezas`}>{label}</th>)}
                    {hasCompletePieces && <th className="orders-col-metric" scope="col" title="Piezas en estado Completo">Completo</th>}
                  </> : <>
                  <th className="orders-col-date" scope="col" title="Inicio declarado en el documento de origen de la OT.">Creación</th>
                  <th className="orders-col-date" scope="col" title="Fecha del primer avance registrado en fabricación.">Inicio fab.</th>
                  <th className="orders-col-date" scope="col" title="Día en que se declaró terminada la producción de la OT.">Fin fab.</th>
                  <th className="orders-col-date" scope="col" title="Término declarado en el documento que originó la OT. Una reprogramación no lo cambia.">Fin doc.</th>
                  <th className="orders-col-date" scope="col" title="Despacho real si ya ocurrió; si no, el planificado.">Despacho</th>
                  <th className="orders-col-progress" scope="col" title="Avance de fabricación ponderado por peso.">Comp.</th>
                  </>}
                  <th className="col-status" scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>{recentOrders.map((order) => {
                const fechas = order.fechas
                const metrics = order.operational
                return (
                  <tr key={order.id} className={previewId === order.id ? 'is-previewed' : undefined} onClick={event => clickPreviewRow(event, order.id)}>
                    <th scope="row" className="col-ot"><Link to={orderPath(order.number)} state={returnState} title={`Abrir OT ${order.number}`}>{order.number}</Link></th>
                    {!previewOrder && <td className="orders-col-client" title={order.client || undefined}>{order.client || '—'}</td>}
                    <td className="orders-col-desc">
                      <button type="button" className="orders-row-preview" title={order.description || undefined}
                        aria-label={`Ver ficha de la OT ${order.number}${order.description ? `: ${order.description}` : ''}`}
                        aria-expanded={previewId === order.id} aria-controls={previewId === order.id ? 'orders-preview' : undefined}
                        onClick={event => openPreview(order.id, event.currentTarget)}>{order.description || '—'}</button>
                      {order.client && <small className="orders-row-client" title={order.client} aria-hidden={!previewOrder || undefined}>{order.client}</small>}
                    </td>
                    {previewOrder ? <>
                      <td className="orders-col-metric orders-col-metric--lots">{order.production_mode === 'SIMPLE' ? '—' : displayCount(metrics?.lots)}</td>
                      <td className="orders-col-metric" title={order.production_mode === 'SIMPLE' ? 'Entregables terminados / total' : 'Elementos completos / total'}>
                        {metrics ? `${displayCount(metrics.completed)} / ${displayCount(metrics.elements)}` : '—'}
                      </td>
                      <td className="orders-col-metric orders-col-metric--personnel">{displayCount(metrics?.personnel)}</td>
                      {pieceColumns.map(([key]) => <td key={key} className={`orders-col-metric orders-col-metric--${key}`}
                        data-has-pieces={(metrics?.pieces?.[key] ?? 0) > 0 || undefined}>{displayCount(metrics?.pieces?.[key])}</td>)}
                      {hasCompletePieces && <td className="orders-col-metric">{displayCount(metrics?.pieces?.complete)}</td>}
                    </> : <>
                    <DateCell value={fechas?.fecha_creacion ?? null} meaning="Creación en el MES" />
                    <DateCell value={fechas?.fecha_inicio_fabricacion_configurada ?? null} meaning="Inicio de fabricación configurado" />
                    <DateCell value={fechas?.fecha_fin_fabricacion_configurada ?? null} meaning="Término de fabricación configurado" />
                    <DateCell
                      value={fechas?.fecha_termino_documental ?? null}
                      meaning={fechas?.fecha_termino_documental_incierta
                        ? 'Término del documento (incierto: la OT ya estaba reprogramada cuando se guardó)'
                        : 'Término del documento'}
                    />
                    <DispatchCell fechas={fechas} />
                    <td className="orders-col-progress">{order.production_mode === 'SIMPLE' ? <span title="Entregables terminados · seguimiento simple">{order.simple_summary?.done ?? 0} / {order.simple_summary?.total ?? 0}<small className="data-table__sub">Simple</small></span> : <ProgressCell value={order.progress.production} />}</td>
                    </>}
                    <td className="col-status">
                      <span className="orders-status">
                        <StatusBadge status={order.status} />
                        <OrderNoteIndicator
                          orderId={order.id}
                          orderNumber={order.number}
                          note={order.nota}
                          canEdit={canEditNotes}
                          onSaved={(note) => applyNote(order.id, note)}
                        />
                      </span>
                    </td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
          {previewOrder && <OrderCatalogPreview order={previewOrder} onClose={closePreview} ordersReturnTo={returnState.ordersReturnTo} />}
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="workspace-pagination" aria-label="Paginación de órdenes">
            <span>Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong> · {(meta.page - 1) * meta.page_size + 1}–{Math.min(meta.page * meta.page_size, meta.total)} de {meta.total} OT</span>
            <div>
              <button type="button" className="button button--secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} />Anterior</button>
              <button type="button" className="button button--secondary" disabled={page >= meta.total_pages} onClick={() => changePage(page + 1)}>Siguiente<Icon name="chevron" /></button>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
