import { useState } from 'react'
import type { LaborRoster, LaborStructure } from './api'

export function scopeLabel(row: LaborStructure) {
  return `${row.codigo} · ${row.site || 'Site pendiente'}`
}

export function matchingLots(roster: LaborRoster, order: string, ids: number[]) {
  return (roster.packing_lists || []).filter((lot) => lot.ot_id === Number(order)
    && ids.every((id) => lot.estructura_ids?.includes(id)))
}

export function LaborScopePicker({ roster, order, selected, onChange, label = 'Estructuras de Alcance (opcional)', historical = [] }: {
  roster: LaborRoster; order: string; selected: number[]; onChange: (ids: number[]) => void; label?: string; historical?: LaborStructure[]
}) {
  const [search, setSearch] = useState('')
  const active = (roster.estructuras || []).filter((row) => row.ot_id === Number(order))
  const rows = [...historical.filter((row) => row.ot_id === Number(order)), ...active.filter((row) => !historical.some((old) => old.id === row.id))]
  const chosen = rows.filter((row) => selected.includes(row.id))
  const filtered = rows.filter((row) => `${scopeLabel(row)} ${row.sub_ot || ''} ${row.tipo || ''} ${row.tipo_nombre || ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
  return <details className="labor-scope-picker">
    <summary>{label}{chosen.length > 0 && <strong>{chosen.map(scopeLabel).join('; ')}</strong>}</summary>
    <p>Identifica qué estructura se trabajó, aunque aún no tenga Packing List. Puedes dejarla pendiente.</p>
    {rows.length > 6 && <label>Buscar estructura, Sub-OT o site<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>}
    <div className="labor-scope-picker__options" role="group" aria-label={label}>
      {filtered.map((row) => <label key={row.id} className="labor-scope-picker__option">
        <input type="checkbox" checked={selected.includes(row.id)} onChange={(event) => onChange(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))} />
        <span><strong>{scopeLabel(row)}</strong><small>Sub-OT: {row.sub_ot || 'Sin Sub-OT'} · Tipo: {row.tipo || 'Pendiente'}{row.tipo_nombre ? ` · ${row.tipo_nombre}` : ''}</small></span>
      </label>)}
    </div>
    {!rows.length && <p>No hay estructuras de alcance confirmado para esta OT. Guarda el tareo por OT y proceso; podrás relacionarlas después.</p>}
    {chosen.length > 1 && <p>Trabajo conjunto: las horas se cuentan una sola vez. No se reparten automáticamente entre estructuras.</p>}
    {chosen.length > 0 && <button type="button" className="button button--secondary button--compact" onClick={() => onChange([])}>Dejar Alcance pendiente</button>}
  </details>
}
