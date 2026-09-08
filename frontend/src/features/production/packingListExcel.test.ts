import { Workbook } from 'exceljs'
import { describe, expect, it } from 'vitest'
import { parsePackingListExcel } from './packingListExcel'

describe('Packing List local Excel validation', () => {
  it('validates fabrication rows before an OT route is active', async () => {
    const workbook = new Workbook()
    const sheet = workbook.addWorksheet('PL')
    sheet.addRow(['OT: 2026-0007'])
    sheet.addRow(['Marca', 'Cantidad', 'Descripción', 'Peso Total'])
    sheet.addRow(['M-1', 2, 'Montante', 40])
    const bytes = await workbook.xlsx.writeBuffer()
    const file = {
      name: 'packing_0007.xlsx',
      arrayBuffer: async () => bytes,
    } as File

    const preview = await parsePackingListExcel(file, '2026-0007')

    expect(preview.fileName).toBe('packing_0007.xlsx')
    expect(preview.fabricationCount).toBe(1)
    expect(preview.components[0]).toMatchObject({
      marca: 'M-1', cantidad: 2, categoria: 'FABRICACION', ruta_codigo: '',
    })
  })
})
