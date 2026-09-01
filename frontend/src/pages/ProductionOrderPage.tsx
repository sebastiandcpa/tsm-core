import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiClientError, legacyUrl } from '../api/client'
import { getProductionOrder } from '../api/production'
import { Icon } from '../components/Icon'
import { EmptyState, ErrorState, LoadingState } from '../components/PageState'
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

  if (loading) return <LoadingState label="Preparando workspace de producción" />
  if (error) return <ErrorState
    title={error.notFound ? 'Orden de producción no encontrada' : undefined}
    message={error.message}
    retry={error.notFound ? undefined : () => setReloadKey((key) => key + 1)}
  />
  if (!workspace) return null

  const { order, summary, selected_packing_list: selected } = workspace
  return (
    <article className="page-stack production-order" aria-labelledby="production-order-title">
      <header className="production-order__object surface">
        <div className="production-order__identity">
          <Link to="/production"><Icon name="back" />Producción</Link>
          <p className="eyebrow">Orden de producción</p>
          <h1 id="production-order-title">{order.number}</h1>
          <strong>{order.client || 'Cliente no registrado'}</strong>
          <p>{order.description || 'Sin descripción registrada'}</p>
        </div>
        <dl className="production-order__facts">
          <div><dt>Estado</dt><dd><StatusBadge status={order.status} /></dd></div>
          <div><dt>Inicio</dt><dd>{showDate(order.dates.start)}</dd></div>
          <div><dt>Término</dt><dd>{showDate(order.dates.end)}</dd></div>
          <div><dt>Site activo</dt><dd>{order.site || 'Sin site'}</dd></div>
        </dl>
        <div className="production-order__actions">
          {workspace.capabilities.view_tracking && <a className="button button--secondary" href={legacyUrl(workspace.legacy_routes.tracking)}><Icon name="activity" />Seguimiento</a>}
          {workspace.capabilities.view_reports && workspace.legacy_routes.reports && <a className="button button--secondary" href={legacyUrl(workspace.legacy_routes.reports)}><Icon name="report" />Reportes</a>}
          <a className="button button--primary" href={legacyUrl(workspace.legacy_routes.workspace)}><Icon name="external" />{workspace.capabilities.edit ? 'Editar en workspace actual' : 'Abrir vista actual'}</a>
        </div>
      </header>

      <section className="production-order__summary surface" aria-label="Resumen operativo">
        <div className="production-order__progress"><span>Avance físico</span><strong>{summary.progress.toFixed(1)}%</strong><ProgressBar value={summary.progress} label="Avance físico" /></div>
        <dl>
          <div><dt>Peso planificado</dt><dd>{number.format(summary.total_weight_kg)} kg</dd></div>
          <div><dt>Peso avanzado</dt><dd>{number.format(summary.advanced_weight_kg)} kg</dd></div>
          <div><dt>Packing Lists</dt><dd>{summary.packing_lists}</dd></div>
          <div><dt>Fabricación</dt><dd>{summary.fabrication_items} ítems</dd></div>
          <div><dt>Suministros</dt><dd>{summary.supply_items} ítems</dd></div>
        </dl>
      </section>

      <section className="production-order__workspace surface">
        <header className="production-order__toolbar">
          <div><p className="eyebrow">Packing Lists / sites</p><h2>Matriz de producción</h2></div>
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

        {!selected && <EmptyState title="Esta OT todavía no tiene Packing Lists" message="La importación y creación continúan temporalmente en el workspace actual." />}
        {selected && workspace.components.length === 0 && <EmptyState title="No hay elementos de fabricación en este Packing List" message="Los suministros permanecen en Almacén; selecciona otro lote o revisa la importación actual." />}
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
        <footer className="production-order__notice"><Icon name="activity" /><span>Vista React de consulta. Importación, personal, mensajería y edición retrospectiva permanecen en el workspace actual hasta completar su contrato API.</span></footer>
      </section>
    </article>
  )
}
