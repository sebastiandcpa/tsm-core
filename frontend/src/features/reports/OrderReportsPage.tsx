import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getOrder } from '../orders/api'
import { CONTROL_REPORT_PATHS, orderPath, orderReportsPath, photoReportPath, productionReportPath, progressReportPath, useOrderRef } from '../orders/orderRef'
import { ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { WrittenReportStudio } from './WrittenReportStudio'
import { CONTROL_REPORTS, type ControlReportKind, type WrittenReportKind } from './writtenReport'
import { ControlReportStudio } from './ControlReportStudio'
import './reports.css'
import './writtenReports.css'
import '../../styles/order-document-workspace.css'

export const REPORT_GROUPS = [
  { title: 'Fabricación por proceso', description: 'Fotografías agrupadas por las etapas de fabricación.', formats: 'Por proceso · Formato controlado · Mosaico', path: photoReportPath },
  { title: 'Avance fotográfico', description: 'Explica para qué sirve el material o qué trabajo se está realizando en cada foto.', formats: 'Fichas enmarcadas · Formato de control · Dossier de campo', path: progressReportPath },
  { title: 'Informe de producción', description: 'Cuenta el avance, los trabajos realizados y cómo continuará la producción.', formats: 'Sin fotos · Responsables opcionales', path: productionReportPath },
] as const

// Group by the document's purpose, rather than by when its template was added.
const REPORT_CATALOG = [
  {
    title: 'Avance del trabajo', hint: 'Qué se hizo durante el período.',
    reports: [
      { title: CONTROL_REPORTS[0].label, description: 'Resumen del avance, porcentaje del lote, actividades y fotos de apoyo.', format: 'Texto y fotos', path: CONTROL_REPORT_PATHS.weekly },
      { title: REPORT_GROUPS[2].title, description: 'Avance, trabajos realizados y próximos pasos, con responsables opcionales.', format: 'Solo texto', path: productionReportPath },
    ],
  },
  {
    title: 'Registro fotográfico', hint: 'Cómo mostrar el trabajo en imágenes.',
    reports: [
      { title: CONTROL_REPORTS[1].label, description: 'Dos fotos en la primera hoja y cuatro en las siguientes, cada una con su explicación.', format: '2 al inicio, luego 4', path: CONTROL_REPORT_PATHS.evidence },
      { title: REPORT_GROUPS[1].title, description: 'Explica cada foto y elige fichas, formato de control o dossier.', format: '3 diseños por foto', path: progressReportPath },
      { title: REPORT_GROUPS[0].title, description: 'Agrupa las fotos y las descripciones por etapa de fabricación.', format: '3 diseños por proceso', path: photoReportPath },
    ],
  },
  {
    title: 'Estado de fabricación', hint: 'En qué punto se encuentra el lote.',
    reports: [
      { title: CONTROL_REPORTS[2].label, description: 'Porcentaje general, situación por grupo de componentes y siguiente etapa.', format: 'Solo texto', path: CONTROL_REPORT_PATHS.manufacturing },
    ],
  },
  {
    title: 'Materiales y logística', hint: 'Disponibilidad y pendientes de material.',
    reports: [
      { title: CONTROL_REPORTS[3].label, description: 'Importa el packing list de Producción y completa la disponibilidad y el seguimiento.', format: 'Packing list', path: CONTROL_REPORT_PATHS.logistics },
    ],
  },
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
  return <section className="report-library" aria-label="Tipos de informe">
    <header className="report-library__head"><h2>¿Qué necesitas informar?</h2><p>Elige un formato según lo que necesitas comunicar.</p></header>
    <div className="report-catalog">{REPORT_CATALOG.map(group => <section className="report-catalog__group" key={group.title} aria-label={group.title}>
      <header className="report-catalog__purpose"><h3>{group.title}</h3><p>{group.hint}</p></header>
      <ul className="report-catalog__options">{group.reports.map(report => <li key={report.title}><Link className="report-catalog__option" to={report.path(order.number)}>
        <span className="report-catalog__copy"><strong>{report.title}</strong><span>{report.description}</span></span>
        <span className="report-catalog__format">{report.format}</span><Icon name="chevron" />
      </Link></li>)}</ul>
    </section>)}</div>
    <footer className="report-library__footer"><Icon name="history" /><span>Cada tipo conserva su propio borrador en este navegador para esta OT.</span></footer>
  </section>
}

export function WrittenReportPage({ kind }: { kind: WrittenReportKind }) {
  const title = kind === 'progress' ? 'Avance fotográfico' : 'Informe de producción'
  return <ReportOrderPage title={title} path={kind === 'progress' ? progressReportPath : productionReportPath}>{(order) => <WrittenReportStudio key={`${kind}-${order.id}`} kind={kind} order={order} />}</ReportOrderPage>
}

export function ControlReportPage({ kind }: { kind: ControlReportKind }) {
  const title = CONTROL_REPORTS.find(item => item.id === kind)!.label
  return <ReportOrderPage title={title} path={CONTROL_REPORT_PATHS[kind]}>{order => <ControlReportStudio key={`${kind}-${order.id}`} kind={kind} order={order} />}</ReportOrderPage>
}
