import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { getProductionOrder } from '../api'
import { ApiErrorState, SkeletonTable } from '../../../shared/ui/PageState'
import { PackingListManager } from './PackingListManager'
import { PackingProgressSharing } from './PackingProgressSharing'
import { ProductionDaySheet } from './ProductionDaySheet'
import { ProductionRouteEditor } from './ProductionRouteEditor'
import { Modal } from '../../../shared/ui/Modal'
import { Icon } from '../../../shared/ui/Icon'
import type { ProductionOrderWorkspace } from '../types'
import '../production-order.css'
import '../production.css'

interface ProductionPanelProps {
  orderId: number
  onChanged?: () => void
  activityAction?: ReactNode
}

type ManagerMode = 'new' | 'lists' | 'route' | 'share'

export function ProductionPanel({ orderId, onChanged, activityAction }: ProductionPanelProps) {
  const [workspace, setWorkspace] = useState<ProductionOrderWorkspace | null>(null)
  const [packingListId, setPackingListId] = useState<number | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [manager, setManager] = useState<{ mode: ManagerMode; trigger: HTMLElement } | null>(null)
  const closeManager = useCallback(() => setManager(null), [])
  const refreshExecution = useCallback(() => setReloadKey(key => key + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getProductionOrder(orderId, packingListId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setWorkspace(data) })
      .catch(reason => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error('No se pudo cargar la producción de esta OT.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, packingListId, reloadKey])

  if (!workspace) return error ? <ApiErrorState error={error} retry={refreshExecution} /> : <SkeletonTable rows={8} />

  const selected = workspace.selected_packing_list
  // Gestionar producción es sólo del administrador; registrar el avance, de los tres roles.
  const canEdit = workspace.capabilities.manage ?? workspace.capabilities.edit

  return <section className="production-day-workspace" aria-label="Producción de la orden">
    {error && <ApiErrorState error={error} retry={refreshExecution} />}
    <ProductionDaySheet workspace={workspace} canEdit={canEdit} canRecord={workspace.capabilities.record ?? workspace.capabilities.edit} refreshing={loading || Boolean(error)} refreshKey={reloadKey}
      activityAction={activityAction} onSelect={setPackingListId}
      onManage={(mode, trigger) => setManager({ mode, trigger })} onChanged={onChanged}
      onLotsChanged={selectedId => { if (selectedId !== undefined) setPackingListId(selectedId); setReloadKey(key => key + 1) }}
      onExecutionChanged={refreshExecution} />
    {canEdit && (manager?.mode === 'new' || manager?.mode === 'lists') && <PackingListManager
      orderId={workspace.order.id}
      orderNumber={workspace.order.number}
      packingLists={workspace.packing_lists}
      activeId={selected?.id ?? null}
      startNew={manager.mode === 'new'}
      productionDay
      returnFocus={manager.trigger}
      onClose={closeManager}
      onChanged={selectedId => {
        setPackingListId(selectedId)
        setReloadKey(key => key + 1)
        onChanged?.()
      }}
    />}
    {canEdit && manager?.mode === 'route' && <ProductionRouteEditor orderId={orderId} orderNumber={workspace.order.number}
      configuration={workspace.route_configuration} returnFocus={manager.trigger} onClose={closeManager} onChanged={refreshExecution} />}
    {canEdit && manager?.mode === 'share' && selected && <Modal label="Enlaces y fotos" returnFocus={manager.trigger}
      onClose={closeManager} dialogClassName="production-day__dialog">
      <button className="button button--secondary" type="button" aria-label="Cerrar" onClick={closeManager}><Icon name="close" /></button>
      <PackingProgressSharing orderId={orderId} packingListId={selected.id} />
    </Modal>}
  </section>
}
