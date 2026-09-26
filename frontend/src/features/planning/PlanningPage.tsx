import { useEffect, useRef, useState, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link } from 'react-router-dom'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { RowActionMenu } from '../../shared/ui/RowActionMenu'
import { useDialogChrome } from '../../shared/ui/Modal'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import {
  getPlanningLoad, getPlanningOrder, getPlanningOrders, reprogramOrder, saveOrderPlan,
  saveProcessPlan, type PlanningBoard, type PlanningDetail, type PlanningLoad, type PlanningRisk,
} from './api'

const PAGE_SIZE = 25
const day = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' })
const kilograms = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })

function showDay(value: string | null) {
  return value ? day.format(new Date(`${value}T00:00:00Z`)) : '—'
}

const riskCopy: Record<PlanningRisk, string> = {
  SIN_PLAN: 'Sin plan', EN_PLAN: 'En plan', EN_RIESGO: 'En riesgo',
  ATRASADA: 'Atrasada', STANDBY: 'Stand By', COMPLETADA: 'Completada',
}

function nullable(value: string) {
  return value || null
}

function isoDay(value: Date) {
  return value.toISOString().slice(0, 10)
}

function initialLoadRange() {
  const start = new Date()
  start.setHours(12, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  const end = new Date(start)
  end.setDate(end.getDate() + 55)
  return { from: isoDay(start), to: isoDay(end) }
}

function PlanningEditor({ detail, onClose, onSaved }: {
  detail: PlanningDetail
  onClose: () => void
  onSaved: (detail: PlanningDetail) => void
}) {
  const canEdit = useCan('planning.edit')
  const canSchedule = useCan('planning.schedule.edit')
  const panel = useRef<HTMLElement>(null)
  const [current, setCurrent] = useState(detail)
  const [plan, setPlan] = useState({
    start: detail.plan.plan_inicio_fabricacion || '',
    end: detail.plan.plan_termino_fabricacion || '',
    dispatch: detail.plan.plan_despacho || '',
    priority: detail.plan.prioridad_nivel,
    reason: '',
  })
  const [commitment, setCommitment] = useState(detail.plan.comp_termino_vigente || '')
  const [reprogramReason, setReprogramReason] = useState('')
  const [processes, setProcesses] = useState(detail.process_plan.items.map((item) => ({
    ...item, start: item.plan_inicio || '', end: item.plan_fin || '',
    kilograms: item.kg_origen === 'PLANIFICADO' ? String(item.kg) : '',
  })))
  const [busy, setBusy] = useState<'plan' | 'processes' | 'commitment' | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  useDialogChrome(panel, { onClose, busy: Boolean(busy) })

  function finish(next: PlanningDetail, message: string) {
    setCurrent(next); onSaved(next); setNotice(message); setError(null); setBusy(null)
  }

  async function submitPlan(event: FormEvent) {
    event.preventDefault(); setBusy('plan'); setError(null); setNotice('')
    try {
      finish(await saveOrderPlan(current.order.id, {
        expected_version: current.version,
        plan_inicio_fabricacion: nullable(plan.start),
        plan_termino_fabricacion: nullable(plan.end),
        plan_despacho: nullable(plan.dispatch),
        prioridad_nivel: plan.priority,
        motivo: plan.reason.trim() || undefined,
      }), 'Plan general guardado.')
    } catch (reason) { setBusy(null); setError(reason instanceof Error ? reason : new Error('No se pudo guardar el plan.')) }
  }

  async function submitProcesses(event: FormEvent) {
    event.preventDefault(); setBusy('processes'); setError(null); setNotice('')
    try {
      finish(await saveProcessPlan(current.order.id, current.version, processes.map((item) => ({
        process_id: item.process_id, plan_inicio: nullable(item.start), plan_fin: nullable(item.end),
        kg_planificados: item.kilograms === '' ? null : Number(item.kilograms),
      }))), 'Plan por proceso guardado.')
    } catch (reason) { setBusy(null); setError(reason instanceof Error ? reason : new Error('No se pudo guardar el plan por proceso.')) }
  }

  async function submitCommitment(event: FormEvent) {
    event.preventDefault(); setBusy('commitment'); setError(null); setNotice('')
    try {
      finish(await reprogramOrder(current.order.id, current.version, commitment, reprogramReason), 'Compromiso vigente actualizado.')
      setReprogramReason('')
    } catch (reason) { setBusy(null); setError(reason instanceof Error ? reason : new Error('No se pudo reprogramar la OT.')) }
  }

  return <div className="planning-drawer" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <aside ref={panel} tabIndex={-1} className="planning-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="planning-editor-title">
      <header className="planning-drawer__header">
        <div><span>Planeamiento de OT</span><h2 id="planning-editor-title">{current.order.number}</h2><p>{current.order.client || 'Sin cliente'}</p></div>
        <button type="button" className="activity-drawer__close" aria-label="Cerrar planeamiento" disabled={Boolean(busy)} onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="planning-drawer__body">
        {error && <ApiErrorNotice error={error} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}

        <form className="planning-form" onSubmit={submitPlan}>
          <header><h3>Plan general</h3><p>Prioridades de fabricación y despacho.</p></header>
          <div className="planning-form__grid">
            <label><span>Inicio de fabricación</span><input type="date" value={plan.start} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, start: e.target.value })} /></label>
            <label><span>Término de fabricación</span><input type="date" value={plan.end} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, end: e.target.value })} /></label>
            <label><span>Despacho planificado</span><input type="date" value={plan.dispatch} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, dispatch: e.target.value })} /></label>
            <label><span>Prioridad</span><select value={plan.priority} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, priority: Number(e.target.value) })}>{current.priorities.map((priority) => <option value={priority.nivel} key={priority.nivel}>{priority.etiqueta}</option>)}</select></label>
          </div>
          <label><span>Motivo del cambio de prioridad</span><input value={plan.reason} maxLength={2000} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, reason: e.target.value })} placeholder="Obligatorio si cambia la prioridad" /></label>
          {canEdit && <button className="button button--primary" type="submit" disabled={Boolean(busy)}>{busy === 'plan' ? 'Guardando…' : 'Guardar plan'}</button>}
        </form>

        <form className="planning-form" onSubmit={submitCommitment}>
          <header><h3>Reprogramar compromiso</h3><p>Original: {showDay(current.order.origin?.comp_termino_original || null)}. Esta fecha permanece intacta.</p></header>
          <div className="planning-form__grid planning-form__grid--commitment">
            <label><span>Nuevo compromiso vigente</span><input type="date" required value={commitment} disabled={!canEdit || Boolean(busy)} onChange={(e) => setCommitment(e.target.value)} /></label>
            <label><span>Motivo</span><input required value={reprogramReason} maxLength={2000} disabled={!canEdit || Boolean(busy)} onChange={(e) => setReprogramReason(e.target.value)} /></label>
          </div>
          {canEdit && <button className="button button--secondary" type="submit" disabled={Boolean(busy)}>{busy === 'commitment' ? 'Reprogramando…' : 'Actualizar compromiso'}</button>}
        </form>

        <form className="planning-form planning-process-form" onSubmit={submitProcesses}>
          <header><h3>Plan por proceso</h3><p>La secuencia viene de la ruta vigente. Los kg vacíos usan el alcance del Packing List.</p></header>
          {processes.length === 0 ? <EmptyState icon="activity" title="Sin procesos planificables" message="La OT necesita alcance y una ruta de fabricación." /> : <div className="planning-process-list">{processes.map((item, index) => <fieldset key={item.process_id}>
            <legend><span>{index + 1}</span>{item.name}<small>{kilograms.format(item.kg)} kg de {item.kg_origen === 'ALCANCE' ? 'alcance' : 'plan'}</small></legend>
            <label><span>Inicio</span><input type="date" value={item.start} disabled={!canSchedule || Boolean(busy)} onChange={(e) => setProcesses((rows) => rows.map((row) => row.process_id === item.process_id ? { ...row, start: e.target.value } : row))} /></label>
            <label><span>Fin</span><input type="date" value={item.end} disabled={!canSchedule || Boolean(busy)} onChange={(e) => setProcesses((rows) => rows.map((row) => row.process_id === item.process_id ? { ...row, end: e.target.value } : row))} /></label>
            <label><span>Kg planificados</span><input type="number" min="0" step="0.1" value={item.kilograms} placeholder={kilograms.format(item.kg)} disabled={!canSchedule || Boolean(busy)} onChange={(e) => setProcesses((rows) => rows.map((row) => row.process_id === item.process_id ? { ...row, kilograms: e.target.value } : row))} /></label>
          </fieldset>)}</div>}
          {canSchedule && processes.length > 0 && <button className="button button--primary" type="submit" disabled={Boolean(busy)}>{busy === 'processes' ? 'Guardando…' : 'Guardar procesos'}</button>}
        </form>
      </div>
    </aside>
  </div>
}

export function PlanningPage() {
  const initialRange = useRef(initialLoadRange())
  const [board, setBoard] = useState<PlanningBoard | null>(null)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [detail, setDetail] = useState<PlanningDetail | null>(null)
  const [detailError, setDetailError] = useState<Error | null>(null)
  const [detailReloadKey, setDetailReloadKey] = useState(0)
  const [loadRange, setLoadRange] = useState(initialRange.current)
  const [appliedLoadRange, setAppliedLoadRange] = useState(initialRange.current)
  const [load, setLoad] = useState<PlanningLoad | null>(null)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [loadReloadKey, setLoadReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(null)
    getPlanningOrders({ page, pageSize: PAGE_SIZE, search }, controller.signal)
      .then(setBoard)
      .catch((reason) => { if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason : new Error('No se pudo cargar Planeamiento.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [page, search, reloadKey])

  useEffect(() => {
    if (selected === null) { setDetail(null); return }
    const controller = new AbortController(); setDetail(null); setDetailError(null)
    getPlanningOrder(selected, controller.signal).then(setDetail).catch((reason) => {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setDetailError(reason instanceof Error ? reason : new Error('No se pudo cargar el plan.'))
    })
    return () => controller.abort()
  }, [selected, detailReloadKey])

  useEffect(() => {
    const controller = new AbortController(); setLoadError(null)
    setLoad(null)
    getPlanningLoad(appliedLoadRange.from, appliedLoadRange.to, controller.signal)
      .then(setLoad)
      .catch((reason) => { if (!(reason instanceof DOMException && reason.name === 'AbortError')) setLoadError(reason instanceof Error ? reason : new Error('No se pudo cargar la carga planificada.')) })
    return () => controller.abort()
  }, [appliedLoadRange, loadReloadKey, reloadKey])

  function submitSearch(event: FormEvent) { event.preventDefault(); setPage(1); setSearch(searchInput.trim()) }
  const summary = board?.summary

  return <section className="page planning-page" aria-label="Planeamiento de producción">
    <header className="page-header"><div><h1 className="page-title">Planeamiento</h1><p className="page-subtitle">{moduleDescription('/planning')}</p></div><span className="page-header__note"><Icon name="calendar" /> Plan de fabricación</span></header>
    <section className="summary-strip planning-summary" aria-label="Resumen de planeamiento">
      <div className="summary-cell summary-cell--dark"><span>OT en tablero</span><strong>{summary?.total ?? 0}</strong><small>órdenes disponibles</small></div>
      <div className={`summary-cell ${(summary?.at_risk ?? 0) > 0 ? 'is-danger' : 'is-positive'}`}><span>En riesgo</span><strong>{summary?.at_risk ?? 0}</strong><small>en esta página</small></div>
      <div className="summary-cell"><span>Sin plan</span><strong>{summary?.without_plan ?? 0}</strong><small>en esta página</small></div>
      <div className={`summary-cell ${(summary?.standby ?? 0) > 0 ? 'is-danger' : ''}`}><span>Stand By</span><strong>{summary?.standby ?? 0}</strong><small>en esta página</small></div>
    </section>
    <section className="monitoring-panel planning-board" aria-label="Tablero de órdenes planificadas">
      <form className="workspace-toolbar planning-toolbar" role="search" onSubmit={submitSearch}>
        <label className="toolbar-search"><span className="sr-only">Buscar en Planeamiento</span><Icon name="search" /><input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Buscar por OT, cliente o descripción" />{searchInput && <button type="button" className="orders-search__clear" aria-label="Limpiar búsqueda" onClick={() => { setSearchInput(''); setSearch('') }}><Icon name="close" /></button>}</label>
        <button type="submit" className="button button--primary">Aplicar</button>
      </form>
      {loading && <SkeletonTable rows={8} />}
      {!loading && error && <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />}
      {!loading && !error && board?.items.length === 0 && <EmptyState icon="calendar" title="No hay órdenes para planificar" message="Ajusta la búsqueda o registra una OT." />}
      {!loading && !error && board && board.items.length > 0 && <div className="data-table-scroll planning-table-scroll"><table className="data-table planning-table"><thead><tr><th>OT / cliente</th><th>Prioridad</th><th>Plan fabricación</th><th>Compromiso</th><th>Real</th><th className="is-center">Avance</th><th>Señal</th><th aria-label="Acciones" /></tr></thead><tbody>{board.items.map((order) => <tr key={order.id}>
        <td><Link to={`/orders/${order.number}`}>{order.number}</Link><small>{order.client || 'Sin cliente'}</small></td>
        <td><span className={`planning-priority is-${order.prioridad.tono}`}>{order.prioridad.etiqueta}</span></td>
        <td><span>{showDay(order.plan_inicio_fabricacion)} → {showDay(order.plan_termino_fabricacion)}</span><small>Despacho {showDay(order.plan_despacho)}</small></td>
        <td><span>{showDay(order.comp_termino_vigente || order.comp_termino_original)}</span><small>{order.comp_termino_vigente ? 'Vigente reprogramado' : 'Original'}</small></td>
        <td><span>{showDay(order.fecha_inicio_real)} → {showDay(order.fecha_fin_real)}</span><small>Hechos registrados</small></td>
        <td><strong className="planning-progress">{order.progress.toFixed(1)}%</strong></td>
        <td><span className={`planning-risk is-${order.risk.toLowerCase()}`}>{riskCopy[order.risk]}</span></td>
        <td><RowActionMenu label={`OT ${order.number}`}><button type="button" className="button button--secondary planning-open" onClick={() => setSelected(order.id)}><Icon name="edit" /> Planificar</button></RowActionMenu></td>
      </tr>)}</tbody></table></div>}
      {board && board.meta.total_pages > 1 && <footer className="planning-pagination"><button className="button button--secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page} de {board.meta.total_pages}</span><button className="button button--secondary" disabled={page >= board.meta.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</button></footer>}
    </section>
    <section className="monitoring-panel planning-load" aria-labelledby="planning-load-title">
      <header className="planning-load__header">
        <div><h2 id="planning-load-title">Carga planificada por proceso</h2><p>Kg de trabajo previsto por semana; no representa capacidad disponible.</p></div>
        {load && <strong>{kilograms.format(load.total_kg)} kg</strong>}
      </header>
      <form className="planning-load__filters" onSubmit={(event) => { event.preventDefault(); setAppliedLoadRange({ ...loadRange }) }}>
        <label><span>Desde</span><input type="date" value={loadRange.from} onChange={(event) => setLoadRange({ ...loadRange, from: event.target.value })} /></label>
        <label><span>Hasta</span><input type="date" value={loadRange.to} onChange={(event) => setLoadRange({ ...loadRange, to: event.target.value })} /></label>
        <button type="submit" className="button button--secondary">Actualizar carga</button>
      </form>
      {loadError && <ApiErrorState error={loadError} retry={() => setLoadReloadKey((key) => key + 1)} />}
      {!loadError && !load && <SkeletonTable rows={5} />}
      {!loadError && load && load.processes.length === 0 && <EmptyState icon="calendar" title="Sin carga programada" message="Asigna fechas al plan por proceso para verla en este periodo." />}
      {!loadError && load && load.processes.length > 0 && <div className="data-table-scroll"><table className="data-table planning-load__table"><thead><tr><th>Semana</th>{load.processes.map((process) => <th key={process.id}>{process.name}<small>{process.code}</small></th>)}<th>Total</th></tr></thead><tbody>{load.periods.map((period) => <tr key={period.start}><th>{showDay(period.start)} – {showDay(period.end)}</th>{load.processes.map((process) => <td key={process.id}>{period.by_process[String(process.id)] ? `${kilograms.format(period.by_process[String(process.id)])} kg` : '—'}</td>)}<td><strong>{kilograms.format(period.total_kg)} kg</strong></td></tr>)}</tbody></table></div>}
      {load && <p className="planning-load__method"><Icon name="info" /> {load.method}</p>}
    </section>
    {selected !== null && detailError && <div className="planning-drawer" role="presentation"><aside className="planning-drawer__panel planning-drawer__error" role="dialog" aria-label="Error de planeamiento"><ApiErrorState error={detailError} retry={() => setDetailReloadKey((key) => key + 1)} /><button className="button button--secondary" onClick={() => setSelected(null)}>Cerrar</button></aside></div>}
    {selected !== null && !detail && !detailError && <div className="planning-drawer" role="presentation"><aside className="planning-drawer__panel" role="dialog" aria-label="Cargando planeamiento"><SkeletonTable rows={6} /></aside></div>}
    {detail && <PlanningEditor detail={detail} onClose={() => setSelected(null)} onSaved={(next) => { setDetail(next); setReloadKey((key) => key + 1) }} />}
  </section>
}
