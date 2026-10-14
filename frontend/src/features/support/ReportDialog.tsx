import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useBeforeUnload } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import type { ReportPrefill } from '../../shared/support/context'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { createSupportReport } from './api'
import { collectContext } from './collectContext'
import { DESCRIPTION_PROMPTS, REPORT_TYPES, TYPE_LABELS } from './labels'
import type { SupportReport, SupportReportType } from './types'

const MAX_DESCRIPTION = 4000

function newKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function ReportDialog({ prefill, pathname, modules, onClose }: {
  prefill: ReportPrefill
  pathname: string
  modules: string[]
  onClose: () => void
}) {
  const titleId = useId()
  const descriptionId = useId()
  const moduleId = useId()
  const [type, setType] = useState<SupportReportType | null>(prefill.type ?? null)
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<SupportReport | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const discardTitleId = useId()
  const discardDescriptionId = useId()
  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (sent || (!description.trim() && !submitting)) return
    event.preventDefault()
    event.returnValue = ''
  }, [description, submitting, sent]))
  function closeReport() {
    if (submitting) return
    if (!sent && description.trim()) setConfirmClose(true)
    else onClose()
  }
  const key = useRef(newKey())
  const context = useMemo(() => collectContext(pathname, prefill.error), [pathname, prefill.error])
  const failures = (context.recent_requests || []).length
  const [module, setModule] = useState(context.module ?? '')
  const moduleOptions = context.module && !modules.includes(context.module)
    ? [context.module, ...modules]
    : modules
  const textRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (type && !sent) textRef.current?.focus({ preventScroll: true })
  }, [type, sent])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!type || !description.trim() || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      setSent(await createSupportReport({
        type,
        description: description.trim(),
        context: { ...context, module: module || null },
        idempotency_key: key.current,
      }))
    } catch (reason) {
      setError(reason instanceof ApiClientError ? reason.message : 'No pudimos enviar tu reporte. Inténtalo nuevamente.')
    } finally {
      setSubmitting(false)
    }
  }

  const prompt = type ? DESCRIPTION_PROMPTS[type] : null

  return (
    <><Modal onClose={closeReport} labelledBy={titleId} busy={submitting || confirmClose} dialogClassName="support-dialog">
      <header className="workspace-modal__header">
        <h2 id={titleId}>{sent ? 'Reporte enviado' : type ? TYPE_LABELS[type] : '¿Qué quieres reportar?'}</h2>
        <button type="button" className="icon-button" onClick={closeReport} aria-label="Cerrar" disabled={submitting}>
          <Icon name="close" />
        </button>
      </header>

      {sent && <>
        <div className="workspace-modal__body support-dialog__done" role="status">
          <span className="support-dialog__done-icon" aria-hidden="true"><Icon name="success" /></span>
          <p><strong>Gracias, lo recibimos.</strong></p>
          <p>El administrador del sistema lo va a revisar. Cuando responda te llegará un aviso a la campana.</p>
        </div>
        <footer className="workspace-modal__footer">
          <Link className="button button--secondary" to="/profile?section=support" onClick={onClose}>Ver mis reportes</Link>
          <button type="button" className="button button--primary" onClick={onClose}>Cerrar</button>
        </footer>
      </>}

      {!sent && !type && <div className="workspace-modal__body">
        <ul className="support-types" aria-label="Tipo de reporte">
          {REPORT_TYPES.map((option) => <li key={option.id}>
            <button type="button" className="support-type" onClick={() => setType(option.id)}>
              <span className="support-type__icon" aria-hidden="true"><Icon name={option.icon} /></span>
              <span className="support-type__text"><strong>{option.label}</strong><small>{option.hint}</small></span>
              <Icon className="support-type__chevron" name="chevron" />
            </button>
          </li>)}
        </ul>
      </div>}

      {!sent && type && prompt && <form onSubmit={handleSubmit}>
        <div className="workspace-modal__body">
          {error && <p className="support-dialog__error" role="alert">{error}</p>}
          <div className="field">
            <label htmlFor={moduleId}>¿Sobre qué parte del sistema?</label>
            <select id={moduleId} value={module} onChange={(event) => setModule(event.target.value)}>
              {moduleOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              <option value="">General o no estoy seguro</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor={descriptionId}>{prompt.label}</label>
            <textarea
              id={descriptionId}
              ref={textRef}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={prompt.placeholder}
              maxLength={MAX_DESCRIPTION}
              rows={5}
              required
            />
          </div>
          <div className="support-dialog__attached">
            <p>Se adjunta automáticamente para ayudar a revisarlo:</p>
            <ul>
              <li>Pantalla desde donde lo envías: <strong>{context.module || context.path || 'sin identificar'}</strong></li>
              <li>Navegador y tamaño de pantalla</li>
              <li>{failures === 0 ? 'Sin errores recientes del sistema' : `${failures} ${failures === 1 ? 'error o demora reciente' : 'errores o demoras recientes'} del sistema`}</li>
              {prefill.error?.request_id && <li>Código de referencia del error</li>}
            </ul>
            <p className="support-dialog__privacy">No se envía lo que escribiste en otros formularios ni tu contraseña.</p>
          </div>
        </div>
        <footer className="workspace-modal__footer">
          <button type="button" className="button button--secondary" onClick={() => setType(null)} disabled={submitting}>
            Cambiar tipo
          </button>
          <button type="submit" className="button button--primary" disabled={submitting || !description.trim()}>
            {submitting ? 'Enviando…' : 'Enviar'}
          </button>
        </footer>
      </form>}
    </Modal>
    {confirmClose && <Modal labelledBy={discardTitleId} describedBy={discardDescriptionId} onClose={() => setConfirmClose(false)} dialogClassName="unsaved-changes-dialog">
      <header className="workspace-modal__header"><h2 id={discardTitleId}>¿Descartar este reporte?</h2></header>
      <div className="workspace-modal__body"><p id={discardDescriptionId}>Tu reporte todavía no se envió. Si lo cierras, perderás lo que escribiste.</p></div>
      <footer className="workspace-modal__footer">
        <button type="button" className="button button--secondary" onClick={() => setConfirmClose(false)}>Seguir escribiendo</button>
        <button type="button" className="button button--danger" onClick={onClose}>Descartar reporte</button>
      </footer>
    </Modal>}</>
  )
}
