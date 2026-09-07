import { useEffect, useMemo, useState } from 'react'
import { getProductionOrder } from '../api'
import { ApiErrorState, SkeletonTable } from '../../../shared/ui/PageState'
import { LotKpiStrip } from './LotKpiStrip'
import { OperationalMatrix, type ProductionExecutionTarget } from './OperationalMatrix'
import { PackingListRail } from './PackingListRail'
import { ProductionRouteRibbon, ProductionProcessSidebar } from './ProductionRouteStrip'
import { ExecutionPanel } from './ExecutionPanel'
import { PackingListManager } from './PackingListManager'
import type { ProductionOrderWorkspace, ProductionProcessSummary } from '../types'

interface ProductionPanelProps {
  orderId: number
  onChanged?: () => void
}

/**
 * Production execution surface for a single OT, extracted from the former
 * ProductionOrderPage so it can live as the "Producción" tab of the OT
 * workspace. Execution remains within Production and uses server-side permissions.
 */
export function ProductionPanel({ orderId, onChanged }: ProductionPanelProps) {
  const [workspace, setWorkspace] = useState<ProductionOrderWorkspace | null>(null)
  const [packingListId, setPackingListId] = useState<number | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [executionTarget, setExecutionTarget] = useState<ProductionExecutionTarget | null>(null)
  const [managerOpen, setManagerOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    if (!workspace || workspace.order.id !== orderId) setLoading(true)
    setError(null)
    getProductionOrder(orderId, packingListId, controller.signal)
      .then(setWorkspace)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error
          ? reason
          : new Error('No se pudo cargar la información de producción de esta OT.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, packingListId, reloadKey])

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

  if (loading) return <SkeletonTable rows={8} />
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!workspace) return null

  const { selected_packing_list: selected } = workspace
  const routeLabel = workspace.routes.map((route) => route.name).join(' · ')

  return (
    <section className="production-panel" aria-label="Ejecución de producción de la orden">
      <div className="production-workspace">
        <aside className="production-sidebar">
          <PackingListRail
            items={workspace.packing_lists}
            activeId={selected?.id ?? null}
            onSelect={(id) => { setExecutionTarget(null); setPackingListId(id) }}
            canManage={workspace.capabilities.edit}
            onManage={() => setManagerOpen(true)}
          />
          <ProductionProcessSidebar processes={processSummaries} />
        </aside>

        <section className="production-workspace__center" aria-label="Avance del lote seleccionado">
          <ProductionRouteRibbon
            steps={routeSteps}
            routeLabel={routeLabel || 'Sin ruta asignada'}
          />
          {selected && (
            <LotKpiStrip
              lot={selected}
              elements={workspace.components.length}
              processes={processSummaries}
            />
          )}
          <OperationalMatrix
            orderId={workspace.order.id}
            packingListId={selected?.id ?? null}
            canEdit={workspace.capabilities.edit}
            onExecute={setExecutionTarget}
            processColumns={workspace.process_columns}
            components={workspace.components}
            emptyMessage={selected
              ? 'Este Packing List no tiene elementos de fabricación registrados.'
              : 'Selecciona un Packing List en el panel izquierdo para ver su matriz.'}
          />
          <p className="execution-note">Selecciona una cantidad en «Real» para consultar o registrar la ejecución de ese proceso. Los procesos sin una fila normalizada permanecen en consulta.</p>
          {executionTarget && <ExecutionPanel key={executionTarget.progressId} progressId={executionTarget.progressId}
            onChanged={() => { setReloadKey((key) => key + 1); onChanged?.() }}
            onClose={() => setExecutionTarget(null)} />}
        </section>
      </div>
      {managerOpen && workspace.capabilities.edit && <PackingListManager
        orderId={workspace.order.id}
        orderNumber={workspace.order.number}
        packingLists={workspace.packing_lists}
        activeId={selected?.id ?? null}
        onClose={() => setManagerOpen(false)}
        onChanged={(selectedId) => {
          setPackingListId(selectedId)
          setReloadKey((key) => key + 1)
          onChanged?.()
        }}
      />}
    </section>
  )
}
