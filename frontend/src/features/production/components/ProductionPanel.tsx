import { useCallback, useEffect, useMemo, useState } from 'react'
import { getProductionOrder } from '../api'
import { ApiErrorState, SkeletonTable } from '../../../shared/ui/PageState'
import { Icon } from '../../../shared/ui/Icon'
import { LotKpiStrip } from './LotKpiStrip'
import { OperationalMatrix, type ProductionExecutionTarget } from './OperationalMatrix'
import { PackingListRail } from './PackingListRail'
import { ProductionRouteRibbon, ProductionProcessSidebar } from './ProductionRouteStrip'
import { ExecutionModal } from './ExecutionModal'
import { PackingListManager } from './PackingListManager'
import { ProductionRouteEditor } from './ProductionRouteEditor'
import { StructureBatchPanel } from './StructureBatchPanel'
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
  const [executionReturnFocus, setExecutionReturnFocus] = useState<HTMLButtonElement | null>(null)
  const [managerOpen, setManagerOpen] = useState(false)
  const [routeEditorOpen, setRouteEditorOpen] = useState(false)
  const [routeEditorReturnFocus, setRouteEditorReturnFocus] = useState<HTMLButtonElement | null>(null)
  const closeExecution = useCallback(() => setExecutionTarget(null), [])
  const closeRouteEditor = useCallback(() => setRouteEditorOpen(false), [])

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

  // The process strip uses the same physical contract as the OT: each cell is
  // weighted by the component kg. A hundred light pieces must not hide one
  // heavy element still pending.
  const processSummaries = useMemo<ProductionProcessSummary[]>(() => {
    if (!workspace || workspace.process_columns.length === 0) return []
    return workspace.process_columns.map((process) => {
      let weighted = 0
      let totalWeight = 0
      for (const component of workspace.components) {
        const value = component.processes.find((cell) => cell.code === process.code)?.progress
        const weight = component.total_weight_kg
        if (value === null || value === undefined || weight === null || weight <= 0) continue
        weighted += value * weight
        totalWeight += weight
      }
      const progress = totalWeight > 0 ? weighted / totalWeight : 0
      return { code: process.code, name: process.name, progress }
    })
  }, [workspace])

  if (loading) return <SkeletonTable rows={8} />
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!workspace) return null

  const { selected_packing_list: selected } = workspace
  const route = workspace.route_configuration
  // La alerta nombra los procesos como la matriz, no por su código interno.
  const processName = new Map(workspace.process_columns.map((column) => [column.code, column.name]))

  return (
    <section className="production-panel" aria-label="Ejecución de producción de la orden">
      {workspace.progress_issues.length > 0 && (
        <details className="production-integrity" open>
          <summary>
            <Icon name="warning" />
            <span>
              <strong>{workspace.progress_issues.length} elementos requieren revisión</strong>
              <small>Revisa los pesos y procesos de estos elementos.</small>
            </span>
          </summary>
          <ul>
            {workspace.progress_issues.map((issue) => {
              const reasons = [
                issue.missing_weight ? 'sin peso válido' : null,
                issue.missing_route ? 'sin ruta publicada' : null,
                issue.missing_processes.length > 0
                  ? `procesos sin registro: ${issue.missing_processes.map((code) => processName.get(code) ?? code.toUpperCase()).join(', ')}`
                  : null,
              ].filter(Boolean)
              return (
                <li key={issue.component_id}>
                  <strong>{issue.component_code}</strong>
                  <span>{issue.packing_list_name ?? `Packing List ${issue.packing_list_id}`}</span>
                  <small>{reasons.join(' · ')}</small>
                </li>
              )
            })}
          </ul>
        </details>
      )}
      {workspace.capabilities.structure_batches && <StructureBatchPanel
        orderId={workspace.order.id}
        canEdit={workspace.capabilities.edit}
        refreshKey={reloadKey}
        onChanged={() => { setReloadKey((key) => key + 1); onChanged?.() }}
      />}
      <div className="production-workspace">
        <aside className="production-sidebar">
          <PackingListRail
            items={workspace.packing_lists}
            activeId={selected?.id ?? null}
            onSelect={(id) => { setExecutionTarget(null); setPackingListId(id) }}
            canManage={workspace.capabilities.edit}
            onManage={() => setManagerOpen(true)}
          />
          <ProductionProcessSidebar processes={workspace.process_summaries ?? processSummaries} />
        </aside>

        <section className="production-workspace__center" aria-label="Avance del lote seleccionado">
          <ProductionRouteRibbon
            steps={route.steps}
            routeLabel={route.name}
            state={route.state}
            totalWeight={route.total_weight}
            showConfigure={workspace.capabilities.edit}
            canConfigure={workspace.capabilities.configure_route}
            configureReason={route.lock_reason}
            onConfigure={(trigger) => {
              if (!workspace.capabilities.configure_route) return
              setRouteEditorReturnFocus(trigger)
              setRouteEditorOpen(true)
            }}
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
            // Whether this user may act on production, which is what decides
            // if the row actions exist at all. `capabilities.execute` also folds
            // in whether the *route* is executable, and an OT on an inherited
            // route would then lose the whole actions column for everybody.
            // Which processes are actionable stays a per-row question, answered
            // by each cell's progress_id.
            canEdit={workspace.capabilities.edit}
            canExecute={workspace.capabilities.execute}
            onExecute={(target, trigger) => {
              setExecutionReturnFocus(trigger)
              setExecutionTarget(target)
            }}
            processColumns={workspace.process_columns}
            components={workspace.components}
            emptyMessage={selected
              ? 'Este Packing List no tiene elementos de fabricación registrados.'
              : 'Selecciona un Packing List en el panel izquierdo para ver su matriz.'}
          />
        </section>
      </div>
      {executionTarget && <ExecutionModal
        key={executionTarget.progressId}
        target={executionTarget}
        returnFocus={executionReturnFocus}
        onChanged={() => { setReloadKey((key) => key + 1); onChanged?.() }}
        onClose={closeExecution}
      />}
      {routeEditorOpen && workspace.capabilities.configure_route && <ProductionRouteEditor
        orderId={workspace.order.id}
        orderNumber={workspace.order.number}
        configuration={workspace.route_configuration}
        returnFocus={routeEditorReturnFocus}
        onClose={closeRouteEditor}
        onChanged={() => { setReloadKey((key) => key + 1); onChanged?.() }}
      />}
      {managerOpen && workspace.capabilities.edit && <PackingListManager
        orderId={workspace.order.id}
        orderNumber={workspace.order.number}
        packingLists={workspace.packing_lists}
        activeId={selected?.id ?? null}
        route={workspace.route_configuration}
        canConfigureRoute={workspace.capabilities.configure_route}
        onConfigureRoute={(trigger) => {
          if (!workspace.capabilities.configure_route) return
          setRouteEditorReturnFocus(trigger)
          setRouteEditorOpen(true)
        }}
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
