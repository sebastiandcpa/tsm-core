import { useEffect, useState } from 'react'
import { getProductionOrder } from '../api'
import { ApiErrorState, SkeletonTable } from '../../../shared/ui/PageState'
import { PackingListRail } from './PackingListRail'
import { PackingListManager } from './PackingListManager'
import { PackingProgressPanel } from './PackingProgressPanel'
import type { ProductionOrderWorkspace } from '../types'
import '../production-order.css'
import '../production.css'

interface ProductionPanelProps {
  orderId: number
  locked?: boolean
  onChanged?: () => void
  onDirtyChange?: (dirty: boolean) => void
}

export function ProductionPanel({ orderId, locked, onChanged, onDirtyChange }: ProductionPanelProps) {
  const [workspace, setWorkspace] = useState<ProductionOrderWorkspace | null>(null)
  const [packingListId, setPackingListId] = useState<number | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [managerMode, setManagerMode] = useState<'import' | 'manage' | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    if (!workspace || workspace.order.id !== orderId) setLoading(true)
    setError(null)
    getProductionOrder(orderId, packingListId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setWorkspace(data) })
      .catch(reason => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error('No se pudo cargar la producción de esta OT.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, packingListId, reloadKey])

  if (loading) return <SkeletonTable rows={8} />
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey(key => key + 1)} />
  if (!workspace) return null

  const selected = workspace.selected_packing_list
  const canEdit = workspace.capabilities.edit && !locked
  const openManager = () => setManagerMode('manage')
  const openImport = () => setManagerMode('import')

  return <section className="production-panel" aria-label="Producción de la orden">
    <div className="production-workspace">
      <PackingListRail
        items={workspace.packing_lists}
        activeId={selected?.id ?? null}
        onSelect={setPackingListId}
        canManage={canEdit}
        onManage={openManager}
        onImport={workspace.packing_lists.length ? openImport : undefined}
      />
      <section className="production-workspace__center" aria-label="Avance del packing list">
        {selected
          ? <PackingProgressPanel key={selected.id} orderId={orderId} packingListId={selected.id}
              canEdit={canEdit} refreshKey={reloadKey} onManage={openManager} onChanged={onChanged} onDirtyChange={onDirtyChange} />
          : <div className="packing-progress">
              <p>Selecciona o crea un packing list para registrar el avance.</p>
              {canEdit && <button type="button" className="button button--primary" onClick={openImport}>Importar packing list</button>}
            </div>}
      </section>
    </div>
    {managerMode && canEdit && <PackingListManager
      orderId={workspace.order.id}
      orderNumber={workspace.order.number}
      packingLists={workspace.packing_lists}
      activeId={selected?.id ?? null}
      startNew={managerMode === 'import'}
      onClose={() => setManagerMode(null)}
      onChanged={selectedId => {
        setPackingListId(selectedId)
        setReloadKey(key => key + 1)
        onChanged?.()
      }}
    />}
  </section>
}
