import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link } from 'react-router-dom'
import { Icon } from '../../shared/ui/Icon'
import { ModuleHeader } from '../../shared/ui/ModuleHeader'
import { ModuleKpis } from '../../shared/ui/ModuleKpis'
import { RowActionMenu } from '../../shared/ui/RowActionMenu'
import { FilterMenu } from '../../shared/ui/FilterMenu'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { useTablistKeys, tabStop } from '../../shared/ui/useTablistKeys'
import { useCan } from '../../shared/session'
import { listRequirements } from './api'
import { STATUS_LABELS, TYPE_LABELS } from './types'
import type { RequirementListMeta, RequirementSummary, RequirementType } from './types'
import './requirements.css'

type TypeFilter = '' | RequirementType

const TYPE_TABS: { id: TypeFilter; label: string }[] = [
  { id: '', label: 'Todos' },
  { id: 'COMPRA', label: 'Compras' },
  { id: 'SERVICIO', label: 'Servicios' },
]

const STATUS_FILTERS = [
  { value: '', label: 'Todos' },
  { value: 'PENDIENTE', label: 'Pendiente' },
  { value: 'EN_PROCESO', label: 'En proceso' },
  { value: 'COMPLETADO', label: 'Completado' },
]

const PAGE_SIZE = 25

export function RequirementsPage() {
  const canCreate = useCan('requirements.create')
  const tablistKeys = useTablistKeys()

  const [tipo, setTipo] = useState<TypeFilter>('')
  const [estado, setEstado] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [items, setItems] = useState<RequirementSummary[]>([])
  const [meta, setMeta] = useState<RequirementListMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    listRequirements(
      { q: search, tipo, estado, page, page_size: PAGE_SIZE }, controller.signal,
    )
      .then((response) => { setItems(response.data); setMeta(response.meta) })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudieron cargar los requerimientos.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [search, tipo, estado, page, reloadKey])

  function selectTipo(next: TypeFilter) {
    setTipo(next)
    setPage(1)
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setSearch(searchInput)
    setPage(1)
  }

  function clearSearch() {
    setSearchInput('')
    setSearch('')
    setPage(1)
  }

  const emptyMessage = useMemo(() => {
    if (search) return `Ninguna solicitud coincide con “${search}”.`
    if (tipo === 'COMPRA') return 'Todavía no hay requerimientos de compra registrados.'
    if (tipo === 'SERVICIO') return 'Todavía no hay requerimientos de servicio registrados.'
    return 'Todavía no hay requerimientos registrados.'
  }, [search, tipo])

  return (
    <div className="page requirements-page">
      <ModuleHeader title="Pedidos por OT" id="requirements-title" description={moduleDescription('/requirements')}
        actions={canCreate && <Link className="button button--primary" to="/requirements/new">
          <Icon name="orders" /> Nuevo requerimiento
        </Link>} />
      {!error && meta?.summary && (
        <ModuleKpis label="Resumen de requerimientos" busy={loading} total={meta.summary.total}
          selected={estado || 'all'} onSelect={(id) => { setEstado(id === 'all' ? '' : id); setPage(1) }}
          items={[
            { id: 'all', label: tipo === 'COMPRA' ? 'Compras' : tipo === 'SERVICIO' ? 'Servicios' : 'Todos', value: meta.summary.total, note: search ? 'con la búsqueda' : 'registrados' },
            { id: 'PENDIENTE', label: 'Pendientes', value: meta.summary.PENDIENTE, tone: 'is-warning' },
            { id: 'EN_PROCESO', label: 'En proceso', value: meta.summary.EN_PROCESO, tone: 'is-progress' },
            { id: 'COMPLETADO', label: 'Completados', value: meta.summary.COMPLETADO, tone: 'is-positive' },
          ]} />
      )}

      <section className="workspace-panel" aria-label="Listado de requerimientos">
        <div className="workspace-toolbar requirements-toolbar">
          <div
            className="toolbar-tabs"
            role="tablist"
            aria-label="Filtro por tipo de requerimiento"
            onKeyDown={tablistKeys}
          >
            {TYPE_TABS.map((tab) => (
              <button
                key={tab.id || 'todos'}
                type="button"
                role="tab"
                tabIndex={tabStop(tipo === tab.id)}
                aria-selected={tipo === tab.id}
                className={`toolbar-tab ${tipo === tab.id ? 'is-active' : ''}`}
                onClick={() => selectTipo(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form className="requirements-search" onSubmit={submitSearch} role="search">
            <label className="toolbar-search">
              <span className="sr-only">Buscar requerimientos</span>
              <Icon name="search" />
              <input
                type="search"
                value={searchInput}
                placeholder="Número, OT o centro de costo, solicitante, producto o servicio"
                onChange={(event) => setSearchInput(event.target.value)}
              />
              {searchInput && (
                <button
                  type="button"
                  className="orders-search__clear"
                  onClick={clearSearch}
                  aria-label="Limpiar búsqueda"
                >
                  <Icon name="close" />
                </button>
              )}
            </label>
            <button type="submit" className="button button--secondary">Buscar</button>
          </form>

          <ContextFilterPanel context="Requerimientos" active={Boolean(estado)}>
          <FilterMenu
            className="requirements-status-filter"
            label="Estado"
            ariaLabel="Filtrar requerimientos por estado"
            value={estado}
            options={STATUS_FILTERS}
            onChange={(value) => { setEstado(value); setPage(1) }}
          />
          </ContextFilterPanel>
        </div>

        {loading && <div className="table-placeholder"><SkeletonTable rows={8} /></div>}

        {!loading && error && (
          <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
        )}

        {!loading && !error && items.length === 0 && (
          <EmptyState
            icon={search ? 'search' : 'orders'}
            title={search ? 'Sin resultados' : 'Sin requerimientos'}
            message={emptyMessage}
            action={search
              ? <button type="button" className="button button--secondary" onClick={clearSearch}>Limpiar búsqueda</button>
              : canCreate
                ? <Link className="button button--primary" to="/requirements/new">Nuevo requerimiento</Link>
                : undefined}
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table requirements-table">
              <thead>
                <tr>
                  <th scope="col" className="requirements-col-number">N.º</th>
                  <th scope="col" className="col-date">Fecha</th>
                  <th scope="col" className="requirements-col-type">Tipo</th>
                  <th scope="col" className="requirements-col-ot">OT / CC</th>
                  <th scope="col" className="requirements-col-requester">Solicitante</th>
                  <th scope="col">Resumen</th>
                  <th scope="col" className="col-status">Estado</th>
                  <th scope="col" className="requirements-col-action">Acción</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <th scope="row" className="requirements-col-number">
                      <Link className="ref-link" to={`/requirements/${item.id}`}>
                        {item.numero}<Icon name="chevron" />
                      </Link>
                    </th>
                    <td className="col-date">{item.fecha ?? '—'}</td>
                    <td className="requirements-col-type">
                      <span className={`chip requirement-type-chip is-${item.tipo.toLowerCase()}`}>
                        {TYPE_LABELS[item.tipo]}
                      </span>
                    </td>
                    <td
                      className="requirements-col-ot"
                      title={item.centro_costo_area ?? undefined}
                    >{item.referencia_codigo ?? '—'}</td>
                    <td className="requirements-col-requester" title={item.solicitante_nombre ?? undefined}>
                      {item.solicitante_nombre ?? '—'}
                    </td>
                    <td title={item.resumen}>{item.resumen}</td>
                    <td className="col-status">
                      <StatusBadge status={STATUS_LABELS[item.estado] ?? item.estado} />
                    </td>
                    <td className="requirements-col-action">
                      <span className="row-actions">
                        <RowActionMenu label={`requerimiento ${item.id}`}>
                          <Link className="button button--secondary" to={`/requirements/${item.id}`}>
                            Ver
                          </Link>
                        </RowActionMenu>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && meta && meta.total_pages > 1 && (
          <nav className="workspace-pagination" aria-label="Paginación de requerimientos">
            <span>
              Página <strong>{meta.page}</strong> de <strong>{meta.total_pages}</strong>
              {' · '}{meta.total} requerimientos
            </span>
            <div>
              <button
                type="button"
                className="button button--secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                <Icon name="chevron" style={{ transform: 'rotate(180deg)' }} />Anterior
              </button>
              <button
                type="button"
                className="button button--secondary"
                disabled={page >= meta.total_pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Siguiente<Icon name="chevron" />
              </button>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
