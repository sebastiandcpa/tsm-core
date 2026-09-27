import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MAX_REPORT_IMAGES, PHOTO_REPORT_TEMPLATES } from './api'
import { usePhotoReportDraft, type PhotoReportTarget } from './usePhotoReportDraft'
import { PhotoPicker } from './components/PhotoPicker'
import { ReportSheet } from './components/ReportSheet'
import { TemplateGallery } from './components/TemplateGallery'
import { getOrder } from '../orders/api'
import { orderPath, photoReportPath, useOrderRef } from '../orders/orderRef'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import './reports.css'

/**
 * Armar un reporte fotográfico viendo cómo queda.
 *
 * Primero se elige la plantilla; la hoja se abre con los datos de la OT y un
 * casillero por proceso. Tocar un proceso abre sus fotos; debajo se escribe lo
 * que se ve. Todo se guarda como borrador en este navegador hasta generar.
 */
export function PhotoReportStudio({ order }: { order: PhotoReportTarget }) {
  const draft = usePhotoReportDraft(order)
  const [choosing, setChoosing] = useState(false)
  const [picker, setPicker] = useState<{ trigger: HTMLElement | null } | null>(null)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const template = draft.template
  const templateLabel = PHOTO_REPORT_TEMPLATES.find((option) => option.id === template)?.label

  function openProcess(key: string, trigger: HTMLElement | null) {
    draft.setActiveKey(key)
    setPicker({ trigger })
  }

  if (!template || choosing) {
    return <TemplateGallery
      current={template}
      onChoose={(next) => { draft.chooseTemplate(next); setChoosing(false) }}
      onCancel={template ? () => setChoosing(false) : undefined}
    />
  }

  return <div className="studio">
    <div className="studio__bar">
      <div className="studio__template">
        <small>Plantilla activa</small>
        <strong>{templateLabel}</strong>
      </div>
      <div className="studio__actions">
        <span className="studio__count" role="status" aria-live="polite"><Icon name="image" /><span>{draft.selectedCount} / {MAX_REPORT_IMAGES} fotos</span></span>
        <button type="button" className="button button--secondary" onClick={() => setChoosing(true)}>Cambiar plantilla</button>
        <button type="button" className="button button--secondary" onClick={() => setConfirmingReset(true)}>Empezar de nuevo</button>
        <button
          type="button"
          className="button button--primary"
          onClick={draft.generate}
          disabled={draft.generating || draft.selectedCount === 0}
        >
          {draft.generating ? 'Generando…' : `Generar reporte (${draft.selectedCount})`}
        </button>
      </div>
    </div>

    {confirmingReset && <div className="studio__confirm" role="group" aria-label="Confirmar nuevo reporte">
      <span>Se borrará el borrador de este reporte en este navegador.</span>
      <div>
        <button type="button" className="button button--secondary" onClick={() => setConfirmingReset(false)}>Cancelar</button>
        <button type="button" className="button button--primary" onClick={() => { draft.startOver(); setConfirmingReset(false) }}>Sí, empezar de nuevo</button>
      </div>
    </div>}

    <p className={`studio__status is-${draft.draftState}`} role="status">
      <Icon name={draft.draftState === 'full' ? 'check' : 'warning'} />
      {draft.draftState === 'none'
        ? 'Este navegador no permite guardar el borrador: si cierras la página, se pierde.'
        : draft.draftState === 'lite'
          ? 'Borrador guardado en este navegador, sin las fotos del equipo ni los recortes (no caben).'
          : 'Se guarda solo en este navegador mientras trabajas.'}
      {draft.restored && ' Seguiste donde lo dejaste.'}
    </p>
    {draft.formError && !picker && <ApiErrorNotice error={draft.formError} />}
    {draft.reportUrl && (
      <p className="photo-report-ready">
        <Icon name="reports" /> Reporte generado.{' '}
        <a href={draft.reportUrl} target="_blank" rel="noopener noreferrer">Abrir en una pestaña nueva</a>
      </p>
    )}

    <div className="studio__paper">
      <ReportSheet draft={draft} order={order} template={template} onOpenProcess={openProcess} />
    </div>

    {picker && <PhotoPicker
      draft={draft}
      orderNumber={order.number}
      returnFocus={picker.trigger}
      onClose={() => setPicker(null)}
    />}
  </div>
}

/** Página: resuelve la OT de la URL y abre el estudio. */
export function PhotoReportStudioPage() {
  const { id, error: refError, retry } = useOrderRef(photoReportPath)
  const [order, setOrder] = useState<PhotoReportTarget | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (id === null) return
    const controller = new AbortController()
    setOrder(null)
    setError(null)
    getOrder(id, controller.signal)
      .then((summary) => setOrder({
        id: summary.id,
        number: summary.number,
        client: summary.client,
        description: summary.description,
        site: summary.site,
      }))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo abrir la OT.'))
      })
    return () => controller.abort()
  }, [id, attempt])

  useEffect(() => {
    document.title = order ? `Reporte fotográfico · OT ${order.number} · TSM Core` : 'Reporte fotográfico · TSM Core'
  }, [order])

  return <article className="page-stack photo-report-page" aria-labelledby="photo-report-title">
    <nav className="ot-detail__crumbs" aria-label="Ruta">
      <Link to="/orders">Órdenes de trabajo</Link><span aria-hidden="true">›</span>
      {order ? <Link to={orderPath(order.number)}>{order.number}</Link> : <span>OT</span>}
      <span aria-hidden="true">›</span><span aria-current="page">Reporte fotográfico</span>
    </nav>
    <header className="photo-report-page__head">
      <div>
        <h1 id="photo-report-title">Reporte fotográfico</h1>
        {order && <p>OT {order.number} · {order.client || 'Sin cliente'}{order.description ? ` · ${order.description}` : ''}</p>}
      </div>
      {order && <Link className="button button--secondary" to={orderPath(order.number)}><Icon name="back" /> Volver a la OT</Link>}
    </header>
    {(refError || error) && <ApiErrorState error={(refError || error) as Error} retry={() => { retry(); setAttempt((value) => value + 1) }} />}
    {!refError && !error && !order && <LoadingState label="Abriendo el reporte fotográfico" />}
    {!refError && !error && order && <PhotoReportStudio key={order.id} order={order} />}
  </article>
}
