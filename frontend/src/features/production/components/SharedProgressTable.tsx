import { Fragment, type ReactNode } from 'react'
import { distributionError, stateLabels, type PieceState, type ProgressSummary, type SharedProgressRow } from '../packingProgress'
import { formatProgressNumber as format } from './PackingProgressBars'

const heading = { enabled: 'HAB.', process: 'PROC.', pending: 'PEND.', ready: 'LISTO', galvanized: 'GALV.', complete: 'COMP.' }
const allColumns = ['enabled', 'process', 'pending', 'ready', 'status', 'galvanized', 'complete'] as const
const sectionLabels: Record<string, string> = { MASTILES: 'Mástiles', EEMM_CERCO: 'EEMM y cerco' }

function rowStatus(row: SharedProgressRow, invalid: boolean) {
  if (invalid) return 'Revisar'
  const active = (Object.keys(row.counts) as PieceState[]).filter(state => row.counts[state] > 0)
  if (active.length > 1) return 'Parcial'
  return active.length ? stateLabels[active[0]] : '–'
}

interface SheetTableProps<Row extends SharedProgressRow> {
  rows: Row[]
  structures?: number
  onEdit?: (id: string, state: PieceState, quantity: number) => void
  disabled?: boolean
  rowDisabled?: (row: Row) => boolean
  include?: (row: Row) => ReactNode
  action?: (row: Row) => ReactNode
  /** Celda que se escribe directo (como en el celular): devuelve el campo o null para mostrar el número. */
  entry?: (row: Row, state: PieceState) => ReactNode | null
  totals?: ProgressSummary
  /** Columna «Estado» (Parcial, Listo…). El informe de avance no la lleva. */
  showStatus?: boolean
  /** Separa los códigos por sección (Mástiles, EEMM y cerco) como en el informe. */
  grouped?: boolean
}

export function SharedProgressTable<Row extends SharedProgressRow>({
  rows, structures, onEdit, disabled, rowDisabled, include, action, entry, totals, showStatus = true, grouped = false,
}: SheetTableProps<Row>) {
  if (!rows.length) return <p>No hay elementos que coincidan con la búsqueda.</p>
  const sheetColumns = allColumns.filter(column => showStatus || column !== 'status')
  const sectionOf = (row: Row) => row.section ?? ''
  const sections = grouped ? [...new Set(rows.map(sectionOf))] : ['']
  const showSections = grouped && sections.length > 1
  const ordered = showSections ? sections.flatMap(section => rows.filter(row => sectionOf(row) === section)) : rows
  const totalColumns = (include ? 6 : 5) + (structures && structures > 1 ? 4 : 2) + sheetColumns.length + (action ? 1 : 0)
  const scale = structures && structures > 1 ? structures : null
  const labelColumns = (include ? 6 : 5) + (scale ? 2 : 0)
  return <>
    <p className="progress-sheet__scroll-hint">Desliza la tabla para ver todos los estados.</p>
    <div className="progress-sheet__scroll" tabIndex={0} role="region" aria-label="Tabla de avance por código">
      <table className="progress-sheet__table">
        <thead>
          <tr>
            {include && <th scope="col" className="progress-sheet__numeric">Incluir</th>}
            <th scope="col" className="progress-sheet__numeric progress-sheet__wide">N.º</th>
            <th scope="col" className="progress-sheet__code">Código</th>
            <th scope="col">Descripción</th>
            <th scope="col" className="progress-sheet__wide">Ubicación</th>
            <th scope="col" className="progress-sheet__wide">Perfil</th>
            {scale && <>
              <th scope="col" className="progress-sheet__numeric progress-sheet__wide">×1 und.</th>
              <th scope="col" className="progress-sheet__numeric progress-sheet__wide">×1 kg</th>
            </>}
            <th scope="col" className="progress-sheet__numeric">{scale ? '×' + scale + ' und.' : 'Cant.'}</th>
            <th scope="col" className="progress-sheet__numeric">{scale ? '×' + scale + ' kg' : 'Peso kg'}</th>
            {sheetColumns.map(column => <th scope="col" key={column} className="progress-sheet__cell">
              {column === 'status' ? 'Estado' : <abbr title={stateLabels[column]}>{heading[column]}</abbr>}
            </th>)}
            {action && <th scope="col">Registro</th>}
          </tr>
        </thead>
        <tbody>
          {ordered.map((row, index) => {
            const invalid = Boolean(distributionError(row))
            const startsSection = showSections && (index === 0 || sectionOf(ordered[index - 1]) !== sectionOf(row))
            return <Fragment key={row.id}>
            {startsSection && <tr className="progress-sheet__section"><th scope="colgroup" colSpan={totalColumns}>
              {sectionLabels[sectionOf(row)] ?? 'Otros elementos'}</th></tr>}
            <tr className={invalid ? 'progress-sheet__invalid' : undefined}>
              {include && <td className="progress-sheet__numeric">{include(row)}</td>}
              <td className="progress-sheet__numeric progress-sheet__wide">{index + 1}</td>
              <th scope="row" className="progress-sheet__code">{row.code}</th>
              <td>{row.description || '–'}{row.perneria && <small className="progress-sheet__row-note">Pernería</small>}</td>
              <td className="progress-sheet__wide">{row.location || '–'}</td>
              <td className="progress-sheet__wide">{row.profile || '–'}{row.material && <small className="progress-sheet__row-note">{row.material}</small>}</td>
              {scale && <>
                <td className="progress-sheet__numeric progress-sheet__wide">{format(row.quantity / scale, 2)}</td>
                <td className="progress-sheet__numeric progress-sheet__wide">{format(row.weight === null ? null : Number(row.weight) / scale, 2)}</td>
              </>}
              <td className="progress-sheet__numeric">{format(row.quantity, 0)}</td>
              <td className="progress-sheet__numeric">{format(row.weight, 2)}</td>
              {sheetColumns.map(column => {
                if (column === 'status') return <td key={column} className="progress-sheet__row-status">{rowStatus(row, invalid)}</td>
                const value = row.counts[column]
                const label = stateLabels[column] + ' ' + row.code
                const className = value > 0 ? 'progress-sheet__cell progress-sheet__cell--' + column : 'progress-sheet__cell'
                const field = entry && column !== 'pending' ? entry(row, column) : null
                if (field) return <td key={column} className={className + ' production-mobile__entry'}>{field}</td>
                return <td key={column} className={className}>
                  {onEdit && column !== 'pending' ? <input type="number" inputMode="numeric" aria-label={label}
                    aria-invalid={invalid} min={0} max={row.quantity} step={1} placeholder="–"
                    value={Number.isNaN(value) ? '' : value}
                    disabled={disabled || rowDisabled?.(row)}
                    onChange={event => onEdit(row.id, column, event.target.validity.badInput ? NaN : Number(event.target.value))} />
                    : <span aria-label={label}>{value || '–'}</span>}
                </td>
              })}
              {action && <td>{action(row)}</td>}
            </tr>
            </Fragment>
          })}
        </tbody>
        {totals && <tfoot><tr>
          <th scope="row" colSpan={labelColumns}>Total incluido</th>
          <td className="progress-sheet__numeric">{format(totals.quantity, 0)}</td>
          <td className="progress-sheet__numeric">{format(totals.weight, 2)}</td>
          {sheetColumns.map(column => <td key={column} className="progress-sheet__cell">
            {column === 'status' ? '–' : totals.states[column].quantity}
          </td>)}
          {action && <td />}
        </tr></tfoot>}
      </table>
    </div>
  </>
}
