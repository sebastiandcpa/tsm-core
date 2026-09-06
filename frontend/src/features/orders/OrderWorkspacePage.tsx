import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getJson } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, ErrorState, SkeletonObjectHeader } from '../../shared/ui/PageState'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import type { OrderSummary } from './types'

type Tab = 'lots' | 'personnel' | 'photos' | 'plans' | 'other' | 'activity'
type Process = { key: string; name: string; progress: number; status: string }
type Lot = { id: number; name: string; progress: number; status: string; component_count: number; unit_count: number; completed_count: number; in_progress_count: number; pending_count: number }
type Person = { name: string; processes: string; component_count: number; lot_count: number }
type Document = { id: number; nombre: string; mime_type: string }
type Workspace = {
  order: OrderSummary
  tracking: { overall_progress: number; component_count: number; completed_count: number; lot_count: number; personnel: Person[]; photos: { id: number; name: string; image_url: string }[]; processes: Process[]; lots: Lot[]; manual_messages: { id: number; mensaje: string; fecha: string }[]; audit_events: { id: number; mensaje: string; fecha: string }[] }
  documents: { planos: Document[]; otros: Document[] }
  capabilities: { edit_ot: boolean; open_production: boolean }
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'lots', label: 'Avance por lote' }, { id: 'personnel', label: 'Personal' },
  { id: 'photos', label: 'Fotografías' }, { id: 'plans', label: 'Planos' }, { id: 'other', label: 'Otros documentos' },
]

export function OrderWorkspacePage() {
  const { orderId } = useParams()
  const [data, setData] = useState<Workspace | null>(null)
  const [tab, setTab] = useState<Tab>('lots')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(null)
    getJson<{ data: Workspace }>(`/api/v1/orders/${orderId}/workspace`, controller.signal)
      .then((response) => setData(response.data))
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason : new Error('No se pudo cargar el workspace de la OT.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId])

  if (loading) return <article className="page-stack order-workspace-page"><SkeletonObjectHeader /></article>
  if (error) return <ApiErrorState error={error} retry={() => window.location.reload()} />
  if (!data) return <ErrorState message="OT no encontrada." retry={() => window.location.reload()} />
  const { order, tracking, capabilities } = data
  const content = () => {
    if (tab === 'lots') return <div className="workspace-list">{tracking.lots.length ? tracking.lots.map((lot) => <article className="workspace-row" key={lot.id}><div><strong>{lot.name}</strong><small>{lot.component_count} elementos · {lot.unit_count} unidades</small></div><StatusBadge status={lot.status} /><div><strong>{lot.progress.toFixed(1)}%</strong><ProgressBar value={lot.progress} label={`Avance ${lot.name}`} /></div><small>{lot.completed_count} completados · {lot.in_progress_count} en proceso · {lot.pending_count} pendientes</small></article>) : <p>Sin lotes registrados.</p>}</div>
    if (tab === 'personnel') return <div className="workspace-list">{tracking.personnel.length ? tracking.personnel.map((person) => <article className="workspace-row" key={person.name}><strong>{person.name}</strong><span>{person.processes || 'Sin proceso asignado'}</span><small>{person.component_count} elementos · {person.lot_count} lotes</small></article>) : <p>Sin personal asociado a esta OT.</p>}</div>
    if (tab === 'photos') return <div className="workspace-photo-grid">{tracking.photos.length ? tracking.photos.map((photo) => <a key={photo.id} href={photo.image_url} target="_blank" rel="noreferrer"><img src={photo.image_url} alt={photo.name} /><span>{photo.name}</span></a>) : <p>Sin fotografías publicadas.</p>}</div>
    if (tab === 'activity') { const events = [...tracking.manual_messages, ...tracking.audit_events]; return <div className="workspace-list">{events.length ? events.map((event) => <article className="workspace-row" key={event.id}><Icon name="activity" /><div><strong>{event.mensaje}</strong><small>{event.fecha}</small></div></article>) : <p>Sin actividad registrada.</p>}</div> }
    const documents = tab === 'plans' ? data.documents.planos : data.documents.otros
    return <div className="workspace-list">{documents.length ? documents.map((document) => <article className="workspace-row" key={document.id}><Icon name="document" /><div><strong>{document.nombre}</strong><small>{document.mime_type}</small></div></article>) : <p>Sin documentos registrados.</p>}</div>
  }
  return <article className="page-stack order-workspace-page" aria-labelledby="order-title">
    <header className="object-header"><div className="object-header__nav"><Link className="back-link" to="/orders"><Icon name="back" /> Volver al catálogo</Link><StatusBadge status={order.status || 'Sin estado'} /></div><div className="object-header__title"><h1 id="order-title">{order.number}</h1><p>{order.client || 'Sin cliente'} · {order.description || 'Sin descripción registrada'}</p></div><div className="page-header__actions"><button type="button" className="button button--secondary" onClick={() => setTab('activity')}><Icon name="activity" /> Actividad</button>{capabilities.edit_ot && <Link className="button button--secondary" to={`/orders/${order.id}/edit`}><Icon name="edit" /> Editar OT</Link>}{capabilities.open_production && <Link className="button button--primary" to={`/production/orders/${order.id}`}><Icon name="production" /> Abrir producción</Link>}</div></header>
    <section className="summary-strip" aria-label="Indicadores de OT"><div className="summary-cell summary-cell--primary"><span>Avance general</span><strong>{tracking.overall_progress.toFixed(1)}%</strong><ProgressBar value={tracking.overall_progress} label="Avance general" /></div><div className="summary-cell"><span>Elementos</span><strong>{tracking.completed_count}<i>/{tracking.component_count}</i></strong><small>Completados / total</small></div><div className="summary-cell"><span>Lotes</span><strong>{tracking.lot_count}</strong><small>Registrados</small></div><div className="summary-cell"><span>Personal</span><strong>{tracking.personnel.length}</strong><small>Relacionado a la OT</small></div><div className="summary-cell"><span>Fotografías</span><strong>{tracking.photos.length}</strong><small>Publicadas</small></div></section>
    <section className="surface"><header className="section-heading"><div><h2>Avance por proceso</h2><p>Resumen de consulta; la matriz editable está en Producción.</p></div></header><div className="workspace-process-grid">{tracking.processes.map((process) => <article key={process.key} className="workspace-process"><div><strong>{process.name}</strong><StatusBadge status={process.status} /></div><b>{process.progress.toFixed(1)}%</b><ProgressBar value={process.progress} label={process.name} /></article>)}</div></section>
    <section className="surface"><div className="object-header__tabs" role="tablist">{TABS.map((entry) => <button type="button" role="tab" aria-selected={tab === entry.id} onClick={() => setTab(entry.id)} className={`object-tab ${tab === entry.id ? 'is-active' : ''}`} key={entry.id}>{entry.label}</button>)}</div><div className="object-workspace" role="tabpanel">{content()}</div></section>
  </article>
}
