import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { ProgressBar } from '../../../shared/ui/ProgressBar'
import { AnimatedNumber, useAnimatedNumber } from '../../../shared/ui/AnimatedNumber'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import { tabStop, useTablistKeys } from '../../../shared/ui/useTablistKeys'
import { OrderMotionIcon } from './OrderMotionIcon'

export const orderDetailTabs = [
  { id: 'summary', label: 'Resumen', shortLabel: 'Resumen', icon: 'info' },
  { id: 'progress', label: 'Avance de producción', shortLabel: 'Avance', icon: 'activity' },
  { id: 'photos', label: 'Fotografías', shortLabel: 'Fotos', icon: 'image' },
  { id: 'personnel', label: 'Personal asignado', shortLabel: 'Personal', icon: 'people' },
  { id: 'labor', label: 'Horas hombre', shortLabel: 'Horas', icon: 'timer' },
  { id: 'plans', label: 'Planos', shortLabel: 'Planos', icon: 'ruler' },
  { id: 'other', label: 'Otros documentos', shortLabel: 'Documentos', icon: 'folder' },
  { id: 'incidents', label: 'Incidencias', shortLabel: 'Incidencias', icon: 'warning' },
] as const satisfies ReadonlyArray<{ id: string; label: string; shortLabel: string; icon: IconName }>

export type OrderDetailSection = (typeof orderDetailTabs)[number]['id']
export interface PackingHeaderMetrics {
  quantity: number | null
  weight: number | null
}

export function OrderDetailActivity({ children }: {
  children: (launch: (open: (trigger: HTMLButtonElement) => void) => void) => ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!expanded) return
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setExpanded(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [expanded])

  return <div className="ot-workspace__activity" ref={root} onKeyDown={event => {
    if (!expanded || event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    setExpanded(false)
    trigger.current?.focus()
  }}>
    <button type="button" ref={trigger} className="button button--secondary" aria-expanded={expanded} aria-controls={panelId}
      onClick={() => setExpanded(value => !value)}><OrderMotionIcon name="message" /> Actividad</button>
    {expanded && <div id={panelId} role="group" aria-label="Comunicación de la OT" className="ot-workspace__activity-panel">
      {children(open => {
        if (!trigger.current) return
        setExpanded(false)
        open(trigger.current)
      })}
    </div>}
  </div>
}

export function OrderDetailHeader({ number, status, description, client, actions, photo, children, notice }: {
  number: string; status: string | null; description: string; client: string
  actions?: ReactNode; photo?: ReactNode; children?: ReactNode; notice?: string
}) {
  return <header className="ot-workspace__header">
    <div className="ot-workspace__header-main">
      <div className="ot-workspace__title"><h1 id="order-title">OT {number}</h1><StatusBadge status={status} /></div>
      {actions && <div className="ot-workspace__actions">{actions}</div>}
      <p className="ot-workspace__description"><span>{description}</span>{client && <> <span aria-hidden="true">·</span> <span>{client}</span></>}</p>
    </div>
    <div className="ot-workspace__header-context">
      {children}
      {photo}
    </div>
    {notice && <p className="ot-workspace__notice" role="status">{notice}</p>}
  </header>
}

export function OrderDetailPhoto({ photo, onPreview, onEdit }: {
  photo?: { src: string; x: number; y: number; zoom: number } | null
  onPreview: (event: MouseEvent<HTMLButtonElement>) => void
  onEdit?: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  if (!photo && !onEdit) return null
  return <details className="ot-workspace__reference" open>
    <summary className="ot-workspace__reference-caption">
      <OrderMotionIcon name="image" /> <span>Foto de referencia</span> <Icon name="chevronDown" />
    </summary>
    <div className="ot-workspace__reference-body">
      {photo && <button type="button" className="ot-workspace__cover" aria-label="Ver foto de referencia" title="Ampliar foto" aria-haspopup="dialog" onClick={onPreview}>
        <img src={photo.src} alt="" style={{
          objectPosition: `${photo.x}% ${photo.y}%`, transform: `scale(${photo.zoom / 100})`,
          transformOrigin: `${photo.x}% ${photo.y}%`,
        }} />
        <span className="ot-workspace__reference-expand" aria-hidden="true"><OrderMotionIcon name="search" /></span>
      </button>}
      {onEdit && <button type="button"
        className={photo ? 'ot-workspace__reference-edit' : 'button button--secondary ot-workspace__reference-empty'}
        aria-label={photo ? 'Cambiar foto' : undefined} title={photo ? 'Cambiar foto' : undefined} aria-haspopup="dialog" onClick={onEdit}>
        {photo ? <OrderMotionIcon name="edit" /> : 'Elegir foto de referencia'}
      </button>}
    </div>
  </details>
}

export function OrderDetailPhotoViewer({ src, description, trigger, onClose }: {
  src: string; description: string; trigger: HTMLButtonElement; onClose: () => void
}) {
  const [zoom, setZoom] = useState(100)
  return <Modal label="Foto de referencia" returnFocus={trigger} onClose={onClose} closeOnBackdrop dialogClassName="ot-workspace__cover-dialog">
    <div className="ot-workspace__dialog-header">
      <h2>Foto de referencia</h2>
      <div className="ot-workspace__zoom" role="group" aria-label="Zoom de la foto">
        <button type="button" className="button button--secondary" aria-label="Reducir imagen" disabled={zoom === 100}
          onClick={() => setZoom(zoom - 25)}><Icon name="subtract" /></button>
        <output aria-label="Nivel de zoom">{zoom}%</output>
        <button type="button" className="button button--secondary" aria-label="Ampliar imagen" disabled={zoom === 200}
          onClick={() => setZoom(zoom + 25)}><Icon name="add" /></button>
        <button type="button" className="button button--secondary" aria-label="Cerrar foto de referencia" onClick={onClose}><Icon name="close" /></button>
      </div>
    </div>
    <figure className="ot-workspace__photo-viewer" data-zoomed={zoom > 100} tabIndex={zoom > 100 ? 0 : undefined}>
      <img src={src} alt={description} style={{ width: `${zoom}%` }} />
    </figure>
  </Modal>
}

export function OrderDetailIndicators({ progress, lots, completed, total, personnel, packing, simple }: {
  progress: number; lots: number | null; completed: number; total: number; personnel: number | null
  packing?: PackingHeaderMetrics | null; simple?: boolean
}) {
  const shown = useAnimatedNumber(progress)
  return <dl className={`ot-workspace__indicators${simple ? ' ot-workspace__indicators--simple' : ''}`} aria-label="Indicadores de la OT">
    <div><dt>Avance general</dt><dd>{shown.toFixed(1)}%</dd>
      <ProgressBar value={progress} visualValue={shown} label="Avance general" showLabel={false} /></div>
    {!simple && packing && ([['Piezas listas', packing.quantity], ['Peso listo', packing.weight]] as const).map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{value == null ? '—' : <><AnimatedNumber value={value} format={number => number.toFixed(1)} />%</>}</dd>
        {value != null ? <ProgressBar value={value} label={label} showLabel={false} />
          : <div className="progress-cell" aria-hidden="true"><div className="progress-track" /></div>}
      </div>)}
    {!simple && <div><dt>Lotes</dt><dd>{lots == null ? '—' : <AnimatedNumber value={lots} />}</dd></div>}
    <div><dt>{simple ? 'Entregables terminados' : 'Elementos completos'}</dt><dd><AnimatedNumber value={completed} /> / <AnimatedNumber value={total} /></dd></div>
    <div><dt>Personal asignado</dt><dd>{personnel == null ? '—' : <AnimatedNumber value={personnel} />}</dd></div>
  </dl>
}

export function OrderDetailReview({ statistics, history, leading }: { statistics: ReactNode; history: ReactNode; leading?: ReactNode }) {
  const [review, setReview] = useState<{ title: string; trigger: HTMLButtonElement } | null>(null)
  return <div className="ot-workspace__review-actions" role="group" aria-label="Consultar la OT">
    {leading}
    <button type="button" className="button button--secondary" aria-haspopup="dialog" aria-label="Estadísticas" title="Estadísticas"
      onClick={event => setReview({ title: 'Estadísticas', trigger: event.currentTarget })}><OrderMotionIcon name="dashboard" /></button>
    <button type="button" className="button button--secondary" aria-haspopup="dialog" aria-label="Historial de cambios" title="Historial de cambios"
      onClick={event => setReview({ title: 'Historial de cambios', trigger: event.currentTarget })}><OrderMotionIcon name="history" /></button>
    {review && <Modal label={review.title} returnFocus={review.trigger} onClose={() => setReview(null)}
      closeOnBackdrop dialogClassName="ot-workspace__review-dialog">
      <div className="ot-workspace__dialog-header"><h2>{review.title}</h2>
        <button type="button" className="button button--secondary" aria-label="Cerrar" onClick={() => setReview(null)}><Icon name="close" /></button>
      </div>
      <div className="ot-workspace__review-content">
        {review.title === 'Estadísticas' ? <>
          {statistics}
          <p>Avance vigente de toda la OT.</p>
        </> : history}
      </div>
    </Modal>}
  </div>
}

export function OrderDetailTabs({ tabs, active, onSelect, actions }: {
  tabs: ReadonlyArray<(typeof orderDetailTabs)[number]>
  active: OrderDetailSection; onSelect: (id: OrderDetailSection) => void; actions?: ReactNode
}) {
  const onKeyDown = useTablistKeys()
  return <div className="ot-detail__navigation">
    <div className="ot-detail__tabs" role="tablist" aria-orientation="horizontal" aria-label="Contenido de la OT" onKeyDown={onKeyDown}>
      {tabs.map(tab => <button id={`order-tab-${tab.id}`} type="button" role="tab" key={tab.id}
        className="ot-detail__tab" tabIndex={tabStop(active === tab.id)} aria-controls="order-workspace-panel"
        aria-selected={active === tab.id} aria-label={tab.label} title={tab.label}
        onClick={() => onSelect(tab.id)}><OrderMotionIcon name={tab.icon} />{tab.shortLabel}</button>)}
    </div>
    {actions && <div className="ot-detail__navigation-actions">{actions}</div>}
  </div>
}
