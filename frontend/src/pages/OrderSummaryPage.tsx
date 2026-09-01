import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getOrder } from '../api/orders'
import { ApiClientError, legacyUrl } from '../api/client'
import { Icon } from '../components/Icon'
import { ErrorState, LoadingState } from '../components/PageState'
import { ProgressBar } from '../components/ProgressBar'
import { StatusBadge } from '../components/StatusBadge'
import type { OrderSummary } from '../types/api'

const displayDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
  : 'Sin fecha registrada'
const displayWeight = (value: number) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(value)

export function OrderSummaryPage() {
  const { orderId } = useParams()
  const numericId = Number(orderId)
  const [order, setOrder] = useState<OrderSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setError({ message: 'La OT solicitada no es válida.', notFound: true }); setLoading(false); return
    }
    const controller = new AbortController(); setLoading(true); setError(null)
    getOrder(numericId, controller.signal)
      .then(setOrder)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        const apiError = reason instanceof ApiClientError ? reason : null
        setError({ message: apiError?.message || 'Ocurrió un error inesperado.', notFound: apiError?.status === 404 })
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [numericId, reloadKey])

  if (loading) return <LoadingState label="Cargando resumen de la OT" />
  if (error) return <ErrorState title={error.notFound ? 'OT no encontrada' : undefined} message={error.message}
    retry={error.notFound ? undefined : () => setReloadKey((key) => key + 1)} />
  if (!order) return null

  return (
    <article className="page-stack order-summary-page" aria-labelledby="order-title">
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
            <span className="meta-label">Progreso Producción</span>
            <strong className="meta-value">{order.progress.production.toFixed(1)}%</strong>
            <ProgressBar value={order.progress.production} label="Producción" />
          </div>
        </div>

        <div className="object-header__tabs">
          <button type="button" className="object-tab is-active">Resumen</button>
        </div>
      </header>

      <section className="object-workspace">
        <div className="surface action-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Continuar operación</p>
              <h2>Acciones de la OT</h2>
            </div>
          </div>
          <p>Abre el área correspondiente para continuar el trabajo de esta orden en los módulos operativos.</p>
          <div className="action-links">
            {order.legacy_routes.production && <a href={legacyUrl(order.legacy_routes.production)}><Icon name="factory" /><span><strong>Producción y matriz</strong><small>Ejecución, avance y operaciones</small></span><Icon name="external" /></a>}
            {order.legacy_routes.tracking && <a href={legacyUrl(order.legacy_routes.tracking)}><Icon name="activity" /><span><strong>Seguimiento general</strong><small>Personal, métricas y documentos</small></span><Icon name="external" /></a>}
            {order.legacy_routes.warehouse && <a href={legacyUrl(order.legacy_routes.warehouse)}><Icon name="warehouse" /><span><strong>Almacén y suministros</strong><small>Abastecimiento de materiales para la OT</small></span><Icon name="external" /></a>}
          </div>
        </div>
      </section>
    </article>
  )
}
