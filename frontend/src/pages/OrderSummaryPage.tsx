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
    <article className="page-stack order-detail" aria-labelledby="order-title">
      <div className="detail-topline">
        <Link className="back-link" to="/orders"><Icon name="back" />Volver a Órdenes</Link>
        <StatusBadge status={order.status} />
      </div>
      <header className="detail-hero surface">
        <div><p className="eyebrow">Orden de trabajo</p><h1 id="order-title">{order.number}</h1><p>{order.description || 'Sin descripción registrada'}</p></div>
        <div className="detail-hero__client"><span>Cliente</span><strong>{order.client || 'Sin cliente'}</strong><small>{order.site || 'Sin site registrado'}</small></div>
      </header>

      <section className="detail-metrics" aria-label="Indicadores de la orden">
        <div className="metric-card metric-card--accent"><Icon name="activity" /><span>Avance producción</span><strong>{order.progress.production.toFixed(1)}%</strong><ProgressBar value={order.progress.production} label="Producción" /></div>
        <div className="metric-card"><Icon name="warehouse" /><span>Avance almacén</span><strong>{order.progress.warehouse.toFixed(1)}%</strong><ProgressBar value={order.progress.warehouse} label="Almacén" /></div>
        <div className="metric-card"><Icon name="box" /><span>Packing Lists</span><strong>{order.summary.packing_lists}</strong><small>{order.summary.fabrication_items} elementos · {order.summary.supply_items} suministros</small></div>
        <div className="metric-card"><Icon name="weight" /><span>Peso avanzado</span><strong>{displayWeight(order.summary.advanced_weight_kg)} kg</strong><small>de {displayWeight(order.summary.total_weight_kg)} kg planificados</small></div>
      </section>

      <section className="detail-grid">
        <div className="surface info-panel"><div className="panel-heading"><div><p className="eyebrow">Información general</p><h2>Datos de la OT</h2></div></div>
          <dl className="info-list"><div><dt><Icon name="calendar" />Inicio planificado</dt><dd>{displayDate(order.dates.start)}</dd></div><div><dt><Icon name="calendar" />Término planificado</dt><dd>{displayDate(order.dates.end)}</dd></div><div><dt><Icon name="warehouse" />Site principal</dt><dd>{order.site || 'Sin site registrado'}</dd></div><div><dt><Icon name="orders" />Estado actual</dt><dd>{order.status || 'Sin estado'}</dd></div></dl>
        </div>
        <div className="surface action-panel"><div className="panel-heading"><div><p className="eyebrow">Continuar operación</p><h2>Módulos actuales</h2></div><span className="legacy-tag">Flask/Jinja</span></div>
          <p>Estas áreas continúan en la interfaz actual mientras se migra cada vertical.</p>
          <div className="action-links">
            {order.legacy_routes.production && <a href={legacyUrl(order.legacy_routes.production)}><Icon name="factory" /><span><strong>Abrir Producción</strong><small>Ejecución y matriz operativa</small></span><Icon name="external" /></a>}
            {order.legacy_routes.tracking && <a href={legacyUrl(order.legacy_routes.tracking)}><Icon name="activity" /><span><strong>Seguimiento</strong><small>Avance, personal y documentos</small></span><Icon name="external" /></a>}
            {order.legacy_routes.warehouse && <a href={legacyUrl(order.legacy_routes.warehouse)}><Icon name="warehouse" /><span><strong>Abrir Almacén</strong><small>Abastecimiento de la OT</small></span><Icon name="external" /></a>}
          </div>
        </div>
      </section>
    </article>
  )
}
