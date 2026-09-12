import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getOrders, type OrderCatalogSummary } from './api'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import type { OrderListItem } from './types'
import type { PageMeta } from '../../shared/types'
import { useCan } from '../../shared/session'
import { orderPath } from './orderRef'

const PAGE_SIZE = 25

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : '—'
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

/**
 * Filtro de estado del catálogo. El valor viaja tal cual al backend como
 * `status`: los tres primeros son el estado de la OT y `fuera_de_fecha` es la
 * regla de negocio (en proceso + término vencido) que ya cuenta el KPI, no un
 * estado almacenado.
 */
type StatusFilter = '' | 'No Empezado' | 'En Proceso' | 'Terminado' | 'fuera_de_fecha'

/** Un KPI de la tira: su número, su texto y el filtro que aplica al pulsarlo. */
interface CatalogKpi {
  id: string
  label: string
  value: number
  hint: string
  filter: StatusFilter
  /** Clases de tono que ya usaba la tira; el filtro no las cambia. */
  tone?: string
  dot?: boolean
}

function catalogKpis(summary: OrderCatalogSummary): CatalogKpi[] {
  return [
    {
      id: 'total', label: 'Total OT', value: summary.total,
      hint: 'Catálogo completo', filter: '', tone: 'summary-cell--dark',
    },
    {
      id: 'no-empezada', label: 'No empezada', value: summary.no_empezada,
      hint: 'Sin fabricación iniciada', filter: 'No Empezado',
    },
    {
      id: 'en-proceso', label: 'En proceso', value: summary.en_proceso,
      hint: 'Fabricación en curso', filter: 'En Proceso',
      tone: 'is-active', dot: true,
    },
    {
      id: 'terminada', label: 'Terminada', value: summary.terminado,
      hint: 'Fabricación completada', filter: 'Terminado',
      tone: 'is-positive', dot: true,
    },
    {
      id: 'fuera-de-fecha', label: 'Fuera de fecha', value: summary.fuera_de_fecha,
      hint: summary.fuera_de_fecha > 0 ? 'En proceso y vencidas' : 'Al día',
      filter: 'fuera_de_fecha',
      tone: summary.fuera_de_fecha > 0 ? 'is-danger' : undefined,
      dot: summary.fuera_de_fecha > 0,
    },
  ]
}

export function OrdersPage() {
  const canCreateOt = useCan('ot.create')
  const [orders, setOrders] = useState<OrderListItem[]>([])
  const [meta, setMeta] = useState<PageMeta | null>(null)
  const [summary, setSummary] = useState<OrderCatalogSummary | null>(null)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [startFrom, setStartFrom] = useState('')
  const [startTo, setStartTo] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [view, setView] = useState<'cards' | 'table'>('table')
  const [status, setStatus] = useState<StatusFilter>('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrders({ page, pageSize: PAGE_SIZE, search, status, startFrom, startTo }, controller.signal)
      .then((response) => {
        setOrders(response.data)
        setMeta(response.meta)
        setSummary(response.summary)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error
          ? reason
          : new Error('Ocurrió un error inesperado al cargar las órdenes.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [page, search, status, startFrom, startTo, reloadKey])

  const recentOrders = useMemo(
    () => [...orders].sort((left, right) => right.id - left.id),
    [orders],
  )

  /**
   * Un KPI es un filtro excluyente: volver a pulsar el activo (o pulsar
   * «Total OT») lo quita. La búsqueda y el rango de fechas no se tocan: se
   * combinan, que es lo que el usuario espera al acotar sobre lo que ya
   * estaba viendo.
   */
  function applyStatus(next: StatusFilter) {
    setStatus((current) => (current === next ? '' : next))
    setPage(1)
  }

  const activeKpiLabel = summary
    ? catalogKpis(summary).find((kpi) => kpi.filter === status)?.label ?? ''
    : ''

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  function clearSearch() {
    setSearchInput('')
    setSearch('')
    setPage(1)
  }

  return (
    <div className="page orders-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Órdenes de trabajo</h1>
          <p className="page-subtitle">Fabricación y abastecimiento de cada OT, de la más reciente a la más antigua</p>
        </div>
        {canCreateOt && <Link className="button button--primary" to="/orders/new">+ Nueva OT</Link>}
      </header>

      {summary && (
        <section className="summary-strip orders-kpis" aria-label="Resumen del catálogo de órdenes">
          {/* Cada KPI filtra el listado. Los números NO cambian al filtrar:
              los cuenta el backend sobre todo el catálogo y siguen siendo la
              referencia contra la que se compara lo que se está viendo. */}
          {catalogKpis(summary).map((kpi) => {
            const selected = status === kpi.filter
            return (
              <button
                key={kpi.id}
                type="button"
                className={`summary-cell summary-cell--filter ${kpi.tone ?? ''} ${selected ? 'is-selected' : ''}`}
                aria-pressed={selected}
                onClick={() => applyStatus(kpi.filter)}
              >
                <span>{kpi.dot && <i aria-hidden="true" />}{kpi.label}</span>
                <strong>{kpi.value}</strong>
                <small>{kpi.hint}</small>
              </button>
            )
          })}
        </section>
      )}

      {status !== '' && (
        <p className="orders-filter-note" role="status">
          Mostrando solo <strong>{activeKpiLabel}</strong>
          {search && <> · búsqueda «{search}»</>}
          <button type="button" className="orders-filter-note__clear" onClick={() => applyStatus('')}>
            <Icon name="close" /> Quitar filtro
          </button>
        </p>
      )}

      <section className="workspace-panel orders-panel" aria-label="Órdenes de trabajo">
        <div className="workspace-toolbar orders-toolbar">
          <form className="toolbar-group orders-search-form" onSubmit={submitSearch} role="search">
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

          {/* Rango sobre la fecha de inicio de la OT. En una sola línea, a la
              misma altura que el buscador y el conmutador de vista: apilar la
              etiqueta sobre el campo lo dejaba descolgado del resto. */}
          <div className="orders-date-range" role="group" aria-label="Filtrar por fecha de inicio">
            <label className="orders-date-range__field">
              <span>Desde</span>
              <input
                type="date"
                value={startFrom}
                max={startTo || undefined}
                onChange={(event) => { setStartFrom(event.target.value); setPage(1) }}
              />
            </label>
            <label className="orders-date-range__field">
              <span>Hasta</span>
              <input
                type="date"
                value={startTo}
                min={startFrom || undefined}
                onChange={(event) => { setStartTo(event.target.value); setPage(1) }}
              />
            </label>
            {(startFrom || startTo) && (
              <button
                type="button"
                className="orders-date-range__clear"
                onClick={() => { setStartFrom(''); setStartTo(''); setPage(1) }}
                aria-label="Limpiar el filtro de fechas"
                title="Limpiar fechas"
              >
                <Icon name="close" />
              </button>
            )}
          </div>

          <div className="orders-view-toggle" role="group" aria-label="Cambiar vista">
            <button type="button" className={view === 'table' ? 'is-active' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}><Icon name="menu" /> Lista</button>
            <button type="button" className={view === 'cards' ? 'is-active' : ''} aria-pressed={view === 'cards'} onClick={() => setView('cards')}><Icon name="dashboard" /> Tarjetas</button>
          </div>
        </div>

        {loading && <div className="table-placeholder"><SkeletonTable rows={10} /></div>}

        {!loading && error && <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && recentOrders.length === 0 && (
          <EmptyState
            icon={search || status ? 'search' : 'orders'}
            title={search || status ? 'Sin resultados' : 'No hay órdenes para mostrar'}
            message={status && search
              ? `Ninguna orden ${activeKpiLabel.toLowerCase()} coincide con “${search}”.`
              : status
                ? `No hay órdenes en el estado ${activeKpiLabel.toLowerCase()} con los filtros aplicados.`
                : search
                  ? `Ninguna orden coincide con “${search}”.`
                  : 'No se encontraron órdenes registradas en el catálogo.'}
            action={status
              ? <button type="button" className="button button--secondary" onClick={() => applyStatus('')}>Quitar el filtro de estado</button>
              : search
                ? <button type="button" className="button button--secondary" onClick={clearSearch}>Limpiar búsqueda</button>
                : undefined}
          />
        )}

        {!loading && !error && recentOrders.length > 0 && view === 'cards' && (
          <div className="orders-grid" aria-label="Órdenes ordenadas por antigüedad">
            {recentOrders.map((order) => (
              <Link className="orders-card" to={orderPath(order.number)} key={order.id}>
                <div className="orders-card__top">
                  <strong>{order.number}</strong>
                  <StatusBadge status={order.status} />
                </div>
                <b>{order.client || 'Sin cliente'}</b>
                <p>{order.description || 'Sin descripción registrada'}</p>
                <div className="orders-card__bars">
                  <CardProgress label="Fabricación" value={order.progress.production} tone="production" />
                  <CardProgress label="Abastecimiento" value={order.progress.warehouse} tone="warehouse" />
                </div>
                <div className="orders-card__foot">
                  <span title="Inicio declarado en el documento de origen">Inicio doc. {displayDate(order.dates.doc_start)}</span>
                  <span title="Término comprometido en el documento de origen">Compromiso {displayDate(order.dates.doc_commitment)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {!loading && !error && recentOrders.length > 0 && view === 'table' && (
          <div className="data-table-scroll">
            <table className="data-table orders-table">
              <thead><tr><th className="col-ot" scope="col">OT</th><th className="orders-col-client" scope="col">Cliente</th><th className="orders-col-desc" scope="col">Descripción</th><th className="col-date" scope="col" title="Fecha de inicio declarada en el documento que originó la OT. No es el inicio real de fabricación.">Inicio doc.</th><th className="col-date" scope="col" title="Fecha de término comprometida en el documento que originó la OT.">Compromiso</th><th className="col-progress" scope="col">Fabricación</th><th className="col-progress" scope="col">Abastecimiento</th><th className="col-status" scope="col">Estado</th></tr></thead>
              <tbody>{recentOrders.map((order) => (
                <tr key={order.id}>
                  <th scope="row" className="col-ot"><Link to={orderPath(order.number)} title={`Abrir OT ${order.number}`}>{order.number}<Icon name="chevron" /></Link></th>
                  <td className="orders-col-client" title={order.client || undefined}>{order.client || '—'}</td>
                  <td className="orders-col-desc" title={order.description || undefined}>{order.description || '—'}</td>
                  <td className="col-date">{displayDate(order.dates.doc_start)}</td>
                  <td className="col-date">{displayDate(order.dates.doc_commitment)}</td>
                  <td className="col-progress"><ProgressCell value={order.progress.production} /></td>
                  <td className="col-progress"><ProgressCell value={order.progress.warehouse} /></td>
                  <td className="col-status"><StatusBadge status={order.status} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="workspace-pagination" aria-label="Paginación de órdenes">
            <span>Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong> · {meta.total} órdenes</span>
            <div>
              <button type="button" className="button button--secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} />Anterior</button>
              <button type="button" className="button button--secondary" disabled={page >= meta.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente<Icon name="chevron" /></button>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
