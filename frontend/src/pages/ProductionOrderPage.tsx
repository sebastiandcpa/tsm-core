import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiClientError, legacyUrl } from '../api/client'
import { getProductionOrder } from '../api/production'
import { Icon } from '../components/Icon'
import { EmptyState, ErrorState, SkeletonObjectHeader } from '../components/PageState'
import { ProgressBar } from '../components/ProgressBar'
import { StatusBadge } from '../components/StatusBadge'
import type { ProductionOrderWorkspace } from '../types/api'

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

  const processByComponent = useMemo(() => new Map(
    (workspace?.components || []).map((component) => [
      component.id,
      new Map(component.processes.map((process) => [process.code, process])),
    ]),
  ), [workspace])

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

  const { order, summary, selected_packing_list: selected } = workspace
  return (
    <article className="page-stack production-order-page" aria-labelledby="production-order-title">
      <header className="object-header">
        <div className="object-header__nav">
          <Link className="back-link" to="/production"><Icon name="back" /> Volver a Producción</Link>
          <StatusBadge status={order.status} />
        </div>
        
        <div className="object-header__title">
          <h1 id="production-order-title">{order.number}</h1>
          <p>{order.description || 'Sin descripción registrada'}</p>
        </div>

        <div className="object-header__meta">
          <div className="meta-group">
            <span className="meta-label">Cliente</span>
            <strong className="meta-value">{order.client || 'Sin cliente'}</strong>
            <small className="meta-subtext">{order.site || 'Sin site registrado'}</small>
          </div>
          <div className="meta-group">
            <span className="meta-label">Fechas de Producción</span>
            <strong className="meta-value">{showDate(order.dates.start)}</strong>
            <small className="meta-subtext">hasta {showDate(order.dates.end)}</small>
          </div>
          <div className="meta-group">
            <span className="meta-label">Métricas de lote</span>
            <strong className="meta-value">{summary.packing_lists} Packing Lists</strong>
            <small className="meta-subtext">{summary.fabrication_items} ítems · {summary.supply_items} suministros</small>
          </div>
          <div className="meta-group meta-group--progress">
            <span className="meta-label">Avance físico ({number.format(summary.advanced_weight_kg)} de {number.format(summary.total_weight_kg)} kg)</span>
            <strong className="meta-value">{summary.progress.toFixed(1)}%</strong>
            <ProgressBar value={summary.progress} label="Avance físico" />
          </div>
        </div>

        <div className="object-header__tabs">
          <button type="button" className="object-tab is-active">Matriz Operativa</button>
          <div className="object-header__actions">
            <Link className="button button--secondary" to={`/orders/${order.id}`}><Icon name="orders" /> Resumen OT</Link>
            <Link className="button button--secondary" to="/production/tracking"><Icon name="activity" /> Seguimiento</Link>
            {workspace.capabilities.edit && (
              <a className="button button--secondary" href={legacyUrl(workspace.legacy_routes.workspace)} title="Operaciones de edición en workspace de origen">
                <Icon name="external" /> Edición avanzada
              </a>
            )}
          </div>
        </div>
      </header>

      <section className="production-order__workspace" aria-label="Matriz de producción">
        <header className="production-order__toolbar">
          <div><p className="eyebrow">Selección de lote</p><h2>Lista de empaque</h2></div>
          <label className="select-control">
            <span className="sr-only">Seleccionar Packing List</span>
            <select value={selected?.id || ''} onChange={(event) => setPackingListId(Number(event.target.value))} disabled={!workspace.packing_lists.length}>
              {!workspace.packing_lists.length && <option value="">Sin Packing Lists</option>}
              {workspace.packing_lists.map((item) => <option key={item.id} value={item.id}>{item.name}{item.site ? ` · ${item.site}` : ''} · {item.component_count} ítems</option>)}
            </select>
          </label>
          {selected && <div className="production-order__lot-summary"><span>Avance del lote</span><strong>{selected.progress.toFixed(1)}%</strong><small>{number.format(selected.advanced_weight_kg)} / {number.format(selected.total_weight_kg)} kg</small></div>}
        </header>

        {workspace.routes.length > 0 && <div className="production-order__routes" aria-label="Rutas reales del lote">
          {workspace.routes.map((route) => <div key={route.id}><strong>{route.name}</strong><span>{route.processes.map((process) => process.name).join(' → ')}</span></div>)}
        </div>}

        {!selected && <EmptyState title="Esta OT todavía no tiene Packing Lists" message="No se han registrado listas de empaque para esta orden." />}
        {selected && workspace.components.length === 0 && <EmptyState title="No hay elementos de fabricación en este Packing List" message="Los suministros permanecen en Almacén; selecciona otro lote." />}
        {selected && workspace.components.length > 0 && <div className="production-matrix-scroll" tabIndex={0} aria-label="Matriz de producción con desplazamiento interno">
          <table className="production-matrix">
            <thead><tr><th>Marca</th><th>Cant.</th><th>Descripción</th><th>Perfil / material</th><th>Peso total</th><th>Ruta</th>{workspace.process_columns.map((process) => <th key={process.code}>{process.name}</th>)}<th>Avance</th></tr></thead>
            <tbody>{workspace.components.map((component) => {
              const cells = processByComponent.get(component.id)
              return <tr key={component.id}>
                <th scope="row">{component.code}</th>
                <td>{component.quantity} {component.unit}</td>
                <td>{component.description || 'Sin descripción'}</td>
                <td>{[component.profile, component.material].filter(Boolean).join(' · ') || '—'}</td>
                <td>{component.total_weight_kg === null ? '—' : `${number.format(component.total_weight_kg)} kg`}</td>
                <td>{component.route?.name || 'Sin ruta'}</td>
                {workspace.process_columns.map((process) => {
                  const cell = cells?.get(process.code)
                  return <td className="production-matrix__process" key={process.code}>
                    {cell ? <><strong>{cell.progress === null ? 'Pend.' : `${cell.progress.toFixed(1)}%`}</strong><small>{cell.completed_quantity === null ? 'Sin registro' : `${cell.completed_quantity} / ${component.quantity}`}</small></> : <span>—</span>}
                  </td>
                })}
                <td className="production-matrix__total"><strong>{component.progress.toFixed(1)}%</strong></td>
              </tr>
            })}</tbody>
          </table>
        </div>}
      </section>
    </article>
  )
}
