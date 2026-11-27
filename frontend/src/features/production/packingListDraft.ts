export interface PackingDraftRow {
  source: Record<string, unknown>
  scaledSource?: Record<string, unknown>
  value: Record<string, unknown>
  included: boolean
  needsWeight: boolean
  needsArea: boolean
}

export function createPackingDraft(components: Array<Record<string, unknown>>, multiplier = 1): PackingDraftRow[] {
  return components.map((source) => {
    const scaledSource = { ...source }
    if (multiplier !== 1) {
      scaledSource.cantidad = Number(source.cantidad) * multiplier
      for (const field of ['peso_total_kg', 'area_total_m2']) {
        if (source[field] != null) scaledSource[field] = Number(source[field]) * multiplier
      }
    }
    return { source, scaledSource, value: { ...scaledSource }, included: true, needsWeight: false, needsArea: false }
  })
}

export function editPackingQuantity(row: PackingDraftRow, quantity: number, mode: 'lot' | 'scope' = 'lot'): PackingDraftRow {
  if (quantity === Number(row.value.cantidad)) return row
  const value: Record<string, unknown> = { ...row.value, cantidad: quantity }
  let needsWeight = false
  let needsArea = false
  const basis = row.scaledSource ?? row.source
  for (const [unit, total, kind] of [
    ['peso_unitario_kg', 'peso_total_kg', 'weight'], ['area_unitaria_m2', 'area_total_m2', 'area'],
  ]) {
    const sourceQuantity = Number(basis.cantidad)
    const sourceTotal = basis[total]
    const unitValue = basis[unit]
    if (quantity === sourceQuantity) {
      value[total] = sourceTotal
    } else if (mode === 'lot' && quantity <= sourceQuantity && sourceQuantity > 0 && sourceTotal != null) {
      value[total] = Number(sourceTotal) * quantity / sourceQuantity
    } else if (mode === 'scope' || quantity > sourceQuantity) {
      value[total] = null
      if (kind === 'weight') needsWeight = sourceTotal != null
      else needsArea = sourceTotal != null
    } else if (sourceTotal == null && unitValue != null && Number.isFinite(Number(unitValue))) {
      // A missing total stays unknown; a rounded unit value is not a measurement.
      value[total] = null
    } else {
      value[total] = sourceTotal
    }
  }
  return { ...row, value, needsWeight, needsArea }
}

export function packingDraftError(rows: PackingDraftRow[]): string | null {
  const selected = rows.filter((row) => row.included)
  if (!selected.length) return 'Selecciona al menos un elemento para el packing list.'
  for (const { value, needsWeight, needsArea } of selected) {
    if (!String(value.marca ?? '').trim() || !Number.isInteger(Number(value.cantidad)) || Number(value.cantidad) <= 0) return 'Cada elemento debe tener marca y cantidad entera mayor que cero.'
    for (const field of ['peso_total_kg', 'area_total_m2']) {
      if (value[field] != null && (!Number.isFinite(Number(value[field])) || Number(value[field]) < 0)) return 'Revisa los pesos y áreas: deben ser números mayores o iguales a cero.'
    }
    if ((needsWeight && value.peso_total_kg == null) || (needsArea && value.area_total_m2 == null)) return 'Revisa el peso y el área total de las filas cuya cantidad cambió antes de importar.'
  }
  return null
}

export function packingDraftChanges(rows: PackingDraftRow[]) {
  return rows.filter((row) => !row.included || JSON.stringify(row.source) !== JSON.stringify(row.value)).map((row) => ({
    fila: row.source.fila_origen ?? null, incluido: row.included, antes: row.source, despues: row.included ? row.value : null,
  }))
}
