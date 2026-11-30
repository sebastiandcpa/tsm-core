import { Workbook } from 'exceljs'
import { describe, expect, it } from 'vitest'
import { parsePackingListExcel } from './packingListExcel'
import { distributionError, editDistribution, type ProgressRow, movesToReach } from './packingProgress'

describe('Importación de Excel y distribución de Avance', () => {
  for (const secondWeight of [null, 39.82]) {
    it(`importa el Excel con peso adicional ${secondWeight ?? 'S/D'} conservando los totales`, async () => {
      const workbook = new Workbook()
      const sheet = workbook.addWorksheet('Packing List')
      sheet.addRows([
        ['OT 2026-9997'],
        ['Marca', 'Descripción', 'Cantidad', 'Peso Unitario (kg)', 'Peso Total (kg)'],
        ['PL-01', 'Platina', 30, 10.9, 326.1],
        ['PL-02', 'Soporte', 132, null, secondWeight],
        ['PERNERIA'],
        ['PE-01', 'Perno', 8, 0.3, 2.4],
      ])
      const source = Buffer.from(await workbook.xlsx.writeBuffer())
      const file = {
        name: 'Packing List OT 26-9997.xlsx',
        arrayBuffer: async () => source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength),
      } as File
      const preview = await parsePackingListExcel(file, '2026-9997')
      const fabrication = preview.components.filter(row => row.categoria === 'FABRICACION')

      expect(fabrication).toHaveLength(2)
      expect(fabrication.reduce((total, row) => total + Number(row.cantidad), 0)).toBe(162)
      expect(preview.totalWeightKg).toBeCloseTo(326.1 + (secondWeight ?? 0), 8)
      expect(Buffer.from(preview.sourceBase64!, 'base64')).toEqual(source)
      expect(fabrication[0]).toMatchObject({ marca: 'PL-01', cantidad: 30, peso_total_kg: 326.1, peso_unitario_kg: 10.9 })
      expect(fabrication[1]).toMatchObject({ marca: 'PL-02', cantidad: 132, peso_total_kg: secondWeight })
      await expect(parsePackingListExcel(file, '2026-9998')).rejects.toThrow(/bloqueada/)
    })
  }
  it('calcula el saldo pendiente y rechaza excedentes o fracciones', () => {
    const row = { id: '1', code: 'A', quantity: 10, counts: { pending: 10, enabled: 0, process: 0, ready: 0, galvanized: 0, complete: 0 } } as ProgressRow
    const partial = editDistribution(row, 'ready', 8)
    expect(partial.counts.pending).toBe(2)
    expect(distributionError(partial)).toBeNull()
    expect(distributionError(editDistribution(row, 'ready', 11))).toMatch(/10 piezas/)
    expect(distributionError(editDistribution(row, 'ready', 1.5))).toBeTruthy()
    expect(row.counts.pending).toBe(10)
  })
})

describe('movesToReach · llenado de planta por celda', () => {
  const row = { id: '7', code: 'I-5', counts: { pending: 10, enabled: 2, process: 3, ready: 1, galvanized: 0, complete: 0 } }

  it('toma primero del estado anterior más cercano y sigue pasos válidos', () => {
    const moves = movesToReach(row, 'ready', 6)
    expect(moves).toEqual([
      { id: '7', from: 'process', to: 'ready', quantity: 3 },
      { id: '7', from: 'enabled', to: 'ready', quantity: 2 },
    ])
  })

  it('desde Pendiente recorre los estados intermedios', () => {
    const moves = movesToReach({ ...row, counts: { ...row.counts, enabled: 0, process: 0 } }, 'ready', 3)
    expect(moves).toEqual([
      { id: '7', from: 'pending', to: 'enabled', quantity: 2 },
      { id: '7', from: 'enabled', to: 'ready', quantity: 2 },
    ])
  })

  it('no deja retroceder ni pasar del total disponible', () => {
    expect(movesToReach(row, 'process', 1)).toMatch(/no retroceden/)
    expect(movesToReach(row, 'complete', 20)).toMatch(/sólo hay 16 piezas/)
    expect(movesToReach(row, 'pending', 4)).toMatch(/Pendiente se ajusta solo/)
    expect(movesToReach(row, 'ready', 1)).toEqual([])
  })
})
