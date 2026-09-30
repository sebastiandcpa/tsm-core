import { useEffect, useMemo, useState } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import {
  getWarehouseSupplies,
  updateSupplyState,
  type SupplyItem,
  type WarehouseKPIs,
} from '../api'
import { Icon } from '../../../shared/ui/Icon'
import { useTablistKeys, tabStop } from '../../../shared/ui/useTablistKeys'
import { EmptyState, ErrorState, SkeletonTable } from '../../../shared/ui/PageState'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import { useCan } from '../../../shared/session'

// controllers/mes_controller.SUPPLY_STATES — the backend rejects anything else.
// The three middle values belong to Compras, the sixth to Almacén and the
// seventh to Despacho; all seven are gated by one permission today (TBD-19).
const SUPPLY_STATES = [
  'Pendiente', 'No requerido', 'No comprado', 'En compra', 'Comprado', 'En almacén', 'Despachado',
] as const

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })

interface SupplyPanelProps {
  otId: number
  onChanged?: () => void
}

/**
 * Per-OT supply state, extracted from WarehousePage so the same panel serves
 * the OT workspace's "Abastecimiento" tab. Warehouse progress is NOT production
 * progress: the two are separate calculations over separate concerns.
 */
export function SupplyPanel({ otId, onChanged }: SupplyPanelProps) {
  const [supplies, setSupplies] = useState<SupplyItem[]>([])
  const [kpis, setKpis] = useState<WarehouseKPIs | null>(null)
  const tablistKeys = useTablistKeys()
  const [activeState, setActiveState] = useState<string>('Todos')
  const [searchTerm, setSearchTerm] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  // The backend requires warehouse.movements.create for this mutation; do not
  // offer a control the API will reject.
  const canEditSupplies = useCan('warehouse.movements.create')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getWarehouseSupplies(otId, controller.signal)
      .then((response) => {
        setSupplies(response.data.supplies)
        setKpis(response.data.kpis)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof ApiClientError
          ? reason.message
          : 'No se pudieron cargar los suministros de la orden.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [otId, reloadKey])

  function handleStateChange(supply: SupplyItem, newState: string) {
    setError(null)
    // expected_version carries the Packing List version the UI actually read;
    // a mismatch returns 409 rather than silently overwriting a concurrent edit.
    updateSupplyState(supply.id, newState, supply.pl_version)
      .then(() => { setReloadKey((key) => key + 1); onChanged?.() })
      .catch((reason: unknown) => {
        setError(reason instanceof ApiClientError
          ? reason.message
          : 'No se pudo actualizar el estado del suministro.')
      })
  }

  const filteredSupplies = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase()
    return supplies.filter((supply) => {
      if (activeState !== 'Todos' && supply.state !== activeState) return false
      if (!needle) return true
      return (supply.code || '').toLowerCase().includes(needle)
        || (supply.description || '').toLowerCase().includes(needle)
    })
  }, [supplies, activeState, searchTerm])

  const countByState = (state: string) => supplies.filter((supply) => supply.state === state).length

  if (loading) return <SkeletonTable rows={8} />

  return (
    <section className="supply-panel" aria-label="Abastecimiento de la orden de trabajo">
      {kpis && (
        <div className="summary-strip" role="group" aria-label="Indicadores de abastecimiento">
          <div className="summary-cell summary-cell--dark">
            <span>Requerimientos</span>
            <strong>{kpis.requirements}</strong>
          </div>
          <div className={`summary-cell ${kpis.pending > 0 ? 'is-warning' : 'is-positive'}`}>
            <span><i aria-hidden="true" />Pendientes</span>
            <strong>{kpis.pending}</strong>
          </div>
          {/* En compra y En almacén son pasos intermedios: tono «En proceso»,
              sólo cuando hay algo en ese paso (el color lo gana el dato). */}
          <div className={`summary-cell ${kpis.in_purchase > 0 ? 'is-progress' : ''}`}>
            <span><i aria-hidden="true" />En compra</span>
            <strong>{kpis.in_purchase}</strong>
          </div>
          <div className={`summary-cell ${kpis.available > 0 ? 'is-progress' : ''}`}>
            <span><i aria-hidden="true" />En almacén</span>
            <strong>{kpis.available}</strong>
          </div>
          <div className="summary-cell summary-cell--primary">
            <span>Avance de abastecimiento</span>
            <strong>{(kpis.progress ?? 0).toFixed(1)}<i>%</i></strong>
          </div>
        </div>
      )}

      <div className="workspace-toolbar warehouse-state-tabs">
        <div className="toolbar-tabs" role="tablist" aria-label="Filtro por estado de suministro" onKeyDown={tablistKeys}>
          <button
            type="button"
            role="tab"
            tabIndex={tabStop(activeState === 'Todos')}
            aria-selected={activeState === 'Todos'}
            className={`toolbar-tab ${activeState === 'Todos' ? 'is-active' : ''}`}
            onClick={() => setActiveState('Todos')}
          >
            Todos <b>{supplies.length}</b>
          </button>
          {SUPPLY_STATES.map((state) => (
            <button
              key={state}
              type="button"
              role="tab"
              tabIndex={tabStop(activeState === state)}
              aria-selected={activeState === state}
              className={`toolbar-tab ${activeState === state ? 'is-active' : ''}`}
              onClick={() => setActiveState(state)}
            >
              {state} <b>{countByState(state)}</b>
            </button>
          ))}
        </div>

        <label className="toolbar-search">
          <Icon name="search" />
          <input
            type="text"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Buscar por código o descripción"
            maxLength={100}
            aria-label="Buscar suministros"
          />
        </label>
      </div>

      {error && <ErrorState message={error} retry={() => setReloadKey((key) => key + 1)} />}

      {!error && supplies.length === 0 && (
        <EmptyState
          title="Sin requerimientos de abastecimiento"
          message="Esta OT no tiene líneas de suministro registradas en su Packing List."
        />
      )}

      {!error && supplies.length > 0 && filteredSupplies.length === 0 && (
        <EmptyState
          title="Sin suministros para este filtro"
          message="Cambia el estado o el término de búsqueda para ver otros requerimientos."
        />
      )}

      {!error && filteredSupplies.length > 0 && (
        <div className="data-table-scroll">
          <table className="data-table warehouse-supplies-table">
            <thead>
              <tr>
                {/* Identidad y procedencia primero, luego cantidades (cifras a
                    la derecha) y al final el estado, como el resto de la OT. */}
                <th scope="col">Código</th>
                <th scope="col">Descripción</th>
                <th scope="col">Packing List y site</th>
                <th className="is-num" scope="col">Cantidad</th>
                <th scope="col">Unidad</th>
                <th className="is-num" scope="col">Peso (kg)</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filteredSupplies.map((supply) => (
                <tr key={supply.id}>
                  <th scope="row" className="warehouse-code">{supply.code || '—'}</th>
                  <td className="is-truncate is-muted" title={supply.description || undefined}>
                    {supply.description || '—'}
                  </td>
                  <td className="is-truncate is-muted">
                    {supply.pl || '—'}
                    <small className="data-table__sub">{supply.site || 'Sin site'}</small>
                  </td>
                  <td className="is-num">{number.format(supply.quantity ?? 0)}</td>
                  <td className="is-muted">{supply.unit || '—'}</td>
                  <td className="is-num">{number.format(supply.weight_kg ?? 0)}</td>
                  <td>
                    {canEditSupplies ? (
                      <label className="toolbar-select warehouse-state-select">
                        <span className="sr-only">Estado del suministro {supply.code}</span>
                        <select
                          value={supply.state}
                          onChange={(event) => handleStateChange(supply, event.target.value)}
                        >
                          {SUPPLY_STATES.map((state) => (
                            <option key={state} value={state}>{state}</option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <StatusBadge status={supply.state} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
