import './planning.css'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Link } from 'react-router-dom'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { ModuleHeader } from '../../shared/ui/ModuleHeader'
import { ModuleKpis, type ModuleKpiTone } from '../../shared/ui/ModuleKpis'
import { useDialogChrome } from '../../shared/ui/Modal'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { processIdentity } from '../../shared/ui/processIdentity'
import { tabStop, useTablistKeys } from '../../shared/ui/useTablistKeys'
import {
  getPlanningLoad, getPlanningOrder, getPlanningOrders, reprogramOrder, saveOrderPlan,
  saveProcessPlan, type PlanningBoard, type PlanningDetail, type PlanningLoad, type PlanningOrderRow,
  type PlanningPriority, type PlanningRisk,
} from './api'

const PAGE_SIZE = 25
const kilograms = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']

function plantToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

function dayNumber(value: string) {
  return Math.round(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))) / 86_400_000)
}

function showDay(value: string | null | undefined, today = plantToday()) {
  if (!value) return '—'
  const day = Number(value.slice(8, 10))
  const month = MONTHS[Number(value.slice(5, 7)) - 1]
  return value.slice(0, 4) === today.slice(0, 4) ? `${day} ${month}` : `${day} ${month} ${value.slice(2, 4)}`
}

function relativeDays(target: string, today: string) {
  const diff = dayNumber(target) - dayNumber(today)
  if (diff === 0) return 'hoy'
  if (diff === 1) return 'mañana'
  if (diff === -1) return 'ayer'
  return diff > 0 ? `en ${diff} días` : `hace ${-diff} días`
}

function isoWeek(value: string) {
  const day = dayNumber(value)
  const weekday = (new Date(day * 86_400_000).getUTCDay() + 6) % 7
  const thursday = day - weekday + 3
  const yearStart = Math.round(Date.UTC(new Date(thursday * 86_400_000).getUTCFullYear(), 0, 1) / 86_400_000)
  return 1 + Math.floor((thursday - yearStart) / 7)
}

const riskCopy: Record<PlanningRisk, string> = {
  SIN_PLAN: 'Sin plan', EN_PLAN: 'En plan', EN_RIESGO: 'En riesgo',
  ATRASADA: 'Atrasada', STANDBY: 'Stand By', COMPLETADA: 'Completada',
}

const RISK_ORDER: PlanningRisk[] = ['ATRASADA', 'EN_RIESGO', 'STANDBY', 'SIN_PLAN', 'EN_PLAN', 'COMPLETADA']
const RISK_TONE: Record<PlanningRisk, ModuleKpiTone> = {
  ATRASADA: 'is-danger', EN_RIESGO: 'is-warning', STANDBY: 'is-idle', SIN_PLAN: 'is-idle', EN_PLAN: 'is-progress', COMPLETADA: 'is-positive',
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

function commitmentOf(order: PlanningOrderRow) {
  return order.comp_termino_vigente || order.comp_termino_original
}

function expectedProgress(order: PlanningOrderRow, today: string) {
  if (!['EN_PLAN', 'EN_RIESGO', 'ATRASADA'].includes(order.risk)) return null
  if (!order.plan_inicio_fabricacion || !order.plan_termino_fabricacion) return null
  const start = dayNumber(order.plan_inicio_fabricacion)
  const span = Math.max(dayNumber(order.plan_termino_fabricacion) - start + 1, 1)
  const elapsed = Math.min(Math.max(dayNumber(today) - start + 1, 0), span)
  const expected = elapsed / span * 100
  return expected > 0 && expected < 100 ? expected : null
}

const PRIORITY_BARS: Record<string, number> = { critical: 4, high: 3, medium: 2 }

function PriorityLevel({ priority, showLabel = true }: { priority: PlanningPriority; showLabel?: boolean }) {
  const level = PRIORITY_BARS[priority.tono] ?? 1
  return <span className={`planning-priority planning-priority--${level}`} title={`Prioridad ${priority.etiqueta}`}>
    <b aria-hidden="true"><i /><i /><i /><i /></b>
    {showLabel ? <span>{priority.etiqueta}</span> : <span className="sr-only">Prioridad {priority.etiqueta}</span>}
  </span>
}

function RiskBadge({ risk, bare = false }: { risk: PlanningRisk; bare?: boolean }) {
  return <span className={`planning-risk is-${risk.toLowerCase()}${bare ? ' planning-risk--bare' : ''}`}>{riskCopy[risk]}</span>
}

function PlanningProgress({ order, today }: { order: PlanningOrderRow; today: string }) {
  const expected = expectedProgress(order, today)
  const value = Math.max(0, Math.min(order.progress, 100))
  const done = order.risk === 'COMPLETADA'
  const label = `Avance ${value.toFixed(1)}%${expected === null ? '' : `, esperado hoy según el plan ${Math.round(expected)}%`}`
  return <div className={`planning-progress${done ? ' is-done' : ''}`} role="progressbar" aria-valuenow={Number(value.toFixed(1))} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
    <span className="planning-progress__track">
      {value > 0 && <span className="planning-progress__fill" style={{ width: `${value}%` }} />}
      {expected !== null && <i className="planning-progress__expected" style={{ left: `${expected.toFixed(1)}%` }} title={`Esperado hoy según el plan: ${Math.round(expected)}%`} />}
    </span>
    <strong>{value.toFixed(1)}%</strong>
  </div>
}

function CommitmentLine({ order, today }: { order: PlanningOrderRow; today: string }) {
  const commitment = commitmentOf(order)
  if (!commitment) return <><b>—</b><small>Sin compromiso</small></>
  if (order.risk === 'COMPLETADA') return <><b>{showDay(commitment, today)}</b><small>OT completada</small></>
  const diff = dayNumber(commitment) - dayNumber(today)
  const tone = diff < 0 ? ' is-late' : diff <= 10 ? ' is-near' : ''
  return <>
    <b>{showDay(commitment, today)}</b>
    <small className={tone.trim() || undefined}>
      {diff < 0 ? `venció ${relativeDays(commitment, today)}` : relativeDays(commitment, today)}
      {order.comp_termino_vigente ? ' · reprogramado' : ''}
    </small>
  </>
}

function ProcessTimeline({ detail, items }: {
  detail: PlanningDetail
  items: Array<{ process_id: number; code: string; name: string; start: string; end: string }>
}) {
  const today = plantToday()
  const scheduled = items.filter((item) => item.start && item.end && item.end >= item.start)
  if (scheduled.length === 0) return null
  const commitment = detail.plan.comp_termino_vigente || detail.order.origin?.comp_termino_original || null
  const planStart = detail.plan.plan_inicio_fabricacion
  const planEnd = detail.plan.plan_termino_fabricacion
  const starts = scheduled.map((item) => dayNumber(item.start)).concat(planStart ? [dayNumber(planStart)] : [])
  const ends = scheduled.map((item) => dayNumber(item.end))
    .concat(planEnd ? [dayNumber(planEnd)] : [], commitment ? [dayNumber(commitment)] : [])
  const first = Math.min(...starts) - 1
  const last = Math.max(...ends) + 2
  const span = last - first + 1
  const at = (day: number) => `${((day - first) / span * 100).toFixed(2)}%`
  const width = (from: number, to: number) => `${((to - from + 1) / span * 100).toFixed(2)}%`
  const ticks: number[] = []
  for (let day = first; day <= last; day += 1) if (new Date(day * 86_400_000).getUTCDay() === 1) ticks.push(day)
  const todayNumber = dayNumber(today)
  const late = Boolean(commitment && planEnd && planEnd > commitment)
  const dayIso = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10)

  return <figure className="planning-timeline">
    <div className="planning-timeline__chart" role="img" aria-label={`Cronograma por proceso de la OT ${detail.order.number}`}>
      <div className="planning-timeline__axis" aria-hidden="true">{ticks.map((day) => <span key={day} style={{ left: at(day) }}>{showDay(dayIso(day), today)}</span>)}</div>
      <div className="planning-timeline__overlay" aria-hidden="true">
        {planStart && planEnd && <span className="planning-timeline__band" style={{ left: at(dayNumber(planStart)), width: width(dayNumber(planStart), dayNumber(planEnd)) }} />}
        {todayNumber >= first && todayNumber <= last && <span className="planning-timeline__today" style={{ left: at(todayNumber + 0.5) }} />}
        {commitment && <span className={`planning-timeline__due${late ? ' is-late' : ''}`} style={{ left: at(dayNumber(commitment) + 0.5) }}><i /></span>}
      </div>
      {scheduled.map((item) => <div className="planning-timeline__row" key={item.process_id}>
        <span><i className="planning-chip" style={{ '--planning-process': processIdentity(item.code, item.name).accent } as CSSProperties} />{item.name}</span>
        <span className="planning-timeline__lane"><i style={{
          left: at(dayNumber(item.start)), width: width(dayNumber(item.start), dayNumber(item.end)),
          '--planning-process': processIdentity(item.code, item.name).accent,
        } as CSSProperties} title={`${item.name}: ${showDay(item.start, today)} – ${showDay(item.end, today)}`} /></span>
      </div>)}
    </div>
    <figcaption className="planning-legend">
      {planStart && planEnd && <span><i className="planning-legend__band" />Plan general</span>}
      {commitment && <span><i className={`planning-legend__due${late ? ' is-late' : ''}`} />Compromiso {showDay(commitment, today)}</span>}
      <span><i className="planning-legend__today" />Hoy</span>
    </figcaption>
  </figure>
}

type EditorTab = 'general' | 'commitment' | 'processes'

function PlanningEditor({ detail, row, onClose, onSaved }: {
  detail: PlanningDetail
  row: PlanningOrderRow | null
  onClose: () => void
  onSaved: (detail: PlanningDetail) => void
}) {
  const canEdit = useCan('planning.edit')
  const canSchedule = useCan('planning.schedule.edit')
  const panel = useRef<HTMLElement>(null)
  const onTabKeys = useTablistKeys()
  const [tab, setTab] = useState<EditorTab>('general')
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

  const today = plantToday()
  const priority = current.priorities.find((item) => item.nivel === current.plan.prioridad_nivel)
  const original = current.order.origin?.comp_termino_original || null
  const vigente = current.plan.comp_termino_vigente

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

  const tabs: Array<[EditorTab, string]> = [['general', 'Plan general'], ['commitment', 'Compromiso'], ['processes', 'Procesos']]

  return <div className="planning-drawer" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <aside ref={panel} tabIndex={-1} className="planning-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="planning-editor-title">
      <header className="planning-drawer__header">
        <div>
          <h2 id="planning-editor-title">{current.order.number}</h2>
          <p>{[current.order.client || 'Sin cliente', current.order.description].filter(Boolean).join(' · ')}</p>
          <div className="planning-drawer__meta">
            {row && <RiskBadge risk={row.risk} />}
            {priority && <PriorityLevel priority={priority} />}
            <span>Compromiso {showDay(vigente || original, today)}</span>
          </div>
        </div>
        <button type="button" className="activity-drawer__close" aria-label="Cerrar planeamiento" disabled={Boolean(busy)} onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="planning-drawer__tabs">
        <div className="planning-tabs" role="tablist" aria-label="Secciones del plan" onKeyDown={onTabKeys}>
          {tabs.map(([key, label]) => <button key={key} type="button" role="tab" id={`planning-tab-${key}`} aria-controls={`planning-panel-${key}`} aria-selected={tab === key} tabIndex={tabStop(tab === key)} onClick={() => setTab(key)}>{label}</button>)}
        </div>
      </div>
      <div className="planning-drawer__body">
        {error && <ApiErrorNotice error={error} />}
        {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}

        {tab === 'general' && <form className="planning-form" id="planning-panel-general" role="tabpanel" aria-labelledby="planning-tab-general" onSubmit={submitPlan}>
          <header><h3>Plan general</h3><p>Prioridades de fabricación y despacho.</p></header>
          <div className="planning-form__grid">
            <label><span>Inicio de fabricación</span><input type="date" value={plan.start} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, start: e.target.value })} /></label>
            <label><span>Término de fabricación</span><input type="date" value={plan.end} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, end: e.target.value })} /></label>
            <label><span>Despacho planificado</span><input type="date" value={plan.dispatch} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, dispatch: e.target.value })} /></label>
          </div>
          <div className="planning-form__field">
            <span id="planning-priority-label">Prioridad</span>
            <div className="planning-segmented" role="group" aria-labelledby="planning-priority-label">
              {current.priorities.map((item) => <button type="button" key={item.nivel} aria-pressed={plan.priority === item.nivel} disabled={!canEdit || Boolean(busy)} onClick={() => setPlan({ ...plan, priority: item.nivel })}><PriorityLevel priority={item} /></button>)}
            </div>
          </div>
          <label><span>Motivo del cambio de prioridad</span><input value={plan.reason} maxLength={2000} disabled={!canEdit || Boolean(busy)} onChange={(e) => setPlan({ ...plan, reason: e.target.value })} placeholder="Obligatorio si cambia la prioridad" /></label>
          {canEdit && <button className="button button--primary" type="submit" disabled={Boolean(busy)}>{busy === 'plan' ? 'Guardando…' : 'Guardar plan'}</button>}
        </form>}

        {tab === 'commitment' && <form className="planning-form" id="planning-panel-commitment" role="tabpanel" aria-labelledby="planning-tab-commitment" onSubmit={submitCommitment}>
          <header><h3>Reprogramar compromiso</h3><p>El compromiso original permanece intacto.</p></header>
          <dl className="planning-commitment">
            <div><dt>Original</dt><dd>{showDay(original, today)}</dd><small>No se modifica</small></div>
            <div><dt>Vigente</dt><dd>{showDay(vigente || original, today)}</dd><small>{vigente ? 'Reprogramado' : 'Igual al original'}</small></div>
          </dl>
          <div className="planning-form__grid planning-form__grid--commitment">
            <label><span>Nuevo compromiso vigente</span><input type="date" required value={commitment} disabled={!canEdit || Boolean(busy)} onChange={(e) => setCommitment(e.target.value)} /></label>
            <label><span>Motivo</span><input required value={reprogramReason} maxLength={2000} disabled={!canEdit || Boolean(busy)} onChange={(e) => setReprogramReason(e.target.value)} /></label>
          </div>
          {canEdit && <button className="button button--secondary" type="submit" disabled={Boolean(busy)}>{busy === 'commitment' ? 'Reprogramando…' : 'Actualizar compromiso'}</button>}
        </form>}

        {tab === 'processes' && <form className="planning-form planning-process-form" id="planning-panel-processes" role="tabpanel" aria-labelledby="planning-tab-processes" onSubmit={submitProcesses}>
          <header><h3>Plan por proceso</h3><p>La secuencia viene de la ruta vigente. Los kg vacíos usan el alcance del Packing List.</p></header>
          {processes.length === 0 ? <EmptyState icon="activity" title="Sin procesos planificables" message="La OT necesita alcance y una ruta de fabricación." /> : <>
            <ProcessTimeline detail={current} items={processes} />
            <div className="planning-process-list">
              <div className="planning-process-list__head" aria-hidden="true"><span>Proceso</span><span>Inicio</span><span>Fin</span><span>Kg planificados</span></div>
              {processes.map((item) => <fieldset key={item.process_id}>
                <legend><span className="planning-process-name"><i className="planning-chip" style={{ '--planning-process': processIdentity(item.code, item.name).accent } as CSSProperties} /><strong>{item.name}</strong><small>{kilograms.format(item.kg)} kg de {item.kg_origen === 'ALCANCE' ? 'alcance' : 'plan'}</small></span></legend>
                <label><span>Inicio</span><input type="date" value={item.start} disabled={!canSchedule || Boolean(busy)} onChange={(e) => setProcesses((rows) => rows.map((value) => value.process_id === item.process_id ? { ...value, start: e.target.value } : value))} /></label>
                <label><span>Fin</span><input type="date" value={item.end} disabled={!canSchedule || Boolean(busy)} onChange={(e) => setProcesses((rows) => rows.map((value) => value.process_id === item.process_id ? { ...value, end: e.target.value } : value))} /></label>
                <label><span>Kg planificados</span><input type="number" min="0" step="0.1" value={item.kilograms} placeholder={kilograms.format(item.kg)} disabled={!canSchedule || Boolean(busy)} onChange={(e) => setProcesses((rows) => rows.map((value) => value.process_id === item.process_id ? { ...value, kilograms: e.target.value } : value))} /></label>
              </fieldset>)}
            </div>
          </>}
          {canSchedule && processes.length > 0 && <button className="button button--primary" type="submit" disabled={Boolean(busy)}>{busy === 'processes' ? 'Guardando…' : 'Guardar procesos'}</button>}
        </form>}
      </div>
    </aside>
  </div>
}

function PriorityLanes({ board, today, onPlan }: { board: PlanningBoard; today: string; onPlan: (id: number) => void }) {
  const levels = [...board.priorities].sort((a, b) => a.nivel - b.nivel)
  for (const item of board.items) {
    if (!levels.some((level) => level.nivel === item.prioridad.nivel)) levels.push(item.prioridad)
  }
  const byCommitment = (a: PlanningOrderRow, b: PlanningOrderRow) => {
    const left = commitmentOf(a), right = commitmentOf(b)
    if (left === right) return a.number.localeCompare(b.number)
    if (!left) return 1
    if (!right) return -1
    return left < right ? -1 : 1
  }
  return <div className="planning-lanes">{levels.map((level) => {
    const items = board.items.filter((item) => item.prioridad.nivel === level.nivel).sort(byCommitment)
    if (items.length === 0) return null
    return <section className="planning-lane" key={level.nivel} aria-label={`Prioridad ${level.etiqueta}`}>
      <header className="planning-lane__head"><PriorityLevel priority={level} /><small>{items.length} OT</small></header>
      {items.map((order) => <article className="planning-row" key={order.id}>
        <div className="planning-row__id"><Link to={`/orders/${order.number}`}>{order.number}</Link></div>
        <div className="planning-row__who"><strong>{order.client || 'Sin cliente'}</strong>{order.description && <small>{order.description}</small>}</div>
        <div className="planning-row__dates">
          {order.plan_inicio_fabricacion || order.plan_termino_fabricacion
            ? <><b>{showDay(order.plan_inicio_fabricacion, today)} → {showDay(order.plan_termino_fabricacion, today)}</b><small>Despacho {showDay(order.plan_despacho, today)}</small></>
            : <><b className="is-empty">Sin fechas</b><small>Falta planificar</small></>}
        </div>
        <div className="planning-row__due"><CommitmentLine order={order} today={today} /></div>
        <div className="planning-row__progress"><PlanningProgress order={order} today={today} /></div>
        <div className="planning-row__risk"><RiskBadge risk={order.risk} /></div>
        <div className="planning-row__action"><button type="button" className="button button--secondary planning-open" aria-label={`Planificar OT ${order.number}`} onClick={() => onPlan(order.id)}><Icon name="edit" /> Planificar</button></div>
      </article>)}
    </section>
  })}</div>
}

function LoadSummary({ load }: { load: PlanningLoad }) {
  const byProcess = load.processes.map((process) => ({
    ...process,
    kg: load.periods.reduce((sum, period) => sum + (period.by_process[String(process.id)] || 0), 0),
  }))
  const maxProcess = Math.max(...byProcess.map((item) => item.kg), 1)
  const maxWeek = Math.max(...load.periods.map((period) => period.total_kg), 1)
  const step = Math.max(1, Math.ceil(load.periods.length / 8))
  const today = plantToday()
  return <>
    <div className="planning-load__total"><span>Total del periodo</span><strong>{kilograms.format(load.total_kg)} kg</strong></div>
    <ul className="planning-load__processes">{byProcess.map((process) => <li key={process.id} style={{ '--planning-process': processIdentity(process.code, process.name).accent } as CSSProperties}>
      <span><i className="planning-chip" />{process.name}</span>
      <span className="planning-load__track" aria-hidden="true"><i style={{ width: `${(process.kg / maxProcess * 100).toFixed(1)}%` }} /></span>
      <strong>{kilograms.format(process.kg)}</strong>
    </li>)}</ul>
    {load.periods.length > 0 && <div className="planning-load__weeks">
      <div className="planning-load__bars" style={{ gridTemplateColumns: `repeat(${load.periods.length}, minmax(0, 1fr))` }}>
        {load.periods.map((period) => <i key={period.start} className={today >= period.start && today <= period.end ? 'is-current' : undefined} style={{ height: `${Math.round(period.total_kg / maxWeek * 100)}%` }} title={`Semana del ${showDay(period.start, today)}: ${kilograms.format(period.total_kg)} kg`} />)}
      </div>
      <div className="planning-load__labels" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${load.periods.length}, minmax(0, 1fr))` }}>
        {load.periods.map((period, index) => <span key={period.start}>{index % step === 0 ? `S${isoWeek(period.start)}` : ''}</span>)}
      </div>
      <table className="sr-only"><caption>Kg planificados por semana</caption><tbody>{load.periods.map((period) => <tr key={period.start}><th>{showDay(period.start, today)} – {showDay(period.end, today)}</th><td>{kilograms.format(period.total_kg)} kg</td></tr>)}</tbody></table>
    </div>}
  </>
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
  // Filtro por señal: se aplica a las OT de la página visible, igual que las cifras.
  const [riskFilter, setRiskFilter] = useState<PlanningRisk | ''>('')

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
  const today = plantToday()
  const items = board?.items ?? []
  const counts = items.reduce<Partial<Record<PlanningRisk, number>>>((acc, item) => ({ ...acc, [item.risk]: (acc[item.risk] ?? 0) + 1 }), {})
  const upcoming = items
    .filter((item) => item.risk !== 'COMPLETADA' && commitmentOf(item) && (commitmentOf(item) as string) >= today)
    .sort((a, b) => ((commitmentOf(a) as string) < (commitmentOf(b) as string) ? -1 : 1))
    .slice(0, 5)
  const selectedRow = items.find((item) => item.id === selected) ?? null
  const shownBoard = board && riskFilter ? { ...board, items: items.filter((item) => item.risk === riskFilter) } : board

  return <section className="page planning-page" aria-label="Planeamiento de producción">
    <ModuleHeader title="Plan de fabricación" id="planning-title" description={moduleDescription('/planning')} />
    {board && !error && <ModuleKpis label="Señales de planeamiento" busy={loading} total={items.length}
      selected={riskFilter} onSelect={(id) => setRiskFilter(id === riskFilter || id === 'all' ? '' : id as PlanningRisk)}
      items={[
        { id: 'all', label: 'OT en tablero', value: board.summary.total, note: `${items.length} en esta página` },
        ...RISK_ORDER.map((risk) => ({ id: risk, label: riskCopy[risk], value: counts[risk] ?? 0, tone: RISK_TONE[risk],
          note: `${items.length ? Math.round(((counts[risk] ?? 0) / items.length) * 100) : 0}% de esta página` })),
      ]} />}
    <div className="planning-layout">
      <section className="planning-panel planning-board workspace-panel" aria-label="Órdenes por prioridad">
        <form className="planning-toolbar" role="search" onSubmit={submitSearch}>
          <label className="planning-search"><span className="sr-only">Buscar en Planeamiento</span><Icon name="search" /><input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Buscar por OT, cliente o descripción" />{searchInput && <button type="button" className="orders-search__clear" aria-label="Limpiar búsqueda" onClick={() => { setSearchInput(''); setSearch(''); setPage(1) }}><Icon name="close" /></button>}</label>
          <span className="planning-toolbar__note">{riskFilter
            ? <>{riskCopy[riskFilter]} en esta página · <button type="button" className="planning-toolbar__clear" onClick={() => setRiskFilter('')}>Ver todas</button></>
            : 'Ordenadas por prioridad y compromiso'}</span>
        </form>
        {loading && <SkeletonTable rows={8} />}
        {!loading && error && <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />}
        {!loading && !error && board?.items.length === 0 && <EmptyState icon="calendar" title="No hay órdenes para planificar" message="Ajusta la búsqueda o registra una OT." />}
        {!loading && !error && board && board.items.length > 0 && shownBoard && (shownBoard.items.length > 0
          ? <PriorityLanes board={shownBoard} today={today} onPlan={setSelected} />
          : <EmptyState icon="calendar" title={`Sin OT ${riskCopy[riskFilter as PlanningRisk].toLowerCase()} en esta página`} message="Cambia de página o vuelve a ver todas." />)}
        {board && board.meta.total_pages > 1 && <footer className="planning-pagination"><button className="button button--secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page} de {board.meta.total_pages}</span><button className="button button--secondary" disabled={page >= board.meta.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</button></footer>}
      </section>

      <aside className="planning-aside" aria-label="Resumen de planeamiento">
        <section className="planning-panel planning-card planning-load" aria-labelledby="planning-load-title">
          <header className="planning-card__head"><div><h2 id="planning-load-title">Carga planificada</h2><p>Kg de trabajo previsto por semana; no representa capacidad disponible.</p></div></header>
          <form className="planning-load__filters" onSubmit={(event) => { event.preventDefault(); setAppliedLoadRange({ ...loadRange }) }}>
            <label><span>Desde</span><input type="date" value={loadRange.from} onChange={(event) => setLoadRange({ ...loadRange, from: event.target.value })} /></label>
            <label><span>Hasta</span><input type="date" value={loadRange.to} onChange={(event) => setLoadRange({ ...loadRange, to: event.target.value })} /></label>
            <button type="submit" className="button button--secondary">Actualizar carga</button>
          </form>
          {loadError && <ApiErrorState error={loadError} retry={() => setLoadReloadKey((key) => key + 1)} />}
          {!loadError && !load && <SkeletonTable rows={5} />}
          {!loadError && load && load.processes.length === 0 && <EmptyState icon="calendar" title="Sin carga programada" message="Asigna fechas al plan por proceso para verla en este periodo." />}
          {!loadError && load && load.processes.length > 0 && <LoadSummary load={load} />}
          {load && <p className="planning-load__method"><Icon name="info" /> {load.method}</p>}
        </section>

        <section className="planning-panel planning-card" aria-labelledby="planning-next-title">
          <header className="planning-card__head"><h2 id="planning-next-title">Próximos compromisos</h2><small>en esta página</small></header>
          {upcoming.length === 0
            ? <p className="planning-card__empty">Sin compromisos próximos en esta página.</p>
            : <ul className="planning-next">{upcoming.map((order) => <li key={order.id}>
              <b>{showDay(commitmentOf(order), today)}</b>
              <span><button type="button" className="planning-next__open" onClick={() => setSelected(order.id)}>{order.number}</button><small>{order.client || 'Sin cliente'}</small></span>
              <small>{relativeDays(commitmentOf(order) as string, today)}</small>
            </li>)}</ul>}
        </section>
      </aside>
    </div>
    {selected !== null && detailError && <div className="planning-drawer" role="presentation"><aside className="planning-drawer__panel planning-drawer__error" role="dialog" aria-label="Error de planeamiento"><ApiErrorState error={detailError} retry={() => setDetailReloadKey((key) => key + 1)} /><button className="button button--secondary" onClick={() => setSelected(null)}>Cerrar</button></aside></div>}
    {selected !== null && !detail && !detailError && <div className="planning-drawer" role="presentation"><aside className="planning-drawer__panel" role="dialog" aria-label="Cargando planeamiento"><SkeletonTable rows={6} /></aside></div>}
    {detail && <PlanningEditor detail={detail} row={selectedRow} onClose={() => setSelected(null)} onSaved={(next) => { setDetail(next); setReloadKey((key) => key + 1) }} />}
  </section>
}
