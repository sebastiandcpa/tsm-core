import { useId } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { DETAIL_STATUSES, STATUS_LABELS } from '../types'
import type { RequirementDetailDraft, RequirementType } from '../types'

interface RequirementItemsEditorProps {
  tipo: RequirementType
  rows: RequirementDetailDraft[]
  onChange: (rows: RequirementDetailDraft[]) => void
  disabled?: boolean
  /** Índices con error de validación, para marcar la fila. */
  invalidRows?: Set<number>
}

export function emptyRow(): RequirementDetailDraft {
  return { nombre: '', descripcion: '', cantidad: '', unidad: '', estatus: 'PENDIENTE' }
}

/**
 * Editor de líneas compartido por Compra y Servicio.
 *
 * La cabecera, las validaciones y la estructura son las mismas; lo único que
 * cambia son las columnas dependientes del tipo: una compra pide cantidad y
 * unidad, un servicio pide alcance. No existen dos formularios paralelos.
 */
export function RequirementItemsEditor({
  tipo, rows, onChange, disabled = false, invalidRows,
}: RequirementItemsEditorProps) {
  const fieldId = useId()
  const isPurchase = tipo === 'COMPRA'

  function update(index: number, patch: Partial<RequirementDetailDraft>) {
    onChange(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)))
  }

  function addRow() {
    onChange([...rows, emptyRow()])
  }

  function removeRow(index: number) {
    const next = rows.filter((_, position) => position !== index)
    onChange(next.length > 0 ? next : [emptyRow()])
  }

  return (
    <section className="requirement-items" aria-label={isPurchase ? 'Productos solicitados' : 'Servicios solicitados'}>
      <header className="requirement-items__header">
        <h2>{isPurchase ? 'Productos' : 'Servicios'}</h2>
        <button
          type="button"
          className="button button--secondary"
          onClick={addRow}
          disabled={disabled}
        >
          <Icon name="orders" /> Agregar {isPurchase ? 'producto' : 'servicio'}
        </button>
      </header>

      <div className="data-table-scroll">
        <table className={`data-table requirement-items__table ${isPurchase ? 'is-purchase' : 'is-service'}`}>
          <thead>
            <tr>
              <th scope="col">{isPurchase ? 'Producto' : 'Servicio'}</th>
              <th scope="col">{isPurchase ? 'Descripción / Especificación' : 'Descripción / Alcance'}</th>
              {/* Cantidad y unidad no describen nada en un servicio, así que
                  no se muestran en vez de pedir datos sin sentido. */}
              {isPurchase && <th scope="col" className="col-num">Cantidad</th>}
              {isPurchase && <th scope="col">Unidad</th>}
              <th scope="col" className="col-status">Estado</th>
              <th scope="col" className="requirement-items__actions-col">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const invalid = invalidRows?.has(index) ?? false
              return (
                <tr key={row.id ?? `nueva-${index}`} className={invalid ? 'is-invalid' : ''}>
                  <td>
                    <label className="sr-only" htmlFor={`${fieldId}-nombre-${index}`}>
                      {isPurchase ? 'Producto' : 'Servicio'} de la fila {index + 1}
                    </label>
                    <input
                      id={`${fieldId}-nombre-${index}`}
                      type="text"
                      value={row.nombre}
                      title={row.nombre || undefined}
                      maxLength={255}
                      disabled={disabled}
                      aria-invalid={invalid || undefined}
                      onChange={(event) => update(index, { nombre: event.target.value })}
                    />
                  </td>
                  <td>
                    <label className="sr-only" htmlFor={`${fieldId}-desc-${index}`}>
                      Descripción de la fila {index + 1}
                    </label>
                    <input
                      id={`${fieldId}-desc-${index}`}
                      type="text"
                      value={row.descripcion}
                      disabled={disabled}
                      onChange={(event) => update(index, { descripcion: event.target.value })}
                    />
                  </td>
                  {isPurchase && (
                    <td className="col-num">
                      <label className="sr-only" htmlFor={`${fieldId}-cant-${index}`}>
                        Cantidad de la fila {index + 1}
                      </label>
                      <input
                        id={`${fieldId}-cant-${index}`}
                        type="text"
                        inputMode="decimal"
                        value={row.cantidad}
                        disabled={disabled}
                        aria-invalid={invalid || undefined}
                        onChange={(event) => update(index, { cantidad: event.target.value })}
                      />
                    </td>
                  )}
                  {isPurchase && (
                    <td>
                      <label className="sr-only" htmlFor={`${fieldId}-unidad-${index}`}>
                        Unidad de la fila {index + 1}
                      </label>
                      <input
                        id={`${fieldId}-unidad-${index}`}
                        type="text"
                        value={row.unidad}
                        maxLength={20}
                        disabled={disabled}
                        placeholder="und"
                        onChange={(event) => update(index, { unidad: event.target.value })}
                      />
                    </td>
                  )}
                  <td className="col-status">
                    <label className="toolbar-select">
                      <span className="sr-only">Estado de la fila {index + 1}</span>
                      <select
                        value={row.estatus}
                        disabled={disabled}
                        onChange={(event) => update(index, {
                          estatus: event.target.value as RequirementDetailDraft['estatus'],
                        })}
                      >
                        {DETAIL_STATUSES[tipo].map((status) => (
                          <option key={status} value={status}>{STATUS_LABELS[status]}</option>
                        ))}
                      </select>
                      <Icon name="chevronDown" />
                    </label>
                  </td>
                  <td className="requirement-items__actions-col">
                    <button
                      type="button"
                      className="button button--secondary requirement-items__remove"
                      onClick={() => removeRow(index)}
                      disabled={disabled}
                      aria-label={`Eliminar la fila ${index + 1}`}
                    >
                      <Icon name="close" />
                    </button>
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
