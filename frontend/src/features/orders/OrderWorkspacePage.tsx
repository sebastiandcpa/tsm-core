import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getOrder } from './api'
import { ApiClientError } from '../../shared/api/client'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { ErrorState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { useCan } from '../../shared/session'
import { ProductionPanel } from '../production/components/ProductionPanel'
import { SupplyPanel } from '../warehouse/components/SupplyPanel'
import { PhotoReportDialog } from '../reports'
import type { OrderSummary } from './types'
import { ProductionLifecycleActions } from './ProductionLifecycleActions'

const displayDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
  : 'Sin fecha registrada'
const displayWeight = (value: number) =>
  new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(value)

type TabId = 'resumen' | 'produccion' | 'abastecimiento' | 'reportes'

interface TabDefinition {
  id: TabId
  label: string
  icon: IconName
  /** Permission the backend enforces on this tab's data. */
  permission: string | null
}

// Only the four tabs backed by real endpoints today. No "Próximamente"
// placeholders: Calidad, Planeamiento and Documentos have no data source yet.
const TABS: TabDefinition[] = [
  { id: 'resumen', label: 'Resumen', icon: 'orders', permission: null },
  { id: 'produccion', label: 'Producción', icon: 'production', permission: 'production.view' },
  // The supplies endpoint only enforces ot.view, but warehouse.view is the
  // permission that actually means "this user works with abastecimiento", and
  // every role holding it also holds ot.view. Gating the tab and the catalog
  // view on the same key keeps them consistent.
  { id: 'abastecimiento', label: 'Abastecimiento', icon: 'warehouse', permission: 'warehouse.view' },
  { id: 'reportes', label: 'Reportes', icon: 'reports', permission: 'reports.generate' },
]

/**
 * The OT as a single operational workspace: one URL, one header, tabs for each
 * operational concern. Replaces the previous split between OrderSummaryPage
 * (/orders/:id) and ProductionOrderPage (/production/orders/:id), which showed
 * the same OT in two places.
 */
export function OrderWorkspacePage() {
  const { orderId } = useParams()
  const numericId = Number(orderId)
  const [searchParams, setSearchParams] = useSearchParams()
  const [order, setOrder] = useState<OrderSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [productionLocked, setProductionLocked] = useState(false)
  const [photoReportOpen, setPhotoReportOpen] = useState(false)

  const canViewProduction = useCan('production.view')
  const canViewWarehouse = useCan('warehouse.view')
  const canGenerateReports = useCan('reports.generate')

  const visibleTabs = useMemo(() => TABS.filter((tab) => {
    if (tab.id === 'produccion') return canViewProduction
    if (tab.id === 'abastecimiento') return canViewWarehouse
    if (tab.id === 'reportes') return canGenerateReports
    return true
  }), [canViewProduction, canViewWarehouse, canGenerateReports])

  // The tab lives in the URL so a workspace tab is linkable and survives a
  // reload; an unknown or forbidden tab falls back to the first visible one.
  const requestedTab = searchParams.get('tab') as TabId | null
  const activeTab: TabId = visibleTabs.some((tab) => tab.id === requestedTab)
    ? (requestedTab as TabId)
    : visibleTabs[0].id

  function selectTab(tab: TabId) {
    const next = new URLSearchParams(searchParams)
    if (tab === visibleTabs[0].id) next.delete('tab')
    else next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setError({ message: 'La OT solicitada no es válida.', notFound: true })
      setLoading(false)
      return
    }
    const controller = new AbortController()
    if (!order || order.id !== numericId) setLoading(true)
    setError(null)
    getOrder(numericId, controller.signal)
      .then(setOrder)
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
  }, [numericId, reloadKey])

  if (loading) return (
    <article className="page-stack order-workspace-page">
      <SkeletonObjectHeader />
    </article>
  )
  if (error) return <ErrorState
    title={error.notFound ? 'OT no encontrada' : undefined}
    message={error.message}
    retry={error.notFound ? undefined : () => setReloadKey((key) => key + 1)}
  />
  if (!order) return null

  return (
    <article className="page-stack order-workspace-page" aria-labelledby="order-title">
      <header className="object-header">
        <div className="object-header__nav">
          <Link className="back-link" to="/orders"><Icon name="back" /> Volver a Órdenes</Link>
          <StatusBadge status={order.status} />
        </div>

        <div className="object-header__title">
          <h1 id="order-title">{order.number}</h1>
          <p>{order.description || 'Sin descripción registrada'}</p>
        </div>

        <div className="object-header__meta">
          <div className="meta-group">
            <span className="meta-label">Cliente</span>
            <strong className="meta-value">{order.client || 'Sin cliente'}</strong>
            <small className="meta-subtext">{order.site || 'Sin site registrado'}</small>
          </div>
          <div className="meta-group">
            <span className="meta-label">Fechas</span>
            <strong className="meta-value">{displayDate(order.dates.start)}</strong>
            <small className="meta-subtext">hasta {displayDate(order.dates.end)}</small>
          </div>
          <div className="meta-group">
            <span className="meta-label">Peso planificado</span>
            <strong className="meta-value">{displayWeight(order.summary.total_weight_kg)} kg</strong>
            <small className="meta-subtext">{displayWeight(order.summary.advanced_weight_kg)} kg avanzado</small>
          </div>
          <div className="meta-group meta-group--progress">
            <span className="meta-label">Avance producción</span>
            <strong className="meta-value">{order.progress.production.toFixed(1)}%</strong>
            <ProgressBar value={order.progress.production} label="Producción" />
          </div>
          <div className="meta-group meta-group--progress">
            <span className="meta-label">Avance abastecimiento</span>
            <strong className="meta-value">{order.progress.warehouse.toFixed(1)}%</strong>
            <ProgressBar value={order.progress.warehouse} label="Abastecimiento" />
          </div>
        </div>

        <div className="object-header__tabs" role="tablist" aria-label="Secciones de la orden de trabajo">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`object-tab ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => selectTab(tab.id)}
            >
              <Icon name={tab.icon} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </header>
      <ProductionLifecycleActions key={order.id} orderId={order.id} reloadKey={reloadKey} onChanged={() => setReloadKey((key) => key + 1)} onLocked={setProductionLocked} />

      <section className="object-workspace" role="tabpanel" aria-label={`Sección ${activeTab}`}>
        {activeTab === 'resumen' && (
          <div className="surface order-overview">
            {/* No heading here: the active tab already names this section, and
                the counters below are self-labelled. */}
            <div className="summary-strip" role="group" aria-label="Contadores de la orden">
              <div className={`summary-cell ${order.summary.packing_lists === 0 ? 'is-warning' : 'is-positive'}`}>
                <span><i aria-hidden="true" />Packing Lists</span>
                <strong>{order.summary.packing_lists}</strong>
              </div>
              <div className="summary-cell summary-cell--dark">
                <span>Elementos de fabricación</span>
                <strong>{order.summary.fabrication_items}</strong>
              </div>
              <div className="summary-cell">
                <span>Líneas de suministro</span>
                <strong>{order.summary.supply_items}</strong>
              </div>
              <div className="summary-cell">
                <span>Peso total</span>
                <strong>{displayWeight(order.summary.total_weight_kg)}<i>kg</i></strong>
              </div>
              <div className="summary-cell summary-cell--primary">
                <span>Peso avanzado</span>
                <strong>{displayWeight(order.summary.advanced_weight_kg)}<i>kg</i></strong>
              </div>
            </div>
            <p className="order-overview__note">
              El avance de producción y el avance de abastecimiento son cálculos
              distintos sobre conceptos distintos: no deben leerse como el mismo
              indicador.
            </p>
          </div>
        )}

        {activeTab === 'produccion' && <ProductionPanel key={`${order.id}:${productionLocked}`} orderId={order.id} onChanged={() => setReloadKey((key) => key + 1)} />}

        {activeTab === 'abastecimiento' && <SupplyPanel key={order.id} otId={order.id} onChanged={() => setReloadKey((key) => key + 1)} />}

        {activeTab === 'reportes' && (
          <div className="surface action-panel">
            <p>
              El reporte fotográfico se construye bajo demanda con las fotos de
              la OT en Drive. No queda guardado: cada vez se genera de nuevo.
            </p>
            <div className="action-links">
              <button type="button" onClick={() => setPhotoReportOpen(true)}>
                <Icon name="reports" />
                <span>
                  <strong>Reporte fotográfico</strong>
                  <small>Agrupa fotos por proceso y genera una vista imprimible</small>
                </span>
                <Icon name="chevron" />
              </button>
            </div>
          </div>
        )}
      </section>

      {photoReportOpen && (
        <PhotoReportDialog
          order={{ id: order.id, number: order.number, description: order.description }}
          onClose={() => setPhotoReportOpen(false)}
        />
      )}
    </article>
  )
}
