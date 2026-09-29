/** Descarga local del reporte; las marcaciones salen de la API autenticada. */
export interface ReportRow {
  date: string; person_id: number; person_code: string; name: string; group: string
  payroll_type?: 'PLANILLA' | 'RHP' | null
  company: string; contract: string; shift: string; holiday: boolean
  first_in: string | null; last_out: string | null; event_count: number
  raw_minutes: number; effective_minutes: number; jornal_minutes: number
  overtime_minutes: number; special_minutes: number; late_minutes: number
  issues: string[]; status: string; provisional: boolean
  calculated_jornal_minutes?: number
  calculated_overtime_minutes?: number
  adjustment?: { note: string } | null
  justification?: { reason: string; note: string } | null
}
export interface ReportMark {
  id: string; person_id: number; date: string; occurred_at: string
  event_type: 'IN' | 'OUT'; source: string; device_name?: string | null; duplicate: boolean; inactive_at_ingest?: boolean
}
export interface AttendanceExport {
  from: string; to: string; generated_at: string
  kind?: 'marks' | 'calculated' | 'timesheet'
  period_status?: 'DRAFT' | 'REVIEW' | 'APPROVED' | 'CLOSED'
  population_count?: number
  population_basis?: 'CURRENT' | 'APPROVED_SNAPSHOT'
  filters?: { group: string; search: string; include_inactive: boolean }
  holidays: { date: string; name: string }[]
  rows: ReportRow[]; marks: ReportMark[]
}

export const SHIFT_NAMES: Record<string, string> = {
  DAY_PLANT: 'Día · 07:00–16:00',
  NIGHT_19_04: 'Noche · 19:00–04:00', NIGHT_18_03: 'Noche · 18:00–03:00',
}
export const REPORT_ISSUES: Record<string, string> = {
  DUPLICATE_MARK: 'Marcación duplicada', REPEATED_IN: 'Ingresos consecutivos',
  MISSING_IN: 'Salida sin ingreso', MISSING_OUT: 'Ingreso sin salida',
  OUT_BEFORE_IN: 'Salida anterior al ingreso', LATE: 'Ingreso tardío',
  NO_RECORD: 'Sin registro por verificar', INACTIVE_MARK: 'Marcación recibida durante baja',
}
export const reportHours = (minutes: number) => minutes / 60
const dateTime = (value: string | null) => value ? new Date(value).toLocaleString('es-PE', {
  timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false,
}) : ''
const time = (value: string | null) => value ? dateTime(value).split(', ').at(-1) || '' : ''
const label = (row: ReportRow) => row.status === 'NO_RECORD' ? 'Sin registro · por verificar'
  : row.status === 'UNSCHEDULED' ? 'Sin jornada programada'
    : row.status === 'OPEN' ? 'En curso'
      : row.status === 'INCOMPLETE' ? 'Marcaciones incompletas'
        : row.status === 'ADJUSTED' ? 'Horas ajustadas'
          : row.status === 'JUSTIFIED' ? 'Justificada' : 'Marcaciones completas'

export function summaryValues(row: ReportRow): (string | number)[] {
  return [row.company || 'Sin clasificar', row.contract || 'Sin clasificar', row.name,
    row.person_code, row.date, row.group, SHIFT_NAMES[row.shift] || row.shift,
    time(row.first_in), time(row.last_out), reportHours(row.raw_minutes),
    reportHours(row.effective_minutes), reportHours(row.jornal_minutes),
    reportHours(row.overtime_minutes), reportHours(row.special_minutes),
    label(row), row.issues.map(issue => REPORT_ISSUES[issue] || issue).join(' · '),
    reportHours(row.calculated_jornal_minutes ?? row.jornal_minutes),
    reportHours(row.calculated_overtime_minutes ?? row.overtime_minutes),
    row.adjustment?.note || row.justification?.note || '']
}

export const SUMMARY_HEADERS = ['Empresa', 'Contrato', 'Personal', 'Código', 'Fecha', 'Grupo', 'Turno',
  'Primer ingreso', 'Última salida', 'Horas brutas', 'Horas calculadas', 'Jornal',
  'Horas extras', 'Domingo / feriado', 'Estado', 'Por revisar',
  'Jornal calculado', 'Extras calculadas', 'Motivo del ajuste']

function reportMetadata(report: AttendanceExport): (string | number)[][] {
  return [
    ['Tipo', report.kind === 'marks' ? 'Marcaciones originales' : report.kind === 'timesheet' ? 'Tareo revisado' : 'Asistencia calculada'],
    ['Periodo', `${report.from} a ${report.to}`],
    ['Generado', dateTime(report.generated_at)],
    ['Grupo', report.filters?.group || 'Todos'],
    ['Búsqueda', report.filters?.search || 'Ninguna'],
    ['Inactivos', report.population_basis === 'APPROVED_SNAPSHOT' ? 'Población fijada al aprobar' : report.filters?.include_inactive ? 'Incluidos' : 'Excluidos por defecto'],
    ['Personas incluidas', report.population_count ?? new Set(report.rows.map(row => row.person_id)).size],
    ['Población', report.population_basis === 'APPROVED_SNAPSHOT' ? 'Fijada al aprobar' : 'Estado al generar'],
    ['Estado del periodo', report.period_status || 'Sin aprobación'],
  ]
}

function safeCsvCell(value: string | number) {
  let text = String(value)
  // Excel interpreta fórmulas incluso al abrir CSV descargados. Esta barrera
  // se aplica a nombres y cualquier texto proveniente de la base.
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function reportCsv(report: AttendanceExport): string {
  const metadata = reportMetadata(report).map(row => row.map(safeCsvCell).join(';')).join('\r\n') + '\r\n\r\n'
  if (report.kind === 'marks') {
    const names = new Map(report.rows.map(row => [row.person_id, row]))
    return '\ufeff' + metadata + [['Fecha de jornada', 'Personal', 'Código', 'Fecha y hora', 'Sentido', 'Origen', 'Terminal', 'Duplicada', 'Recibida con baja activa'],
      ...report.marks.map(mark => [mark.date, names.get(mark.person_id)?.name || '', names.get(mark.person_id)?.person_code || '',
        dateTime(mark.occurred_at), mark.event_type === 'IN' ? 'Ingreso' : 'Salida', mark.source, mark.device_name || '', mark.duplicate ? 'Sí' : 'No', mark.inactive_at_ingest ? 'Sí' : 'No'])]
      .map(row => row.map(safeCsvCell).join(';')).join('\r\n')
  }
  return '\ufeff' + metadata + [SUMMARY_HEADERS, ...report.rows.map(summaryValues)]
    .map(row => row.map(safeCsvCell).join(';')).join('\r\n')
}

export async function reportXlsx(report: AttendanceExport): Promise<ArrayBuffer> {
  const { Workbook } = await import('exceljs')
  const book = new Workbook()
  book.creator = 'TSM Core'
  book.created = new Date(report.generated_at)
  const addSheet = (name: string, headers: string[], rows: (string | number | null)[][]) => {
    const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
    sheet.addRow(headers)
    for (const row of rows) sheet.addRow(row)
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF20313B' } }
    sheet.getRow(1).alignment = { vertical: 'middle', wrapText: true }
    sheet.getRow(1).height = 30
    sheet.columns.forEach((column, index) => { column.width = index === 2 ? 33 : Math.max(13, Math.min(27, headers[index].length + 5)) })
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: headers.length } }
    return sheet
  }
  addSheet('DATOS', ['Campo', 'Valor'], reportMetadata(report))
  if (report.kind === 'marks') {
    const names = new Map(report.rows.map(row => [row.person_id, row]))
    addSheet('MARCACIONES', ['Fecha de jornada', 'Personal', 'Código', 'Fecha y hora', 'Sentido', 'Origen', 'Terminal', 'Duplicada', 'Recibida con baja activa'], report.marks.map(mark => [
      mark.date, names.get(mark.person_id)?.name || '', names.get(mark.person_id)?.person_code || '',
      dateTime(mark.occurred_at), mark.event_type === 'IN' ? 'Ingreso' : 'Salida', mark.source, mark.device_name || '', mark.duplicate ? 'Sí' : 'No', mark.inactive_at_ingest ? 'Sí' : 'No',
    ]))
    const bytes = await book.xlsx.writeBuffer()
    return bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer as ArrayBuffer
  }
  const summary = addSheet('RESUMEN', SUMMARY_HEADERS, report.rows.map(summaryValues))
  for (const col of [10, 11, 12, 13, 14, 17, 18]) summary.getColumn(col).numFmt = '0.00'

  const days: string[] = []
  for (let date = report.from; date <= report.to;) {
    days.push(date)
    const next = new Date(`${date}T12:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    date = next.toISOString().slice(0, 10)
  }
  const byPerson = new Map<number, Map<string, ReportRow>>()
  for (const row of report.rows) {
    if (!byPerson.has(row.person_id)) byPerson.set(row.person_id, new Map())
    byPerson.get(row.person_id)!.set(row.date, row)
  }
  const identities = new Map(report.rows.map(row => [row.person_id, row]))
  const headers = ['Personal', 'Código', 'Empresa', 'Contrato', ...days.flatMap(day => [`${day} Jornal`, `${day} H. extras`, `${day} Domingo / feriado`, `${day} Estado`]), 'Jornal total', 'Extras total', 'Domingo / feriado total']
  const tareoRows = Array.from(byPerson, ([id, entries]) => {
    const person = identities.get(id)!
    const daily = days.flatMap(day => {
      const row = entries.get(day)
      return row ? [reportHours(row.jornal_minutes), reportHours(row.overtime_minutes),
        reportHours(row.special_minutes), label(row)] : ['', '', '', 'Sin jornada incluida']
    })
    return [person.name, person.person_code, person.company || 'Sin clasificar',
      person.contract || 'Sin clasificar', ...daily,
      reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.jornal_minutes, 0)),
      reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.overtime_minutes, 0)),
      reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.special_minutes, 0))]
  })
  addSheet('TAREO GLOBAL', headers, tareoRows)

  const marksByPerson = new Map(report.rows.map(row => [row.person_id, row]))
  addSheet('MARCACIONES', ['Fecha de jornada', 'Personal', 'Código', 'Fecha y hora', 'Sentido', 'Origen', 'Terminal', 'Duplicado dentro de 3 min', 'Recibida con baja activa'],
    report.marks.map(mark => [mark.date, marksByPerson.get(mark.person_id)?.name || '',
      marksByPerson.get(mark.person_id)?.person_code || '', dateTime(mark.occurred_at),
      mark.event_type === 'IN' ? 'Ingreso' : 'Salida', mark.source, mark.device_name || '', mark.duplicate ? 'Sí · se excluye del cálculo' : 'No', mark.inactive_at_ingest ? 'Sí' : 'No']))
  addSheet('ANOMALIAS', ['Fecha', 'Personal', 'Código', 'Turno', 'Estado', 'Revisión', 'Jornal', 'Horas extras'],
    report.rows.filter(row => row.issues.length || row.status === 'NO_RECORD' || row.status === 'INCOMPLETE').map(row => [row.date, row.name, row.person_code,
      SHIFT_NAMES[row.shift] || row.shift, label(row), row.issues.length ? row.issues.map(issue => REPORT_ISSUES[issue] || issue).join(' · ') : label(row),
      reportHours(row.jornal_minutes), reportHours(row.overtime_minutes)]))
  addSheet('REGLAS', ['Regla', 'Aplicación'], [
    ['Origen', 'Herramienta reportetsm; cálculo de reporte, no modifica marcaciones.'],
    ['Duplicados', 'Mismo sentido dentro de 3 minutos: se conserva en MARCACIONES y se excluye del cálculo.'],
    ['Tardanza', 'Más de 5 minutos después del inicio del turno.'],
    ['Ingreso para jornal', 'Ingreso temprano no suma; tardanza se ajusta a 0, 30 o 60 minutos del bloque de hora del turno.'],
    ['Jornal', 'Se completa si faltan 10 minutos o menos. De otro modo se redondea hacia abajo a media hora.'],
    ['Horas extras', '1–34 min: 0; 35–50 min: 0,5 h; 51–59 min: 1 h. Tope 6 h por día.'],
    ['Domingo / feriado', 'Horas separadas de jornal y extras. Feriados configurados por el administrador.'],
    ['Sin registro', 'Pendiente de verificar; no equivale a ausencia.'],
    ['Turno nocturno', 'Asignado por empleado y vigencia. La salida de madrugada pertenece al día de inicio.'],
    ['Horas en curso', 'El tareo incluye el tramo abierto hasta el momento de consulta y lo señala como provisional.'],
    ['Tipo', report.kind === 'timesheet' ? `Tareo ${report.period_status || 'sin aprobar'}` : 'Asistencia calculada'],
    ['Empresa y contrato', 'Solo se muestran si fueron configurados para la persona.'],
    ['Generado', dateTime(report.generated_at)],
  ])
  const bytes = await book.xlsx.writeBuffer()
  return bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer as ArrayBuffer
}

/** Formato quincenal de RR. HH.: una persona por fila, J/H.S. por día y totales.
 * Los números vienen exclusivamente de la versión aprobada; nunca se copian
 * fórmulas ni valores acumulados de una plantilla anterior.
 */
export async function approvedTsmSacTimesheetXlsx(report: AttendanceExport): Promise<ArrayBuffer> {
  if (report.kind !== 'timesheet' || !['APPROVED', 'CLOSED'].includes(report.period_status || '')
      || report.population_basis !== 'APPROVED_SNAPSHOT' || report.filters?.group !== 'PRODUCTION'
      || report.filters?.search) {
    throw new Error('Selecciona el periodo aprobado completo y el grupo Producción para descargar este formato.')
  }
  const companyKey = (value: string) => value.toLocaleUpperCase('es-PE').replace(/[^A-Z0-9]/g, '')
  const tsmRows = report.rows.filter(row => companyKey(row.company) === 'TSMSAC')
  if (!tsmRows.length) throw new Error('No hay personal de TSM SAC en este periodo. Revisa la empresa para reporte en Personal.')
  const { Workbook } = await import('exceljs')
  const book = new Workbook()
  book.creator = 'TSM Core'
  book.created = new Date(report.generated_at)
  const sheet = book.addWorksheet('TAREO PRODUCCIÓN', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 9 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1 },
  })
  const days: string[] = []
  for (let day = report.from; day <= report.to;) {
    days.push(day)
    const next = new Date(`${day}T12:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    day = next.toISOString().slice(0, 10)
  }
  const firstTotal = 3 + days.length * 2
  const lastColumn = firstTotal + 3
  sheet.getColumn(1).width = 21
  sheet.getColumn(2).width = 36
  for (let column = 3; column < firstTotal; column++) sheet.getColumn(column).width = 9
  for (let column = firstTotal; column <= lastColumn; column++) sheet.getColumn(column).width = column === lastColumn ? 14 : 15
  sheet.mergeCells(5, 2, 5, lastColumn)
  sheet.getCell(5, 2).value = `TAREO DE ASISTENCIA · TSM SAC · ${report.from} AL ${report.to}`
  sheet.getCell(5, 2).font = { name: 'Aptos', size: 15, bold: true, color: { argb: 'FF1F2731' } }
  sheet.getCell(6, 2).value = `Periodo ${report.period_status === 'CLOSED' ? 'cerrado' : 'aprobado'} · ${tsmRows.length} jornadas registradas`
  sheet.getCell(6, 2).font = { name: 'Aptos', size: 10, color: { argb: 'FF596873' } }
  sheet.mergeCells(7, 1, 9, 1)
  sheet.mergeCells(7, 2, 9, 2)
  sheet.getCell(7, 1).value = 'Modalidad'
  sheet.getCell(7, 2).value = 'Colaboradores'
  days.forEach((day, index) => {
    const column = 3 + index * 2
    const parsed = new Date(`${day}T12:00:00Z`)
    sheet.mergeCells(7, column, 7, column + 1)
    sheet.mergeCells(8, column, 8, column + 1)
    sheet.getCell(7, column).value = parsed
    sheet.getCell(7, column).numFmt = 'dd/mm/yyyy'
    sheet.getCell(8, column).value = new Intl.DateTimeFormat('es-PE', { weekday: 'long', timeZone: 'UTC' }).format(parsed)
    sheet.getCell(9, column).value = 'JORNAL'
    sheet.getCell(9, column + 1).value = 'H.S.'
  })
  for (const [offset, label] of ['H. NORMAL', 'H. EXTRAS', 'DOMINICAL', 'CÓDIGO'].entries()) {
    sheet.mergeCells(7, firstTotal + offset, 9, firstTotal + offset)
    sheet.getCell(7, firstTotal + offset).value = label
  }
  for (const row of [7, 8, 9]) {
    sheet.getRow(row).height = row === 7 ? 25 : 21
    for (let column = 1; column <= lastColumn; column++) {
      const cell = sheet.getCell(row, column)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF24313C' } }
      cell.font = { name: 'Aptos', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
      cell.alignment = { vertical: 'middle', horizontal: column <= 2 ? 'left' : 'center', wrapText: true }
    }
  }
  const byPerson = new Map<number, Map<string, ReportRow>>()
  for (const row of tsmRows) {
    if (!byPerson.has(row.person_id)) byPerson.set(row.person_id, new Map())
    byPerson.get(row.person_id)!.set(row.date, row)
  }
  const identities = new Map(tsmRows.map(row => [row.person_id, row]))
  const order = { PLANILLA: 0, RHP: 1 } as const
  const ids = Array.from(byPerson.keys()).sort((a, b) => {
    const left = identities.get(a)!
    const right = identities.get(b)!
    const modality = (order[left.payroll_type as keyof typeof order] ?? 2) - (order[right.payroll_type as keyof typeof order] ?? 2)
    return modality || left.name.localeCompare(right.name, 'es') || a - b
  })
  let line = 10
  for (const id of ids) {
    const person = identities.get(id)!
    const entries = byPerson.get(id)!
    sheet.getCell(line, 1).value = person.payroll_type === 'PLANILLA' ? 'PLANILLA' : person.payroll_type === 'RHP' ? 'R. HONORARIOS' : 'SIN MODALIDAD'
    sheet.getCell(line, 2).value = person.name
    for (const [index, day] of days.entries()) {
      const entry = entries.get(day)
      if (!entry) continue
      const column = 3 + index * 2
      sheet.getCell(line, column).value = reportHours(entry.jornal_minutes)
      sheet.getCell(line, column + 1).value = reportHours(entry.overtime_minutes + entry.special_minutes)
    }
    sheet.getCell(line, firstTotal).value = reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.jornal_minutes, 0))
    sheet.getCell(line, firstTotal + 1).value = reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.overtime_minutes, 0))
    sheet.getCell(line, firstTotal + 2).value = reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.special_minutes, 0))
    sheet.getCell(line, firstTotal + 3).value = person.person_code
    sheet.getRow(line).height = 24
    for (let column = 1; column <= lastColumn; column++) {
      const cell = sheet.getCell(line, column)
      cell.font = { name: 'Aptos', size: 10, color: { argb: 'FF1F2731' } }
      cell.alignment = { vertical: 'middle', horizontal: column <= 2 || column === lastColumn ? 'left' : 'center' }
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFD3DADD' } } }
      if (line % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F5F5' } }
      if (column > 2 && column < lastColumn) cell.numFmt = '0.##'
    }
    line++
  }
  sheet.autoFilter = { from: { row: 9, column: 1 }, to: { row: Math.max(9, line - 1), column: lastColumn } }
  const bytes = await book.xlsx.writeBuffer()
  return bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer as ArrayBuffer
}

export function downloadReport(bytes: BlobPart, mime: string, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
