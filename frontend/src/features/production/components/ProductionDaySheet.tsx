import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useBeforeUnload } from 'react-router-dom'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../../shared/ui/PageState'
import { useCan } from '../../../shared/session'
import {
  changeProductionDay, getPackingProgress, getProductionDay, movesToReach, plantDate, previewProductionMoves,
  productionTransitions, savePackingProgress, stateLabels, summarizeDraft, type PackingProgress, type PieceState,
  type ProductionDay, type ProductionMove, type ProgressRow,
  changeLotCodeQuantity,
} from '../packingProgress'
import type { ProductionOrderComponent, ProductionOrderWorkspace } from '../types'
import { archivePackingList, deletePackingList } from '../api'
import { ExecutionModal } from './ExecutionModal'
import { SharedProgressTable } from './SharedProgressTable'
import type { ProductionExecutionTarget } from './OperationalMatrix'
import { PackingProgressBars } from './PackingProgressBars'
import '../packing-progress.css'
import '../production-day.css'

const states: PieceState[] = ['pending', 'enabled', 'process', 'ready', 'galvanized', 'complete']
// Orden y abreviaturas del informe de avance (TSM-PR-FOR-01).
const sheetStates: PieceState[] = ['enabled', 'process', 'pending', 'ready', 'galvanized', 'complete']
const sheetHeadings: Record<PieceState, string> = { enabled: 'HAB.', process: 'PROC.', pending: 'PEND.', ready: 'LISTO', galvanized: 'GALV.', complete: 'COMP.' }
// Referencia tenue dentro de cada celda vacía: al bajar por la hoja se sigue sabiendo qué columna es.
const sheetHints: Record<PieceState, string> = { enabled: 'Hab.', process: 'Proc.', pending: 'Pend.', ready: 'Listo', galvanized: 'Galv.', complete: 'Comp.' }
const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })
const dateLabel = (value: string) => value.split('-').reverse().join('/')
const lotLabel = (value: string) => value.replace(/^lote (\d+)$/i, 'Lote $1')

type Edit = { id: string; from: PieceState; to: PieceState; quantity: string }
type PersonSelection = { component: ProductionOrderComponent | undefined; code: string; trigger: HTMLButtonElement }

function useCompact(query = '(max-width: 720px)') {
  const read = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [matches, setMatches] = useState(read)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const list = window.matchMedia(query)
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [query])
  return matches
}

interface Props {
  workspace: ProductionOrderWorkspace
  /** Gestionar producción: lotes, Excel, rutas, personal y quitar códigos. */
  canEdit: boolean
  /** Registrar el avance diario: mover piezas, guardar borrador y guardar el día. */
  canRecord: boolean
  refreshing: boolean
  refreshKey: number
  activityAction?: ReactNode
  onSelect: (id: number) => void
  onManage: (mode: 'new' | 'lists' | 'route' | 'share', trigger: HTMLElement) => void
  onChanged?: () => void
  /** Un lote se borró o archivó: recarga el espacio y, si se indica, selecciona otro lote. */
  onLotsChanged?: (selectedId?: number) => void
  onExecutionChanged: () => void
}

export function ProductionDaySheet({
  workspace, canEdit, canRecord, refreshing, refreshKey, activityAction,
  onSelect, onManage, onChanged, onLotsChanged, onExecutionChanged,
}: Props) {
  const order = workspace.order
  const lotId = workspace.selected_packing_list?.id
  const canAssign = useCan('production.personnel.assign')
  // Corregir un lote ya creado (eliminar códigos, cambiar piezas, eliminar el lote) es sólo del administrador.
  const canCorrect = useCan('production.lot.correct')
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
  const [removal, setRemoval] = useState<{ row: ProgressRow; trigger: HTMLButtonElement } | null>(null)
  const [quantityEdit, setQuantityEdit] = useState<{ row: ProgressRow; trigger: HTMLButtonElement; value: string; note: string } | null>(null)
  const compact = useCompact()
  const [cellNotice, setCellNotice] = useState('')
  const handleExecutionClose = useCallback(() => setExecution(null), [])
  const sheetRef = useRef<HTMLElement>(null)
  const [lotRemoval, setLotRemoval] = useState<{ lot: ProductionOrderWorkspace['packing_lists'][number]; trigger: HTMLElement } | null>(null)
  const [editTrigger, setEditTrigger] = useState<HTMLElement | null>(null)

  // Los menús desplegables (lote y «Gestionar producción») se cierran al hacer clic
  // o tocar fuera, o con Escape.
  useEffect(() => {
    const openMenus = () => Array.from(sheetRef.current?.querySelectorAll<HTMLDetailsElement>('details.production-day__menu-host[open]') ?? [])
    function onPointer(event: PointerEvent) {
      for (const menu of openMenus()) if (!menu.contains(event.target as Node)) menu.removeAttribute('open')
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      for (const menu of openMenus()) {
        menu.removeAttribute('open')
        menu.querySelector('summary')?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [])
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
  const editable = Boolean(lotId && data && queryReady && canRecord && !historical && !busy && !refreshing
    && !stale && preview && !data.reconciliation.length)
  const draftCount = Object.keys(currentDay?.drafts ?? {}).length
  const draftMoves = Object.values(currentDay?.drafts ?? {}).reduce((sum, item) => sum + item.moves.length, 0)
  const active = edit ? rows.find(row => row.id === edit.id) : undefined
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

  function editRow(row: ProgressRow, trigger?: HTMLElement) {
    const from = states.find(state => row.counts[state] > 0 && productionTransitions[state].length)
    if (!from) return
    setEditTrigger(trigger ?? null)
    setEdit({ id: row.id, from, to: productionTransitions[from][0], quantity: '1' })
  }

  function apply(event: FormEvent) {
    event.preventDefault()
    if (!edit || !editable || !active) return
    const move = { ...edit, quantity: Number(edit.quantity) }
    if (!previewProductionMoves([active], [move])) return
    setEdit(null)
    setError(null)
    // En el celular cada ítem se guarda en el borrador apenas se aplica.
    if (compact) { void change('save', [move]); return }
    setPending(previous => [...previous, move])
  }

  async function change(action: 'save' | 'close' | 'discard', extra: ProductionMove[] = []) {
    if (!currentDay || !canRecord || busy || !lotId || historical) return
    if (action === 'save' && (!data || !editable || (!pending.length && !extra.length))) return
    if (action === 'close' && pending.length) return
    setError(null)
    setBusy(true)
    try {
      const { data: next } = await changeProductionDay(order.id, currentDay, action === 'save' && data
        ? { action, packing_id: lotId, base_version: data.version, packing_version: data.current_packing_version,
          moves: [...(saved?.moves ?? []), ...pending, ...extra] }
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
      // Si falla el guardado automático del ítem, el movimiento queda pendiente para reintentar.
      if (extra.length) setPending(previous => [...previous, ...extra])
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar la jornada.'))
      if (action === 'close') setCloseTrigger(null)
      if (action === 'discard') setDiscardTrigger(null)
    } finally { setBusy(false) }
  }

  // Quitar un código del control (p. ej. elementos de logística que no se fabrican):
  // deja de contar en piezas, kilos y porcentajes, y queda en el historial del lote.
  const canRemove = Boolean(canCorrect && data?.initialized && !historical && !busy && !refreshing
    && !pending.length && !saved && !stale && !data?.reconciliation.length && rows.length > 1)
  const removeHint = pending.length || saved ? 'Guarda el avance del día o retira el borrador antes de eliminar códigos.'
    : rows.length <= 1 ? 'El lote necesita al menos un código.' : undefined

  async function removeRow() {
    if (!removal || !data || !lotId) return
    setBusy(true); setError(null)
    try {
      await savePackingProgress(order.id, lotId, {
        action: 'reconcile', expected_version: data.version, packing_version: data.current_packing_version,
        date, confirmed: true, retry_key: crypto.randomUUID(),
        observation: `Eliminado del control: ${removal.row.code} (no se fabrica).`,
        rows: [{ id: removal.row.id, included: false }],
      })
      setRemoval(null); setEdit(null); setReload(value => value + 1); onChanged?.()
    } catch (reason) {
      setRemoval(null)
      setError(reason instanceof Error ? reason : new Error('No se pudo eliminar el código.'))
    } finally { setBusy(false) }
  }

  // Cambiar las piezas de un código: no puede bajar de lo que ya tiene avance.
  const canChangeQuantity = Boolean(canCorrect && data?.initialized && !historical && !busy && !refreshing
    && !pending.length && !saved && !stale && !data?.reconciliation.length)
  const quantityHint = pending.length || saved ? 'Guarda el avance del día o retira el borrador antes de cambiar las piezas.' : undefined

  async function changeQuantity() {
    if (!quantityEdit || !data || !lotId) return
    const value = Number(quantityEdit.value)
    setBusy(true); setError(null)
    try {
      await changeLotCodeQuantity(order.id, lotId, quantityEdit.row.id, {
        quantity: value, expected_quantity: quantityEdit.row.quantity, observation: quantityEdit.note.trim() || undefined,
      })
      setQuantityEdit(null); setEdit(null); setReload(current => current + 1); onChanged?.()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo cambiar la cantidad.'))
      setQuantityEdit(null)
    } finally { setBusy(false) }
  }

  function setQuantity(row: ProgressRow, value: number) {
    if (!edit) return
    const max = row.counts[edit.from]
    setEdit({ ...edit, quantity: String(Math.min(max, Math.max(1, value))) })
  }

  // En el celular, quien registra avance (planta, oficina o admin) escribe en la celda y se guarda al salir.
  const cellEntry = compact && canRecord

  function commitCell(row: ProgressRow, state: PieceState, input: HTMLInputElement) {
    const raw = input.value.trim()
    const target = raw === '' ? row.counts[state] : Number(raw)
    const moves = movesToReach(row, state, target)
    if (typeof moves === 'string') {
      setCellNotice(moves)
      input.value = row.counts[state] ? String(row.counts[state]) : ''
      return
    }
    setCellNotice('')
    if (!moves.length) return
    if (!previewProductionMoves([row], moves)) { setCellNotice(`${row.code}: ese avance no es válido.`); return }
    void change('save', moves)
  }

  function chooseLot(id: number, trigger: HTMLElement) {
    trigger.closest('details')?.removeAttribute('open')
    if (id === lotId || refreshing || busy || pending.length) return
    setEdit(null); setSearch(''); setError(null); onSelect(id)
  }

  // Eliminar un lote: si está vacío se borra; si tiene códigos se archiva (deja de verse
  // y de contar en el avance de la OT, y su historial queda guardado).
  async function removeLot() {
    if (!lotRemoval) return
    const { lot } = lotRemoval
    setBusy(true); setError(null)
    try {
      if (lot.component_count > 0) await archivePackingList(lot.id)
      else await deletePackingList(lot.id, lot.version)
      setLotRemoval(null)
      const next = lot.id === lotId ? workspace.packing_lists.find(item => item.id !== lot.id)?.id : lotId
      onLotsChanged?.(next)
      onChanged?.()
    } catch (reason) {
      setLotRemoval(null)
      setError(reason instanceof Error ? reason : new Error('No se pudo eliminar el lote.'))
    } finally { setBusy(false) }
  }

  function moveEditor(row: ProgressRow) {
    if (!edit) return null
    return <form className="production-card__editor" onSubmit={apply}>
      <fieldset><legend>¿Desde qué estado?</legend><div className="production-chips">
        {states.filter(state => row.counts[state] && productionTransitions[state].length).map(state =>
          <button type="button" key={state} aria-pressed={edit.from === state}
            onClick={() => setEdit({ ...edit, from: state, to: productionTransitions[state][0], quantity: '1' })}>
            {stateLabels[state]} <b>{row.counts[state]}</b></button>)}
      </div></fieldset>
      <fieldset><legend>¿Hacia qué estado?</legend><div className="production-chips">
        {productionTransitions[edit.from].map(state => <button type="button" key={state} aria-pressed={edit.to === state}
          onClick={() => setEdit({ ...edit, to: state })}>{stateLabels[state]}</button>)}
      </div></fieldset>
      <fieldset><legend>¿Cuántas piezas?</legend><div className="production-stepper">
        <button type="button" aria-label="Una pieza menos" disabled={Number(edit.quantity) <= 1}
          onClick={() => setQuantity(row, Number(edit.quantity) - 1)}>−</button>
        <input type="number" aria-label="Cantidad" min={1} max={row.counts[edit.from]} step={1} inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
          value={edit.quantity} onChange={event => setEdit({ ...edit, quantity: event.target.value })} />
        <button type="button" aria-label="Una pieza más" disabled={Number(edit.quantity) >= row.counts[edit.from]}
          onClick={() => setQuantity(row, Number(edit.quantity) + 1)}>+</button>
        <button type="button" className="production-stepper__all" onClick={() => setQuantity(row, row.counts[edit.from])}>
          Todas ({row.counts[edit.from]})</button>
      </div></fieldset>
      {edit.from === 'pending' && <small className="production-card__hint">Desde Pendiente pasan a Habilitado o En proceso.</small>}
      <div className="production-card__editor-actions">
        <button type="button" className="button button--secondary" onClick={() => setEdit(null)}>Cancelar</button>
        <button type="submit" className="button button--primary" disabled={invalidMove}>Aplicar</button>
      </div>
    </form>
  }

  function rowActions(row: ProgressRow) {
    return <div className="production-day__row-actions">
      {editable && <button type="button" className="button button--secondary" aria-label={`Editar ${row.code}`}
        disabled={!states.some(state => row.counts[state] > 0 && productionTransitions[state].length)}
        onClick={event => editRow(row, event.currentTarget)}><Icon name="edit" />Editar</button>}
      {canAssign && canEdit && !historical && <button type="button" className="button button--secondary production-day__icon-action"
        aria-label={`Asignar personal a ${row.code}`} title="Asignar personal" disabled={busy || refreshing} onClick={event => openPersonnel(row, event.currentTarget)}>
        <Icon name="people" />Personal
      </button>}
      {canCorrect && !historical && <button type="button" className="button button--secondary production-day__icon-action"
        aria-label={`Cambiar piezas de ${row.code}`} title={quantityHint || 'Cambiar piezas del código'} disabled={!canChangeQuantity}
        onClick={event => setQuantityEdit({ row, trigger: event.currentTarget, value: String(row.quantity), note: '' })}><Icon name="subtract" />Piezas</button>}
      {canCorrect && !historical && <button type="button" className="button button--secondary production-day__remove production-day__icon-action"
        aria-label={`Eliminar ${row.code}`} title={removeHint || 'Eliminar código'} disabled={!canRemove}
        onClick={event => setRemoval({ row, trigger: event.currentTarget })}><Icon name="trash" />Eliminar</button>}
    </div>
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
  const canClose = canRecord && currentDay && !historical && !busy && !refreshing && !pending.length
    && !stale && !data?.reconciliation.length && workspace.packing_lists.some(lot => lot.component_count > 0)

  return <section ref={sheetRef} className="production-day" aria-labelledby="domain-order-title">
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
      {workspace.packing_lists.length > 0 && <details className="production-day__manage production-day__menu-host production-day__lots">
        <summary className="button button--secondary" aria-label={`Lote: ${lotLabel(workspace.selected_packing_list?.name ?? '')}`}>
          <span>{lotLabel(workspace.selected_packing_list?.name ?? 'Elegir lote')}</span><Icon name="chevronDown" />
        </summary>
        <div className="production-day__menu" role="group" aria-label="Lotes">
          {workspace.packing_lists.map(lot => <div key={lot.id} className="production-day__lot">
            <button type="button" aria-current={lot.id === lotId || undefined} disabled={refreshing || busy || !!pending.length}
              onClick={event => chooseLot(lot.id, event.currentTarget)}>
              <span>{lotLabel(lot.name)}</span><small>{lot.component_count} {lot.component_count === 1 ? 'código' : 'códigos'}</small>
            </button>
            {canCorrect && <button type="button" className="production-day__lot-delete" aria-label={`Eliminar lote ${lotLabel(lot.name)}`}
              disabled={refreshing || busy || !!pending.length}
              onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); setLotRemoval({ lot, trigger: event.currentTarget.closest('details')?.querySelector('summary') ?? event.currentTarget }) }}>
              <Icon name="trash" /></button>}
          </div>)}
        </div>
      </details>}
      {canEdit && <details className="production-day__manage production-day__menu-host">
        <summary className="button button--secondary"><Icon name="folder" />Gestionar producción<Icon name="chevronDown" /></summary>
        <div className="production-day__menu">
          <button type="button" disabled={busy || !!pending.length} onClick={event => manage('new', event.currentTarget)}>Nuevo lote</button>
          <button type="button" disabled={busy || !!pending.length} onClick={event => manage('lists', event.currentTarget)}>Importar Excel o gestionar lotes</button>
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
        {summary && <div className="production-day__summary"><PackingProgressBars summary={summary} report compact allStates hideCoverage /></div>}
        <h2 className="production-day__table-title">Avance por código</h2>
        {compact && cellEntry && editable && visible.length > 0 && <p className={`production-mobile__hint${cellNotice ? ' is-error' : ''}`}
          role={cellNotice ? 'alert' : 'status'}>{cellNotice || 'Toca una celda y escribe cuántas piezas hay en ese estado. Se guarda al salir de la celda.'}</p>}
        {visible.length && compact ? <div className="production-mobile" role="region" aria-label="Avance por código">
          <table className="production-mobile__table">
            <thead><tr>
              <th scope="col">Código</th><th scope="col">Cant.</th>
              {sheetStates.map(state => <th scope="col" key={state}><abbr title={stateLabels[state]}>{sheetHeadings[state]}</abbr></th>)}
            </tr></thead>
            <tbody>{visible.map(row => <tr key={row.id} className={active?.id === row.id ? 'is-editing' : undefined}>
              <th scope="row">{editable && canEdit && states.some(state => row.counts[state] > 0 && productionTransitions[state].length)
                ? <button type="button" aria-label={`Editar ${row.code}`} onClick={event => editRow(row, event.currentTarget)}>
                  <b>{row.code}</b><small>{row.description || row.location || '–'}</small></button>
                : <span><b>{row.code}</b><small>{row.description || row.location || '–'}</small></span>}</th>
              <td>{row.quantity}</td>
              {sheetStates.map(state => cellEntry && editable && state !== 'pending'
                ? <td key={state} className={`production-mobile__entry${row.counts[state] > 0 ? ` production-mobile__cell--${state}` : ''}`}>
                  <input key={`${row.id}:${state}:${row.counts[state]}`} type="number" inputMode="numeric" pattern="[0-9]*"
                    min={row.counts[state]} max={row.quantity} step={1} placeholder={sheetHints[state]} enterKeyHint="done"
                    aria-label={`${stateLabels[state]} ${row.code}`} defaultValue={row.counts[state] || ''} disabled={busy}
                    onFocus={event => event.currentTarget.select()}
                    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                    onBlur={event => commitCell(row, state, event.currentTarget)} />
                </td>
                : <td key={state} className={row.counts[state] > 0 ? `production-mobile__cell--${state}` : undefined}
                  aria-label={`${stateLabels[state]} ${row.code}: ${row.counts[state]}`}>{row.counts[state]
                    || <span className="production-mobile__ghost" aria-hidden="true">{sheetHints[state]}</span>}</td>)}
            </tr>)}</tbody>
            {summary && !term && <tfoot><tr>
              <th scope="row">Total</th><td>{summary.quantity}</td>
              {sheetStates.map(state => <td key={state}>{summary.states[state].quantity}</td>)}
            </tr></tfoot>}
          </table>
        </div> : visible.length ? <div className="production-day__sheet">
          <SharedProgressTable rows={visible} structures={data.structures ?? undefined} totals={term ? undefined : summary ?? undefined}
            showStatus={false} grouped action={rowActions} />
        </div> : <p className="production-day__notice" role="status">No hay códigos que coincidan con la búsqueda.</p>}
      </>)}

    <footer className={`production-day__footer${compact ? ' is-compact' : ''}`}>
      <p role="status">{currentDay?.closed_at ? `Avance del día guardado · ${clock.format(new Date(currentDay.closed_at))}`
        : pending.length ? `${pending.length} ${pending.length === 1 ? 'movimiento sin guardar' : 'movimientos sin guardar'}`
          : draftCount && currentDay?.updated_at ? `Borrador guardado · ${clock.format(new Date(currentDay.updated_at))}`
            : historical ? 'Consulta del avance confirmado' : ''}</p>
      {canRecord && !historical && <div className="production-day__footer-actions">
        {pending.length > 0 && <button type="button" className="button production-day__quiet" disabled={busy}
          onClick={event => setDiscardTrigger(event.currentTarget)}>Descartar cambios</button>}
        {saved && !pending.length && <button type="button" className="button production-day__quiet" disabled={busy}
          onClick={event => setDiscardTrigger(event.currentTarget)}>Retirar borrador</button>}
        <button type="button" className="button button--secondary production-day__save" disabled={!editable || !pending.length}
          onClick={() => void change('save')}>{busy ? 'Guardando…' : 'Guardar borrador'}</button>
        <button type="button" className="button button--primary production-day__close" disabled={!canClose}
          onClick={event => setCloseTrigger(event.currentTarget)}>Guardar avance del día</button>
      </div>}
    </footer>
    {closeTrigger && <Modal label="Guardar avance del día" onClose={() => setCloseTrigger(null)} returnFocus={closeTrigger} busy={busy}>
      <div className="production-day__dialog">
        <h3>Guardar avance del {dateLabel(date)}</h3>
        <p>{draftCount ? `${draftMoves} ${draftMoves === 1 ? 'movimiento guardado' : 'movimientos guardados'} en ${draftCount} ${draftCount === 1 ? 'lote' : 'lotes'}.` : 'Jornada sin movimientos nuevos.'} Se publicará el avance de los lotes de esta OT y la jornada quedará cerrada.</p>
        {draftCount > 0 && <ul>{Object.entries(currentDay?.drafts ?? {}).map(([id, item]) => <li key={id}>
          {workspace.packing_lists.find(lot => String(lot.id) === id)?.name ?? `Lote ${id}`} · {item.moves.length} {item.moves.length === 1 ? 'movimiento' : 'movimientos'}
        </li>)}</ul>}
        <div><button type="button" className="button button--secondary" disabled={busy} onClick={() => setCloseTrigger(null)}>Cancelar</button>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void change('close')}>Guardar avance</button></div>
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
    {active && edit && editable && <Modal label={`Registrar avance · ${active.code}`} onClose={() => setEdit(null)}
      returnFocus={editTrigger ?? undefined}>
      <div className={`production-day__dialog production-day__move-dialog${compact ? ' is-compact' : ''}`}>
        <h3>Registrar avance · {active.code}</h3>
        <p>{[active.description, active.location, active.profile].filter(Boolean).join(' · ')} · {active.quantity} {active.quantity === 1 ? 'pieza' : 'piezas'}</p>
        {moveEditor(active)}
        {compact && canEdit && !historical && <div className="production-day__move-extra">
          {canAssign && <button type="button" className="button button--secondary" aria-label={`Asignar personal a ${active.code}`}
            disabled={busy || refreshing} onClick={event => { const row = active; setEdit(null); openPersonnel(row, event.currentTarget) }}>
            <Icon name="people" />Personal</button>}
          {canCorrect && <button type="button" className="button button--secondary" aria-label={`Cambiar piezas de ${active.code}`}
            title={quantityHint} disabled={!canChangeQuantity}
            onClick={event => { const row = active; setEdit(null); setQuantityEdit({ row, trigger: event.currentTarget, value: String(row.quantity), note: '' }) }}>
            <Icon name="subtract" />Piezas</button>}
          {canCorrect && <button type="button" className="button button--secondary production-day__remove" aria-label={`Eliminar ${active.code}`}
            title={removeHint} disabled={!canRemove} onClick={event => { const row = active; setEdit(null); setRemoval({ row, trigger: event.currentTarget }) }}>
            <Icon name="trash" />Eliminar</button>}
        </div>}
      </div>
    </Modal>}
    {lotRemoval && <Modal label={`Eliminar lote ${lotLabel(lotRemoval.lot.name)}`} onClose={() => setLotRemoval(null)} returnFocus={lotRemoval.trigger} busy={busy}>
      <div className="production-day__dialog">
        <h3>Eliminar lote {lotLabel(lotRemoval.lot.name)}</h3>
        <p>{lotRemoval.lot.component_count > 0
          ? `Sus ${lotRemoval.lot.component_count} ${lotRemoval.lot.component_count === 1 ? 'código dejará' : 'códigos dejarán'} de verse y de contar en el avance de la OT. El historial del lote queda guardado.`
          : 'El lote está vacío y se borrará.'}</p>
        <div><button type="button" className="button button--secondary" disabled={busy} onClick={() => setLotRemoval(null)}>Cancelar</button>
          <button type="button" className="button button--primary production-day__remove-confirm" disabled={busy} onClick={() => void removeLot()}>
            {busy ? 'Eliminando…' : 'Eliminar lote'}</button></div>
      </div>
    </Modal>}
    {quantityEdit && (() => {
      const row = quantityEdit.row
      const advanced = row.quantity - row.counts.pending
      const value = Number(quantityEdit.value)
      const valid = Number.isInteger(value) && value >= Math.max(1, advanced) && value !== row.quantity
      const unit = row.weight ? Number(row.weight) / row.quantity : null
      return <Modal label={`Piezas de ${row.code}`} onClose={() => setQuantityEdit(null)} returnFocus={quantityEdit.trigger} busy={busy}>
        <form className="production-day__dialog production-day__quantity" onSubmit={event => { event.preventDefault(); if (valid) void changeQuantity() }}>
          <h3>Piezas de {row.code}</h3>
          <p>{row.description ? `${row.description} · ` : ''}Hoy tiene {row.quantity} {row.quantity === 1 ? 'pieza' : 'piezas'}
            {advanced > 0 ? `, ${advanced} con avance` : ''}.</p>
          <label className="field"><span>Nueva cantidad</span>
            <input type="number" inputMode="numeric" pattern="[0-9]*" min={Math.max(1, advanced)} step={1} autoFocus
              value={quantityEdit.value} onChange={event => setQuantityEdit({ ...quantityEdit, value: event.target.value })} /></label>
          <p className="field__hint">{advanced > 0
            ? `Puedes bajar hasta ${advanced}: las piezas con avance se conservan y sólo cambian las pendientes.`
            : 'Cambian las piezas pendientes del código.'}
            {valid && unit ? ` Peso nuevo: ${(unit * value).toLocaleString('es-PE', { maximumFractionDigits: 2 })} kg.` : ''}</p>
          <label className="field"><span>Motivo (opcional)</span>
            <input value={quantityEdit.note} maxLength={500} onChange={event => setQuantityEdit({ ...quantityEdit, note: event.target.value })} /></label>
          <div><button type="button" className="button button--secondary" disabled={busy} onClick={() => setQuantityEdit(null)}>Cancelar</button>
            <button type="submit" className="button button--primary" disabled={busy || !valid}>{busy ? 'Guardando…' : 'Guardar piezas'}</button></div>
        </form>
      </Modal>
    })()}
    {removal && <Modal label={`Eliminar ${removal.row.code}`} onClose={() => setRemoval(null)} returnFocus={removal.trigger} busy={busy}>
      <div className="production-day__dialog">
        <h3>Eliminar {removal.row.code}</h3>
        <p>{removal.row.description ? `${removal.row.description} · ` : ''}{removal.row.quantity} {removal.row.quantity === 1 ? 'pieza' : 'piezas'}{removal.row.weight ? ` · ${removal.row.weight} kg` : ''}.</p>
        <p>Dejará de contar en las piezas, los kilos y los porcentajes de este lote. Úsalo para elementos que no se fabrican, como los de logística. Queda anotado en el historial del lote.</p>
        <div><button type="button" className="button button--secondary" disabled={busy} onClick={() => setRemoval(null)}>Cancelar</button>
          <button type="button" className="button button--primary production-day__remove-confirm" disabled={busy} onClick={() => void removeRow()}>
            {busy ? 'Eliminando…' : 'Eliminar'}</button></div>
      </div>
    </Modal>}
    {execution && <ExecutionModal target={execution.target} returnFocus={execution.trigger} assignOnOpen
      onChanged={onExecutionChanged} onClose={handleExecutionClose} />}
  </section>
}
