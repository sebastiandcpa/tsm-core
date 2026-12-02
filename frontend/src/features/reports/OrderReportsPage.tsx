import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getOrder } from '../orders/api'
import { CONTROL_REPORT_PATHS, orderPath, orderReportsPath, photoReportPath, productionReportPath, progressReportPath, useOrderRef } from '../orders/orderRef'
import { ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { WrittenReportStudio } from './WrittenReportStudio'
import { CONTROL_REPORTS, writtenDraftKey, type ControlReportKind, type WrittenReportKind } from './writtenReport'
import { ControlReportStudio } from './ControlReportStudio'
import './reports.css'
import './writtenReports.css'
import '../../styles/order-document-workspace.css'
import './reportWorkspace.css'

export const REPORT_GROUPS = [
  { title: 'Fabricación por proceso', description: 'Fotografías agrupadas por las etapas de fabricación.', formats: 'Por proceso · Formato controlado · Mosaico', path: photoReportPath },
  { title: 'Avance fotográfico', description: 'Explica para qué sirve el material o qué trabajo se está realizando en cada foto.', formats: 'Fichas enmarcadas · Formato de control · Dossier de campo', path: progressReportPath },
  { title: 'Informe de producción', description: 'Cuenta el avance, los trabajos realizados y cómo continuará la producción.', formats: 'Sin fotos · Responsables opcionales', path: productionReportPath },
] as const

type ReportLayout = 'grid' | 'evidence' | 'cards' | 'process' | 'text' | 'table'
interface CatalogReport { title: string; description: string; includes: string; layout: ReportLayout; path: (number: string) => string; draftKey: (id: number) => string }

// Lo primero que se decide es si el informe lleva fotos; después, cómo se acomodan en la hoja.
const REPORT_CATALOG: ReadonlyArray<{ title: string; hint: string; reports: CatalogReport[] }> = [
  {
    title: 'Con fotografías', hint: 'Para mostrar el trabajo con imágenes y su explicación.',
    reports: [
      { title: CONTROL_REPORTS[0].label, description: 'El avance del período con porcentaje, actividades y fotos de apoyo.', includes: 'Texto · avance % · fotos', layout: 'grid', path: CONTROL_REPORT_PATHS.weekly, draftKey: id => writtenDraftKey(id, 'weekly') },
      { title: CONTROL_REPORTS[1].label, description: 'Fotos con su explicación: dos en la primera hoja y cuatro en las siguientes.', includes: 'Fotos explicadas', layout: 'evidence', path: CONTROL_REPORT_PATHS.evidence, draftKey: id => writtenDraftKey(id, 'evidence') },
      { title: REPORT_GROUPS[1].title, description: 'Una ficha por foto con su título y lo que muestra. Tres diseños a elegir.', includes: 'Fichas · 3 diseños', layout: 'cards', path: progressReportPath, draftKey: id => writtenDraftKey(id, 'progress') },
      { title: REPORT_GROUPS[0].title, description: 'Las fotos agrupadas por etapa: materia prima, habilitado, armado, soldadura…', includes: 'Por etapa · 3 diseños', layout: 'process', path: photoReportPath, draftKey: id => `tsm.reporte-fotografico.v1.${id}` },
    ],
  },
  {
    title: 'Solo texto', hint: 'Para contar el avance o el estado sin imágenes.',
    reports: [
      { title: REPORT_GROUPS[2].title, description: 'Trabajos realizados, pendientes y próximos pasos, con firmas opcionales.', includes: 'Texto · firmas', layout: 'text', path: productionReportPath, draftKey: id => writtenDraftKey(id, 'production') },
      { title: CONTROL_REPORTS[2].label, description: 'Porcentaje del lote, situación por grupo de componentes y siguiente etapa.', includes: 'Avance % · grupos', layout: 'text', path: CONTROL_REPORT_PATHS.manufacturing, draftKey: id => writtenDraftKey(id, 'manufacturing') },
      { title: CONTROL_REPORTS[3].label, description: 'Disponibilidad de materiales a partir del packing list de Producción.', includes: 'Packing list', layout: 'table', path: CONTROL_REPORT_PATHS.logistics, draftKey: id => writtenDraftKey(id, 'logistics') },
    ],
  },
]

function hasDraft(key: string) {
  try { return Boolean(window.localStorage.getItem(key)) } catch { return false }
}

/** Miniatura de la hoja: cómo se acomodan textos y fotos en ese informe. */
function SheetThumb({ layout }: { layout: ReportLayout }) {
  const photos = layout === 'grid' ? 2 : layout === 'evidence' ? 2 : layout === 'cards' ? 1 : layout === 'process' ? 3 : 0
  return <span className={`report-thumb report-thumb--${layout}`} aria-hidden="true">
    <i className="report-thumb__head" />
    <i className="report-thumb__meta" />
    {layout === 'process' && <i className="report-thumb__band" />}
    {photos > 0 && <span className="report-thumb__photos">{Array.from({ length: layout === 'process' ? 3 : photos }, (_, index) => <i key={index} />)}</span>}
    {layout === 'process' && <><i className="report-thumb__band" /><span className="report-thumb__photos">{[0, 1, 2].map(index => <i key={index} />)}</span></>}
    {layout === 'table' ? <span className="report-thumb__table">{[0, 1, 2, 3, 4].map(index => <i key={index} />)}</span>
      : <span className="report-thumb__lines">{Array.from({ length: layout === 'text' ? 7 : 2 }, (_, index) => <i key={index} />)}</span>}
  </span>
}

function ReportOrderPage({ title, path, back = 'reports', children }: { title: string; path: (number: string) => string; back?: 'order' | 'reports'; children: (order: PhotoReportTarget) => ReactNode }) {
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
  // Desde un informe se vuelve a la lista de informes de la OT; desde la lista, a la OT.
  const backTo = !order ? '/reports' : back === 'order' ? orderPath(order.number) : orderReportsPath(order.number)
  const backLabel = !order ? 'Reportes' : back === 'order' ? 'Volver a la OT' : 'Informes de la OT'
  return <article className="page-stack photo-report-page report-page">
    <header className="report-head">
      <Link className="report-head__back" to={backTo}><Icon name="back" />{backLabel}</Link>
      <div className="report-head__title"><h1 className="page-title">{title}</h1>{order && <span className="report-head__order">OT {order.number}</span>}</div>
      {order && <p className="report-head__project"><strong>{order.client || 'Sin cliente'}</strong>{order.description && <span>{order.description}</span>}</p>}
    </header>
    {(refError || error) && <ApiErrorState error={(refError || error) as Error} retry={() => { retry(); setAttempt((v) => v + 1) }} />}
    {!refError && !error && !order && <LoadingState label="Abriendo los informes de la OT" />}
    {!refError && !error && order && children(order)}
  </article>
}

export function OrderReportsPage() {
  return <ReportOrderPage title="Informes de la OT" path={orderReportsPath} back="order">{(order) => <OrderReportLibrary order={order} />}</ReportOrderPage>
}

function OrderReportLibrary({ order }: { order: PhotoReportTarget }) {
  return <section className="report-library report-chooser" aria-label="Tipos de informe">
    <h2 className="report-chooser__question">¿Qué informe vas a preparar?</h2>
    {REPORT_CATALOG.map(group => <section className="report-chooser__group" key={group.title} aria-label={group.title}>
      <header><h3>{group.title}</h3><p>{group.hint}</p></header>
      <ul>{group.reports.map(report => {
        const draft = hasDraft(report.draftKey(order.id))
        return <li key={report.title}><Link className="report-choice" to={report.path(order.number)}>
          <SheetThumb layout={report.layout} />
          <span className="report-choice__copy">
            <strong>{report.title}</strong>
            <span>{report.description}</span>
            <small>{report.includes}</small>
          </span>
          <span className={`report-choice__action${draft ? ' has-draft' : ''}`}>{draft ? 'Continuar borrador' : 'Empezar'}<Icon name="chevron" /></span>
        </Link></li>
      })}</ul>
    </section>)}
    <p className="report-chooser__note"><Icon name="history" />Los borradores se guardan en este navegador, uno por informe y por OT.</p>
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
