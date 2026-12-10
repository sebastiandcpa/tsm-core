import { useEffect, useMemo, useState } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { getReportsOrders, type ReportOrder } from './api'
import { Icon } from '../../shared/ui/Icon'
import { RowActionMenu } from '../../shared/ui/RowActionMenu'
import { EmptyState, ErrorState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { useCan } from '../../shared/session'
import './reports.css'
import { orderReportsPath, productionOrderPath } from '../orders/orderRef'
import { recall, remember } from '../../shared/api/memory'

export const REPORT_ROWS_STEP = 50

const PLANNED_REPORTS = [
  ['Avance por OT', 'Avance físico y de almacén, por periodo y cliente.'],
  ['Producción por proceso', 'Kg avanzados por proceso y por turno.'],
  ['Atención de requerimientos', 'Tiempo de gestión y saldos por OT.'],
  ['Trazabilidad de eventos', 'Historial de cambios por OT y usuario.'],
  ['Trabajo por persona', 'Horas y procesos por trabajador.'],
  ['Packing List y revisiones', 'Revisiones confirmadas, superadas y advertencias.'],
] as const

const AVAILABLE_REPORTS = [
  ['Fabricación por proceso', 'Tres formatos actuales con fotografías agrupadas por proceso.'],
  ['Avance fotográfico', 'Fichas enmarcadas, Formato de control y Dossier de campo: explicación por foto y resumen del periodo.'],
  ['Informe de producción', 'Avance, trabajos, pendientes y próximas actividades. Sin fotos y con responsables opcionales.'],
] as const

export function ReportsPage() {
  const [orders, setOrders] = useState<ReportOrder[]>(() => recall<ReportOrder[]>('reports:orders') ?? [])
  const [query, setQuery] = useState('')
  // TSM-FE-004: la búsqueda recorre todas las OT, pero la tabla dibuja de a
  // REPORT_ROWS_STEP filas para no armar miles de filas de una vez.
  const [visibleCount, setVisibleCount] = useState(REPORT_ROWS_STEP)
  const [loading, setLoading] = useState(() => !recall('reports:orders'))
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const canGenerate = useCan('reports.generate')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(!recall('reports:orders'))
    setError(null)
    getReportsOrders(controller.signal)
      .then((response) => setOrders(remember('reports:orders', response.data)))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'No se pudieron cargar las órdenes de reportes.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return orders
    return orders.filter((order) => (
      order.number.toLowerCase().includes(needle)
      || (order.client || '').toLowerCase().includes(needle)
      || (order.description || '').toLowerCase().includes(needle)
    ))
  }, [orders, query])

  return (
    <div className="page reports-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Informes por OT</h1>
          <p className="page-subtitle">{moduleDescription('/reports')}</p>
        </div>
        <span className="page-header__note">
          <Icon name="reports" /> {canGenerate ? '3 tipos de informe disponibles' : 'Solo consulta'}
        </span>
      </header>

      <section className="workspace-panel reports-capabilities" aria-label="Capacidades de reporte">
        <header className="panel-header">
          <p>Capacidades de reporte</p>
          <small>{canGenerate ? 'Selecciona una OT en la tabla para generar' : 'No tienes permiso para generar reportes'}</small>
        </header>
        <div className="reports-capability-grid">
          {AVAILABLE_REPORTS.map(([label, description]) => <article key={label} className={`reports-capability ${canGenerate ? 'is-available' : 'is-locked'}`}>
            <span className="reports-capability__icon"><Icon name="reports" /></span>
            <div>
              <strong>{label}</strong>
              <small>
                {canGenerate
                  ? description
                  : 'Disponible para usuarios con permiso de generación de reportes.'}
              </small>
            </div>
            <em className={`chip ${canGenerate ? '' : 'chip--warning'}`}>
              {canGenerate ? 'Disponible' : 'Sin permiso'}
            </em>
          </article>)}

          {PLANNED_REPORTS.map(([label, description]) => (
            <article className="reports-capability is-planned" key={label}>
              <span className="reports-capability__icon"><Icon name="reports" /></span>
              <div>
                <strong>{label}</strong>
                <small>{description}</small>
              </div>
              <em className="chip">Próximamente</em>
            </article>
          ))}
        </div>
      </section>

      <section className="workspace-panel" aria-label="Órdenes disponibles para reportes">
        <div className="workspace-toolbar">
          <div className="toolbar-group">
            <label className="toolbar-search">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setVisibleCount(REPORT_ROWS_STEP) }}
                placeholder="Buscar por OT, cliente o descripción"
                aria-label="Buscar órdenes"
              />
            </label>
            <span className="toolbar-chip">
              {query.trim() ? `${rows.length} de ${orders.length} órdenes` : `${orders.length} órdenes`}
            </span>
          </div>
        </div>

        {loading && <SkeletonTable rows={8} />}

        {!loading && error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}

        {!loading && !error && rows.length === 0 && (
          <EmptyState
            title="No hay órdenes disponibles"
            message={query.trim()
              ? 'Ninguna orden coincide con la búsqueda.'
              : 'El catálogo no devolvió órdenes para reportes.'}
          />
        )}

        {!loading && !error && rows.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table reports-table">
              <thead>
                <tr>
                  <th scope="col">OT</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Descripción</th>
                  <th className="is-center" scope="col">Estado</th>
                  <th className="is-center" scope="col">Reporte</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, visibleCount).map((order) => (
                  <tr key={order.id}>
                    <th scope="row" className="reports-col-ot">
                      <Link className="data-table__ref" to={productionOrderPath(order.number)} title={`Abrir OT ${order.number}`}>
                        {order.number}
                      </Link>
                    </th>
                    <td className="is-truncate">{order.client || '—'}</td>
                    <td className="is-truncate is-muted" title={order.description || undefined}>{order.description || '—'}</td>
                    <td className="is-center"><StatusBadge status={order.status} /></td>
                    <td className="is-center">
                      {canGenerate ? (
                        <RowActionMenu label={`OT ${order.number}`}>
                          <Link
                            className="button button--secondary reports-photo-action"
                            to={orderReportsPath(order.number)}
                            title={`Elegir informe de la OT ${order.number}`}
                          >
                            <Icon name="reports" /> Crear informe
                          </Link>
                        </RowActionMenu>
                      ) : (
                        <span className="is-muted reports-no-action">Sin permiso</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > visibleCount && (
              <footer className="reports-more">
                <span className="is-muted">Mostrando {visibleCount} de {rows.length}</span>
                <button type="button" className="button button--secondary" onClick={() => setVisibleCount((count) => count + REPORT_ROWS_STEP)}>
                  Mostrar {Math.min(REPORT_ROWS_STEP, rows.length - visibleCount)} más
                </button>
              </footer>
            )}
          </div>
        )}
      </section>

    </div>
  )
}
