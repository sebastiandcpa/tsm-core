import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { deleteJson, getJson, postJson } from '../../shared/api/client'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { GROUP_LABELS, GROUP_ORDER } from './types'
import { DailyHoursChart, InsightStrip, StateTag, type DailyHours, type VisualTone } from './AttendanceVisuals'
import {
  downloadReport, reportCsv, reportHours, reportXlsx, REPORT_ISSUES,
  SHIFT_NAMES, type AttendanceExport,
} from './attendanceReportExport'

type Holiday = { date: string; name: string }
const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const recentStart = () => { const day = new Date(`${today()}T12:00:00Z`); day.setUTCDate(day.getUTCDate() - 6); return day.toISOString().slice(0, 10) }
const localTime = (value: string | null) => value ? new Date(value).toLocaleTimeString('es-PE', {
  timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false,
}) : '—'
const hours = (minutes: number) => reportHours(minutes).toLocaleString('es-PE', { maximumFractionDigits: 2 })
const statusLabel: Record<string, string> = {
  NO_RECORD: 'Sin registro · por verificar', UNSCHEDULED: 'Sin jornada programada',
  OPEN: 'En curso', INCOMPLETE: 'Marcaciones incompletas', COMPLETE: 'Completa',
}
const statusTone = (status: string): VisualTone => status === 'COMPLETE' ? 'green'
  : status === 'OPEN' ? 'blue' : status === 'UNSCHEDULED' ? 'neutral' : 'amber'

export function AttendanceExports() {
  const canManage = useCan('attendance.manage')
  const [from, setFrom] = useState(recentStart)
  const [to, setTo] = useState(today)
  const [group, setGroup] = useState('')
  const [search, setSearch] = useState('')
  const [report, setReport] = useState<AttendanceExport | null>(null)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [holidayDate, setHolidayDate] = useState(today)
  const [holidayName, setHolidayName] = useState('')
  const [calendarBusy, setCalendarBusy] = useState(false)
  const [calendarError, setCalendarError] = useState<Error | null>(null)

  useEffect(() => {
    let alive = true
    getJson<{ data: Holiday[] }>('/api/v1/attendance/report/holidays')
      .then(response => { if (alive) setHolidays(response.data) })
      .catch(reason => { if (alive) setCalendarError(reason as Error) })
    return () => { alive = false }
  }, [])

  const totals = useMemo(() => report?.rows.reduce((result, row) => ({
    jornal: result.jornal + row.jornal_minutes,
    extras: result.extras + row.overtime_minutes,
    special: result.special + row.special_minutes,
    review: result.review + Number(row.issues.length > 0 || row.status === 'NO_RECORD' || row.status === 'INCOMPLETE'),
  }), { jornal: 0, extras: 0, special: 0, review: 0 }), [report])
  const dailyHours = useMemo(() => {
    const days = new Map<string, DailyHours>()
    for (const row of report?.rows || []) {
      const item = days.get(row.date) || { date: row.date, jornal: 0, extras: 0, special: 0 }
      item.jornal += row.jornal_minutes
      item.extras += row.overtime_minutes
      item.special += row.special_minutes
      days.set(row.date, item)
    }
    return Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date))
  }, [report])

  async function generate(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setReport(null)
    if (!from || !to || from > to) { setError(new Error('Revisa el rango de fechas.')); return }
    setBusy(true)
    try {
      const params = new URLSearchParams({ from, to, ...(group && { group }), ...(search.trim() && { search: search.trim() }) })
      const response = await getJson<{ data: AttendanceExport }>(`/api/v1/attendance/report?${params}`)
      setReport(response.data)
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  async function download(format: 'xlsx' | 'csv') {
    if (!report) return
    setDownloading(true); setError(null)
    try {
      const filename = `asistencia_${report.from}_${report.to}.${format}`
      if (format === 'xlsx') {
        const bytes = await reportXlsx(report)
        downloadReport(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename)
      } else {
        downloadReport(reportCsv(report), 'text/csv;charset=utf-8', filename)
      }
    } catch (reason) { setError(reason as Error) } finally { setDownloading(false) }
  }

  async function saveHoliday(event: FormEvent) {
    event.preventDefault()
    setCalendarBusy(true); setCalendarError(null)
    try {
      const response = await postJson<{ data: Holiday }>('/api/v1/attendance/report/holidays', { date: holidayDate, name: holidayName.trim() })
      setHolidays(current => [...current.filter(day => day.date !== response.data.date), response.data].sort((a, b) => a.date.localeCompare(b.date)))
      setHolidayName(''); setReport(null)
    } catch (reason) { setCalendarError(reason as Error) } finally { setCalendarBusy(false) }
  }

  async function removeHoliday(day: Holiday) {
    setCalendarBusy(true); setCalendarError(null)
    try {
      await deleteJson(`/api/v1/attendance/report/holidays/${day.date}`)
      setHolidays(current => current.filter(item => item.date !== day.date))
      setReport(null)
    } catch (reason) { setCalendarError(reason as Error) } finally { setCalendarBusy(false) }
  }

  return <section className="workspace-panel attendance-register" aria-label="Reportes de asistencia">
    <header className="panel-header attendance-register__head"><div className="attendance-register__heading"><Icon name="reports" size={19} /><h2>Reportes de asistencia</h2></div></header>
    <p className="attendance-register__note">Jornal, horas extras y trabajo en domingo o feriado según las reglas del reporte anterior. Puedes consultar hasta 31 días. Las marcaciones originales se conservan y “sin registro” queda pendiente de verificar.</p>
    <form onSubmit={generate}>
      <div className="attendance-register__filters attendance-register__filters--bar">
        <label>Desde<input type="date" required max={to} value={from} onChange={event => { setFrom(event.target.value); setReport(null) }} /></label>
        <label>Hasta<input type="date" required min={from} max={today()} value={to} onChange={event => { setTo(event.target.value); setReport(null) }} /></label>
        <label>Buscar personal<input type="search" placeholder="Nombre, documento o código" value={search} onChange={event => { setSearch(event.target.value); setReport(null) }} /></label>
        <label>Grupo<select value={group} onChange={event => { setGroup(event.target.value); setReport(null) }}><option value="">Todos los grupos</option>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</select></label>
      </div>
      <div className="attendance-report-actions"><button className="button button--primary" disabled={busy}><Icon name="reports" size={15} />{busy ? 'Generando…' : 'Generar reporte'}</button>
        {report && <><button type="button" className="button button--secondary" disabled={downloading} onClick={() => void download('xlsx')}><Icon name="download" size={15} />Descargar Excel</button><button type="button" className="button button--secondary" disabled={downloading} onClick={() => void download('csv')}><Icon name="download" size={15} />Descargar CSV</button></>}
      </div>
    </form>
    {error && <ApiErrorNotice error={error} />}
    {busy && <SkeletonTable rows={5} />}
    {report && <>
      <InsightStrip label="Resumen del reporte generado" items={[
        { label: 'Jornadas', value: report.rows.length, icon: 'calendar' },
        { label: 'Jornal', value: `${hours(totals?.jornal || 0)} h`, icon: 'clock', tone: 'green' },
        { label: 'Horas extras', value: `${hours(totals?.extras || 0)} h`, icon: 'timer', tone: 'blue' },
        { label: 'Domingo / feriado', value: `${hours(totals?.special || 0)} h`, icon: 'calendar' },
        { label: 'Por revisar', value: totals?.review || 0, icon: 'warning', tone: 'amber' },
      ]} />
      {!!report.rows.length && <DailyHoursChart days={dailyHours} format={value => `${hours(value)} h`} />}
      {!report.rows.length && <EmptyState title="Sin jornadas en este rango" message="Prueba otro rango o modifica los filtros." />}
      {!!report.rows.length && <><p className="attendance-register__note">Vista previa de {Math.min(100, report.rows.length)} de {report.rows.length} jornadas. Las descargas incluyen el rango completo y las marcaciones.</p>
        <div className="data-table-scroll" role="region" aria-label="Vista previa del reporte" tabIndex={0}><table className="data-table attendance-data-table">
          <thead><tr><th>Fecha</th><th>Personal</th><th>Empresa / contrato</th><th>Turno</th><th>Ingreso</th><th>Salida</th><th className="is-number">Jornal</th><th className="is-number">Extras</th><th className="is-number">Domingo / feriado</th><th>Estado</th></tr></thead>
          <tbody>{report.rows.slice(0, 100).map(row => <tr key={`${row.date}-${row.person_id}`}>
            <td><time className="attendance-date" dateTime={row.date}>{row.date.split('-').reverse().join('/')}</time></td><td className="attendance-person-name">{row.name}<small className="attendance-register__secondary">Código {row.person_code}</small></td>
            <td>{row.company || 'Sin clasificar'}<small className="attendance-register__secondary">{row.contract || 'Sin contrato asignado'}</small></td>
            <td>{SHIFT_NAMES[row.shift] || row.shift}</td><td>{localTime(row.first_in)}</td><td>{localTime(row.last_out)}</td>
            <td className="is-number">{hours(row.jornal_minutes)} h</td><td className="is-number">{hours(row.overtime_minutes)} h</td><td className="is-number">{hours(row.special_minutes)} h</td>
            <td><StateTag tone={statusTone(row.status)}>{statusLabel[row.status] || row.status}</StateTag>{row.issues.map(issue => <small className="attendance-register__secondary" key={issue}>{REPORT_ISSUES[issue] || issue}</small>)}</td>
          </tr>)}</tbody>
        </table></div></>}
    </>}
    <details className="attendance-report-calendar"><summary>Calendario de feriados usado en el reporte</summary>
      <p className="attendance-register__note">Solo los días de esta lista se calculan como feriado. Los domingos se reconocen automáticamente. Si cambias el calendario, vuelve a generar el reporte.</p>
      {calendarError && <ApiErrorNotice error={calendarError} />}
      {holidays.length ? <ul className="attendance-holiday-list">{holidays.map(day => <li key={day.date}><span>{day.date.split('-').reverse().join('/')} · {day.name}</span>{canManage && <button type="button" className="button button--secondary" disabled={calendarBusy} onClick={() => void removeHoliday(day)} aria-label={`Quitar ${day.name}`}>Quitar</button>}</li>)}</ul> : <p className="attendance-register__note">Todavía no hay feriados configurados.</p>}
      {canManage && <form className="attendance-report-calendar__form" onSubmit={saveHoliday}><label>Fecha<input type="date" required value={holidayDate} onChange={event => setHolidayDate(event.target.value)} /></label><label>Nombre<input required maxLength={120} value={holidayName} onChange={event => setHolidayName(event.target.value)} /></label><button className="button button--secondary" disabled={calendarBusy}>{calendarBusy ? 'Guardando…' : 'Agregar feriado'}</button></form>}
    </details>
  </section>
}
