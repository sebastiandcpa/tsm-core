import { Icon } from '../../../shared/ui/Icon'
import type { ProductionOrderWorkspace } from '../types'

interface PackingListRailProps {
  items: ProductionOrderWorkspace['packing_lists']
  activeId: number | null
  onSelect: (id: number) => void
  canManage: boolean
  onManage: () => void
  onImport?: () => void
}

export function PackingListRail({ items, activeId, onSelect, canManage, onManage, onImport }: PackingListRailProps) {
  return (
    <aside className="production-rail" aria-label="Packing Lists y sites de la orden">
      <header>
        <p><Icon name="table" />Packing Lists</p>
        <div className="production-rail__heading-actions">
          <span>{items.length}</span>
          {canManage && <button type="button" onClick={onManage} aria-label="Administrar Packing Lists">Gestionar</button>}
        </div>
      </header>
      <div className="production-rail__list">
        {canManage && onImport && <button type="button" className="button button--primary" onClick={onImport}>Importar packing list</button>}
        {items.length === 0 && (
          <p className="production-rail__empty">Esta OT todavía no tiene Packing Lists registrados.</p>
        )}
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`production-rail__item ${activeId === item.id ? 'is-active' : ''}`}
            aria-pressed={activeId === item.id}
            onClick={() => onSelect(item.id)}
          >
            <span>
              <strong title={item.name}>{item.name}</strong>
              <small>{item.site || 'Sin site'} · {item.component_count} {item.component_count === 1 ? 'elemento' : 'elementos'}</small>
            </span>
            <Icon name="chevron" />
          </button>
        ))}
      </div>
    </aside>
  )
}
