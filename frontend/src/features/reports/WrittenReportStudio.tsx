import { useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { orderReportsPath } from '../orders/orderRef'
import { Icon } from '../../shared/ui/Icon'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { useWrittenReportDraft } from './useWrittenReportDraft'
import { WrittenReportPreview } from './WrittenReportPreview'
import { WrittenEditorTabs } from './WrittenEditorTabs'
import { ProgressPhotoEditor, ProductionActivitiesEditor } from './WrittenContentEditors'
import { PROGRESS_TEMPLATES, WRITTEN_LIMITS, type WrittenReportKind, type WrittenTextField } from './writtenReport'
import './reports.css'
import './writtenReports.css'
import '../../styles/order-document-workspace.css'

export function WrittenReportStudio({ order, kind }: { order: PhotoReportTarget; kind: WrittenReportKind }) {
  const draft = useWrittenReportDraft(order, kind)
  const { report, setReport } = draft
  const [confirmReset, setConfirmReset] = useState(false)
  const progress = kind === 'progress'
  const [active, setActive] = useState(progress ? 'photos' : 'summary')
  const editorId = useId()
  const body = useRef<HTMLDivElement>(null)
  const sections = progress
    ? [{ id: 'photos', label: 'Fotos', count: report.photos.length }, { id: 'summary', label: 'Resumen' }, { id: 'data', label: 'Datos' }, { id: 'design', label: 'Diseño' }]
    : [{ id: 'summary', label: 'Avance' }, { id: 'activities', label: 'Trabajos', count: report.activities.length }, { id: 'planning', label: 'Pendientes' }, { id: 'notes', label: 'Comentarios' }, { id: 'data', label: 'Datos' }, { id: 'signatures', label: 'Firmas' }]
  function panel(id: string, children: ReactNode) {
    return <div key={id} role="tabpanel" id={`${editorId}-panel-${id}`} aria-labelledby={`${editorId}-tab-${id}`} hidden={active !== id}>{children}</div>
  }
  const locked = draft.generating || draft.adding
  const content = progress ? report.photos.length > 0 : !!(report.summary.trim() || report.activities.some((row) => row.item.trim() || row.detail.trim() || row.status.trim()) || report.pending.trim() || report.next.trim() || report.notes.trim())
  function field(key: WrittenTextField, label: string, multiline = false, placeholder?: string) {
    const props = { value: report[key], maxLength: WRITTEN_LIMITS[key], placeholder, onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setReport((value) => ({ ...value, [key]: event.target.value })) }
    return <label className="written-field" key={key}><span>{label}</span>{multiline ? <textarea rows={key === 'summary' || key === 'notes' ? 4 : 3} {...props} /> : <input type="text" {...props} />}</label>
  }
  return <section className="written-studio" aria-label="Editor del informe">
    <div className="written-toolbar">
      <p role="status">{draft.saved === 'full' ? 'Borrador guardado en este navegador.' : draft.saved === 'lite' ? 'Textos guardados. Algunas fotos o ediciones no caben en este navegador.' : 'No se puede guardar el borrador. Mantén esta página abierta.'}</p>
      <div className="written-toolbar__actions">
        <Link className="button button--secondary" to={orderReportsPath(order.number)}><Icon name="back" /> Cambiar informe</Link>
        <button type="button" className="button button--primary" disabled={locked || !content} onClick={() => void draft.generate()}>{draft.generating ? 'Generando…' : 'Generar PDF'}</button>
      </div>
    </div>
    <div className="written-studio__navigation"><WrittenEditorTabs id={editorId} sections={sections} active={active} onChange={(id) => { setActive(id); if (body.current) body.current.scrollTop = 0 }} /></div>
    {draft.error && <p className="written-notice" role="alert">{draft.error}</p>}
    {draft.notice && <p className="written-notice" role="status">{draft.notice}</p>}
    {draft.reportUrl && <p className="photo-report-ready" role="status"><Icon name="check" /> Documento listo. <a href={draft.reportUrl} target="_blank" rel="noopener">Abrir para imprimir o guardar PDF</a></p>}
    <div className="written-workbench">
      <div className="written-editor">
        <div className="written-editor__context"><strong>{sections.find(section => section.id === active)?.label}</strong><span>{progress ? 'Contenido del avance fotográfico' : 'Contenido del informe de producción'}</span></div>
        <div className="written-editor__body" ref={body}><fieldset disabled={locked} className="written-fields">
          {panel('data', <fieldset className="written-section"><legend>Datos generales</legend><div className="written-meta-fields">{field('client', 'Cliente')}{field('order', 'Orden de trabajo')}{field('structure', 'Proyecto / estructura')}{field('period', 'Periodo informado', false, 'Ej. Del 19 al 24 de octubre')}{!progress && field('subject', 'Trabajo')}{!progress && field('date', 'Fecha de emisión')}</div></fieldset>)}
          {panel('summary', <fieldset className="written-section"><legend>Avance de la semana</legend>{field('summary', 'Resumen del avance', true, 'Cuenta qué se avanzó durante el periodo…')}</fieldset>)}
          {progress ? <>
            {panel('photos', <ProgressPhotoEditor draft={draft} />)}
            {panel('design', <fieldset className="written-section written-templates"><legend>Diseño del informe</legend><p>Cambia de diseño conservando las fotos, su orden y tus textos.</p>{PROGRESS_TEMPLATES.map((template, index) => <button type="button" className={`written-template ${report.template === template.id ? 'is-selected' : ''}`} aria-pressed={report.template === template.id} key={template.id} onClick={() => setReport((current) => ({ ...current, template: template.id }))}><span className={`written-mini written-mini--${index}`} aria-hidden="true"><i /><i /><i /></span><span><strong>{template.label}</strong><small>{template.hint}</small></span>{report.template === template.id && <Icon name="check" />}</button>)}</fieldset>)}
          </> : <>
            {panel('activities', <ProductionActivitiesEditor draft={draft} />)}
            {panel('planning', <fieldset className="written-section"><legend>Continuidad de los trabajos</legend>{field('pending', 'Pendientes por completar', true)}{field('next', 'Próximas actividades', true)}</fieldset>)}
            {panel('notes', <fieldset className="written-section"><legend>Comentarios de producción</legend>{field('notes', 'Comentarios de producción', true, 'Materiales, personal, equipos o coordinaciones que influyen en el avance…')}</fieldset>)}
            {panel('signatures', <fieldset className="written-section"><legend>Responsables opcionales</legend>{([['showPreparedBy', 'preparedBy', 'Informado por', 'Responsable del informe'], ['showValidatedBy', 'validatedBy', 'Validado por', 'Jefe de producción']] as const).map(([flag, key, label, hint]) => <div key={key}><label className="written-toggle"><input type="checkbox" checked={report[flag]} onChange={(event) => setReport((current) => ({ ...current, [flag]: event.target.checked }))} /> Incluir «{label}»</label><label className="written-field"><span>{label} · {hint}</span><input value={report[key]} disabled={!report[flag]} maxLength={150} placeholder="Nombre (opcional)" onChange={(event) => setReport((current) => ({ ...current, [key]: event.target.value }))} /></label></div>)}</fieldset>)}
          </>}
        </fieldset></div>
      <div className="written-editor__footer">{confirmReset ? <div role="group" aria-label="Confirmar nuevo informe"><p>Se borrará solo el borrador de este tipo de informe para esta OT.</p><div className="written-row-actions"><button className="button button--secondary" type="button" onClick={() => setConfirmReset(false)}>Cancelar</button><button type="button" className="button button--danger" disabled={locked} onClick={() => { draft.startOver(); setConfirmReset(false) }}>Sí, empezar de nuevo</button></div></div> : <button type="button" disabled={locked} className="studio-link" onClick={() => setConfirmReset(true)}>Empezar de nuevo</button>}</div>
      </div>
      <WrittenReportPreview orderId={order.id} kind={kind} report={report} sourceOf={draft.sourceOf} />
    </div>
  </section>
}
