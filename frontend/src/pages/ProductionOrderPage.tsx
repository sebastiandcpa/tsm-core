import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiClientError } from '../shared/api/client'
import { getProductionOrder } from '../api/production'
import { Icon } from '../shared/ui/Icon'
import { ErrorState, SkeletonObjectHeader } from '../shared/ui/PageState'
import { StatusBadge } from '../shared/ui/StatusBadge'
import { LotKpiStrip } from '../features/production/LotKpiStrip'
import { OperationalMatrix } from '../features/production/OperationalMatrix'
import { PackingListRail } from '../features/production/PackingListRail'
import { ProductionRouteStrip } from '../features/production/ProductionRouteStrip'
import { PhotoReportDialog } from '../features/reports/PhotoReportDialog'
import { useCan } from '../shared/session'
import type { ProductionOrderWorkspace, ProductionProcessSummary } from '../features/production/types'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})
const showDate = (value: string | null) => value
  ? date.format(new Date(`${value}T00:00:00Z`))
  : 'Sin fecha'

export function ProductionOrderPage() {
  const { orderId } = useParams()
  const numericId = Number(orderId)
  const [workspace, setWorkspace] = useState<ProductionOrderWorkspace | null>(null)
  const [packingListId, setPackingListId] = useState<number | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [photoReportOpen, setPhotoReportOpen] = useState(false)
  // Real generator (POST /api/v1/production/orders/<id>/photo-report); the
  // historical toolbar had a "Reportes" menu, this is the part that exists.
  const canGenerateReports = useCan('reports.generate')

  useEffect(() => {
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setError({ message: 'La orden de producción solicitada no es válida.', notFound: true })
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getProductionOrder(numericId, packingListId, controller.signal)
      .then(setWorkspace)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        const apiError = reason instanceof ApiClientError ? reason : null
        setError({
          message: apiError?.message || 'Ocurrió un error inesperado.',
          notFound: apiError?.status === 404,
        })
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [numericId, packingListId, reloadKey])

  // Derived, not fetched: the workspace only exposes per-component process
  // cells, so the route panel's per-process progress is a mean of real cell
  // values (no cells recorded for a process yet => 0%, not fabricated).
  const processSummaries = useMemo<ProductionProcessSummary[]>(() => {
    if (!workspace || workspace.process_columns.length === 0) return []
    return workspace.process_columns.map((process) => {
      const values = workspace.components
        .map((component) => component.processes.find((cell) => cell.code === process.code)?.progress)
        .filter((value): value is number => value !== null && value !== undefined)
      const progress = values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
      return { code: process.code, name: process.name, progress }
    })
  }, [workspace])

  // The flow stepper follows the route order when a route exists; otherwise the
  // process columns already come ordered by the read model.
  const routeSteps = useMemo(() => {
    if (!workspace) return []
    const fromRoute = workspace.routes[0]?.processes ?? []
    return fromRoute.length > 0 ? fromRoute : workspace.process_columns
  }, [workspace])

  if (loading) return (
    <article className="page-stack production-order-page">
      <SkeletonObjectHeader />
    </article>
  )
  if (error) return <ErrorState
    title={error.notFound ? 'Orden de producción no encontrada' : undefined}
    message={error.message}
    retry={error.notFound ? undefined : () => setReloadKey((key) => key + 1)}
  />
  if (!workspace) return null

  const { order, summary, selected_packing_list: selected, capabilities } = workspace
  const routeLabel = workspace.routes.map((route) => route.name).join(' · ')

  return (
    <article className="page-stack production-order-page" aria-labelledby="production-order-title">
      <div className="production-context-bar">
        <div className="production-context-bar__dates">
          <Link className="production-context-bar__back" to="/production">
            <Icon name="back" /> Producción
          </Link>
          <span>Inicio <strong>{showDate(order.dates.start)}</strong></span>
          <span>Término <strong>{showDate(order.dates.end)}</strong></span>
        </div>
        <div className="production-context-bar__actions">
          <Link className="button button--secondary" to={`/orders/${order.id}`}>
            <Icon name="orders" /> Resumen OT
          </Link>
          {capabilities?.view_tracking && (
            <Link className="button button--secondary" to="/production/tracking">
              <Icon name="activity" /> Seguimiento
            </Link>
          )}
          {canGenerateReports && (
            <button type="button" className="button button--secondary" onClick={() => setPhotoReportOpen(true)}>
              <Icon name="report" /> Reporte fotográfico
            </button>
          )}
        </div>
      </div>

      <section className="production-identity-strip" aria-label="Identidad de la orden de trabajo">
        <div className="production-identity-strip__ot">
          <span>OT</span>
          <strong id="production-order-title">{order.number}</strong>
          {order.description && <small title={order.description}>{order.description}</small>}
        </div>
        <div>
          <span>Cliente</span>
          <strong title={order.client || undefined}>{order.client || '—'}</strong>
        </div>
        <div>
          <span>Site activo</span>
          <strong>{selected?.site || order.site || 'Sin site'}</strong>
        </div>
        <div>
          <span>Estado</span>
          <StatusBadge status={order.status} />
        </div>
        <div className="production-identity-strip__progress">
          <span>Avance físico por peso</span>
          <strong>{summary.progress.toFixed(1)}%</strong>
          <i aria-hidden="true"><b style={{ width: `${Math.max(0, Math.min(summary.progress, 100))}%` }} /></i>
        </div>
        <div>
          <span>Peso total</span>
          <strong>{number.format(summary.total_weight_kg)} kg</strong>
        </div>
        <div>
          <span>Kg avanzados</span>
          <strong>{number.format(summary.advanced_weight_kg)} kg</strong>
        </div>
        <div className="production-identity-strip__route">
          <span>Ruta principal</span>
          <strong title={routeLabel || undefined}>{routeLabel || 'Sin ruta asignada'}</strong>
        </div>
      </section>

      <ProductionRouteStrip
        steps={routeSteps}
        processes={processSummaries}
        routeNames={workspace.routes.map((route) => route.name)}
      />

      <div className="production-workspace">
        <PackingListRail
          items={workspace.packing_lists}
          activeId={selected?.id ?? null}
          onSelect={setPackingListId}
        />

        <section className="production-workspace__center" aria-label="Avance del lote seleccionado">
          {selected && (
            <LotKpiStrip
              lot={selected}
              elements={workspace.components.length}
              processes={processSummaries}
            />
          )}
          <OperationalMatrix
            processColumns={workspace.process_columns}
            components={workspace.components}
            emptyMessage={selected
              ? 'Este Packing List no tiene elementos de fabricación registrados.'
              : 'Selecciona un Packing List en el panel izquierdo para ver su matriz.'}
          />
        </section>
      </div>

      {photoReportOpen && (
        <PhotoReportDialog
          order={{ id: order.id, number: order.number, description: order.description }}
          onClose={() => setPhotoReportOpen(false)}
        />
      )}
    </article>
  )
}
