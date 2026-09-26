import { useEffect, useState, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link, useLocation } from 'react-router-dom'
import { getOrders, type OrderCatalogSummary } from './api'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import type { OrderLifecycleDates, OrderListItem, OrderNote } from './types'
import type { PageMeta } from '../../shared/types'
import { useCan } from '../../shared/session'
import { orderPath } from './orderRef'
import { OrderNoteIndicator } from './components/OrderNoteIndicator'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'

const PAGE_SIZE = 25

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : '—'
}

const shortDateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC',
})

/** `dd/mm/aa`: cinco columnas de fecha caben sin desplazar la tabla. */
function shortDate(value: string) {
  return shortDateFormatter.format(new Date(`${value}T00:00:00Z`))
}

/** Una fecha del ciclo: corta en la celda, completa y con su significado en el título. */
function DateCell({ value, meaning }: { value: string | null; meaning: string }) {
  if (!value) return <td className="orders-col-date is-empty" title={`${meaning}: no consta`}>—</td>
  return (
    <td className="orders-col-date" title={`${meaning}: ${displayDate(value)}`}>
      <time dateTime={value}>{shortDate(value)}</time>
    </td>
  )
}

/**
 * Despacho real si ya ocurrió; si no, el planificado. Son dos conceptos
 * distintos y la celda lo dice: una fecha prevista nunca se ve igual que una
 * que ya pasó.
 */
function DispatchCell({ fechas }: { fechas?: OrderLifecycleDates }) {
  const real = fechas?.fecha_despacho_real ?? null
  const planned = fechas?.fecha_despacho_planificada ?? null
  const value = real ?? planned
  if (!value) return <td className="orders-col-date is-empty" title="Despacho: no consta">—</td>
  return (
    <td
      className="orders-col-date orders-col-dispatch"
      title={`${real ? 'Despacho real' : 'Despacho planificado'}: ${displayDate(value)}`}
    >
      <time dateTime={value}>{shortDate(value)}</time>
      <small className={real ? 'is-real' : 'is-planned'}>{real ? 'Real' : 'Plan.'}</small>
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
  const location = useLocation()
  const initialSearch = new URLSearchParams(location.search).get('search')?.trim() ?? ''
  const canCreateOt = useCan('ot.create')
  // Contexto operativo editable desde la fila; no es editar la OT.
  const canEditNotes = useCan('ot.note.edit')
  const [orders, setOrders] = useState<OrderListItem[]>([])
  const [meta, setMeta] = useState<PageMeta | null>(null)
  const [summary, setSummary] = useState<OrderCatalogSummary | null>(null)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [startFrom, setStartFrom] = useState('')
  const [startTo, setStartTo] = useState('')
  const [search, setSearch] = useState(initialSearch)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [view, setView] = useState<'cards' | 'table'>('table')
  const [status, setStatus] = useState<StatusFilter>('')

  useEffect(() => {
    const term = new URLSearchParams(location.search).get('search')?.trim() ?? ''
    setSearchInput(term)
    setSearch(term)
    setPage(1)
  }, [location.search])

  /** La nota guardada sustituye a la de su fila, sin recargar el listado. */
  function applyNote(orderId: number, note: OrderNote | null) {
    setOrders((current) => current.map((order) => (
      order.id === orderId ? { ...order, nota: note } : order
    )))
  }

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

  // El backend pagina y ordena por el número público de OT (AAAA-NNNN).
  // Reordenar aquí por la PK interna rompe esa secuencia cuando las OTs se
  // importan fuera de orden, por ejemplo colocando 2026-0097 antes de 0101.
  const recentOrders = orders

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

  function clearDateRange() {
    setStartFrom('')
    setStartTo('')
    setPage(1)
  }

  function resetFilters() {
    setStatus('')
    setSearchInput('')
    setSearch('')
    setStartFrom('')
    setStartTo('')
    setPage(1)
  }

  const hasActiveFilters = Boolean(status || search || startFrom || startTo)

  return (
    <div className="page orders-page" aria-labelledby="orders-title">
      <header className="page-header orders-header">
        <div>
          <h1 className="page-title" id="orders-title">Órdenes de trabajo</h1>
          <p className="page-subtitle">{moduleDescription('/orders')}</p>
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

      <section className="workspace-panel orders-panel" aria-labelledby="orders-catalog-title">
        <header className="orders-catalog-header">
          <div className="orders-catalog-heading">
            <h2 id="orders-catalog-title">Catálogo operativo</h2>
            <p aria-live="polite">
              {loading
                ? 'Actualizando catálogo…'
                : meta
                  ? <><strong>{meta.total}</strong> {meta.total === 1 ? 'orden encontrada' : 'órdenes encontradas'}</>
                  : 'Consulta operativa de órdenes'}
            </p>
          </div>

          <div className="orders-toolbar" aria-label="Buscar y filtrar órdenes">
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
                  onClick={clearDateRange}
                  aria-label="Limpiar el filtro de fechas"
                  title="Limpiar fechas"
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
            </ContextFilterPanel>
          </div>

          <div className="orders-view-toggle" role="group" aria-label="Cambiar vista">
            <button type="button" className={view === 'table' ? 'is-active' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}><Icon name="menu" /> Lista</button>
            <button type="button" className={view === 'cards' ? 'is-active' : ''} aria-pressed={view === 'cards'} onClick={() => setView('cards')}><Icon name="dashboard" /> Tarjetas</button>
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
              <Link className="orders-card" to={orderPath(order.number)} key={order.id}>
                <div className="orders-card__top">
                  <strong>{order.number}</strong>
                  <StatusBadge status={order.status} />
                </div>
                <b>{order.client || 'Sin cliente'}</b>
                <p>{order.description || 'Sin descripción registrada'}</p>
                <div className="orders-card__bars">
                  <CardProgress label="Fabricación" value={order.progress.production} tone="production" />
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
          <div className="data-table-scroll" role="region" tabIndex={0} aria-label="Tabla de órdenes; desplázate horizontalmente para consultar todas las columnas">
            <table className="data-table orders-table" aria-label="Catálogo de órdenes de trabajo">
              <colgroup>
                <col className="orders-table__col-ot" />
                <col className="orders-table__col-client" />
                <col className="orders-table__col-description" />
                <col className="orders-table__col-date" span={5} />
                <col className="orders-table__col-progress" />
                <col className="orders-table__col-status" />
              </colgroup>
              <thead>
                <tr className="orders-table__groups">
                  <th scope="colgroup" colSpan={3}>Identificación</th>
                  <th className="orders-table__timeline" scope="colgroup" colSpan={5}>Cronograma</th>
                  <th scope="colgroup" colSpan={2}>Seguimiento</th>
                </tr>
                <tr className="orders-table__columns">
                  <th className="col-ot" scope="col">OT</th>
                  <th className="orders-col-client" scope="col">Cliente</th>
                  <th className="orders-col-desc" scope="col">Descripción</th>
                  <th className="orders-col-date" scope="col" title="Inicio declarado en el documento de origen de la OT.">Creación</th>
                  <th className="orders-col-date" scope="col" title="Fecha del primer avance registrado en fabricación.">Inicio fab.</th>
                  <th className="orders-col-date" scope="col" title="Día en que se declaró terminada la producción de la OT.">Fin fab.</th>
                  <th className="orders-col-date" scope="col" title="Término declarado en el documento que originó la OT. Una reprogramación no lo cambia.">Fin doc.</th>
                  <th className="orders-col-date" scope="col" title="Despacho real si ya ocurrió; si no, el planificado.">Despacho</th>
                  <th className="orders-col-progress" scope="col" title="Avance de fabricación ponderado por peso.">Fab.</th>
                  <th className="col-status" scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>{recentOrders.map((order) => {
                const fechas = order.fechas
                return (
                  <tr key={order.id}>
                    <th scope="row" className="col-ot"><Link to={orderPath(order.number)} title={`Abrir OT ${order.number}`}>{order.number}<Icon name="chevron" /></Link></th>
                    <td className="orders-col-client" title={order.client || undefined}>{order.client || '—'}</td>
                    <td className="orders-col-desc" title={order.description || undefined}>{order.description || '—'}</td>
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
                    <td className="orders-col-progress"><ProgressCell value={order.progress.production} /></td>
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
