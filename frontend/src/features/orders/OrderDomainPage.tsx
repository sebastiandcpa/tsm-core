import './orders.css'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getOrder } from './api'
import { productionOrderPath, useOrderRef, warehouseOrderPath } from './orderRef'
import { ApiClientError } from '../../shared/api/client'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { ErrorState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { ProductionPanel } from '../production/components/ProductionPanel'
import { SimpleProductionPanel } from '../production/components/SimpleProductionPanel'
import { SupplyPanel } from '../warehouse/components/SupplyPanel'
import type { OrderSummary } from './types'
import { ProductionLifecycleActions } from './ProductionLifecycleActions'
import { OrderActivityDrawer } from './components/OrderActivityDrawer'

type Domain = 'production' | 'warehouse'

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})
const numberFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })

function displayDate(value: string | null) {
  return value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : 'Sin fecha'
}

const DOMAIN_CONFIG: Record<Domain, {
  backTo: string
  backLabel: string
  title: string
  progressLabel: string
  rootLabel: string
  levelLabel: string
  icon: IconName
}> = {
  production: {
    backTo: '/production',
    backLabel: 'Volver a Producción',
    title: 'Edición de fabricación',
    progressLabel: 'Avance de fabricación',
    rootLabel: 'Seguimiento / Producción',
    levelLabel: 'Producción por OT',
    icon: 'production',
  },
  warehouse: {
    backTo: '/warehouse',
    backLabel: 'Volver a Almacén',
    title: 'Gestión de abastecimiento',
    progressLabel: 'Avance de abastecimiento',
    rootLabel: 'Almacén',
    levelLabel: 'Abastecimiento por OT',
    icon: 'warehouse',
  },
}

export function OrderDomainPage({ domain }: { domain: Domain }) {
  const canonical = domain === 'production' ? productionOrderPath : warehouseOrderPath
  const { id, error, retry } = useOrderRef(canonical)
  if (error) return <ErrorState message={error.message} retry={retry} />
  if (id === null) return <article className="page-stack domain-order-page"><SkeletonObjectHeader /></article>
  return <OrderDomainView key={id} domain={domain} numericId={id} />
}

function OrderDomainView({ domain, numericId }: { domain: Domain; numericId: number }) {
  const [order, setOrder] = useState<OrderSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [productionLocked, setProductionLocked] = useState(false)
  const [productionDirty, setProductionDirty] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const activityTrigger = useRef<HTMLButtonElement | null>(null)
  const config = DOMAIN_CONFIG[domain]

  useEffect(() => {
    const controller = new AbortController()
    if (!order || order.id !== numericId) setLoading(true)
    setError(null)
    getOrder(numericId, controller.signal)
      .then(setOrder)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError ? reason.message : 'No se pudo cargar la orden de trabajo.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [numericId, reloadKey])

  if (loading) return <article className="page-stack domain-order-page"><SkeletonObjectHeader /></article>
  if (error) return <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!order) return null

  const progress = order.progress.warehouse
  const activityAction = <button
    type="button"
    className={`button button--secondary production-edit-header__activity ${activityOpen ? 'is-active' : ''}`}
    aria-haspopup="dialog"
    aria-expanded={activityOpen}
    onClick={(event) => { activityTrigger.current = event.currentTarget; setActivityOpen(true) }}
  ><Icon name="message" /> Centro de actividad</button>
  const activityDrawer = activityOpen && <OrderActivityDrawer key={order.id} orderId={order.id}
    returnFocus={activityTrigger.current} onClose={() => setActivityOpen(false)} />

  if (domain === 'production' && order.production_mode !== 'SIMPLE') {
    return <article className="page-stack domain-order-page domain-order-page--production production-day-page" aria-labelledby="domain-order-title">
      <ProductionPanel key={order.id} orderId={order.id} activityAction={activityAction}
        onChanged={() => setReloadKey(key => key + 1)} />
      {activityDrawer}
    </article>
  }

  return (
    <article className={`page-stack domain-order-page domain-order-page--${domain}${order.production_mode === 'SIMPLE' ? ' domain-order-page--simple' : ''}`} aria-labelledby="domain-order-title">
      <header className="object-header">
        {


}
        <div className="production-edit-header">
          <div className="object-header__title domain-order-page__title production-edit-header__title">
            <nav className="production-edit-header__crumbs" aria-label="Ubicación">
              <Link to={config.backTo}><Icon name={config.icon} />{config.rootLabel}</Link>
              <span aria-hidden="true">›</span>
              <span>{config.levelLabel}</span>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{order.number}</span>
            </nav>
            <div className="production-edit-header__identity">
              <h1 id="domain-order-title">{order.number}</h1>
              <span className="production-edit-header__status" aria-label={`Estado: ${order.status || 'Sin estado'}`}>
                <StatusBadge status={order.status} />
              </span>
            </div>
            <p>{order.description || 'Sin descripción registrada'}</p>
          </div>
          <aside className="production-edit-header__aside" aria-label="Navegación de la OT">
            <Link className="button button--secondary production-edit-header__back" to={config.backTo}>
              <Icon name="back" /> {config.backLabel}
            </Link>
            {
}
            {domain === 'production' && activityAction}
          </aside>
        </div>

        <div className="object-header__meta">
          <div className="meta-group"><span className="meta-label">Cliente</span><strong className="meta-value">{order.client || 'Sin cliente'}</strong><small className="meta-subtext">{order.site || 'Sin site registrado'}</small></div>
          <div className="meta-group"><span className="meta-label" title="Fechas declaradas en el documento que originó la OT">Periodo documental</span><strong className="meta-value">{displayDate(order.dates.doc_start)}</strong><small className="meta-subtext">{order.dates.doc_commitment ? `Compromiso ${displayDate(order.dates.doc_commitment)}` : 'Sin fecha de compromiso'}</small></div>
          {order.production_mode === 'SIMPLE' ? <>
            <div className="meta-group"><span className="meta-label">Seguimiento</span><strong className="meta-value">Simple</strong><small className="meta-subtext">Trabajo y entregables</small></div>
            <div className="meta-group"><span className="meta-label">Entregables terminados</span><strong className="meta-value">{order.simple_summary?.done ?? 0} / {order.simple_summary?.total ?? 0}</strong></div>
          </> : domain === 'warehouse' && <>
            <div className="meta-group"><span className="meta-label">Peso planificado</span><strong className="meta-value">{numberFormatter.format(order.summary.total_weight_kg)} kg</strong><small className="meta-subtext">{order.summary.fabrication_items} elementos de fabricación</small></div>
            <div className="meta-group meta-group--progress"><span className="meta-label">{config.progressLabel}</span><strong className="meta-value">{progress.toFixed(1)}%</strong><ProgressBar value={progress} label={config.progressLabel} /></div>
          </>}
        </div>
      </header>

      <section className="object-workspace" aria-label={config.title}>
        {domain === 'production' && <ProductionLifecycleActions key={order.id} orderId={order.id} reloadKey={reloadKey}
          onChanged={() => setReloadKey(key => key + 1)} onLocked={setProductionLocked} hasUnsavedChanges={productionDirty} />}
        {domain === 'production' ? order.production_mode === 'SIMPLE'
          ? <SimpleProductionPanel key={`${order.id}:${productionLocked}`} orderId={order.id} orderNumber={order.number} onChanged={() => setReloadKey((key) => key + 1)} onDirtyChange={setProductionDirty} />
          : null
          : <SupplyPanel key={order.id} otId={order.id} onChanged={() => setReloadKey((key) => key + 1)} />}
      </section>

      {
}
      {domain === 'production' && activityDrawer}
    </article>
  )
}
