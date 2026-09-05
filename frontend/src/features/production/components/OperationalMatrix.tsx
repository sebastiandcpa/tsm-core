import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import type { ProductionOrderComponent, ProductionOrderWorkspace } from '../types'
import { processIdentity } from '../../../shared/ui/processIdentity'

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })

interface OperationalMatrixProps {
  processColumns: ProductionOrderWorkspace['process_columns']
  components: ProductionOrderComponent[]
  emptyMessage: string
  onExecute?: (progressId: number) => void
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
export function OperationalMatrix({ processColumns, components, emptyMessage, onExecute }: OperationalMatrixProps) {
  const [focusMode, setFocusMode] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!focusMode) return
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setFocusMode(false)
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [focusMode])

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

  return (
    <section className={`operational-matrix ${focusMode ? 'is-focus-mode' : ''}`} aria-label="Matriz operativa de producción">
      <div className="operational-matrix__toolbar">
        <div className="operational-matrix__context">
          <label className="matrix-search">
            <Icon name="search" />
            <input
              type="search"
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
                <td colSpan={7 + processColumns.length * 3}>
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
                          {cell.progress_id && onExecute ? (
                            <button type="button" className="execution-cell"
                              aria-label={`Ver ejecución de ${component.code}: ${process.name}`}
                              onClick={() => { setFocusMode(false); onExecute(cell.progress_id!) }}>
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
                  <td className={`matrix-col-total matrix-col-total--cell ${component.progress >= 99.95 ? 'is-complete' : ''}`}>
                    <strong>{component.progress.toFixed(1)}%</strong>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
