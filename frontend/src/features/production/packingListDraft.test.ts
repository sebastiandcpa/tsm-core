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
  it('divide desde el peso total aunque no exista peso unitario', () => {
    const [row] = createPackingDraft([{ marca: 'MA', cantidad: 2, peso_total_kg: 24.2 }])
    const edited = editPackingQuantity(row, 1)
    expect(edited.value.peso_total_kg).toBe(12.1)
    expect(packingDraftError([edited])).toBeNull()
  })
  it('conserva el peso real de 1ET-44 al editar 30 piezas y divide 15 proporcionalmente', () => {
    const [row] = createPackingDraft([{ marca: '1ET-44', cantidad: 30, peso_unitario_kg: 10.9, peso_total_kg: 326.1 }])
    expect(editPackingQuantity(row, 30).value.peso_total_kg).toBe(326.1)
    const half = editPackingQuantity(row, 15)
    expect(half.value.peso_total_kg).toBeCloseTo(163.05, 10)
    expect(editPackingQuantity(half, 30).value.peso_total_kg).toBe(326.1)
    const scope = editPackingQuantity(row, 15, 'scope')
    expect(scope.value.peso_total_kg).toBeNull()
    expect(packingDraftError([scope])).toMatch(/Revisa el peso y el área/)
    expect(packingDraftError([editPackingQuantity(scope, 15, 'scope')])).toMatch(/Revisa el peso y el área/)
    scope.value.peso_total_kg = 170
    expect(packingDraftError([scope])).toBeNull()
  })
  it('conserva las piezas múltiples de una estructura y rechaza cantidades inválidas', () => {
    const [row] = createPackingDraft([{ marca: 'PLACA', cantidad: 4 }])
    expect(row.value.cantidad).toBe(4)
    expect(packingDraftError([editPackingQuantity(row, 1.5)])).toMatch(/entera/)
    expect(packingDraftError([{ ...row, included: false }])).toMatch(/al menos/)
  })
  it('escala una estructura desde el peso total exacto y mantiene S/D', () => {
    const source = [{ marca: 'PL-1', cantidad: 3, peso_total_kg: 32.61, peso_unitario_kg: 10.9 },
      { marca: 'PL-2', cantidad: 2, peso_total_kg: null }]
    const [plate, unknown] = createPackingDraft(source, 10)
    expect(plate.value).toMatchObject({ cantidad: 30, peso_total_kg: 326.1, peso_unitario_kg: 10.9 })
    expect(unknown.value).toMatchObject({ cantidad: 20, peso_total_kg: null })
    expect(editPackingQuantity(plate, 15).value.peso_total_kg).toBeCloseTo(163.05)
    expect(createPackingDraft(source)[0].value).toEqual(source[0])
  })
})
