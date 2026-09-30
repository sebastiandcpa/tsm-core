import { useEffect, useId, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { formatBusinessDateTime } from '../../shared/businessTime'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { EmptyState, ErrorState, SkeletonTable } from '../../shared/ui/PageState'
import { tabStop, useTablistKeys } from '../../shared/ui/useTablistKeys'
import { listSupportInbox, updateSupportReport } from './api'
import { REPORT_TYPES, STATE_LABELS, TYPE_LABELS } from './labels'
import type { SupportReport, SupportReportState, SupportReportType } from './types'
import './support.css'

const STATE_FILTERS: { id: SupportReportState | null; label: string }[] = [
  { id: 'NUEVO', label: 'Nuevos' },
  { id: 'EN_REVISION', label: 'En revisión' },
  { id: 'RESUELTO', label: 'Resueltos' },
  { id: 'DESCARTADO', label: 'Descartados' },
  { id: null, label: 'Todos' },
]

function excerpt(text: string, length = 140) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > length ? `${flat.slice(0, length - 1)}…` : flat
}

/**
 * Bandeja del buzón de soporte, para quien tiene `support.manage`. Cada
 * reporte trae el contexto técnico que adjuntó el navegador: la pantalla, el
 * navegador y las peticiones que fallaron, con el identificador con el que el
 * servidor las registró.
 */
export function SupportInbox() {
  const tablistKeys = useTablistKeys()
  const [state, setState] = useState<SupportReportState | null>('NUEVO')
  const [type, setType] = useState<SupportReportType | null>(null)
  const [items, setItems] = useState<SupportReport[]>([])
  const [counts, setCounts] = useState<Record<SupportReportState, number> | null>(null)
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState<SupportReport | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    listSupportInbox({ state, type }, controller.signal)
      .then((page) => {
        setItems(page.data)
        setCounts(page.meta.counts)
        setNextBefore(page.meta.next_before_id)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar la bandeja.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [state, type, reload])

  async function loadMore() {
    if (!nextBefore) return
    setLoadingMore(true)
    try {
      const page = await listSupportInbox({ state, type, beforeId: nextBefore })
      setItems((current) => [...current, ...page.data.filter((item) => !current.some((known) => known.id === item.id))])
      setNextBefore(page.meta.next_before_id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudieron cargar más reportes.'))
    } finally {
      setLoadingMore(false)
    }
  }

  function handleSaved(report: SupportReport) {
    setSelected(null)
    // El estado pudo cambiar: la lista y los contadores se vuelven a pedir.
    setItems((current) => current.map((item) => (item.id === report.id ? report : item)))
    setReload((value) => value + 1)
  }

  const schemaMissing = error instanceof ApiClientError && error.code === 'SUPPORT_SCHEMA_REQUIRED'

  return (
    <section className="workspace-panel support-inbox" aria-label="Bandeja de soporte">
      <header className="panel-header">
        <p>Bandeja de soporte</p>
        <small>Problemas, lentitud, ideas y dudas del equipo</small>
      </header>
      <div className="workspace-toolbar support-inbox__toolbar">
        <div className="support-inbox__states" role="tablist" aria-label="Estado" onKeyDown={tablistKeys}>
          {STATE_FILTERS.map((filter) => {
            const active = state === filter.id
            const count = filter.id && counts ? counts[filter.id] : null
            return <button
              key={filter.label}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={tabStop(active)}
              className={active ? 'is-active' : ''}
              onClick={() => setState(filter.id)}
            >
              {filter.label}{count ? <span className="support-inbox__count">{count}</span> : null}
            </button>
          })}
        </div>
        <label className="support-inbox__type">
          <span>Tipo</span>
          <select value={type ?? ''} onChange={(event) => setType((event.target.value || null) as SupportReportType | null)}>
            <option value="">Todos</option>
            {REPORT_TYPES.map((option) => <option key={option.id} value={option.id}>{TYPE_LABELS[option.id]}</option>)}
          </select>
        </label>
      </div>

      {loading && <SkeletonTable rows={4} />}
      {!loading && schemaMissing && <EmptyState icon="help" title="El buzón todavía no está activo" message="El servidor aún no tiene la actualización del buzón de soporte." />}
      {!loading && error && !schemaMissing && <ErrorState message={error.message} error={error} retry={() => setReload((value) => value + 1)} />}
      {!loading && !error && items.length === 0 && <EmptyState
        icon="message"
        title="Nada por aquí"
        message={state ? `No hay reportes en «${STATE_FILTERS.find((filter) => filter.id === state)?.label.toLowerCase()}».` : 'Todavía nadie envió un reporte.'}
      />}
      {!loading && !error && items.length > 0 && <>
        <div className="data-table-scroll">
          <table className="data-table support-inbox__table">
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                <th scope="col">Reporte</th>
                <th scope="col">Autor</th>
                <th scope="col">Módulo</th>
                <th scope="col">Enviado</th>
                <th scope="col">Estado</th>
                <th className="is-center" scope="col"><span className="sr-only">Acción</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((report) => <tr key={report.id}>
                <td><span className="chip">{TYPE_LABELS[report.type]}</span></td>
                <th scope="row" className="support-inbox__description">{excerpt(report.description)}</th>
                <td>{report.author?.name || '—'}</td>
                <td className="is-muted">{report.module || 'General'}</td>
                <td className="is-muted">{formatBusinessDateTime(report.created_at)}</td>
                <td><span className={`support-state is-${report.state.toLowerCase()}`}>{STATE_LABELS[report.state]}</span></td>
                <td className="is-center">
                  <button type="button" className="button button--secondary" onClick={() => setSelected(report)}>Abrir</button>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>
        {nextBefore && <div className="support-inbox__more">
          <button type="button" className="button button--secondary" onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore ? 'Cargando…' : 'Ver más'}
          </button>
        </div>}
      </>}

      {selected && <ReportDetail report={selected} onClose={() => setSelected(null)} onSaved={handleSaved} />}
    </section>
  )
}

function ReportDetail({ report, onClose, onSaved }: {
  report: SupportReport
  onClose: () => void
  onSaved: (report: SupportReport) => void
}) {
  const titleId = useId()
  const responseId = useId()
  const stateId = useId()
  const [state, setState] = useState<SupportReportState>(report.state === 'NUEVO' ? 'EN_REVISION' : report.state)
  const [response, setResponse] = useState(report.response || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const context = report.context || {}
  const closing = state === 'RESUELTO' || state === 'DESCARTADO'

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await updateSupportReport(report.id, { state, response: response.trim() || null }))
    } catch (reason) {
      setError(reason instanceof ApiClientError ? reason.message : 'No se pudo guardar el reporte.')
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose} labelledBy={titleId} busy={saving} dialogClassName="support-detail">
      <header className="workspace-modal__header">
        <div>
          <h2 id={titleId}>{TYPE_LABELS[report.type]} · #{report.id}</h2>
          <p className="panel-note">
            {report.author?.name || 'Autor sin nombre'} · {formatBusinessDateTime(report.created_at)}
          </p>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar" disabled={saving}>
          <Icon name="close" />
        </button>
      </header>
      <form onSubmit={handleSubmit}>
        <div className="workspace-modal__body">
          <p className="support-detail__description">{report.description}</p>

          <details className="support-detail__context" open={Boolean(context.error || context.recent_requests?.length)}>
            <summary>Contexto técnico</summary>
            <dl>
              <div><dt>Sobre</dt><dd>{context.module || 'General o no estaba seguro'}</dd></div>
              <div><dt>Enviado desde</dt><dd><code>{context.path || report.path || '—'}</code></dd></div>
              {context.viewport && <div><dt>Pantalla del equipo</dt><dd>{context.viewport.width} × {context.viewport.height} · tema {context.theme === 'dark' ? 'oscuro' : 'claro'}{context.online === false ? ' · sin conexión' : ''}</dd></div>}
              {context.user_agent && <div><dt>Navegador</dt><dd className="support-detail__ua">{context.user_agent}</dd></div>}
              {context.app_build && <div><dt>Versión</dt><dd><code>{context.app_build}</code></dd></div>}
              {context.error && <div><dt>Error reportado</dt><dd>
                {[context.error.code, context.error.status !== undefined ? `HTTP ${context.error.status}` : null].filter(Boolean).join(' · ')}
                {context.error.message && <> — {context.error.message}</>}
                {context.error.request_id && <> <code>{context.error.request_id}</code></>}
              </dd></div>}
              {context.server_request_id && <div><dt>Registro del reporte</dt><dd><code>{context.server_request_id}</code></dd></div>}
            </dl>
            {context.recent_requests && context.recent_requests.length > 0 && <div className="data-table-scroll">
              <table className="data-table support-detail__requests">
                <caption>Peticiones recientes con error o demora</caption>
                <thead><tr><th scope="col">Petición</th><th scope="col">Estado</th><th scope="col">Duración</th><th scope="col">Código de referencia</th></tr></thead>
                <tbody>{context.recent_requests.map((entry, index) => <tr key={`${entry.request_id || index}-${entry.at}`}>
                  <td><code>{entry.method} {entry.path}</code></td>
                  <td>{entry.status === 0 ? 'Sin conexión' : entry.status}{entry.code ? ` · ${entry.code}` : ''}</td>
                  <td>{(entry.duration_ms / 1000).toFixed(1)} s</td>
                  <td>{entry.request_id ? <code>{entry.request_id}</code> : '—'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          </details>

          {error && <p className="support-dialog__error" role="alert">{error}</p>}
          <div className="field">
            <label htmlFor={stateId}>Estado</label>
            <select id={stateId} value={state} onChange={(event) => setState(event.target.value as SupportReportState)}>
              {(['EN_REVISION', 'RESUELTO', 'DESCARTADO'] as SupportReportState[]).map((option) => (
                <option key={option} value={option}>{STATE_LABELS[option]}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={responseId}>Respuesta para {report.author?.name || 'la persona'}{closing ? '' : ' (opcional)'}</label>
            <textarea
              id={responseId}
              value={response}
              onChange={(event) => setResponse(event.target.value)}
              rows={4}
              maxLength={4000}
              required={closing}
              placeholder={closing ? 'Qué se hizo, o por qué no se hará.' : 'Puedes avisar que lo estás revisando.'}
            />
          </div>
        </div>
        <footer className="workspace-modal__footer">
          <button type="button" className="button button--secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" className="button button--primary" disabled={saving || (closing && !response.trim())}>
            {saving ? 'Guardando…' : 'Guardar y avisar'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
