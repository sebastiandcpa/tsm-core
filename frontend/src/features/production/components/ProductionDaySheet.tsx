import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useBeforeUnload } from 'react-router-dom'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../../shared/ui/PageState'
import { useCan } from '../../../shared/session'
import {
  changeProductionDay, getPackingProgress, getProductionDay, plantDate, previewProductionMoves,
  productionTransitions, stateLabels, summarizeDraft, type PackingProgress, type PieceState,
  type ProductionDay, type ProductionMove, type ProgressRow,
} from '../packingProgress'
import type { ProductionOrderComponent, ProductionOrderWorkspace } from '../types'
import { ExecutionModal } from './ExecutionModal'
import type { ProductionExecutionTarget } from './OperationalMatrix'
import { PackingProgressBars } from './PackingProgressBars'
import '../packing-progress.css'
import '../production-day.css'

const states: PieceState[] = ['pending', 'enabled', 'process', 'ready', 'galvanized', 'complete']
const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })
const dateLabel = (value: string) => value.split('-').reverse().join('/')
const lotLabel = (value: string) => value.replace(/^lote (\d+)$/i, 'Lote $1')

type Edit = { id: string; from: PieceState; to: PieceState; quantity: string }
type PersonSelection = { component: ProductionOrderComponent | undefined; code: string; trigger: HTMLButtonElement }

interface Props {
  workspace: ProductionOrderWorkspace
  canEdit: boolean
  refreshing: boolean
  refreshKey: number
  activityAction?: ReactNode
  onSelect: (id: number) => void
  onManage: (mode: 'new' | 'lists' | 'route' | 'share', trigger: HTMLElement) => void
  onChanged?: () => void
  onExecutionChanged: () => void
}

export function ProductionDaySheet({
  workspace, canEdit, refreshing, refreshKey, activityAction,
  onSelect, onManage, onChanged, onExecutionChanged,
}: Props) {
  const order = workspace.order
  const lotId = workspace.selected_packing_list?.id
  const canAssign = useCan('production.personnel.assign')
  const [date, setDate] = useState(plantDate)
  const [day, setDay] = useState<ProductionDay | null>(null)
  const [response, setResponse] = useState<{ key: string; data: PackingProgress } | null>(null)
  const [pending, setPending] = useState<ProductionMove[]>([])
  const [edit, setEdit] = useState<Edit | null>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [dayError, setDayError] = useState<Error | null>(null)
  const [packingError, setPackingError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [closeTrigger, setCloseTrigger] = useState<HTMLButtonElement | null>(null)
  const [discardTrigger, setDiscardTrigger] = useState<HTMLButtonElement | null>(null)
  const [personSelection, setPersonSelection] = useState<PersonSelection | null>(null)
  const [processId, setProcessId] = useState('')
  const [execution, setExecution] = useState<{ target: ProductionExecutionTarget; trigger: HTMLButtonElement } | null>(null)
  const handleExecutionClose = useCallback(() => setExecution(null), [])
  const currentDay = day?.date === date ? day : null
  const queryReady = currentDay !== null
  const historical = !!currentDay && (!!currentDay.closed_at || date !== currentDay.today && currentDay.version === 0)
  const cutoff = historical ? date : ''
  const packingKey = `${lotId}:${cutoff}:${reload}:${refreshKey}`
  const data = response?.key === packingKey ? response.data : null
  const saved = lotId ? currentDay?.drafts[String(lotId)] : undefined
  const stale = !!(data && saved && (saved.base_version !== data.version || saved.packing_version !== data.current_packing_version))
  const preview = useMemo(() => data && previewProductionMoves(data.rows, [...(saved?.moves ?? []), ...pending]), [data, saved, pending])
  const rows = (preview ?? data?.rows ?? []).filter(row => row.included)
  const summary = preview && (saved || pending.length > 0) ? summarizeDraft(rows) : data?.summary
  const editable = Boolean(lotId && data && queryReady && canEdit && !historical && !busy && !refreshing
    && !stale && preview && !data.reconciliation.length)
  const draftCount = Object.keys(currentDay?.drafts ?? {}).length
  const draftMoves = Object.values(currentDay?.drafts ?? {}).reduce((sum, item) => sum + item.moves.length, 0)
  const active = edit ? rows.find(row => row.id === edit.id) : undefined
  const columns = states.filter(state => (state !== 'galvanized' && state !== 'complete') || rows.some(row => row.counts[state] > 0))
  const term = search.trim().toLocaleLowerCase('es')
  const visible = rows.filter(row => [row.code, row.description, row.location].some(value => value.toLocaleLowerCase('es').includes(term)))
  const components = useMemo(() => new Map(workspace.components.map(component => [String(component.id), component])), [workspace.components])
  const processOptions = personSelection?.component?.processes.filter(process => process.progress_id != null) ?? []
  const selectedProcess = processOptions.find(process => String(process.progress_id) === processId)

  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (!pending.length && !busy) return
    event.preventDefault()
    event.returnValue = ''
  }, [pending.length, busy]))

  useEffect(() => {
    const controller = new AbortController()
    setDayError(null)
    getProductionDay(order.id, date, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setDay(data) })
      .catch((reason: Error) => { if (!controller.signal.aborted) setDayError(reason) })
    return () => controller.abort()
  }, [order.id, date, reload])

  useEffect(() => {
    setPackingError(null)
    if (!lotId || !queryReady) return
    const controller = new AbortController()
    getPackingProgress(order.id, lotId, cutoff, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setResponse({ key: packingKey, data }) })
      .catch((reason: Error) => { if (!controller.signal.aborted) setPackingError(reason) })
    return () => controller.abort()
  }, [order.id, lotId, queryReady, cutoff, packingKey])

  function selectDate(value: string) {
    if (!value || pending.length || busy) return
    setDate(value)
    setEdit(null)
    setError(null)
  }

  function editRow(row: ProgressRow) {
    const from = states.find(state => row.counts[state] > 0 && productionTransitions[state].length)
    if (!from) return
    setEdit({ id: row.id, from, to: productionTransitions[from][0], quantity: '1' })
  }

  function apply(event: FormEvent) {
    event.preventDefault()
    if (!edit || !editable || !active) return
    const move = { ...edit, quantity: Number(edit.quantity) }
    if (!previewProductionMoves([active], [move])) return
    setPending(previous => [...previous, move])
    setEdit(null)
    setError(null)
  }

  async function change(action: 'save' | 'close' | 'discard') {
    if (!currentDay || !canEdit || busy || !lotId || historical) return
    if (action === 'save' && (!data || !editable || !pending.length)) return
    if (action === 'close' && pending.length) return
    setError(null)
    setBusy(true)
    try {
      const { data: next } = await changeProductionDay(order.id, currentDay, action === 'save' && data
        ? { action, packing_id: lotId, base_version: data.version, packing_version: data.current_packing_version,
          moves: [...(saved?.moves ?? []), ...pending] }
        : action === 'discard' ? { action, packing_id: lotId } : { action: 'close' })
      setDay(next)
      setPending([])
      setEdit(null)
      if (action === 'close') {
        setCloseTrigger(null)
        onChanged?.()
      }
      if (action === 'discard') setDiscardTrigger(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar la jornada.'))
      if (action === 'close') setCloseTrigger(null)
      if (action === 'discard') setDiscardTrigger(null)
    } finally { setBusy(false) }
  }

  function openPersonnel(row: ProgressRow, trigger: HTMLButtonElement) {
    const component = components.get(row.id)
    setPersonSelection({ component, trigger, code: row.code })
    setProcessId(String(component?.processes.find(process => process.progress_id != null)?.progress_id ?? ''))
  }

  function openProcess() {
    if (!lotId || !personSelection?.component || !selectedProcess?.progress_id) return
    const component = personSelection.component
    setExecution({ trigger: personSelection.trigger, target: {
      orderId: order.id, packingListId: lotId, componentId: component.id, componentCode: component.code,
      progressId: selectedProcess.progress_id, processCode: selectedProcess.code, processName: selectedProcess.name,
    } })
    setPersonSelection(null)
  }

  function manage(mode: Parameters<Props['onManage']>[0], trigger: HTMLButtonElement) {
    const menu = trigger.closest('details')
    menu?.removeAttribute('open')
    onManage(mode, menu?.querySelector('summary') ?? trigger)
  }

  const invalidMove = !edit || !active || !previewProductionMoves([active], [{ ...edit, quantity: Number(edit.quantity) }])
  const dayLabel = !currentDay ? 'Consultando jornada' : currentDay.closed_at ? 'Jornada cerrada' : historical ? 'Consulta histórica' : 'Jornada abierta'
  const readError = dayError || packingError
  const canClose = canEdit && currentDay && !historical && !busy && !refreshing && !pending.length
    && !stale && !data?.reconciliation.length && workspace.packing_lists.some(lot => lot.component_count > 0)

  return <section className="production-day" aria-labelledby="domain-order-title">
    <header className="production-day__header">
      <div>
        <div className="production-day__identity">
          <h1 id="domain-order-title">OT {order.number}</h1>
          <span className="production-day__state" data-closed={!currentDay || historical || undefined}>{dayLabel}</span>
        </div>
        <p>{[order.description, order.client].filter(Boolean).join(' · ')}</p>
      </div>
      {activityAction}
    </header>

    <div className="production-day__toolbar">
      <h2>Packing list</h2>
      {workspace.packing_lists.length > 0 && <select aria-label="Lote" value={lotId ?? ''} disabled={refreshing || busy || !!pending.length}
        onChange={event => { setEdit(null); setSearch(''); setError(null); onSelect(Number(event.target.value)) }}>
        {workspace.packing_lists.map(lot => <option key={lot.id} value={lot.id}>{lotLabel(lot.name)}</option>)}
      </select>}
      {canEdit && <details className="production-day__manage">
        <summary className="button button--secondary"><Icon name="folder" />Gestionar producción<Icon name="chevronDown" /></summary>
        <div className="production-day__menu">
          <button type="button" disabled={busy || !!pending.length} onClick={event => manage('new', event.currentTarget)}>Nuevo lote</button>
          <button type="button" disabled={busy || !!pending.length} onClick={event => manage('lists', event.currentTarget)}>Importar Excel o gestionar lotes</button>
          {workspace.capabilities.configure_route && <button type="button" disabled={busy || !!pending.length}
            onClick={event => manage('route', event.currentTarget)}>Configurar ruta de fabricación</button>}
          {lotId && data?.initialized && <button type="button" onClick={event => manage('share', event.currentTarget)}>Enlaces y fotos</button>}
        </div>
      </details>}
      <input type="date" aria-label="Fecha de jornada" max={currentDay?.today ?? plantDate()} value={date}
        disabled={busy || !!pending.length} onChange={event => selectDate(event.target.value)} />
      {currentDay?.open_dates.some(value => value !== date) && <select value="" aria-label="Jornadas con borrador"
        disabled={busy || !!pending.length} onChange={event => selectDate(event.target.value)}>
        <option value="" disabled>Jornadas con borrador</option>
        {currentDay.open_dates.filter(value => value !== date).map(value => <option key={value} value={value}>{dateLabel(value)}</option>)}
      </select>}
      {lotId && <label className="production-day__search"><Icon name="search" />
        <input aria-label="Buscar código o pieza" placeholder="Buscar código o pieza" type="search" value={search}
          onChange={event => { setSearch(event.target.value); setEdit(null) }} />
      </label>}
    </div>

    {readError && <div className="production-day__notice"><ApiErrorNotice error={readError} />
      <button type="button" className="button button--secondary" onClick={() => setReload(value => value + 1)}>Reintentar</button></div>}
    {error && <div className="production-day__notice"><ApiErrorNotice error={error} />
      <button type="button" className="button button--secondary" onClick={() => setReload(value => value + 1)}>Recargar jornada</button></div>}
    {(stale || Boolean(data?.reconciliation.length)) && <p className="production-day__notice" role="alert">
      {stale ? 'El avance base cambió. Retira el borrador de este lote antes de volver a registrar.'
        : 'El Excel cambió. Revisa y confirma la importación desde Gestionar producción.'}
    </p>}
    {!lotId && !readError && <EmptyState title="Sin packing lists" message="Crea un lote o importa el Excel para empezar."
      action={canEdit && <button type="button" className="button button--primary" onClick={event => onManage('new', event.currentTarget)}>Nuevo lote</button>} />}
    {lotId && !data && !readError && <SkeletonTable rows={6} />}
    {lotId && data && (!rows.length
      ? <EmptyState title={historical ? 'Sin avance en este corte' : 'El lote está vacío'} message={historical
        ? 'Elige otra fecha para consultar el avance de este lote.' : 'Importa el Excel desde Gestionar producción para cargar los códigos.'} />
      : <>
        {summary && <div className="production-day__summary"><PackingProgressBars summary={summary} report compact /></div>}
        <h2 className="production-day__table-title">Avance por código</h2>
        {visible.length ? <div className="production-day__scroll" role="region" aria-label="Avance por código" tabIndex={0}>
          <table className="production-day__table" data-extra-states={columns.length > 4 || undefined}>
            <thead><tr><th scope="col">Código</th><th scope="col">Descripción</th><th scope="col">Ubicación</th><th scope="col">Total</th>
              {columns.map(state => <th scope="col" key={state}>{stateLabels[state]}</th>)}<th scope="col">Acción</th>
            </tr></thead>
            <tbody>{visible.map(row => {
              const editing = active?.id === row.id
              return <Fragment key={row.id}>
                <tr className={editing ? 'is-editing' : undefined}>
                  <th scope="row">{row.code}</th><td>{row.description || '—'}</td><td>{row.location || '—'}</td><td>{row.quantity}</td>
                  {columns.map(state => <td key={state}>{row.counts[state] > 0
                    ? <span className={`production-day__quantity production-day__quantity--${state}`}>{row.counts[state]}</span> : '—'}</td>)}
                  <td className="production-day__row-actions">
                    {editable && !editing && <button type="button" className="button button--secondary" aria-label={`Editar ${row.code}`}
                      disabled={!states.some(state => row.counts[state] > 0 && productionTransitions[state].length)}
                      onClick={() => editRow(row)}><Icon name="edit" />Editar</button>}
                    {canAssign && canEdit && !historical && <button type="button" className="button button--secondary"
                      aria-label={`Asignar personal a ${row.code}`} disabled={busy || refreshing} onClick={event => openPersonnel(row, event.currentTarget)}>
                      <Icon name="people" />{editing ? 'Asignar personal' : 'Personal'}
                    </button>}
                  </td>
                </tr>
                {editing && edit && editable && <tr className="production-day__editor-row">
                  <td colSpan={5 + columns.length}><form className="production-day__editor" onSubmit={apply}>
                    <strong>Mover piezas</strong>
                    <label>Desde<select value={edit.from} onChange={event => {
                      const from = event.target.value as PieceState
                      setEdit({ ...edit, from, to: productionTransitions[from][0], quantity: '1' })
                    }}>{states.filter(state => row.counts[state] && productionTransitions[state].length)
                      .map(state => <option value={state} key={state}>{stateLabels[state]}</option>)}</select></label>
                    <label>Hacia<select value={edit.to} onChange={event => setEdit({ ...edit, to: event.target.value as PieceState })}>
                      {productionTransitions[edit.from].map(state => <option value={state} key={state}>{stateLabels[state]}</option>)}
                    </select></label>
                    <label>Cantidad<input type="number" min={1} max={row.counts[edit.from]} step={1} inputMode="numeric" value={edit.quantity}
                      onChange={event => setEdit({ ...edit, quantity: event.target.value })} /></label>
                    <div className="production-day__edit-actions">
                      <button type="submit" className="button button--secondary" disabled={invalidMove}>Aplicar</button>
                      <button type="button" className="button production-day__quiet" onClick={() => setEdit(null)}>Cancelar</button>
                    </div>
                    {edit.from === 'pending' && <small>Desde Pendiente: Habilitado o En proceso</small>}
                  </form></td>
                </tr>}
              </Fragment>
            })}</tbody>
          </table>
        </div> : <p className="production-day__notice" role="status">No hay códigos que coincidan con la búsqueda.</p>}
      </>)}

    <footer className="production-day__footer">
      <p role="status">{currentDay?.closed_at ? `Cierre confirmado · ${clock.format(new Date(currentDay.closed_at))}`
        : pending.length ? `${pending.length} ${pending.length === 1 ? 'movimiento sin guardar' : 'movimientos sin guardar'}`
          : draftCount && currentDay?.updated_at ? `Borrador guardado · ${clock.format(new Date(currentDay.updated_at))}`
            : historical ? 'Consulta del avance confirmado' : ''}</p>
      {canEdit && !historical && <div className="production-day__footer-actions">
        {pending.length > 0 && <button type="button" className="button production-day__quiet" disabled={busy}
          onClick={event => setDiscardTrigger(event.currentTarget)}>Descartar cambios</button>}
        {saved && !pending.length && <button type="button" className="button production-day__quiet" disabled={busy}
          onClick={event => setDiscardTrigger(event.currentTarget)}>Retirar borrador</button>}
        <button type="button" className="button button--secondary production-day__save" disabled={!editable || !pending.length}
          onClick={() => void change('save')}>{busy ? 'Guardando…' : 'Guardar borrador'}</button>
        <button type="button" className="button button--primary production-day__close" disabled={!canClose}
          onClick={event => setCloseTrigger(event.currentTarget)}>Cerrar jornada</button>
      </div>}
    </footer>
    {closeTrigger && <Modal label="Cerrar jornada" onClose={() => setCloseTrigger(null)} returnFocus={closeTrigger} busy={busy}>
      <div className="production-day__dialog">
        <h3>Cerrar jornada del {dateLabel(date)}</h3>
        <p>{draftCount ? `${draftMoves} ${draftMoves === 1 ? 'movimiento guardado' : 'movimientos guardados'} en ${draftCount} ${draftCount === 1 ? 'lote' : 'lotes'}.` : 'Jornada sin movimientos nuevos.'} Se publicará el corte de los lotes de esta OT.</p>
        {draftCount > 0 && <ul>{Object.entries(currentDay?.drafts ?? {}).map(([id, item]) => <li key={id}>
          {workspace.packing_lists.find(lot => String(lot.id) === id)?.name ?? `Lote ${id}`} · {item.moves.length} {item.moves.length === 1 ? 'movimiento' : 'movimientos'}
        </li>)}</ul>}
        <div><button type="button" className="button button--secondary" disabled={busy} onClick={() => setCloseTrigger(null)}>Cancelar</button>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void change('close')}>Confirmar cierre</button></div>
      </div>
    </Modal>}
    {discardTrigger && <Modal label="Descartar cambios de la jornada" onClose={() => setDiscardTrigger(null)} returnFocus={discardTrigger} busy={busy}>
      <div className="production-day__dialog">
        <h3>{pending.length ? 'Descartar cambios sin guardar' : 'Retirar borrador del lote'}</h3>
        <p>{pending.length ? 'Se recuperará la última versión guardada del lote.' : 'Se retirarán los movimientos del borrador de este lote para la fecha seleccionada.'}</p>
        <div><button type="button" className="button button--secondary" disabled={busy} onClick={() => setDiscardTrigger(null)}>Cancelar</button>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => {
            if (pending.length) { setPending([]); setEdit(null); setDiscardTrigger(null) }
            else void change('discard')
          }}>Confirmar</button></div>
      </div>
    </Modal>}
    {personSelection && <Modal label={`Personal · ${personSelection.code}`} onClose={() => setPersonSelection(null)} returnFocus={personSelection.trigger}>
      <div className="production-day__dialog">
        <h3>Asignar personal · {personSelection.code}</h3>
        {processOptions.length > 0 ? <label>Proceso<select value={processId} onChange={event => setProcessId(event.target.value)}>
          {processOptions.map(process => <option value={String(process.progress_id)} key={process.progress_id}>{process.name}</option>)}
        </select></label> : <p>Este código necesita un proceso activo. Configura la ruta de fabricación y vuelve a intentarlo.</p>}
        <div><button type="button" className="button button--secondary" onClick={() => setPersonSelection(null)}>Cerrar</button>
          {processOptions.length ? <button type="button" className="button button--primary" disabled={!selectedProcess} onClick={openProcess}>Continuar</button>
            : workspace.capabilities.configure_route && <button type="button" className="button button--secondary" disabled={!!pending.length}
              onClick={() => { onManage('route', personSelection.trigger); setPersonSelection(null) }}>Configurar ruta</button>}</div>
      </div>
    </Modal>}
    {execution && <ExecutionModal target={execution.target} returnFocus={execution.trigger} assignOnOpen
      onChanged={onExecutionChanged} onClose={handleExecutionClose} />}
  </section>
}
