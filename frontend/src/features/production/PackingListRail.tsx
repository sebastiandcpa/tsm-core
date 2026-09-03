import { Icon } from '../../components/Icon'
import type { ProductionOrderWorkspace } from '../../types/api'

interface PackingListRailProps {
  items: ProductionOrderWorkspace['packing_lists']
  activeId: number | null
  onSelect: (id: number) => void
}

// Historical Packing Lists / Sites rail. Read-only: the current API exposes no
// create/import/reorder action, so none is rendered.
export function PackingListRail({ items, activeId, onSelect }: PackingListRailProps) {
  return (
    <aside className="production-rail" aria-label="Packing Lists y sites de la orden">
      <header>
        <p>Packing Lists / Sites</p>
        <span>{items.length}</span>
      </header>
      <div className="production-rail__list">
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
              <small>{item.site || 'Sin site'} · {item.component_count} ítems</small>
            </span>
            <Icon name="chevron" />
          </button>
        ))}
      </div>
    </aside>
  )
}
