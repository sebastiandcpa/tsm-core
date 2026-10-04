import { EmptyState } from '../../../shared/ui/PageState'
import { ProgressBar } from '../../../shared/ui/ProgressBar'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import type { WorkspaceLot } from '../types'
import { OrderReader } from './OrderReader'

export function OrderLotReader({ lots }: { lots: WorkspaceLot[] }) {
  if (!lots.length) return <EmptyState icon={null} title="Sin lotes registrados" message="Esta OT todavía no tiene Packing Lists activos." />
  return <OrderReader label="Seleccionar Packing List" className="ot-lot-reader" items={lots.map((lot) => ({
    id: lot.id, label: lot.name, icon: 'table',
    meta: <>{lot.site || 'Sin site registrado'} · {lot.progress.toFixed(1)}%</>,
    content: <article className="ot-lot-sheet">
      <header className="ot-lot-sheet__heading"><div><h3>{lot.name}</h3><p>{lot.site || 'Sin site registrado'}</p></div><StatusBadge status={lot.status} /></header>
      <div className="ot-lot-sheet__progress"><span>Avance {lot.name}</span><strong>{lot.progress.toFixed(1)}%</strong><ProgressBar value={lot.progress} label={`Avance ${lot.name}`} showLabel={false} /></div>
      <dl className="ot-lot-sheet__numbers" aria-label={`Resumen operativo de ${lot.name}`}>
        <div><dt>Elementos</dt><dd>{lot.component_count}</dd></div>
        <div><dt>Unidades</dt><dd>{lot.unit_count}</dd></div>
        <div><dt>Completados</dt><dd>{lot.completed_count}</dd></div>
        <div><dt>En proceso</dt><dd>{lot.in_progress_count}</dd></div>
        <div><dt>Pendientes</dt><dd>{lot.pending_count}</dd></div>
      </dl>
      <h4>Avance del lote por proceso</h4>
      {lot.processes?.length ? <div className="ot-lot-sheet__processes">{lot.processes.map((process) => <div key={process.key}>
        <div><strong>{process.name}</strong><StatusBadge status={process.status} /><span>{process.progress.toFixed(1)}%</span></div>
        <ProgressBar value={process.progress} label={`${lot.name} · ${process.name}`} showLabel={false} />
      </div>)}</div> : <p className="panel-note">Este lote no tiene un desglose por proceso disponible.</p>}
    </article>,
  }))} />
}
