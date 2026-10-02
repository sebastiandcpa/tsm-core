/** The source remains documentary; only the reviewed lot is imported. */
export interface PackingDraftRow {
  source: Record<string, unknown>
  value: Record<string, unknown>
  included: boolean
  needsWeight: boolean
  needsArea: boolean
}

export function createPackingDraft(components: Array<Record<string, unknown>>): PackingDraftRow[] {
  return components.map((source) => ({ source: { ...source }, value: { ...source }, included: true, needsWeight: false, needsArea: false }))
}

export function editPackingQuantity(row: PackingDraftRow, quantity: number): PackingDraftRow {
  const value: Record<string, unknown> = { ...row.value, cantidad: quantity }
  let needsWeight = false
  let needsArea = false
  for (const [unit, total, kind] of [
    ['peso_unitario_kg', 'peso_total_kg', 'weight'], ['area_unitaria_m2', 'area_total_m2', 'area'],
  ]) {
    const unitValue = row.value[unit]
    if (unitValue !== null && unitValue !== undefined && Number.isFinite(Number(unitValue))) {
      value[total] = Math.round(Number(unitValue) * quantity * 1e6) / 1e6
    } else if (quantity !== Number(row.source.cantidad) && row.source[total] != null) {
      value[total] = null
      if (kind === 'weight') needsWeight = true
      else needsArea = true
    } else {
      value[total] = row.source[total]
    }
  }
  return { ...row, value, needsWeight, needsArea }
}

export function packingDraftError(rows: PackingDraftRow[]): string | null {
  const selected = rows.filter((row) => row.included)
  if (!selected.length) return 'Selecciona al menos un elemento para este lote.'
  for (const { value, needsWeight, needsArea } of selected) {
    if (!String(value.marca ?? '').trim() || !Number.isInteger(Number(value.cantidad)) || Number(value.cantidad) <= 0) return 'Cada elemento debe tener marca y cantidad entera mayor que cero.'
    for (const field of ['peso_total_kg', 'area_total_m2']) {
      if (value[field] != null && (!Number.isFinite(Number(value[field])) || Number(value[field]) < 0)) return 'Revisa los pesos y áreas: deben ser números mayores o iguales a cero.'
    }
    if ((needsWeight && value.peso_total_kg == null) || (needsArea && value.area_total_m2 == null)) return 'Una cantidad cambió sin valor unitario. Completa el peso o área total de ese lote antes de importar.'
  }
  return null
}

export function packingDraftChanges(rows: PackingDraftRow[]) {
  return rows.filter((row) => !row.included || JSON.stringify(row.source) !== JSON.stringify(row.value)).map((row) => ({
    fila: row.source.fila_origen ?? null, incluido: row.included, antes: row.source, despues: row.included ? row.value : null,
  }))
}
