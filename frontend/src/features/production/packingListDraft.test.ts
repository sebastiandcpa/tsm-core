import { describe, expect, it } from 'vitest'
import { createPackingDraft, editPackingQuantity, packingDraftError } from './packingListDraft'

describe('Separación del Excel en lotes', () => {
  it('separa MA 2 en MA 1, recalcula peso y conserva el origen', () => {
    const source = { marca: 'MA', cantidad: 2, peso_unitario_kg: 12.1, peso_total_kg: 24.2, area_unitaria_m2: 2, area_total_m2: 4 }
    const [row] = createPackingDraft([source])
    const edited = editPackingQuantity(row, 1)
    expect(edited.value).toMatchObject({ cantidad: 1, peso_total_kg: 12.1, area_total_m2: 2 })
    expect(source.cantidad).toBe(2)
    expect(edited.source.peso_total_kg).toBe(24.2)
    expect(packingDraftError([edited])).toBeNull()
  })
  it('exige revisar el total si no existe peso unitario', () => {
    const [row] = createPackingDraft([{ marca: 'MA', cantidad: 2, peso_total_kg: 24.2 }])
    const edited = editPackingQuantity(row, 1)
    expect(edited.value.peso_total_kg).toBeNull()
    expect(packingDraftError([edited])).toMatch(/sin valor unitario/)
    edited.value.peso_total_kg = 12.1
    expect(packingDraftError([edited])).toBeNull()
  })
  it('conserva las piezas múltiples de una estructura y rechaza cantidades inválidas', () => {
    const [row] = createPackingDraft([{ marca: 'PLACA', cantidad: 4 }])
    expect(row.value.cantidad).toBe(4)
    expect(packingDraftError([editPackingQuantity(row, 1.5)])).toMatch(/entera/)
    expect(packingDraftError([{ ...row, included: false }])).toMatch(/al menos/)
  })
})
