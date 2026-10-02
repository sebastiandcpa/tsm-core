import { useEffect, useState } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { formatBusinessDateTime } from '../../shared/businessTime'
import { useSupportActions } from '../../shared/support/context'
import { Icon } from '../../shared/ui/Icon'
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/PageState'
import { listMySupportReports, SUPPORT_REPORTS_CHANGED } from './api'
import { REPORT_TYPES, STATE_LABELS, TYPE_LABELS } from './labels'
import type { SupportReport } from './types'
import './support.css'

/** Un solo recurso alimenta la lista y el resumen del perfil. */
export function useMyReports() {
  const [reports, setReports] = useState<SupportReport[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const refresh = () => setReload((value) => value + 1)
    window.addEventListener(SUPPORT_REPORTS_CHANGED, refresh)
    return () => window.removeEventListener(SUPPORT_REPORTS_CHANGED, refresh)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    listMySupportReports(controller.signal)
      .then(setReports)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudieron cargar tus reportes.'))
      })
    return () => controller.abort()
  }, [reload])

  return { reports, error, retry: () => setReload((value) => value + 1) }
}

/** Lo que la persona envió, con su estado y la respuesta que recibió. */
export function MyReports({ resource }: { resource: ReturnType<typeof useMyReports> }) {
  const support = useSupportActions()
  const { reports, error, retry } = resource

  const schemaMissing = error instanceof ApiClientError && error.code === 'SUPPORT_SCHEMA_REQUIRED'

  return (
    <section className="workspace-panel support-mine" aria-label="Ayuda y reportes">
      <header className="panel-header support-mine__header">
        <div>
          <p>Ayuda y reportes</p>
          <small>Lo que enviaste y lo que te respondieron</small>
        </div>
        {support && <button type="button" className="button button--primary" onClick={() => support.openReport()}>
          <Icon name="bug" /> Nuevo reporte
        </button>}
      </header>
      <div className="panel-body">
        {!reports && !error && <LoadingState label="Cargando tus reportes" />}
        {schemaMissing && <EmptyState icon="help" title="El buzón todavía no está activo" message="El servidor aún no tiene la actualización del buzón de soporte." />}
        {error && !schemaMissing && <ErrorState message={error.message} error={error} retry={retry} />}
        {reports && reports.length === 0 && <EmptyState
          icon="message"
          title="Todavía no enviaste reportes"
          message="Si algo no funciona, está lento o se te ocurre una mejora, cuéntanos desde Ayuda."
        />}
        {reports && reports.length > 0 && <ul className="support-mine__list">
          {reports.map((report) => <li key={report.id} className={`support-mine__item is-${report.state.toLowerCase()}`}>
            <span className="support-mine__icon" aria-hidden="true">
              <Icon name={REPORT_TYPES.find((type) => type.id === report.type)?.icon ?? 'help'} />
            </span>
            <div className="support-mine__body">
              <div className="support-mine__head">
                <strong className="support-mine__type">{TYPE_LABELS[report.type]}</strong>
                <span className={`support-state is-${report.state.toLowerCase()}`}>{STATE_LABELS[report.state]}</span>
              </div>
              <p className="support-mine__description">{report.description}</p>
              <div className="support-mine__meta">
                <time dateTime={report.created_at}>{formatBusinessDateTime(report.created_at)}</time>
                {report.module && <span className="support-mine__module">{report.module}</span>}
              </div>
              {report.response
                ? <div className="support-reply">
                    <strong>Respuesta{report.responded_by ? ` de ${report.responded_by.name}` : ''}</strong>
                    <p>{report.response}</p>
                  </div>
                : <p className="support-mine__waiting">Aún sin respuesta. Te avisaremos cuando la revisen.</p>}
            </div>
          </li>)}
        </ul>}
      </div>
    </section>
  )
}
