import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { MAX_REPORT_IMAGES, PHOTO_REPORT_TEMPLATES } from './api'
import { usePhotoReportDraft, type PhotoReportTarget } from './usePhotoReportDraft'
import { PhotoPicker } from './components/PhotoPicker'
import { ReportSheet } from './components/ReportSheet'
import { TemplateGallery } from './components/TemplateGallery'
import { getOrder } from '../orders/api'
import { orderPath, orderReportsPath, photoReportPath, useOrderRef } from '../orders/orderRef'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import './reports.css'
import './photoReportStudio.css'
import '../../styles/order-document-workspace.css'

export function PhotoReportStudio({ order, reportNavigation }: { order: PhotoReportTarget; reportNavigation?: ReactNode }) {
  const draft = usePhotoReportDraft(order)
  const [choosing, setChoosing] = useState(true)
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
      navigation={reportNavigation}
      current={template}
      photoCount={draft.selectedCount}
      photos={draft.photos.flatMap(photo => photo.thumbnail ? [photo.thumbnail] : []).slice(0, 3)}
      onChoose={(next) => { draft.chooseTemplate(next); setChoosing(false) }}
      onResume={template ? () => setChoosing(false) : undefined}
    />
  }

  const withPhotos = draft.processes.filter((process) => process.photos.length > 0).length

  return <div className="studio">
    <header className="studio__toolbar">
      <div><Icon name="document" size={18} /><strong>{templateLabel}</strong></div>
      <div className="studio__toolbar-actions">
        {reportNavigation}
        <button type="button" className="button button--secondary" disabled={draft.generating} onClick={() => setChoosing(true)}><Icon name="refresh" />Cambiar plantilla</button>
      </div>
    </header>
    <div className="studio__paper">
      <header className="studio__canvas-head"><span><Icon name="document" size={15} />Vista del documento</span><small>Los campos con lápiz son editables</small></header>
      <ReportSheet draft={draft} template={template} onOpenProcess={openProcess} />
    </div>

    <aside className="studio-panel" aria-label="Datos del reporte">
      <section className="studio-panel__section" aria-labelledby="studio-processes">
        <div className="studio-panel__heading">
          <h2 id="studio-processes" className="studio-panel__label">Fotos por proceso</h2>
          <span className="studio-panel__count" role="status" aria-live="polite">{draft.selectedCount} / {MAX_REPORT_IMAGES} fotos</span>
        </div>
        <div className="studio-meter" aria-hidden="true">
          <i style={{ width: `${Math.min(100, (draft.selectedCount / MAX_REPORT_IMAGES) * 100)}%` }} />
        </div>
        <ul className="studio-procs">
          {draft.processes.map((process) => <li key={process.key}>
            <button
              type="button"
              className={process.photos.length > 0 ? 'has-photos' : ''}
              onClick={(event) => openProcess(process.key, event.currentTarget)}
              aria-label={`${process.name}: ${process.photos.length > 0 ? `${process.photos.length} fotos` : 'sin fotos'}. Abrir sus fotos`}
            >
              <span className="studio-procs__name">{process.name}</span>
              <span className="studio-procs__count">{process.photos.length > 0 ? process.photos.length : 'Sin fotos'}</span>
            </button>
          </li>)}
        </ul>
        <p className="studio-panel__hint">
          {withPhotos === 0
            ? 'Elige las fotos de cada proceso. Los procesos sin fotos no salen en el reporte.'
            : `${withPhotos} de ${draft.processes.length} procesos saldrán en el reporte.`}
        </p>
      </section>

      <section className="studio-panel__section studio-panel__actions" aria-label="Generar">
        {draft.formError && !picker && <ApiErrorNotice error={draft.formError} />}
        {draft.notice && !picker && <p className="report-notice" role="status">{draft.notice}</p>}
        {draft.reportUrl && (
          <p className="photo-report-ready">
            <Icon name="check" /> Reporte generado.{' '}
            <a href={draft.reportUrl} target="_blank" rel="noopener noreferrer">Abrir en una pestaña nueva</a>
          </p>
        )}
        <button
          type="button"
          className="button button--primary studio-panel__generate"
          onClick={draft.generate}
          disabled={draft.generating || draft.selectedCount === 0}
        >
          {draft.generating ? 'Generando…' : `Generar reporte (${draft.selectedCount})`}
        </button>
        <p className={`studio__status is-${draft.draftState}`} role="status">
          <Icon name={draft.draftState === 'full' ? 'check' : 'warning'} />
          <span>
            {draft.draftState === 'none'
              ? 'Este navegador no permite guardar el borrador: si cierras la página, se pierde.'
              : draft.draftState === 'lite'
                ? 'Borrador guardado en este navegador, sin las fotos del equipo ni los recortes (no caben).'
                : 'Se guarda solo en este navegador mientras trabajas.'}
            {draft.restored && ' Seguiste donde lo dejaste.'}
          </span>
        </p>
        {confirmingReset
          ? <div className="studio__confirm" role="group" aria-label="Confirmar nuevo reporte">
              <span>Se borrará el borrador de este reporte en este navegador.</span>
              <div>
                <button type="button" className="button button--secondary" onClick={() => setConfirmingReset(false)}>Cancelar</button>
                <button type="button" className="button button--danger" onClick={() => { draft.startOver(); setConfirmingReset(false); setChoosing(true) }}>Sí, empezar de nuevo</button>
              </div>
            </div>
          : <button type="button" className="studio-link studio-link--quiet" onClick={() => setConfirmingReset(true)}>Empezar de nuevo</button>}
      </section>
    </aside>

    {picker && <PhotoPicker
      draft={draft}
      orderNumber={order.number}
      returnFocus={picker.trigger}
      onClose={() => setPicker(null)}
    />}
  </div>
}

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
    <header className="photo-report-page__head">
      <div className="page-header">
        <div className="photo-report-page__identity">
          <h1 className="page-title" id="photo-report-title">Fabricación por proceso</h1>
          {order && <span className="photo-report-page__order">OT {order.number}</span>}
        </div>
        {order && <div className="page-header__actions">
          <Link className="button button--secondary" to={`${orderPath(order.number)}?section=photos`} title="Volver a Fotografías de la OT"><Icon name="back" /> Volver a la OT</Link>
        </div>}
      </div>
      {order && <div className="photo-report-page__project">
        <strong>{order.client || 'Sin cliente'}</strong>
        {order.description && <p>{order.description}</p>}
      </div>}
    </header>
    {(refError || error) && <ApiErrorState error={(refError || error) as Error} retry={() => { retry(); setAttempt((value) => value + 1) }} />}
    {!refError && !error && !order && <LoadingState label="Abriendo el reporte fotográfico" />}
    {!refError && !error && order && <PhotoReportStudio key={order.id} order={order} reportNavigation={
      <Link className="button button--secondary report-type-action" to={orderReportsPath(order.number)}><Icon name="apps" /> Cambiar tipo de informe</Link>
    } />}
  </article>
}
