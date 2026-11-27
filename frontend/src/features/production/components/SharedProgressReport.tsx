import type { ReactNode } from 'react'
import { stateLabels, type PhotoReportLink, type PieceState, type SharedPackingProgress } from '../packingProgress'
import reportLogo from '../../../assets/report-logo.png'

const states = Object.keys(stateLabels) as PieceState[]
const clock = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' })
export const reportClock = (stamp: string) => clock.format(new Date(stamp))
const dayLabel = (day: string) => day.split('-').reverse().join('/')

export function SharedReportMasthead({ title, context, order }: { title: string; context: string; order?: string }) {
  return <header className="progress-sheet__brand">
    <div className="progress-sheet__logo"><img src={reportLogo} alt="Top Solution Metal" /></div>
    <h1>{title}</h1>
    <div className="progress-sheet__reference">
      {order && <strong>OT {order}</strong>}
      <span>{context}</span>
    </div>
  </header>
}

export function SharedReportHeader({ data, clientField }: {
  data: Pick<SharedPackingProgress, 'order' | 'packing_name' | 'client' | 'site' | 'start_date' | 'updated_at'>
  clientField?: ReactNode
}) {
  return <section className="progress-sheet__section" aria-label="Datos generales del proyecto">
    <h2>A. Datos generales del proyecto</h2>
    <dl className="progress-sheet__facts">
      <div><dt>Cliente</dt><dd>{clientField ?? (data.client || '–')}</dd></div>
      <div><dt>Orden (OT)</dt><dd>{data.order}</dd></div>
      <div><dt>Packing list</dt><dd>{data.packing_name}</dd></div>
      <div><dt>Inicio</dt><dd>{data.start_date ? dayLabel(data.start_date) : '—'}</dd></div>
      <div><dt>{data.site ? 'Sede' : 'Proceso'}</dt><dd>{data.site || 'Fabricación'}</dd></div>
      <div><dt>Última actualización</dt><dd>{data.updated_at ? reportClock(data.updated_at) : '—'}</dd></div>
    </dl>
  </section>
}

export function SharedReportFooter({ order, scope }: { order: string; scope: string }) {
  return <footer className="progress-sheet__footer"><strong>Top Solution Metal</strong><span>OT {order} · {scope}</span></footer>
}

export function SharedReportHistory({ days, reports, date }: {
  days: SharedPackingProgress['days']; reports: PhotoReportLink[]; date: string
}) {
  const visible = date ? days.filter(day => day.date === date) : days
  const visibleReports = date ? reports.filter(report => report.date === date) : reports
  return <>
    <section className="progress-sheet__section" aria-label="Cambios por día">
      <h2>Cambios por día</h2>
      {visible.length === 0 && <p>No hubo actualizaciones en esta fecha.</p>}
      {visible.map(day => <details key={`${date}-${day.date}`} open={Boolean(date) || undefined}>
        <summary>{dayLabel(day.date)} · {day.entries} {day.entries === 1 ? 'registro' : 'registros'}</summary>
        {day.changes.length ? <ul className="shared-progress__history">
          {day.changes.map(change => <li key={change.id}>
            <strong>{change.code}{change.location && ` · ${change.location}`}</strong>
            <span>{states.filter(state => change.delta[state] !== 0).map(state =>
              `${stateLabels[state]} ${change.delta[state] > 0 ? '+' : ''}${change.delta[state]}`).join(' · ')}</span>
          </li>)}
        </ul> : <p>Sin variación en las cantidades por estado.</p>}
      </details>)}
    </section>
    <section className="progress-sheet__section" aria-label="Reportes fotográficos">
      <h2>Reportes fotográficos</h2>
      {visibleReports.length ? <ul className="shared-progress__history">{visibleReports.map(report => <li key={`${report.date}-${report.url}`}>
        <a href={report.url} target="_blank" rel="noreferrer">Abrir en Drive · {dayLabel(report.date)}</a>
      </li>)}</ul> : <p>{date ? 'No hay reporte fotográfico para esta fecha.' : 'Aún no hay reportes disponibles para esta consulta.'}</p>}
    </section>
  </>
}
