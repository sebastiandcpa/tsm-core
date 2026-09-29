import { describe, expect, it } from 'vitest'
import { approvedTsmSacTimesheetXlsx, reportCsv, reportXlsx, type AttendanceExport } from './attendanceReportExport'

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

  it('fills the production template from approved hours without carrying old formulas', async () => {
    const approved: AttendanceExport = {
      ...report, kind: 'timesheet', period_status: 'APPROVED',
      population_basis: 'APPROVED_SNAPSHOT', filters: { group: 'PRODUCTION', search: '', include_inactive: false },
      to: '2026-09-22',
      rows: [
        { ...report.rows[0], name: 'Obrero planilla', company: 'TSM SAC', payroll_type: 'PLANILLA',
          jornal_minutes: 480, overtime_minutes: 120 },
        { ...report.rows[0], date: '2026-09-22', name: 'Obrero planilla', company: 'TSM SAC', payroll_type: 'PLANILLA',
          jornal_minutes: 420, overtime_minutes: 0, special_minutes: 60 },
        { ...report.rows[0], person_id: 8, person_code: '1008', name: 'Obrero honorarios', company: 'TSM SAC',
          payroll_type: 'RHP', jornal_minutes: 300, overtime_minutes: 0 },
        { ...report.rows[0], person_id: 9, person_code: '1009', name: 'Otra empresa', company: 'TSMG SAC',
          payroll_type: 'PLANILLA', jornal_minutes: 480, overtime_minutes: 0 },
      ],
    }
    const { Workbook } = await import('exceljs')
    const workbook = new Workbook()
    await workbook.xlsx.load(await approvedTsmSacTimesheetXlsx(approved))
    const sheet = workbook.getWorksheet('TAREO PRODUCCIÓN')!
    expect(sheet.getCell('C7').value).toBeInstanceOf(Date)
    expect(sheet.getCell('C9').value).toBe('JORNAL')
    expect(sheet.getCell('D9').value).toBe('H.S.')
    expect(sheet.getCell('A10').value).toBe('PLANILLA')
    expect(sheet.getCell('A11').value).toBe('R. HONORARIOS')
    expect(sheet.getCell('B12').value).toBeNull()
    expect([sheet.getCell('C10').value, sheet.getCell('D10').value,
      sheet.getCell('E10').value, sheet.getCell('F10').value]).toEqual([8, 2, 7, 1])
    expect([sheet.getCell('G10').value, sheet.getCell('H10').value,
      sheet.getCell('I10').value, sheet.getCell('J10').value]).toEqual([15, 2, 1, '1007'])
    expect(sheet.getCell('G10').formula).toBeUndefined()
    await expect(approvedTsmSacTimesheetXlsx({ ...approved, period_status: 'REVIEW' })).rejects.toThrow('aprobado')
  })
})
