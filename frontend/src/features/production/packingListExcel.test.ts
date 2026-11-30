import { Workbook } from 'exceljs'
import { describe, expect, it } from 'vitest'
import { parsePackingListExcel } from './packingListExcel'

describe('Packing List local Excel validation', () => {
  it('preserves explicit fabrication sections across repeated headings', async () => {
    const workbook = new Workbook()
    const sheet = workbook.addWorksheet('PL')
    const header = ['Marca', 'Cantidad', 'Descripción', 'Peso Total']
    sheet.addRow(['Mástiles'])
    sheet.addRow(header)
    sheet.addRow(['I-1', 10, 'CUERPO', 792])
    sheet.addRow(['EEMM Y CERCO'])
    sheet.addRow(header)
    sheet.addRow(['EI-6', 10, 'ESCALERILLA', 85])
    const bytes = await workbook.xlsx.writeBuffer()
    const preview = await parsePackingListExcel({ name: '2026-0161.xlsx', arrayBuffer: async () => bytes } as File, '2026-0161')
    expect(preview.components.map(row => [row.marca, row.categoria, row.subcategoria])).toEqual([
      ['I-1', 'FABRICACION', 'MASTILES'], ['EI-6', 'FABRICACION', 'EEMM_CERCO'],
    ])
  })

  it('distinguishes full unit and total headers when both columns are present', async () => {
    const workbook = new Workbook()
    const sheet = workbook.addWorksheet('PL')
    sheet.addRow(['Marca', 'Cantidad', 'Descripción', 'Peso Unitario kg', 'Peso Total kg', 'Área Unitaria', 'Área Total'])
    sheet.addRow(['MA', 2, 'Mástil 1.8 m', 12.1, 24.2, 0.8, 1.6])
    const bytes = await workbook.xlsx.writeBuffer()
    const preview = await parsePackingListExcel({ name: '2026-0130.xlsx', arrayBuffer: async () => bytes } as File, '2026-0130')
    expect(preview.components[0]).toMatchObject({ peso_unitario_kg: 12.1, peso_total_kg: 24.2, area_unitaria_m2: 0.8, area_total_m2: 1.6 })
  })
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
