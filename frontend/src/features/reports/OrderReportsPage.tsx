import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getOrder } from '../orders/api'
import { orderPath, orderReportsPath, photoReportPath, productionReportPath, progressReportPath, useOrderRef } from '../orders/orderRef'
import { ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { WrittenReportStudio } from './WrittenReportStudio'
import type { WrittenReportKind } from './writtenReport'
import './reports.css'
import './writtenReports.css'
import '../../styles/order-document-workspace.css'

export const REPORT_GROUPS = [
  { title: 'Fabricación por proceso', description: 'Fotografías agrupadas por las etapas de fabricación.', formats: 'Por proceso · Formato controlado · Mosaico', path: photoReportPath },
  { title: 'Avance fotográfico', description: 'Explica para qué sirve el material o qué trabajo se está realizando en cada foto.', formats: 'Fichas enmarcadas · Formato de control · Dossier de campo', path: progressReportPath },
  { title: 'Informe de producción', description: 'Cuenta el avance, los trabajos realizados y cómo continuará la producción.', formats: 'Sin fotos · Responsables opcionales', path: productionReportPath },
] as const

function ReportOrderPage({ title, path, children }: { title: string; path: (number: string) => string; children: (order: PhotoReportTarget) => ReactNode }) {
  const { id, error: refError, retry } = useOrderRef(path)
  const [order, setOrder] = useState<PhotoReportTarget | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setOrder(null)
    setError(null)
    if (id === null) return
    const controller = new AbortController()
    getOrder(id, controller.signal).then((data) => { if (!controller.signal.aborted) setOrder(data) }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error('No se pudo abrir la OT.'))
    })
    return () => controller.abort()
  }, [id, attempt])
  useEffect(() => { document.title = `${title}${order ? ` · OT ${order.number}` : ''} · TSM Core` }, [title, order])
  return <article className="page-stack photo-report-page">
    <header className="photo-report-page__head"><div className="page-header"><div className="photo-report-page__identity"><h1 className="page-title">{title}</h1>{order && <span className="photo-report-page__order">OT {order.number}</span>}</div><Link className="button button--secondary" to={order ? orderPath(order.number) : '/reports'}><Icon name="back" /> {order ? 'Volver a la OT' : 'Volver a Reportes'}</Link></div>
      {order && <div className="photo-report-page__project"><strong>{order.client || 'Sin cliente'}</strong>{order.description && <p>{order.description}</p>}</div>}
    </header>
    {(refError || error) && <ApiErrorState error={(refError || error) as Error} retry={() => { retry(); setAttempt((v) => v + 1) }} />}
    {!refError && !error && !order && <LoadingState label="Abriendo los informes de la OT" />}
    {!refError && !error && order && children(order)}
  </article>
}

export function OrderReportsPage() {
  return <ReportOrderPage title="Informes de la OT" path={orderReportsPath}>{(order) => <OrderReportLibrary order={order} />}</ReportOrderPage>
}

function OrderReportLibrary({ order }: { order: PhotoReportTarget }) {
  const [selected, setSelected] = useState(0)
  const group = REPORT_GROUPS[selected]
  const contents = [
    ['Datos de la OT', 'Fotografías por proceso', 'Descripción de cada etapa'],
    ['Resumen del periodo', 'Fotos con título y explicación', 'Diseño del registro fotográfico'],
    ['Avance del periodo', 'Trabajos realizados y estado', 'Próximas actividades y comentarios', 'Responsables opcionales'],
  ][selected]
  return <section className="report-library" aria-label="Tipos de informe">
    <header className="report-library__head"><h2>Preparar un informe</h2><p>Elige el contenido que necesitas presentar.</p></header>
    <div className="report-library__body">
      <nav className="report-library__types" aria-label="Elegir contenido del informe">{REPORT_GROUPS.map((item, index) => <button type="button" key={item.title} className={selected === index ? 'is-selected' : ''} aria-pressed={selected === index} aria-controls="report-library-selection" onClick={() => setSelected(index)}>
        <Icon name={index === 2 ? 'document' : 'image'} /><span><strong>{item.title}</strong><small>{index === 0 ? 'Evidencia por etapas' : index === 1 ? 'Cada foto con su explicación' : 'Avance escrito, sin fotografías'}</small></span><Icon name="chevron" />
      </button>)}</nav>
      <div className="report-library__selection" id="report-library-selection">
        <div className="report-library__description"><h3>{group.title}</h3><p>{group.description}</p><h4>Contenido del documento</h4><ul>{contents.map(item => <li key={item}><Icon name="check" />{item}</li>)}</ul></div>
        <div className="report-library__formats"><h4>{selected === 2 ? 'Presentación' : 'Diseños disponibles'}</h4>{group.formats.split(' · ').map(item => <span key={item}>{item}</span>)}</div>
        <div className="report-library__action"><span>El contenido se completa en el editor.</span><Link className="button button--primary" to={group.path(order.number)}>Preparar informe</Link></div>
      </div>
    </div>
    <footer className="report-library__footer"><Icon name="history" /><span>Cada tipo conserva su propio borrador en este navegador para esta OT.</span></footer>
  </section>
}

export function WrittenReportPage({ kind }: { kind: WrittenReportKind }) {
  const title = kind === 'progress' ? 'Avance fotográfico' : 'Informe de producción'
  return <ReportOrderPage title={title} path={kind === 'progress' ? progressReportPath : productionReportPath}>{(order) => <WrittenReportStudio key={`${kind}-${order.id}`} kind={kind} order={order} />}</ReportOrderPage>
}
