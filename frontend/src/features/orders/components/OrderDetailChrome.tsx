import type { MouseEvent, ReactNode } from 'react'
import { Icon, type IconName } from '../../../shared/ui/Icon'
import { ProgressBar } from '../../../shared/ui/ProgressBar'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import { tabStop, useTablistKeys } from '../../../shared/ui/useTablistKeys'

export const orderDetailTabs = [
  { id: 'summary', label: 'Resumen', icon: 'info' },
  { id: 'progress', label: 'Avance de producción', icon: 'activity' },
  { id: 'photos', label: 'Fotografías', icon: 'image' },
  { id: 'personnel', label: 'Personal asignado', icon: 'people' },
  { id: 'labor', label: 'Horas hombre', icon: 'timer' },
  { id: 'plans', label: 'Planos', icon: 'ruler' },
  { id: 'other', label: 'Otros documentos', icon: 'folder' },
  { id: 'incidents', label: 'Incidencias', icon: 'warning' },
  { id: 'history', label: 'Historial de cambios', icon: 'history' },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: IconName }>

export type OrderDetailSection = (typeof orderDetailTabs)[number]['id']
export interface PackingHeaderMetrics {
  quantity: number | null
  weight: number | null
}

export function OrderDetailHeader({ number, status, description, client, navigation, actions, photo, children, notice }: {
  number: string; status: string | null; description: string; client: string
  navigation?: ReactNode; actions?: ReactNode; photo?: ReactNode; children?: ReactNode; notice?: string
}) {
  return <header className="ot-workspace__header">
    <div className="ot-workspace__header-main">
      {navigation && <div className="ot-workspace__navigation-link">{navigation}</div>}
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
      <Icon name="image" /> <span>Foto de referencia</span> <Icon name="chevronDown" />
    </summary>
    <div className="ot-workspace__reference-body">
      {photo && <button type="button" className="ot-workspace__cover" aria-label="Ver foto de referencia" aria-haspopup="dialog" onClick={onPreview}>
        <img src={photo.src} alt="" style={{
          objectPosition: `${photo.x}% ${photo.y}%`, transform: `scale(${photo.zoom / 100})`,
          transformOrigin: `${photo.x}% ${photo.y}%`,
        }} />
        <span className="ot-workspace__reference-expand" aria-hidden="true"><Icon name="external" /> Ampliar</span>
      </button>}
      {onEdit && <button type="button"
        className={photo ? 'ot-workspace__reference-edit' : 'button button--secondary ot-workspace__reference-empty'}
        aria-label={photo ? 'Cambiar foto' : undefined} aria-haspopup="dialog" onClick={onEdit}>
        {photo ? 'Cambiar' : 'Elegir foto de referencia'}
      </button>}
    </div>
  </details>
}

export function OrderDetailIndicators({ progress, lots, completed, total, personnel, packing, simple }: {
  progress: number; lots: number | null; completed: number; total: number; personnel: number | null
  packing?: PackingHeaderMetrics | null; simple?: boolean
}) {
  return <dl className={`ot-workspace__indicators${simple ? ' ot-workspace__indicators--simple' : ''}`} aria-label="Indicadores de la OT">
    <div><dt>Avance general</dt><dd>{progress.toFixed(1)}%</dd>
      <ProgressBar value={progress} label="Avance general" showLabel={false} /></div>
    {!simple && <>
      {([['Piezas listas', packing?.quantity], ['Peso listo', packing?.weight]] as const).map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{value == null ? '—' : `${value.toFixed(1)}%`}</dd>
        {value != null ? <ProgressBar value={value} label={label} showLabel={false} />
          : <div className="progress-cell" aria-hidden="true"><div className="progress-track" /></div>}
      </div>)}
      <div><dt>Lotes</dt><dd>{lots ?? '—'}</dd></div>
    </>}
    <div><dt>{simple ? 'Entregables terminados' : 'Elementos completados'}</dt><dd>{completed} / {total}</dd></div>
    <div><dt>Personal asignado</dt><dd>{personnel ?? '—'}</dd></div>
  </dl>
}

export function OrderDetailTabs({ tabs, active, onSelect }: {
  tabs: ReadonlyArray<{ id: OrderDetailSection; label: string; icon: IconName }>
  active: OrderDetailSection; onSelect: (id: OrderDetailSection) => void
}) {
  const onKeyDown = useTablistKeys()
  return <div className="ot-detail__navigation">
    <div className="ot-detail__tabs" role="tablist" aria-orientation="horizontal" aria-label="Contenido de la OT" onKeyDown={onKeyDown}>
      {tabs.map(tab => <button id={`order-tab-${tab.id}`} type="button" role="tab" key={tab.id}
        className="ot-detail__tab" tabIndex={tabStop(active === tab.id)} aria-controls="order-workspace-panel"
        aria-selected={active === tab.id} onClick={() => onSelect(tab.id)}><Icon name={tab.icon} />{tab.label}</button>)}
    </div>
  </div>
}
