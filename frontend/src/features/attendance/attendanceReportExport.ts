/** Descarga local del reporte; las marcaciones salen de la API autenticada. */
export interface ReportRow {
  date: string; person_id: number; person_code: string; name: string; group: string
  company: string; contract: string; shift: string; holiday: boolean
  first_in: string | null; last_out: string | null; event_count: number
  raw_minutes: number; effective_minutes: number; jornal_minutes: number
  overtime_minutes: number; special_minutes: number; late_minutes: number
  issues: string[]; status: string; provisional: boolean
}
export interface ReportMark {
  id: string; person_id: number; date: string; occurred_at: string
  event_type: 'IN' | 'OUT'; source: string; duplicate: boolean
}
export interface AttendanceExport {
  from: string; to: string; generated_at: string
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
      : row.status === 'INCOMPLETE' ? 'Marcaciones incompletas' : 'Completa'

export function summaryValues(row: ReportRow): (string | number)[] {
  return [row.company || 'Sin clasificar', row.contract || 'Sin clasificar', row.name,
    row.person_code, row.date, row.group, SHIFT_NAMES[row.shift] || row.shift,
    time(row.first_in), time(row.last_out), reportHours(row.raw_minutes),
    reportHours(row.effective_minutes), reportHours(row.jornal_minutes),
    reportHours(row.overtime_minutes), reportHours(row.special_minutes),
    label(row), row.issues.map(issue => REPORT_ISSUES[issue] || issue).join(' · ')]
}

export const SUMMARY_HEADERS = ['Empresa', 'Contrato', 'Personal', 'Código', 'Fecha', 'Grupo', 'Turno',
  'Primer ingreso', 'Última salida', 'Horas brutas', 'Horas calculadas', 'Jornal',
  'Horas extras', 'Domingo / feriado', 'Estado', 'Por revisar']

function safeCsvCell(value: string | number) {
  let text = String(value)
  // Excel interpreta fórmulas incluso al abrir CSV descargados. Esta barrera
  // se aplica a nombres y cualquier texto proveniente de la base.
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function reportCsv(report: AttendanceExport): string {
  return '\ufeff' + [SUMMARY_HEADERS, ...report.rows.map(summaryValues)]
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
  const summary = addSheet('RESUMEN', SUMMARY_HEADERS, report.rows.map(summaryValues))
  for (let col = 10; col <= 14; col += 1) summary.getColumn(col).numFmt = '0.00'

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
        reportHours(row.special_minutes), label(row)] : ['', '', '', 'Sin registro · por verificar']
    })
    return [person.name, person.person_code, person.company || 'Sin clasificar',
      person.contract || 'Sin clasificar', ...daily,
      reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.jornal_minutes, 0)),
      reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.overtime_minutes, 0)),
      reportHours(Array.from(entries.values()).reduce((sum, row) => sum + row.special_minutes, 0))]
  })
  addSheet('TAREO GLOBAL', headers, tareoRows)

  const marksByPerson = new Map(report.rows.map(row => [row.person_id, row]))
  addSheet('MARCACIONES', ['Fecha de jornada', 'Personal', 'Código', 'Fecha y hora', 'Sentido', 'Origen', 'Duplicado dentro de 3 min'],
    report.marks.map(mark => [mark.date, marksByPerson.get(mark.person_id)?.name || '',
      marksByPerson.get(mark.person_id)?.person_code || '', dateTime(mark.occurred_at),
      mark.event_type === 'IN' ? 'Ingreso' : 'Salida', mark.source, mark.duplicate ? 'Sí · se excluye del cálculo' : 'No']))
  addSheet('ANOMALIAS', ['Fecha', 'Personal', 'Código', 'Turno', 'Estado', 'Revisión', 'Jornal', 'Horas extras'],
    report.rows.filter(row => row.issues.length || row.status === 'NO_RECORD' || row.status === 'INCOMPLETE').map(row => [row.date, row.name, row.person_code,
      SHIFT_NAMES[row.shift] || row.shift, label(row), row.issues.length ? row.issues.map(issue => REPORT_ISSUES[issue] || issue).join(' · ') : label(row),
      reportHours(row.jornal_minutes), reportHours(row.overtime_minutes)]))
  addSheet('REGLAS', ['Regla', 'Aplicación'], [
    ['Origen', 'Herramienta reportetsm; cálculo de reporte, no modifica marcaciones.'],
    ['Duplicados', 'Mismo sentido dentro de 3 minutos: se conserva en MARCACIONES y se excluye del cálculo.'],
    ['Tardanza', 'Más de 15 minutos después del inicio del turno.'],
    ['Ingreso para jornal', 'Ingreso temprano no suma; tardanza se ajusta a 0, 30 o 60 minutos del bloque de hora del turno.'],
    ['Jornal', 'Se completa si faltan 10 minutos o menos. De otro modo se redondea hacia abajo a media hora.'],
    ['Horas extras', '1–34 min: 0; 35–50 min: 0,5 h; 51–59 min: 1 h. Tope 6 h por día.'],
    ['Domingo / feriado', 'Horas separadas de jornal y extras. Feriados configurados por el administrador.'],
    ['Sin registro', 'Pendiente de verificar; no equivale a ausencia.'],
    ['Turno nocturno', 'Asignado por empleado y vigencia. La salida de madrugada pertenece al día de inicio.'],
    ['Horas en curso', 'Solo se suman pares completos ingreso/salida.'],
    ['Empresa y contrato', 'Solo se muestran si fueron configurados para la persona.'],
    ['Generado', dateTime(report.generated_at)],
  ])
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
