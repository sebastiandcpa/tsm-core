import { describe, expect, it } from 'vitest'
import { reportCsv, reportXlsx, type AttendanceExport } from './attendanceReportExport'

const report: AttendanceExport = {
  from: '2026-09-21', to: '2026-09-21', generated_at: '2026-09-23T00:00:00Z',
  holidays: [],
  rows: [{ date: '2026-09-21', person_id: 7, person_code: '1007', name: '=SUM(1+1)',
    group: 'PRODUCTION', company: 'TSM', contract: 'Planilla', shift: 'DAY_PLANT', holiday: false,
    first_in: '2026-09-21T12:00:00Z', last_out: '2026-09-21T21:00:00Z', event_count: 2,
    raw_minutes: 540, effective_minutes: 480, jornal_minutes: 480,
    overtime_minutes: 0, special_minutes: 0, late_minutes: 0,
    issues: [], status: 'COMPLETE', provisional: false }],
  marks: [{ id: '1', person_id: 7, date: '2026-09-21', occurred_at: '2026-09-21T12:00:00Z',
    event_type: 'IN', source: 'DEVICE', duplicate: false }],
}

describe('attendance report downloads', () => {
  it('quotes CSV cells and prevents spreadsheet formulas in names', () => {
    const csv = reportCsv(report)
    expect(csv).toContain('"\'=SUM(1+1)"')
    expect(csv).not.toContain('"Sin registro · por verificar"')
  })

  it('exports summary, daily tareo, original marks, issues and rules to Excel', async () => {
    const { Workbook } = await import('exceljs')
    const workbook = new Workbook()
    await workbook.xlsx.load(await reportXlsx(report))
    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual([
      'DATOS', 'RESUMEN', 'TAREO GLOBAL', 'MARCACIONES', 'ANOMALIAS', 'REGLAS',
    ])
    expect(workbook.getWorksheet('RESUMEN')!.getCell('L2').value).toBe(8)
    expect(workbook.getWorksheet('MARCACIONES')!.getCell('E2').value).toBe('Ingreso')
  })
})
