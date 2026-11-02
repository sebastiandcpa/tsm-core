import './orders.css'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ordersReturnTo } from './ordersListState'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { FieldError, FormErrorSummary, nativeFieldIssues, useFormValidation } from '../../shared/ui/FormValidation'
import { createOrder, getOrder, updateOrder, type OrderMutationPayload } from './api'
import { orderEditPath, orderPath, productionOrderPath, useOrderRef } from './orderRef'
import { OriginDocumentReview, OriginDocumentUpload, initialReview } from './components/OriginDocumentField'
import { DocumentPreviewModal } from './components/DocumentPreviewModal'
import type { OrderOrigin, OriginDocumentAnalysis, OriginDocumentData, WorkspaceDocument } from './types'
import { getDueReminder, saveDueReminder } from '../notifications/api'
import type { DueReminder } from '../notifications/types'
import { useUnsavedChanges } from '../../shared/ui/useUnsavedChanges'

const emptyForm: OrderMutationPayload = {
  ot: '', cliente: '', descripcion: '', fecha_iniciado: '', fecha_termino: '', estado: 'No Empezado',
}

type OriginMode = 'choose' | 'pdf' | 'manual'

export function OrderFormPage({ mode }: { mode: 'create' | 'edit' }) {
  if (mode === 'create') return <OrderForm mode="create" orderId={null} orderRef="" />
  return <OrderEditForm />
}

function OrderEditForm() {
  const { id, error, retry, reference } = useOrderRef(orderEditPath)
  if (error) return <ApiErrorState error={error} retry={retry} />
  if (id === null) return <LoadingState label="Cargando orden de trabajo" />
  return <OrderForm key={id} mode="edit" orderId={id} orderRef={reference} />
}

function OrderForm({ mode, orderId, orderRef }: {
  mode: 'create' | 'edit'
  orderId: number | null
  orderRef: string
}) {
  const navigate = useNavigate()
  const catalogPath = ordersReturnTo(useLocation().state)
  const validation = useFormValidation()
  const [form, setForm] = useState<OrderMutationPayload>(emptyForm)
  const [savedForm, setSavedForm] = useState<OrderMutationPayload>(emptyForm)
  const [loadedDates, setLoadedDates] = useState({ start: '', end: '' })
  const [origin, setOrigin] = useState<OrderOrigin | null>(null)
  const [originMode, setOriginMode] = useState<OriginMode>('choose')
  const [review, setReview] = useState<{ analysis: OriginDocumentAnalysis; data: OriginDocumentData } | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [currentPreview, setCurrentPreview] = useState<{ document: WorkspaceDocument; trigger: HTMLElement | null } | null>(null)
  const [loading, setLoading] = useState(mode === 'edit')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiClientError | Error | null>(null)
  const [reminder, setReminder] = useState<DueReminder | false | null>(null)
  const [reminderDraft, setReminderDraft] = useState({ enabled: true, days: '' })
  const reminderChanged = Boolean(reminder && (
    reminderDraft.enabled !== reminder.enabled || reminderDraft.days !== (reminder.days === null ? '' : String(reminder.days))
  ))
  const { allowNavigation, navigationPrompt } = useUnsavedChanges(!loading && (
    JSON.stringify(form) !== JSON.stringify(savedForm) || originMode === 'pdf' || reminderChanged
  ), { busy: saving })

  useEffect(() => {
    if (mode !== 'edit' || orderId === null) return
    const controller = new AbortController()
    getDueReminder(orderId, controller.signal).then((response) => {
      if (!response.capabilities.edit) { setReminder(false); return }
      setReminder(response.data)
      setReminderDraft({ enabled: response.data.enabled, days: response.data.days === null ? '' : String(response.data.days) })
    }).catch((reason: unknown) => {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setReminder(false)
    })
    return () => controller.abort()
  }, [mode, orderId])

  useEffect(() => {
    if (mode !== 'edit' || orderId === null) return
    const id = orderId
    const controller = new AbortController()
    getOrder(id, controller.signal).then((order) => {
      const configuredStart = order.fechas
        ? order.fechas.fecha_inicio_fabricacion_configurada || ''
        : order.dates.start || ''
      const configuredEnd = order.fechas
        ? order.fechas.fecha_fin_fabricacion_configurada || ''
        : order.dates.end || ''
      const loadedForm: OrderMutationPayload = {
        production_mode: order.production_mode === 'SIMPLE' ? 'SIMPLE' : undefined,
        ot: order.number, cliente: order.client || '', descripcion: order.description || '',
        fecha_iniciado: configuredStart, fecha_termino: configuredEnd,
        estado: order.status || 'No Empezado', expected_version: order.version,
        doc_tipo: order.origin?.doc_tipo || '',
        doc_numero: order.origin?.doc_numero || '',
        doc_fecha_emision: order.origin?.doc_fecha_emision || '',
        doc_fecha_inicio: order.origin?.doc_fecha_inicio || '',
        doc_fecha_termino: order.origin?.doc_fecha_termino || '',
        area_responsable: order.origin?.area_responsable || '',
        lugar_entrega: order.origin?.lugar_entrega || '',
      }
      setForm(loadedForm)
      setSavedForm(loadedForm)
      setOrigin(order.origin ?? null)
      setLoadedDates({ start: configuredStart, end: configuredEnd })
    }).catch((reason: unknown) => {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason : new Error('No se pudo cargar la OT.'))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [mode, orderId])

  function startAnalysis() {
    validation.reset()
    setOriginMode('pdf')
    setAnalyzing(true)
    setReview(null)
  }

  function acceptAnalysis(analysis: OriginDocumentAnalysis) {
    setAnalyzing(false)
    setReview({ analysis, data: initialReview(analysis) })
  }

  function removeDocument() {
    validation.reset()
    setOriginMode('choose')
    setAnalyzing(false)
    setReview(null)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setError(null)
    if (originMode === 'pdf' && !review) {
      setError(new Error(analyzing
        ? 'Espera a que termine el análisis del PDF antes de guardar.'
        : 'El PDF no se pudo analizar. Reemplázalo, quítalo o continúa sin documento.'))
      return
    }
    const issues = nativeFieldIssues(event.currentTarget as HTMLFormElement)
    if (originMode !== 'pdf' || !review) {
      if (mode === 'create' && !form.ot.trim()) issues.push({ fieldId: 'order-code', message: 'Escribe el código de la OT.' })
      if (!form.cliente.trim()) issues.push({ fieldId: 'order-client', message: 'Escribe el nombre del cliente.' })
    }
    if (originMode === 'pdf' && review && mode === 'create') {
      if (!review.data.doc_numero?.trim()) issues.push({ fieldId: 'order-origin-review-doc_numero', message: 'Completa el número de OT detectado en el documento.' })
      if (!review.data.cliente_documental?.trim()) issues.push({ fieldId: 'order-origin-review-cliente_documental', message: 'Completa el cliente documental.' })
    }
    if (issues.length) { validation.show(issues); return }
    validation.reset()
    let payload: OrderMutationPayload = form.production_mode === 'SIMPLE' && mode === 'create'
      ? { ...form, descripcion: form.simple_initial?.description || form.descripcion, estado: 'No Empezado' }
      : form
    if (originMode === 'pdf') {
      if (!review) {
        setError(new Error(analyzing
          ? 'Espera a que termine el análisis del PDF antes de guardar.'
          : 'El PDF no se pudo analizar. Reemplázalo, quítalo o continúa sin documento.'))
        return
      }
      const datos = review.data
      const code = (datos.doc_numero || '').trim().toUpperCase()
      const client = (datos.cliente_documental || '').trim()
      payload = {
        ...form,
        ...(mode === 'create' ? {
          ot: code.slice(0, 50),
          cliente: client.slice(0, 100),
          descripcion: (datos.suministro || '').trim(),
        } : {}),
        doc_tipo: undefined, doc_numero: undefined, doc_fecha_emision: undefined,
        doc_fecha_inicio: undefined, doc_fecha_termino: undefined,
        area_responsable: undefined, lugar_entrega: undefined,
        documento_origen: { analisis_id: review.analysis.id, datos: review.data },
      }
    }
    const reminderDays = reminderDraft.days.trim() === '' ? null : Number(reminderDraft.days)
    if (reminderDays !== null && (!Number.isInteger(reminderDays) || reminderDays < 0 || reminderDays > 60)) {
      validation.show([{ fieldId: 'order-reminder-days', message: 'La anticipación del aviso debe ser un número entero de 0 a 60 días.' }])
      return
    }
    setSaving(true)
    try {
      if (mode === 'edit' && reminder && (reminderDraft.enabled !== reminder.enabled || reminderDays !== reminder.days)) {
        setReminder(await saveDueReminder(orderId as number, reminderDraft.enabled, reminderDays))
      }
      const response = mode === 'create' ? await createOrder(payload) : await updateOrder(orderId as number, payload)
      allowNavigation()
      navigate(form.production_mode === 'SIMPLE' && mode === 'create' ? productionOrderPath(response.data.number) : orderPath(response.data.number), { replace: true, state: { ordersReturnTo: catalogPath } })
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar la OT.'))
    } finally { setSaving(false) }
  }

  const startMoved = mode === 'edit' && form.fecha_iniciado !== loadedDates.start
  const endMoved = mode === 'edit' && form.fecha_termino !== loadedDates.end
  const datesMoved = startMoved || endMoved
  const currentDocument = origin?.documento ?? null
  const fromDocument = originMode === 'pdf' && review !== null

  const manualFields = <div className="order-form__origin-grid">
    <div className="field"><label htmlFor="order-doc-type">Tipo</label><input id="order-doc-type" {...validation.fieldProps('order-doc-type')} type="text" maxLength={40} placeholder="ORDEN DE TRABAJO" value={form.doc_tipo || ''} onChange={(event) => setForm({ ...form, doc_tipo: event.target.value })} /><FieldError id="order-doc-type" message={validation.errors['order-doc-type']} /></div>
    <div className="field"><label htmlFor="order-doc-number">Número</label><input id="order-doc-number" {...validation.fieldProps('order-doc-number')} type="text" maxLength={80} value={form.doc_numero || ''} onChange={(event) => setForm({ ...form, doc_numero: event.target.value })} /><FieldError id="order-doc-number" message={validation.errors['order-doc-number']} /></div>
    <div className="field"><label htmlFor="order-doc-date">Fecha de emisión</label><input id="order-doc-date" {...validation.fieldProps('order-doc-date')} type="date" value={form.doc_fecha_emision || ''} onChange={(event) => setForm({ ...form, doc_fecha_emision: event.target.value })} /><FieldError id="order-doc-date" message={validation.errors['order-doc-date']} /></div>
    <div className="field"><label htmlFor="order-doc-start">Inicio del documento</label><input id="order-doc-start" {...validation.fieldProps('order-doc-start')} type="date" disabled={mode === 'edit' && Boolean(origin?.doc_fecha_inicio)} value={form.doc_fecha_inicio || ''} onChange={(event) => setForm({ ...form, doc_fecha_inicio: event.target.value })} /><FieldError id="order-doc-start" message={validation.errors['order-doc-start']} /></div>
    <div className="field"><label htmlFor="order-doc-end">Término del documento</label><input id="order-doc-end" {...validation.fieldProps('order-doc-end')} type="date" disabled={mode === 'edit' && Boolean(origin?.doc_fecha_termino)} min={form.doc_fecha_inicio || undefined} value={form.doc_fecha_termino || ''} onChange={(event) => setForm({ ...form, doc_fecha_termino: event.target.value })} /><FieldError id="order-doc-end" message={validation.errors['order-doc-end']} /></div>
    <div className="field"><label htmlFor="order-area">Área responsable</label><input id="order-area" {...validation.fieldProps('order-area')} type="text" maxLength={60} placeholder="PRODUCCIÓN" value={form.area_responsable || ''} onChange={(event) => setForm({ ...form, area_responsable: event.target.value })} /><FieldError id="order-area" message={validation.errors['order-area']} /></div>
    <div className="field"><label htmlFor="order-delivery">Lugar de entrega</label><input id="order-delivery" {...validation.fieldProps('order-delivery')} type="text" maxLength={120} value={form.lugar_entrega || ''} onChange={(event) => setForm({ ...form, lugar_entrega: event.target.value })} /><FieldError id="order-delivery" message={validation.errors['order-delivery']} /></div>
  </div>

  const submitLabel = saving
    ? 'Guardando…'
    : originMode === 'pdf' && review
      ? mode === 'create' ? 'Confirmar documento y crear OT' : 'Confirmar documento y guardar'
      : mode === 'create' ? 'Crear OT' : 'Guardar cambios'

  if (loading) return <LoadingState label="Cargando orden de trabajo" />
  return <section className="page order-form-page" aria-labelledby="order-form-title">
    {navigationPrompt}
    <header className="page-header order-form-header">
      <div>
        <h1 className="page-title" id="order-form-title">{mode === 'create' ? 'Nueva OT' : 'Editar OT'}</h1>
        <p className="page-subtitle">Cliente, alcance, fechas y estado que identifican esta orden</p>
      </div>
      <Link className="button button--secondary order-form-header__back" to={mode === 'edit' ? orderPath(orderRef) : catalogPath} state={{ ordersReturnTo: catalogPath }}>
        <Icon name="back" /> {mode === 'edit' ? 'Volver a la OT' : 'Volver al catálogo'}
      </Link>
    </header>
    {error && <ApiErrorNotice error={error} />}
    <FormErrorSummary issues={validation.issues} />
    <form className="surface order-form" onSubmit={submit} noValidate aria-busy={saving || undefined} onChangeCapture={(event) => validation.clear((event.target as HTMLElement).id)}>
      <fieldset className="order-form__fields" disabled={saving}>
      {mode === 'create' && <fieldset className="order-form__origin order-form__wide">
        <legend>Seguimiento de producción</legend>
        <div className="field"><label htmlFor="order-production-mode">Nivel de seguimiento</label>
          <select id="order-production-mode" value={form.production_mode || 'DETAILED'} onChange={(event) => setForm({ ...form, production_mode: event.target.value as 'SIMPLE' | 'DETAILED', simple_initial: event.target.value === 'SIMPLE' ? form.simple_initial || { description: form.descripcion, planned: '1', unit: 'UND' } : undefined })}>
            <option value="DETAILED">Detallado · estructuras, packing y procesos</option>
            <option value="SIMPLE">Simple · trabajo y cantidades terminadas</option>
          </select>
          <p className="field__hint">Simple para trabajos pequeños; detallado para proyectos que requieren control por pieza y proceso. Se conserva el nivel elegido al crear la OT.</p>
        </div>
        {form.production_mode === 'SIMPLE' && <div className="order-form__origin-grid">
          <div className="field"><label htmlFor="simple-initial-description">Trabajo a realizar</label><input id="simple-initial-description" required maxLength={500} value={form.simple_initial?.description || ''} onChange={(event) => setForm({ ...form, simple_initial: { planned: '1', unit: 'UND', ...form.simple_initial, description: event.target.value } })} /></div>
          <div className="field"><label htmlFor="simple-initial-quantity">Cantidad prevista</label><input id="simple-initial-quantity" required type="number" min="0.001" max="999999999" step="0.001" value={form.simple_initial?.planned || ''} onChange={(event) => setForm({ ...form, simple_initial: { description: '', unit: 'UND', ...form.simple_initial, planned: event.target.value } })} /></div>
          <div className="field"><label htmlFor="simple-initial-unit">Unidad</label><input id="simple-initial-unit" required maxLength={30} value={form.simple_initial?.unit || ''} onChange={(event) => setForm({ ...form, simple_initial: { description: '', planned: '1', ...form.simple_initial, unit: event.target.value } })} /></div>
        </div>}
      </fieldset>}
      <fieldset className="order-form__origin order-form__wide">
        <legend>Documento de origen</legend>
        {mode === 'edit' && currentDocument && originMode !== 'pdf' && <div className="origin-doc__current">
          <span><Icon name="document" /> Documento actual: <strong>{currentDocument.name}</strong></span>
          <button type="button" className="button button--secondary" onClick={(event) => setCurrentPreview({
            document: { ...currentDocument, id: currentDocument.id },
            trigger: event.currentTarget,
          })}><Icon name="view" /> Ver PDF</button>
        </div>}

        {originMode !== 'manual' && <OriginDocumentUpload
          orderId={mode === 'edit' ? orderId : null}
          intro={mode === 'create'
            ? 'Sube el documento que originó la OT. El sistema extraerá la información y podrás revisarla antes de guardar.'
            : currentDocument
              ? 'Sube un PDF para reemplazar el documento actual. Se compara con los datos de la OT y nada se sobrescribe sin que lo elijas.'
              : 'Sube el documento que originó la OT. Se compara con los datos actuales y nada se sobrescribe sin que lo elijas.'}
          manualLabel={mode === 'create' ? 'Crear OT sin documento' : 'Editar sin documento'}
          onManual={() => { validation.reset(); setOriginMode('manual') }}
          onAnalyzing={startAnalysis}
          onAnalyzed={acceptAnalysis}
          onRemoved={removeDocument}
        />}

        {originMode === 'manual' && <>
          <div className="origin-doc__manual-head">
            <p className="field__hint">Datos del documento que originó la OT. Opcional, puedes completarlos después.</p>
            <button type="button" className="button button--secondary" onClick={() => { validation.reset(); setOriginMode('choose') }}>Subir PDF en su lugar</button>
          </div>
          {form.production_mode === 'SIMPLE' ? <details><summary>Datos adicionales del documento (opcionales)</summary>{manualFields}</details> : manualFields}
        </>}

        {originMode === 'pdf' && review && <OriginDocumentReview
          idPrefix="order-origin-review"
          errors={validation.errors}
          analysis={review.analysis}
          data={review.data}
          onChange={(data) => setReview({ analysis: review.analysis, data })}
        />}
      </fieldset>
      {!fromDocument && <>
      <div className="field"><label htmlFor="order-code">Código OT</label><input id="order-code" {...validation.fieldProps('order-code')} type="text" required maxLength={50} value={form.ot} disabled={mode === 'edit'} onChange={(event) => setForm({ ...form, ot: event.target.value.toUpperCase() })} /><FieldError id="order-code" message={validation.errors['order-code']} /></div>
      <div className="field"><label htmlFor="order-client">Cliente</label><input id="order-client" {...validation.fieldProps('order-client')} type="text" required maxLength={100} value={form.cliente} onChange={(event) => setForm({ ...form, cliente: event.target.value })} /><FieldError id="order-client" message={validation.errors['order-client']} /></div>
      {!(mode === 'create' && form.production_mode === 'SIMPLE') && <div className="field order-form__wide"><label htmlFor="order-description">Estructura / descripción</label><textarea id="order-description" {...validation.fieldProps('order-description')} rows={4} maxLength={5000} value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} /><FieldError id="order-description" message={validation.errors['order-description']} /></div>}
      </>}
      {mode === 'create' && form.production_mode === 'SIMPLE' ? <div className="field"><label htmlFor="simple-commitment">Compromiso de entrega (opcional)</label><input id="simple-commitment" type="date" value={form.doc_fecha_termino || ''} onChange={(event) => setForm({ ...form, doc_fecha_termino: event.target.value })} /></div> : <>
      <div className="field"><div className="field__label"><label htmlFor="order-start">Inicio de fabricación</label><span className="field__optional">Opcional</span></div><input id="order-start" {...validation.fieldProps('order-start')} type="date" value={form.fecha_iniciado} onChange={(event) => setForm({ ...form, fecha_iniciado: event.target.value })} /><FieldError id="order-start" message={validation.errors['order-start']} /><p className="field__hint">Puedes crear la OT sin esta fecha y completarla cuando se conozca. Las fechas del documento se conservan aparte.</p></div>
      <div className="field"><div className="field__label"><label htmlFor="order-end">Término de fabricación</label><span className="field__optional">Opcional</span></div><input id="order-end" {...validation.fieldProps('order-end')} type="date" min={form.fecha_iniciado || undefined} value={form.fecha_termino} onChange={(event) => setForm({ ...form, fecha_termino: event.target.value })} /><FieldError id="order-end" message={validation.errors['order-end']} /></div>
      <div className="field"><label htmlFor="order-state">Estado</label><select id="order-state" disabled={form.production_mode === 'SIMPLE'} value={form.estado} onChange={(event) => setForm({ ...form, estado: event.target.value })}><option>No Empezado</option><option>En Proceso</option><option>Terminado</option><option>Despachado</option><option>Anulado</option></select></div>
      </>}
      {datesMoved && <div className="field order-form__wide order-form__reason">
        <label htmlFor="order-reason">Motivo del cambio de fecha</label>
        <textarea id="order-reason" {...validation.fieldProps('order-reason')} rows={2} maxLength={2000} value={form.motivo || ''} placeholder="Opcional: explica por qué se corrigió la fecha." onChange={(event) => setForm({ ...form, motivo: event.target.value })} /><FieldError id="order-reason" message={validation.errors['order-reason']} />
        <p className="field__hint">La explicación es opcional. El sistema guarda automáticamente las fechas anteriores, las nuevas y quién realizó el cambio.</p>
      </div>}
      {mode === 'edit' && reminder && <fieldset className="order-form__wide order-form__reminder">
        <legend>Aviso de vencimiento</legend>
        <label className="order-form__reminder-toggle">
          <input type="checkbox" checked={reminderDraft.enabled} onChange={(event) => setReminderDraft({ ...reminderDraft, enabled: event.target.checked })} />
          Avisar en la campana antes del Fin doc.
        </label>
        <div className="field">
          <label htmlFor="order-reminder-days">Días de anticipación</label>
          <input
            id="order-reminder-days" {...validation.fieldProps('order-reminder-days')}
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            step={1}
            disabled={!reminderDraft.enabled}
            value={reminderDraft.days}
            placeholder={`${reminder.default_days} (por defecto)`}
            onChange={(event) => setReminderDraft({ ...reminderDraft, days: event.target.value })}
          /><FieldError id="order-reminder-days" message={validation.errors['order-reminder-days']} />
        </div>
        <p className="field__hint">{reminder.fin_doc
          ? `Fin doc. ${reminder.fin_doc.slice(8, 10)}/${reminder.fin_doc.slice(5, 7)}/${reminder.fin_doc.slice(0, 4)}. Vacío usa ${reminder.default_days} días. Pasada la fecha, la OT figura como vencida hasta que se cierre.`
          : 'Esta OT todavía no tiene Fin doc.; el aviso empezará cuando lo tenga.'}</p>
      </fieldset>}
      </fieldset>
      <footer className="order-form__actions"><Link className="button button--secondary" to={mode === 'edit' ? orderPath(orderRef) : catalogPath} state={{ ordersReturnTo: catalogPath }}>Cancelar</Link><button className="button button--primary" disabled={saving || analyzing}>{submitLabel}</button></footer>
    </form>
    {currentPreview && <DocumentPreviewModal
      document={currentPreview.document}
      returnFocus={currentPreview.trigger}
      onClose={() => setCurrentPreview(null)}
    />}
  </section>
}
