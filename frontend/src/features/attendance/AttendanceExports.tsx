import { AttendanceSelect } from './components/AttendanceSelect'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { deleteJson, getJson, postJson } from '../../shared/api/client'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import { GROUP_LABELS, GROUP_ORDER } from './types'
import { DailyHoursChart, InsightStrip, StateTag, type DailyHours, type VisualTone } from './AttendanceVisuals'
import { useAttendancePreference } from './useAttendancePreference'
import { Segmented } from './AttendanceViews'
import {
  tsmSacTimesheetXlsx, downloadReport, reportCsv, reportHours, reportXlsx, REPORT_ISSUES,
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
  OPEN: 'En curso', INCOMPLETE: 'Marcaciones incompletas', COMPLETE: 'Marcaciones completas',
  ADJUSTED: 'Horas ajustadas', JUSTIFIED: 'Justificada',
}
const statusTone = (status: string): VisualTone => status === 'COMPLETE' ? 'green'
  : status === 'OPEN' ? 'blue' : status === 'UNSCHEDULED' ? 'neutral' : 'amber'

/** Qué trae cada reporte, en una línea. */
const KIND_HINTS = {
  marks: 'Cada marcación del terminal, tal como llegó: hora, sentido y equipo.',
  calculated: 'Jornal y horas extras calculados con el horario de cada persona.',
  timesheet: 'Las horas del tareo, con ajustes y justificaciones; si el periodo está aprobado, la versión aprobada.',
} as const

export function AttendanceExports() {
  const [from, setFrom] = useAttendancePreference('exports.from', recentStart)
  const [to, setTo] = useAttendancePreference('exports.to', today)
  const [group, setGroup] = useAttendancePreference('exports.group', '')
  const [search, setSearch] = useAttendancePreference('exports.search', '')
  const [kind, setKind] = useAttendancePreference<'marks' | 'calculated' | 'timesheet'>('exports.kind', 'timesheet')
  const [includeInactive, setIncludeInactive] = useAttendancePreference('exports.inactive', false)
  const [report, setReport] = useState<AttendanceExport | null>(null)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [calendarError, setCalendarError] = useState<Error | null>(null)
  const [productionMonth, setProductionMonth] = useState(() => today().slice(0, 7))
  const [productionHalf, setProductionHalf] = useState<'1Q' | '2Q'>(() => Number(today().slice(8)) <= 15 ? '1Q' : '2Q')
  const [productionNotice, setProductionNotice] = useState('')
  const reportReadyToDownload = report && (report.kind !== 'timesheet' || report.period_status === 'APPROVED' || report.period_status === 'CLOSED')

  useEffect(() => {
    let alive = true
    getJson<{ data: Holiday[] }>('/api/v1/attendance/report/holidays')
      .then(response => { if (alive) setHolidays(response.data) })
      .catch(reason => { if (alive) setCalendarError(reason as Error) })
    return () => { alive = false }
  }, [])

  const rangeHolidays = useMemo(
    () => holidays.filter(day => day.date >= from && day.date <= to),
    [holidays, from, to],
  )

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
      const params = new URLSearchParams({ from, to, kind, include_inactive: String(includeInactive), ...(group && { group }), ...(search.trim() && { search: search.trim() }) })
      const response = await getJson<{ data: AttendanceExport }>(`/api/v1/attendance/report?${params}`)
      setReport(response.data)
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  async function download(format: 'xlsx' | 'csv') {
    if (!report) return
    setDownloading(true); setError(null)
    try {
      const filename = `asistencia_${report.kind || 'calculated'}_${report.from}_${report.to}.${format}`
      if (format === 'xlsx') {
        const bytes = await reportXlsx(report)
        downloadReport(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename)
      } else {
        downloadReport(reportCsv(report), 'text/csv;charset=utf-8', filename)
      }
    } catch (reason) { setError(reason as Error) } finally { setDownloading(false) }
  }

  async function downloadProduction() {
    setDownloading(true); setError(null); setProductionNotice('')
    try {
      const start = `${productionMonth}-${productionHalf === '1Q' ? '01' : '16'}`
      if (start > today()) throw new Error('Esa quincena aún no ha comenzado.')
      const lastDay = productionHalf === '1Q' ? 15 : new Date(Date.UTC(Number(productionMonth.slice(0, 4)), Number(productionMonth.slice(5)), 0)).getUTCDate()
      const end = [today(), `${productionMonth}-${String(lastDay).padStart(2, '0')}`].sort()[0]
      const params = new URLSearchParams({ from: start, to: end, kind: 'timesheet', group: 'PRODUCTION', include_inactive: 'false' })
      const response = await getJson<{ data: AttendanceExport }>(`/api/v1/attendance/report?${params}`)
      const productionReport = response.data
      const bytes = await tsmSacTimesheetXlsx(productionReport)
      const approved = ['APPROVED', 'CLOSED'].includes(productionReport.period_status || '')
        && productionReport.population_basis === 'APPROVED_SNAPSHOT'
      downloadReport(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        `tareo_tsm_sac_${productionHalf}_${productionMonth}${productionReport.preview ? '_EJEMPLO' : approved ? '_APROBADO' : '_AVANCE'}.xlsx`)
      setProductionNotice(productionReport.preview ? 'Descarga de ejemplo con datos ficticios.'
        : approved ? 'Se descargó la versión aprobada.' : `Se descargó un avance hasta el ${end.split('-').reverse().join('/')}. Las horas pueden cambiar antes de aprobar.`)
    } catch (reason) { setError(reason as Error) } finally { setDownloading(false) }
  }



  return <section className="workspace-panel attendance-register" aria-label="Reportes de asistencia">
    <h2 className="sr-only">Reportes de asistencia</h2>
    <p className="attendance-register__lead">Hasta 31 días. El formato quincenal de TSM SAC se puede descargar como avance o después de la aprobación.</p>
    <form onSubmit={generate}>
      <div className="attendance-register__filters attendance-register__filters--bar">
        <label>Desde<input type="date" required max={to} value={from} onChange={event => { setFrom(event.target.value); setReport(null) }} /></label>
        <label>Hasta<input type="date" required min={from} max={today()} value={to} onChange={event => { setTo(event.target.value); setReport(null) }} /></label>
        <label>Buscar personal<input type="search" placeholder="Nombre, documento o código" value={search} onChange={event => { setSearch(event.target.value); setReport(null) }} /></label>
        <label>Grupo<AttendanceSelect label="Grupo" value={group} onChange={value => { setGroup(value); setReport(null) }}><option value="">Todos los grupos</option>{GROUP_ORDER.map(value => <option key={value} value={value}>{GROUP_LABELS[value]}</option>)}</AttendanceSelect></label>
        <Segmented label="Tipo de reporte" value={kind} onChange={value => { setKind(value); setReport(null) }} options={[
          { value: 'marks', label: 'Marcaciones' }, { value: 'calculated', label: 'Asistencia calculada' }, { value: 'timesheet', label: 'Tareo revisado' },
        ]} />
        <label className="attendance-timesheet__toggle"><input type="checkbox" checked={includeInactive} onChange={event => { setIncludeInactive(event.target.checked); setReport(null) }} />Incluir inactivos</label>
      </div>
      <div className="attendance-export-toolbar">
        <p className="attendance-register__hint">{KIND_HINTS[kind]}</p>
        <div className="attendance-export-actions"><button className="button button--primary" disabled={busy}><Icon name="reports" size={15} />{busy ? 'Generando…' : 'Generar reporte'}</button>
          {reportReadyToDownload && <><button type="button" className="button button--secondary" disabled={downloading} onClick={() => void download('xlsx')}><Icon name="download" size={15} />Descargar Excel</button><button type="button" className="button button--secondary" disabled={downloading} onClick={() => void download('csv')}><Icon name="download" size={15} />Descargar CSV</button></>}
        </div>
      </div>
    </form>
    <div className="attendance-production-export">
      <div className="attendance-production-export__intro"><strong>Plantilla de producción · TSM SAC</strong><span>Elige mes y quincena. Si aún no termina, los días restantes quedan vacíos.</span></div>
      <label>Mes<input type="month" max={today().slice(0, 7)} value={productionMonth} onChange={event => { setProductionMonth(event.target.value); setProductionNotice('') }} /></label>
      <label>Quincena<AttendanceSelect label="Quincena" value={productionHalf} onChange={value => { setProductionHalf(value as '1Q' | '2Q'); setProductionNotice('') }}><option value="1Q">1Q · días 1–15</option><option value="2Q">2Q · día 16 al fin de mes</option></AttendanceSelect></label>
      <button type="button" className="button button--secondary" disabled={downloading || !productionMonth || `${productionMonth}-${productionHalf === '1Q' ? '01' : '16'}` > today()} onClick={() => void downloadProduction()}><Icon name="download" size={15} />Descargar plantilla</button>
    </div>
    {productionNotice && <p className="attendance-register__note" role="status">{productionNotice}</p>}
    {error && <ApiErrorNotice error={error} />}
    {busy && <SkeletonTable rows={5} />}
    {report && <>
      <p className="attendance-register__note" role="status">Periodo {report.from} a {report.to} · {report.population_count ?? new Set(report.rows.map(row => row.person_id)).size} personas incluidas · Generado {new Date(report.generated_at).toLocaleString('es-PE', { timeZone: 'America/Lima' })}. {report.population_basis === 'APPROVED_SNAPSHOT' ? 'Población fijada al aprobar.' : includeInactive ? 'Incluye inactivos.' : 'Excluye inactivos.'}</p>
      {report.kind === 'timesheet' && <p className="attendance-register__note" role="status">Estado del periodo: {report.period_status === 'CLOSED' ? 'Cerrado' : report.period_status === 'APPROVED' ? 'Aprobado' : report.period_status === 'REVIEW' ? 'En revisión' : 'Borrador'}. {report.period_status !== 'APPROVED' && report.period_status !== 'CLOSED' ? 'Las horas pueden cambiar. La plantilla TSM SAC está disponible como avance; Excel y CSV se habilitan al aprobar.' : 'Se muestran las cifras guardadas al aprobar.'}</p>}
      {report.kind !== 'marks' && (totals?.review || 0) > 0 && <p className="attendance-register__note" role="status">Hay {totals?.review} jornadas por revisar antes de aprobar el tareo.</p>}
      <InsightStrip label="Resumen del reporte generado" items={report.kind === 'marks' ? [
        { label: 'Marcaciones', value: report.marks.length },
        { label: 'Personas', value: new Set(report.marks.map(mark => mark.person_id)).size },
        { label: 'Duplicadas', value: report.marks.filter(mark => mark.duplicate).length },
      ] : [
        { label: 'Jornadas', value: report.rows.length },
        { label: 'Jornal', value: `${hours(totals?.jornal || 0)} h` },
        { label: 'Horas extras', value: `${hours(totals?.extras || 0)} h` },
        { label: 'Domingo / feriado', value: `${hours(totals?.special || 0)} h` },
        { label: 'Por revisar', value: totals?.review || 0, tone: 'amber' },
      ]} />
      {report.kind !== 'marks' && !!report.rows.length && <DailyHoursChart days={dailyHours} format={value => `${hours(value)} h`} />}
      {report.kind === 'marks' && <p className="attendance-register__note">{report.marks.length} marcaciones originales. Las descargas contienen cada evento, su hora y el terminal de origen.</p>}
      {report.kind === 'marks' && !!report.marks.length && <div className="data-table-scroll" role="region" aria-label="Vista previa de marcaciones" tabIndex={0}><table className="data-table attendance-data-table"><thead><tr><th>Jornada</th><th>Persona</th><th>Hora</th><th>Sentido</th><th>Origen</th></tr></thead><tbody>{report.marks.slice(0, 100).map(mark => <tr key={mark.id}><td>{mark.date}</td><td>{report.rows.find(row => row.person_id === mark.person_id)?.name || '—'}</td><td>{localTime(mark.occurred_at)}</td><td>{mark.event_type === 'IN' ? 'Ingreso' : 'Salida'}</td><td>{mark.source === 'DEVICE' ? mark.device_name || 'Terminal' : 'Manual'}{mark.inactive_at_ingest ? ' · durante baja' : ''}</td></tr>)}</tbody></table></div>}
      {report.kind !== 'marks' && !report.rows.length && <EmptyState title="Sin jornadas en este rango" message="Prueba otro rango o modifica los filtros." />}
      {report.kind !== 'marks' && !!report.rows.length && <><p className="attendance-register__note">Vista previa de {Math.min(100, report.rows.length)} de {report.rows.length} jornadas. Las descargas incluyen el rango completo y las marcaciones.</p>
        <div className="data-table-scroll" role="region" aria-label="Vista previa del reporte" tabIndex={0}><table className="data-table attendance-data-table attendance-data-table--exports"><colgroup><col className="att-col-date" /><col className="att-col-person" /><col className="att-col-company" /><col className="att-col-shift" /><col className="att-col-time" /><col className="att-col-time" /><col className="att-col-hours" /><col className="att-col-hours" /><col className="att-col-special" /><col className="att-col-status" /></colgroup>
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
    <div className="attendance-report-calendar">
      {calendarError && <ApiErrorNotice error={calendarError} />}
      <p className="attendance-register__note">
        {rangeHolidays.length
          ? `Feriados dentro del rango: ${rangeHolidays.map(day => `${day.date.split('-').reverse().join('/')} · ${day.name}`).join(' — ')}.`
          : 'No hay feriados marcados dentro del rango elegido.'}
        {' '}Los domingos se reconocen solos. El calendario laboral se administra en la pestaña Calendario;
        si lo cambias, vuelve a generar el reporte.
      </p>
    </div>
  </section>
}
