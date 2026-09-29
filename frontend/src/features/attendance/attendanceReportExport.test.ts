import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { tsmSacTimesheetXlsx, reportCsv, reportXlsx, type AttendanceExport } from './attendanceReportExport'

const templateBytes = async () => Uint8Array.from(await readFile(new URL('../../../public/tsm-sac-attendance-template.xlsx', import.meta.url))).buffer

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
    await workbook.xlsx.load(await tsmSacTimesheetXlsx(approved, await templateBytes()))
    const sheet = workbook.getWorksheet('TAREO 2Q SETIEMBRE')!
    expect(workbook.worksheets).toHaveLength(1)
    expect(sheet.getImages()).toHaveLength(1)
    expect(sheet.getCell('C5').value).toBe('TAREO 2Q SETIEMBRE 2026')
    expect(sheet.getCell('C7').value).toBeInstanceOf(Date)
    expect(sheet.getCell('C9').value).toBe('JORNAL')
    expect(sheet.getCell('D9').value).toBe('H.S.')
    expect(sheet.getCell('A10').value).toBe('PLANILLA')
    expect(sheet.getCell('A11').value).toBe('RHP')
    expect(sheet.getCell('B12').value).toBeNull()
    expect([sheet.getCell('M10').value, sheet.getCell('N10').value,
      sheet.getCell('O10').value, sheet.getCell('P10').value]).toEqual([8, 2, 7, 1])
    expect([sheet.getCell('AI10').value, sheet.getCell('AJ10').value,
      sheet.getCell('AK10').value, sheet.getCell('AL10').value]).toEqual([15, 2, null, 1])
    expect(sheet.getCell('AI10').formula).toBeUndefined()
    expect(sheet.getCell('B40').value).toBe('LEYENDA')
    expect(sheet.getCell('B50').value).toBe('obra')
  })

  it('keeps the supplied fortnight layout when the approved roster exceeds the original rows', async () => {
    const approved: AttendanceExport = {
      ...report, from: '2026-09-16', to: '2026-09-29', kind: 'timesheet', period_status: 'APPROVED',
      population_basis: 'APPROVED_SNAPSHOT', filters: { group: 'PRODUCTION', search: '', include_inactive: false },
      rows: Array.from({ length: 30 }, (_, index) => ({ ...report.rows[0], date: '2026-09-16',
        person_id: index + 1, person_code: String(1001 + index), name: `Persona ${index + 1}`,
        company: 'TSM SAC', payroll_type: index < 15 ? 'PLANILLA' as const : 'RHP' as const })),
    }
    const { Workbook } = await import('exceljs')
    const workbook = new Workbook()
    await workbook.xlsx.load(await tsmSacTimesheetXlsx(approved, await templateBytes()))
    const sheet = workbook.getWorksheet('TAREO 2Q SETIEMBRE')!
    expect(sheet.getCell('C5').value).toBe('TAREO 2Q SETIEMBRE 2026')
    expect((sheet.getCell('AE7').value as Date).toISOString().slice(0, 10)).toBe('2026-09-30')
    expect((sheet.getCell('AG7').value as Date).toISOString().slice(0, 10)).toBe('2026-09-15')
    expect(sheet.getCell('C2').value).toBe(15)
    expect(sheet.getCell('C3').value).toBe(15)
    expect(sheet.getCell('A10').value).toBe('PLANILLA')
    expect(sheet.getCell('A25').value).toBe('RHP')
    expect(sheet.getCell('B39').value).toBe('Persona 30')
    expect(sheet.getCell('K7').fill).not.toEqual(sheet.getCell('C7').fill)
    expect(sheet.getCell('K10').numFmt).not.toBe('mm-dd-yy')
    expect(sheet.getCell('B42').value).toBe('LEYENDA')
    expect(sheet.pageSetup.printArea).toBe('B5:AL52')
  })

  it('downloads an unapproved first fortnight with the template colors and draft notice', async () => {
    const draft: AttendanceExport = {
      ...report, from: '2026-02-03', to: '2026-02-08', kind: 'timesheet', period_status: 'REVIEW',
      population_basis: 'CURRENT', filters: { group: 'PRODUCTION', search: '', include_inactive: false },
      rows: [
        { ...report.rows[0], date: '2026-02-03', name: 'Obrero', company: 'TSM SAC', payroll_type: 'PLANILLA',
          jornal_minutes: 0, overtime_minutes: 0, justification: { reason: 'FALTA', note: '' } },
        { ...report.rows[0], date: '2026-02-04', name: 'Obrero', company: 'TSM SAC', payroll_type: 'PLANILLA',
          jornal_minutes: 480, overtime_minutes: 60, justification: { reason: 'OBRA', note: '' } },
        ...([['2026-02-05', 'PERMISO'], ['2026-02-06', 'VACACIONES'], ['2026-02-07', 'DESCANSO_MEDICO']] as const)
          .map(([date, reason]) => ({ ...report.rows[0], date, name: 'Obrero', company: 'TSM SAC', payroll_type: 'PLANILLA' as const,
            jornal_minutes: 0, overtime_minutes: 0, justification: { reason, note: '' } })),
        { ...report.rows[0], date: '2026-02-08', name: 'Obrero', company: 'TSM SAC', payroll_type: 'PLANILLA',
          shift: 'NIGHT_19_04', jornal_minutes: 480, overtime_minutes: 0 },
      ],
    }
    const { Workbook } = await import('exceljs')
    const workbook = new Workbook()
    await workbook.xlsx.load(await tsmSacTimesheetXlsx(draft, await templateBytes()))
    const sheet = workbook.worksheets[0]
    expect(sheet.getCell('C5').value).toBe('TAREO 1Q FEBRERO 2026')
    expect((sheet.getCell('G7').value as Date).toISOString().slice(0, 10)).toBe('2026-02-03')
    expect((sheet.getCell('AG7').value as Date).toISOString().slice(0, 10)).toBe('2026-01-31')
    expect(sheet.getCell('G10').value).toBe('F')
    expect(sheet.getCell('G10').fill).toEqual(sheet.getCell('C41').fill)
    expect(sheet.getCell('H10').fill).toEqual(sheet.getCell('C41').fill)
    expect(sheet.getCell('I10').value).toBe(8)
    expect(sheet.getCell('I10').fill).toEqual(sheet.getCell('C50').fill)
    expect(sheet.getCell('J10').fill).toEqual(sheet.getCell('C50').fill)
    expect(sheet.getCell('K10').fill).toEqual(sheet.getCell('C42').fill)
    expect(sheet.getCell('M10').fill).toEqual(sheet.getCell('C45').fill)
    expect(sheet.getCell('O10').fill).toEqual(sheet.getCell('C46').fill)
    expect(sheet.getCell('Q10').fill).toEqual(sheet.getCell('C47').fill)
    expect(sheet.getCell('B1').value).toContain('AVANCE SIN APROBAR')
    expect(sheet.getCell('K7').value).toBeInstanceOf(Date)
  })
})
