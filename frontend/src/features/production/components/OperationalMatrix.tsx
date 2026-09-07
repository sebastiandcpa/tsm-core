import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../../shared/ui/Icon'
import type { ProductionOrderComponent, ProductionOrderWorkspace } from '../types'
import { processIdentity } from '../../../shared/ui/processIdentity'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })

export interface ProductionExecutionTarget {
  orderId: number
  packingListId: number | null
  componentId: number
  componentCode: string
  progressId: number
  processCode: string
  processName: string
}

interface OperationalMatrixProps {
  orderId: number
  packingListId: number | null
  processColumns: ProductionOrderWorkspace['process_columns']
  components: ProductionOrderComponent[]
  emptyMessage: string
  canEdit: boolean
  onExecute?: (target: ProductionExecutionTarget) => void
}

interface OpenActionMenu {
  component: ProductionOrderComponent
  left: number
  top: number
  trigger: HTMLButtonElement
}

function progressState(progress: number | null): string {
  if (progress === null) return 'is-empty'
  if (progress >= 99.95) return 'is-complete'
  if (progress > 0) return 'is-progress'
  return 'is-zero'
}

// Historical production matrix: two sticky header levels (process group with its
// identity rule + Prog / Real / % Av fields), frozen element identity block on
// the left and the dark authoritative TOTAL column pinned to the right.
export function OperationalMatrix({
  orderId,
  packingListId,
  processColumns,
  components,
  emptyMessage,
  canEdit,
  onExecute,
}: OperationalMatrixProps) {
  const [focusMode, setFocusMode] = useState(false)
  const [query, setQuery] = useState('')
  const [actionMenu, setActionMenu] = useState<OpenActionMenu | null>(null)
  const actionMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!focusMode) return
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setFocusMode(false)
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [focusMode])

  useEffect(() => {
    if (!actionMenu) return
    const close = (event: Event) => {
      const target = event.target
      if (target instanceof Node && (actionMenuRef.current?.contains(target) || actionMenu.trigger.contains(target))) return
      setActionMenu(null)
    }
    const closeForScroll = () => setActionMenu(null)
    const closeForEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setActionMenu(null)
      actionMenu.trigger.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', closeForEscape)
    window.addEventListener('resize', closeForScroll)
    window.addEventListener('scroll', closeForScroll, true)
    actionMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', closeForEscape)
      window.removeEventListener('resize', closeForScroll)
      window.removeEventListener('scroll', closeForScroll, true)
    }
  }, [actionMenu])

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return components
    return components.filter((component) => (
      component.code.toLowerCase().includes(needle)
      || (component.description || '').toLowerCase().includes(needle)
    ))
  }, [components, query])

  const cellsByComponent = useMemo(() => new Map(
    components.map((component) => [
      component.id,
      new Map(component.processes.map((process) => [process.code, process])),
    ]),
  ), [components])

  const unweighted = useMemo(
    () => components.filter((component) => component.total_weight_kg === null).length,
    [components],
  )

  const identityByProcess = useMemo(
    () => new Map(processColumns.map((process) => [process.code, processIdentity(process.code, process.name)])),
    [processColumns],
  )

  function executionTarget(
    component: ProductionOrderComponent,
    cell: ProductionOrderComponent['processes'][number],
  ): ProductionExecutionTarget | null {
    if (cell.progress_id === null || cell.progress_id === undefined) return null
    return {
      orderId,
      packingListId,
      componentId: component.id,
      componentCode: component.code,
      progressId: cell.progress_id,
      processCode: cell.code,
      processName: cell.name,
    }
  }

  function openActionMenu(event: ReactMouseEvent<HTMLButtonElement>, component: ProductionOrderComponent) {
    if (actionMenu?.component.id === component.id) {
      setActionMenu(null)
      return
    }
    const trigger = event.currentTarget
    const rect = trigger.getBoundingClientRect()
    const width = 224
    const editableProcesses = component.processes.filter((cell) => cell.progress_id !== null && cell.progress_id !== undefined)
    const height = Math.min(editableProcesses.length, 8) * 34 + 42
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    const top = rect.bottom + height <= window.innerHeight - 8
      ? rect.bottom + 4
      : Math.max(8, rect.top - height - 4)
    setActionMenu({ component, left, top, trigger })
  }

  function execute(target: ProductionExecutionTarget) {
    setActionMenu(null)
    setFocusMode(false)
    onExecute?.(target)
  }

  function navigateActionMenu(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(actionMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    if (items.length === 0) return
    event.preventDefault()
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : event.key === 'ArrowUp'
          ? (current <= 0 ? items.length - 1 : current - 1)
          : (current + 1) % items.length
    items[next]?.focus()
  }

  const editableAction = canEdit && !!onExecute

  return (
    <section className={`operational-matrix ${focusMode ? 'is-focus-mode' : ''}`} aria-label="Matriz operativa de producción">
      <div className="operational-matrix__toolbar">
        <div className="operational-matrix__context">
          <label className="matrix-search">
            <Icon name="search" />
            <input
              type="text"
              value={query}
              placeholder="Buscar elemento"
              aria-label="Buscar elemento por marca o descripción"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="matrix-counters">
            <span className="matrix-count">
              {query.trim() ? `${rows.length} de ${components.length} elementos` : `${components.length} elementos`}
            </span>
            <span className="matrix-count">{processColumns.length} procesos</span>
            {unweighted > 0 && (
              <span className="matrix-count is-warning" title="Elementos sin peso registrado">
                <Icon name="warning" /> {unweighted} sin peso
              </span>
            )}
          </div>
        </div>
        <div className="operational-matrix__actions">
          <button
            type="button"
            className="matrix-icon-button"
            onClick={() => setFocusMode((value) => !value)}
            aria-pressed={focusMode}
            title={focusMode ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'}
            aria-label={focusMode ? 'Salir de pantalla completa' : 'Pantalla completa'}
          >
            <Icon name={focusMode ? 'close' : 'external'} />
          </button>
        </div>
      </div>

      <div className="production-matrix-scroll" tabIndex={0} aria-label="Matriz de producción con desplazamiento interno">
        <table className="production-matrix">
          <thead>
            <tr>
              <th className="matrix-group matrix-group--identity" colSpan={6} scope="colgroup">Inf. general del elemento</th>
              {processColumns.map((process) => (
                <th
                  key={process.code}
                  className="matrix-group matrix-group--process"
                  colSpan={3}
                  scope="colgroup"
                  style={{ '--process-accent': identityByProcess.get(process.code)?.accent } as CSSProperties}
                >
                  {process.name}
                </th>
              ))}
              {editableAction && <th className="matrix-col-actions" rowSpan={2} scope="col"><span className="sr-only">Acciones</span><Icon name="more" /></th>}
              <th className="matrix-col-total" rowSpan={2} scope="col"><span>Avance</span><strong>Total</strong></th>
            </tr>
            <tr>
              <th className="matrix-col-marca" scope="col">Marca</th>
              <th className="matrix-col-cant" scope="col">Cant</th>
              <th className="matrix-col-desc" scope="col">Descripción</th>
              <th className="matrix-col-long" scope="col">Long mm</th>
              <th className="matrix-col-weight" scope="col">Peso U. kg</th>
              <th className="matrix-col-weight matrix-col-weight--total" scope="col">Peso T. kg</th>
              {processColumns.map((process) => (
                <Fragment key={process.code}>
                  <th className="matrix-field" scope="col">Prog</th>
                  <th className="matrix-field matrix-field--real" scope="col">Real</th>
                  <th className="matrix-field matrix-field--pct" scope="col">% Av</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr className="matrix-empty-row">
                <td colSpan={7 + processColumns.length * 3 + Number(editableAction)}>
                  <div className="matrix-empty">
                    <Icon name="dashboard" />
                    <strong>{query.trim() ? 'Sin coincidencias' : 'Matriz vacía'}</strong>
                    <span>{query.trim() ? 'Ningún elemento coincide con la búsqueda.' : emptyMessage}</span>
                  </div>
                </td>
              </tr>
            )}
            {rows.map((component) => {
              const cells = cellsByComponent.get(component.id)
              return (
                <tr key={component.id}>
                  <th scope="row" className="matrix-col-marca">{component.code}</th>
                  <td className="matrix-col-cant">{component.quantity}</td>
                  <td className="matrix-col-desc" title={component.description || undefined}>
                    {component.description || 'Sin descripción'}
                  </td>
                  <td className="matrix-col-long">
                    {component.length_mm === null ? '—' : number.format(component.length_mm)}
                  </td>
                  <td className="matrix-col-weight">
                    {component.unit_weight_kg === null ? '—' : number.format(component.unit_weight_kg)}
                  </td>
                  <td className="matrix-col-weight matrix-col-weight--total">
                    {component.total_weight_kg === null ? '—' : number.format(component.total_weight_kg)}
                  </td>
                  {processColumns.map((process) => {
                    const cell = cells?.get(process.code)
                    if (!cell) {
                      return (
                        <Fragment key={process.code}>
                          <td className="matrix-field is-na">—</td>
                          <td className="matrix-field is-na">—</td>
                          <td className="matrix-field matrix-field--pct is-na">—</td>
                        </Fragment>
                      )
                    }
                    return (
                      <Fragment key={process.code}>
                        <td className="matrix-field">{component.quantity}</td>
                        <td className="matrix-field matrix-field--real">
                          {cell.progress_id !== null && cell.progress_id !== undefined && onExecute ? (
                            <button type="button" className="execution-cell"
                              aria-label={`Ver ejecución de ${component.code}: ${process.name}`}
                              onClick={() => {
                                const target = executionTarget(component, cell)
                                if (target) execute(target)
                              }}>
                              {cell.completed_quantity === null ? '—' : cell.completed_quantity}
                            </button>
                          ) : (cell.completed_quantity === null ? '—' : cell.completed_quantity)}
                        </td>
                        <td className={`matrix-field matrix-field--pct ${progressState(cell.progress)}`}>
                          {cell.progress === null ? '—' : `${cell.progress.toFixed(1)}%`}
                        </td>
                      </Fragment>
                    )
                  })}
                  {editableAction && <td className="matrix-col-actions matrix-col-actions--cell">
                    <button
                      type="button"
                      className="matrix-row-action"
                      aria-label={`Acciones del elemento ${component.code}`}
                      aria-haspopup="menu"
                      aria-expanded={actionMenu?.component.id === component.id}
                      onClick={(event) => openActionMenu(event, component)}
                    >
                      <Icon name="more" />
                    </button>
                  </td>}
                  <td className={`matrix-col-total matrix-col-total--cell ${component.progress >= 99.95 ? 'is-complete' : ''}`}>
                    <strong>{component.progress.toFixed(1)}%</strong>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {actionMenu && createPortal(<div
        ref={actionMenuRef}
        className="matrix-row-action-menu"
        role="menu"
        aria-label={`Acciones de ${actionMenu.component.code}`}
        style={{ left: actionMenu.left, top: actionMenu.top }}
        onKeyDown={navigateActionMenu}
      >
        <strong>{actionMenu.component.code}</strong>
        {actionMenu.component.processes
          .map((cell) => ({ cell, target: executionTarget(actionMenu.component, cell) }))
          .filter((item): item is { cell: ProductionOrderComponent['processes'][number]; target: ProductionExecutionTarget } => item.target !== null)
          .map(({ target }) => <button
            type="button"
            role="menuitem"
            key={target.progressId}
            onClick={() => execute(target)}
          >
            <Icon name="edit" />
            <span>Registrar / editar <b>{target.processName}</b></span>
          </button>)}
        {!actionMenu.component.processes.some((cell) => cell.progress_id !== null && cell.progress_id !== undefined) && <span className="matrix-row-action-menu__empty">Sin procesos editables</span>}
      </div>, document.body)}
    </section>
  )
}
