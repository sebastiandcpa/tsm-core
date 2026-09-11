import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getOrder } from './api'
import { productionOrderPath, useOrderRef, warehouseOrderPath } from './orderRef'
import { ApiClientError } from '../../shared/api/client'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { ErrorState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { ProductionPanel } from '../production/components/ProductionPanel'
import { SupplyPanel } from '../warehouse/components/SupplyPanel'
import type { OrderSummary } from './types'
import { ProductionLifecycleActions } from './ProductionLifecycleActions'
import { OrderActivityCenter } from './components/OrderActivityCenter'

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
  // Production leads with the title alone; Almacén keeps its glyph.
  icon?: IconName
}> = {
  production: {
    backTo: '/production',
    backLabel: 'Volver a Producción',
    title: 'Edición de fabricación',
    progressLabel: 'Avance de fabricación',
  },
  warehouse: {
    backTo: '/warehouse',
    backLabel: 'Volver a Almacén',
    title: 'Gestión de abastecimiento',
    progressLabel: 'Avance de abastecimiento',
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

  const progress = domain === 'production' ? order.progress.production : order.progress.warehouse

  return (
    <article className={`page-stack domain-order-page domain-order-page--${domain}`} aria-labelledby="domain-order-title">
      <header className="object-header">
        {domain === 'production' ? <div className="production-edit-header">
          <div className="object-header__title domain-order-page__title production-edit-header__title">
            <span>{config.title}</span>
            <div className="production-edit-header__identity">
              <h1 id="domain-order-title">{order.number}</h1>
              <span className="production-edit-header__status" aria-label={`Estado: ${order.status || 'Sin estado'}`}>
                <StatusBadge status={order.status} />
              </span>
            </div>
            <p>{order.description || 'Sin descripción registrada'}</p>
          </div>
          <Link className="button button--secondary production-edit-header__back" to={config.backTo}>
            <Icon name="back" /> {config.backLabel}
          </Link>
        </div> : <>
          <div className="object-header__nav">
            <Link className="back-link" to={config.backTo}><Icon name="back" /> {config.backLabel}</Link>
            <StatusBadge status={order.status} />
          </div>
          <div className="object-header__title domain-order-page__title">
            <span>{config.icon && <Icon name={config.icon} />}{config.title}</span>
            <h1 id="domain-order-title">{order.number}</h1>
            <p>{order.description || 'Sin descripción registrada'}</p>
          </div>
        </>}

        <div className="object-header__meta">
          <div className="meta-group"><span className="meta-label">Cliente</span><strong className="meta-value">{order.client || 'Sin cliente'}</strong><small className="meta-subtext">{order.site || 'Sin site registrado'}</small></div>
          <div className="meta-group"><span className="meta-label">Periodo</span><strong className="meta-value">{displayDate(order.dates.start)}</strong><small className="meta-subtext">hasta {displayDate(order.dates.end)}</small></div>
          <div className="meta-group"><span className="meta-label">Peso planificado</span><strong className="meta-value">{numberFormatter.format(order.summary.total_weight_kg)} kg</strong><small className="meta-subtext">{order.summary.fabrication_items} elementos de fabricación</small></div>
          <div className="meta-group meta-group--progress"><span className="meta-label">{config.progressLabel}</span><strong className="meta-value">{progress.toFixed(1)}%</strong><ProgressBar value={progress} label={config.progressLabel} /></div>
        </div>
      </header>

      <section className="object-workspace" aria-label={config.title}>
        {domain === 'production' && <ProductionLifecycleActions key={order.id} orderId={order.id} reloadKey={reloadKey} onChanged={() => setReloadKey((key) => key + 1)} onLocked={setProductionLocked} />}
        {domain === 'production' ? <ProductionPanel key={`${order.id}:${productionLocked}`} orderId={order.id} onChanged={() => setReloadKey((key) => key + 1)} /> : <SupplyPanel key={order.id} otId={order.id} onChanged={() => setReloadKey((key) => key + 1)} />}
        {/* Mensajes, historial e incidencias también aquí: quien está editando
            la fabricación necesita la conversación de la OT sin salir a
            Seguimiento y volver. */}
        {domain === 'production' && <OrderActivityCenter key={order.id} orderId={order.id} />}
      </section>
    </article>
  )
}
