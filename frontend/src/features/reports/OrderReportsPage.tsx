import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getOrder } from '../orders/api'
import { orderReportsPath, photoReportPath, productionReportPath, progressReportPath, useOrderRef } from '../orders/orderRef'
import { ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { WrittenReportStudio } from './WrittenReportStudio'
import type { WrittenReportKind } from './writtenReport'
import './reports.css'
import './writtenReports.css'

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
    <header className="photo-report-page__head"><div className="page-header"><div className="photo-report-page__identity"><h1 className="page-title">{title}</h1>{order && <span className="photo-report-page__order">OT {order.number}</span>}</div><Link className="button button--secondary" to="/reports"><Icon name="back" /> Volver a Reportes</Link></div>
      {order && <div className="photo-report-page__project"><strong>{order.client || 'Sin cliente'}</strong>{order.description && <p>{order.description}</p>}</div>}
    </header>
    {(refError || error) && <ApiErrorState error={(refError || error) as Error} retry={() => { retry(); setAttempt((v) => v + 1) }} />}
    {!refError && !error && !order && <LoadingState label="Abriendo los informes de la OT" />}
    {!refError && !error && order && children(order)}
  </article>
}

export function OrderReportsPage() {
  return <ReportOrderPage title="Informes de la OT" path={orderReportsPath}>{(order) => <section className="tg" aria-label="Tipos de informe"><div className="tg__head written-groups-heading"><h2>¿Qué necesitas informar?</h2><p>Elige el tipo de informe. Cada uno conserva su propio borrador en este navegador para esta OT.</p></div><div className="written-groups">{REPORT_GROUPS.map((group) => <Link key={group.title} className="written-group" to={group.path(order.number)}><Icon name="reports" /><h3>{group.title}</h3><p>{group.description}</p><small>{group.formats}</small><span>Abrir informe <Icon name="chevron" /></span></Link>)}</div></section>}</ReportOrderPage>
}

export function WrittenReportPage({ kind }: { kind: WrittenReportKind }) {
  const title = kind === 'progress' ? 'Avance fotográfico' : 'Informe de producción'
  return <ReportOrderPage title={title} path={kind === 'progress' ? progressReportPath : productionReportPath}>{(order) => <WrittenReportStudio key={`${kind}-${order.id}`} kind={kind} order={order} />}</ReportOrderPage>
}
