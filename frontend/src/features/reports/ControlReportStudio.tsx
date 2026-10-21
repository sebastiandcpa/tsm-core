import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getJson } from '../../shared/api/client'
import { orderReportsPath } from '../orders/orderRef'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { useWrittenReportDraft } from './useWrittenReportDraft'
import { WrittenReportPreview } from './WrittenReportPreview'
import { WrittenEditorTabs } from './WrittenEditorTabs'
import { ProgressPhotoEditor, ProductionActivitiesEditor } from './WrittenContentEditors'
import { CONTROL_REPORTS, SUPPLY_STATES, WRITTEN_LIMITS, hasReportPhotos, type ControlReportKind, type ReportComponent, type WrittenTextField } from './writtenReport'
import './controlReports.css'

type Draft = ReturnType<typeof useWrittenReportDraft>
interface PackingSource { packing_lists: Array<{ id: number; name: string; version: number }>; packing_name: string; components: ReportComponent[] }

function LogisticsEditor({ draft, orderId, onBusy }: { draft: Draft; orderId: number; onBusy: (value: boolean) => void }) {
  const { report, setReport } = draft
  const [packings, setPackings] = useState<PackingSource['packing_lists']>([])
  const [selected, setSelected] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [replace, setReplace] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [bulk, setBulk] = useState<ReportComponent['status']>('Disponible')
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    getJson<{ data: PackingSource }>(`/api/v1/production/orders/${orderId}/control-report-source`, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return
      setPackings(data.packing_lists)
      setSelected(current => current || String(data.packing_lists[0]?.id || ''))
    }).catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudieron consultar los packing lists.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => { controller.abort(); request.current?.abort() }
  }, [orderId, retry])
  async function load() {
    if (!selected || loading) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true); onBusy(true); setError(''); setReplace(false)
    try {
      const { data } = await getJson<{ data: PackingSource }>(`/api/v1/production/orders/${orderId}/control-report-source?packing_list_id=${selected}`, controller.signal)
      if (controller.signal.aborted) return
      if (data.components.length > 1000) throw new Error('El packing list supera el límite de 1000 componentes. Divide el informe por alcance.')
      setReport(current => ({ ...current, components: data.components, packingName: data.packing_name }))
      setActive(0); setQuery('')
    } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudieron importar los componentes.') }
    finally { if (!controller.signal.aborted) { setLoading(false); onBusy(false) } }
  }
  const filtered = report.components.map((row, index) => ({ row, index })).filter(({ row }) => `${row.mark} ${row.detail} ${row.profile}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')))
  const selectedRow = filtered.find(item => item.index === active) || filtered[0]
  const row = selectedRow?.row
  function update(key: keyof ReportComponent, value: string) {
    if (!selectedRow) return
    setReport(current => ({ ...current, components: current.components.map((item, index) => index === selectedRow.index ? { ...item, [key]: value } : item) }))
  }
  return <section className="written-section" aria-label="Componentes del packing list">
    <h2>Componentes y disponibilidad <span>{report.components.length} / 1000</span></h2>
    <p>Importa el listado de Producción y confirma la disponibilidad de sus materiales. Esto solo modifica el informe.</p>
    {error && <p role="alert">{error} <button type="button" className="studio-link" onClick={() => setRetry(value => value + 1)}>Reintentar</button></p>}
    {loading && <p role="status">Consultando Producción…</p>}
    {!loading && !error && !packings.length && <p>Esta OT aún no tiene packing lists. Puedes agregar los componentes manualmente.</p>}
    {!!packings.length && <><label className="written-field"><span>Packing list de Producción</span><select value={selected} disabled={loading} onChange={event => { setSelected(event.target.value); setReplace(false) }}>{packings.map(p => <option key={p.id} value={p.id}>{p.name} · Revisión {p.version}</option>)}</select></label>
      {replace ? <div className="control-import-confirm"><p>Se reemplazarán los componentes y su disponibilidad en este borrador. Los textos del informe se conservarán.</p><div className="written-row-actions"><button type="button" className="button button--secondary" onClick={() => setReplace(false)}>Cancelar</button><button type="button" className="button button--primary" onClick={() => void load()}>Reemplazar listado</button></div></div> : <button type="button" className="button button--secondary" disabled={loading || !selected} onClick={() => report.components.length ? setReplace(true) : void load()}>Importar componentes</button>}</>}
    {report.packingName && <p className="control-source-name">Listado: {report.packingName}</p>}
    <div className="written-row-actions"><button type="button" className="button button--secondary" disabled={report.components.length >= 1000} onClick={() => { setActive(report.components.length); setQuery(''); setReport(current => ({ ...current, components: [...current.components, { mark: '', quantity: '', detail: '', profile: '', status: 'Por confirmar' }] })) }}>Agregar componente</button></div>
    {!!report.components.length && <div className="control-component-editor">
      <label className="written-field"><span>Buscar marca o perfil</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label className="written-field"><span>Componente a editar · {filtered.length} encontrados</span><select value={selectedRow?.index ?? ''} onChange={event => setActive(Number(event.target.value))}>{!filtered.length && <option value="">Sin coincidencias</option>}{filtered.map(({ row: item, index }) => <option key={index} value={index}>{index + 1} · {item.mark || 'Sin marca'} · {item.profile} · {item.status}</option>)}</select></label>
      {row && <>{(['mark', 'quantity', 'detail', 'profile'] as const).map(key => <label key={key} className="written-field"><span>{{ mark: 'Marca', quantity: 'Cantidad del listado', detail: 'Componente / ubicación', profile: 'Perfil' }[key]}</span><input value={row[key]} maxLength={{ mark: 150, quantity: 30, detail: 600, profile: 150 }[key]} onChange={event => update(key, event.target.value)} /></label>)}
        <label className="written-field"><span>Disponibilidad de material</span><select value={row.status} onChange={event => update('status', event.target.value)}>{SUPPLY_STATES.map(status => <option key={status}>{status}</option>)}</select></label>
        <button type="button" className="studio-link" onClick={() => { setReport(current => ({ ...current, components: current.components.filter((_, index) => index !== selectedRow.index) })); setActive(0) }}>Quitar componente del informe</button></>}
      <details className="control-bulk"><summary>Actualizar disponibilidad por grupo</summary><p>Se aplica solo a los {filtered.length} componentes que coinciden con la búsqueda.</p><label className="written-field"><span>Disponibilidad para el grupo</span><select value={bulk} onChange={event => setBulk(event.target.value as ReportComponent['status'])}>{SUPPLY_STATES.map(status => <option key={status}>{status}</option>)}</select></label><button type="button" className="button button--secondary" disabled={!filtered.length} onClick={() => { const indices = new Set(filtered.map(item => item.index)); setReport(current => ({ ...current, components: current.components.map((item, index) => indices.has(index) ? { ...item, status: bulk } : item) })) }}>Aplicar a {filtered.length} componentes</button></details>
    </div>}
  </section>
}

export function ControlReportStudio({ order, kind }: { order: PhotoReportTarget; kind: ControlReportKind }) {
  const draft = useWrittenReportDraft(order, kind)
  const { report, setReport } = draft
  const photoReport = hasReportPhotos(kind)
  const definition = CONTROL_REPORTS.find(item => item.id === kind)!
  const [active, setActive] = useState(kind === 'evidence' ? 'photos' : 'summary')
  const [confirmReset, setConfirmReset] = useState(false)
  const [importing, setImporting] = useState(false)
  const id = useId()
  const body = useRef<HTMLDivElement>(null)
  const sections = [
    { id: 'summary', label: kind === 'evidence' ? 'Objeto' : kind === 'logistics' ? 'Situación' : 'Avance' },
    ...(photoReport ? [{ id: 'photos', label: 'Fotos', count: report.photos.length }] : []),
    ...(kind !== 'evidence' ? [{ id: 'activities', label: kind === 'logistics' ? 'Pendientes' : 'Detalle', count: report.activities.length }] : []),
    ...(kind === 'logistics' ? [{ id: 'components', label: 'Packing list', count: report.components.length }] : []),
    ...(kind !== 'evidence' ? [{ id: 'next', label: 'Seguimiento' }] : []),
    { id: 'data', label: 'Datos' },
  ]
  const locked = draft.adding || draft.generating || importing
  const validPercent = !report.progressPercent.trim() || (Number.isFinite(Number(report.progressPercent.replace(',', '.'))) && Number(report.progressPercent.replace(',', '.')) >= 0 && Number(report.progressPercent.replace(',', '.')) <= 100)
  const content = kind === 'evidence' ? report.photos.length > 0 : !!(report.summary.trim() || report.activities.length || report.components.length || report.next.trim() || report.notes.trim())
  function field(key: WrittenTextField, label: string, multiline = false, placeholder?: string) {
    const props = { value: report[key], maxLength: WRITTEN_LIMITS[key], placeholder, onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setReport(current => ({ ...current, [key]: event.target.value })) }
    return <label className="written-field" key={key}><span>{label}</span>{multiline ? <textarea rows={4} {...props} /> : <input {...props} />}</label>
  }
  function panel(key: string, children: ReactNode) { return <div key={key} role="tabpanel" id={`${id}-panel-${key}`} aria-labelledby={`${id}-tab-${key}`} hidden={active !== key}>{children}</div> }
  return <section className="written-studio control-studio" aria-label={`Editor: ${definition.label}`}>
    <div className="written-toolbar"><p role="status">{draft.saved === 'full' ? 'Borrador guardado en este navegador para esta OT.' : draft.saved === 'lite' ? 'Textos guardados. Algunas fotos o ediciones no caben en el borrador.' : 'No se pudo guardar el borrador. Mantén esta página abierta.'}</p><div className="written-toolbar__actions"><Link className="button button--secondary" to={orderReportsPath(order.number)}>Cambiar informe</Link><button type="button" className="button button--primary" disabled={locked || !content || !report.period.trim() || !validPercent} onClick={() => void draft.generate()}>{draft.generating ? 'Generando…' : 'Generar PDF'}</button></div></div>
    <div className="written-studio__navigation"><WrittenEditorTabs id={id} sections={sections} active={active} onChange={value => { setActive(value); if (body.current) body.current.scrollTop = 0 }} /></div>
    {draft.error && <p className="written-notice" role="alert">{draft.error}</p>}{draft.notice && <p className="written-notice" role="status">{draft.notice}</p>}
    {draft.reportUrl && <p className="photo-report-ready" role="status">Documento listo. <a href={draft.reportUrl} target="_blank" rel="noopener">Abrir para imprimir o guardar PDF</a></p>}
    <div className="written-workbench"><div className="written-editor"><div className="written-editor__context"><strong>{sections.find(item => item.id === active)?.label}</strong><span>{definition.label}</span></div><div className="written-editor__body" ref={body}><fieldset disabled={locked} className="written-fields">
      {panel('data', <section className="written-section"><h2>Datos generales</h2>{field('client', 'Cliente')}{field('order', 'Orden de trabajo')}{field('structure', 'Estructura / proyecto')}{field('subject', 'Proceso')}{field('lot', 'Lote informado', false, 'Ej. 5 torres')}{field('period', 'Período del informe', false, 'Del 13 al 18 de noviembre de 2026')}<p>El encabezado aparece solo en la primera página.</p></section>)}
      {panel('summary', <section className="written-section"><h2>{kind === 'evidence' ? 'Objeto del registro' : kind === 'logistics' ? 'Disponibilidad de materiales' : kind === 'manufacturing' ? 'Situación del lote' : 'Avance de la semana'}</h2>
        {field('period', 'Período del informe', false, 'Del 13 al 18 de noviembre de 2026')}
        {kind === 'evidence' ? field('photoContext', 'Objeto y contexto de las fotografías', true, 'Describe lo que muestran las imágenes. Indica si son fotografías de referencia.') : <>
          {(kind === 'weekly' || kind === 'manufacturing') && <>{field('progressPercent', 'Avance general (%)', false, 'De 0 a 100')}{!validPercent && <p role="alert">El avance debe estar entre 0 y 100 %.</p>}{field('lot', 'Lote informado', false, 'Ej. 5 torres')}</>}
          {field('summary', 'Resumen del informe', true)}
          {kind === 'logistics' && <>{field('scope', 'Alcance del control', true)}{field('criteria', 'Criterio de disponibilidad', true)}</>}
        </>}</section>)}
      {photoReport && panel('photos', <><section className="written-section"><h2>Presentación de las fotos</h2>{kind === 'weekly' && field('photoContext', 'Contexto del registro fotográfico', true, 'Indica si son fotografías del período o de referencia.')}<label className="written-field"><span>Recorte inferior (%)</span><input type="number" min={0} max={40} step={1} value={report.cropBottom} onChange={event => { const crop = Number(event.target.value); if (Number.isFinite(crop) && crop >= 0 && crop <= 40) setReport(current => ({ ...current, cropBottom: crop })) }} /></label><p>Oculta la franja inferior donde puede aparecer la fecha. Revisa el recorte en la vista previa; las fotos originales se conservan.</p></section><ProgressPhotoEditor draft={draft} cropBottom={report.cropBottom} /></>)}
      {kind !== 'evidence' && panel('activities', <ProductionActivitiesEditor draft={draft} labels={kind === 'logistics' ? { heading: 'Materiales pendientes', item: 'Material pendiente', detail: 'Situación reportada', status: 'Acción requerida' } : kind === 'manufacturing' ? { heading: 'Estado por grupo', item: 'Grupo / referencia', detail: 'Lectura del control de producción', status: 'Situación' } : undefined} />)}
      {kind === 'logistics' && panel('components', <LogisticsEditor draft={draft} orderId={order.id} onBusy={setImporting} />)}
      {kind !== 'evidence' && panel('next', <section className="written-section"><h2>{kind === 'logistics' ? 'Seguimiento' : 'Continuidad del trabajo'}</h2>{field('next', 'Próximas actividades / seguimiento', true)}{field('notes', 'Observaciones', true)}</section>)}
    </fieldset></div><div className="written-editor__footer">{confirmReset ? <><p>Se eliminará solo el borrador de este formato para esta OT.</p><div className="written-row-actions"><button type="button" className="button button--secondary" onClick={() => setConfirmReset(false)}>Cancelar</button><button type="button" className="button button--danger" disabled={locked} onClick={() => { draft.startOver(); setConfirmReset(false) }}>Empezar de nuevo</button></div></> : <button type="button" className="studio-link" disabled={locked} onClick={() => setConfirmReset(true)}>Empezar de nuevo</button>}</div></div>
      <WrittenReportPreview orderId={order.id} kind={kind} report={report} sourceOf={draft.sourceOf} />
    </div>
  </section>
}
