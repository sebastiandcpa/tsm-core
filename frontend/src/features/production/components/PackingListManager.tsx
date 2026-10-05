import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { getOrderScope } from '../../orders/scope/api'
import type { OrderScope } from '../../orders/scope/types'
import type { ScopeStructure } from '../../orders/scope/types'
import { SiteDestinationDialog } from '../../orders/scope/ScopeDialogs'
import { createPackingDraft, editPackingQuantity, packingDraftError, packingDraftChanges, type PackingDraftRow } from '../packingListDraft'
import {
  archivePackingList,
  createPackingList,
  deletePackingList,
  importPackingList,
  updatePackingListIdentity,
} from '../api'
import { parsePackingListExcel, type PackingListPreview } from '../packingListExcel'
import type { ProductionOrderWorkspace, ProductionRouteConfiguration } from '../types'

type PackingList = ProductionOrderWorkspace['packing_lists'][number]

interface PackingListManagerProps {
  orderId: number
  orderNumber: string
  packingLists: PackingList[]
  activeId: number | null
  route: ProductionRouteConfiguration
  canConfigureRoute: boolean
  onConfigureRoute: (trigger: HTMLButtonElement) => void
  onClose: () => void
  onChanged: (selectedId?: number) => void
}

export function PackingListManager({
  orderId, orderNumber, packingLists, activeId, route, canConfigureRoute,
  onConfigureRoute, onClose, onChanged,
}: PackingListManagerProps) {
  const [selectedId, setSelectedId] = useState<number | null>(activeId ?? packingLists[0]?.id ?? null)
  const selected = useMemo(() => packingLists.find((item) => item.id === selectedId) ?? null, [packingLists, selectedId])
  const [createOpen, setCreateOpen] = useState(packingLists.length === 0)
  const [newName, setNewName] = useState('')
  const [scope, setScope] = useState<OrderScope | null>(null)
  const [scopeError, setScopeError] = useState(false)
  const [scopeLoading, setScopeLoading] = useState(true)
  const [newStructureIds, setNewStructureIds] = useState<number[]>([])
  const [structureIds, setStructureIds] = useState<number[]>([])
  const [independent, setIndependent] = useState(false)
  const [draft, setDraft] = useState<PackingDraftRow[]>([])
  const [confirmChanges, setConfirmChanges] = useState(false)
  const [name, setName] = useState(selected?.name ?? '')
  const [site, setSite] = useState(selected?.site ?? '')
  const [preview, setPreview] = useState<PackingListPreview | null>(null)
  const [confirmStaleHeader, setConfirmStaleHeader] = useState(false)
  const [archiveArmed, setArchiveArmed] = useState(false)
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [scopeReloadKey, setScopeReloadKey] = useState(0)
  const [destinationOpen, setDestinationOpen] = useState(false)
  const [destinationStructure, setDestinationStructure] = useState<ScopeStructure | undefined>()
  const [busy, setBusy] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const activeRouteCode = route.active_route_code
  const routeReady = Boolean(activeRouteCode)
  const routeAction = route.mode === 'MANUAL' ? 'Editar ruta' : 'Configurar ruta'
  const routeStatus = route.state === 'LEGACY'
    ? `Heredada · ${route.steps.length} procesos`
    : routeReady
      ? `Activa · ${route.steps.length} procesos · ${route.total_weight.toFixed(2)}%`
      : route.state === 'DRAFT'
        ? `Borrador · ${route.total_weight.toFixed(2)}%`
        : 'Sin ruta activa'

  useEffect(() => {
    const controller = new AbortController()
    setScopeError(false)
    setScopeLoading(true)
    getOrderScope(orderId, controller.signal).then((data) => {
      if (data?.estructuras && data?.alcances) setScope(data)
      else setScopeError(true)
    }).catch(() => { if (!controller.signal.aborted) setScopeError(true) }).finally(() => {
      if (!controller.signal.aborted) setScopeLoading(false)
    })
    return () => controller.abort()
  }, [orderId, packingLists, scopeReloadKey])
  const savedCoverage = (scope?.packing_lists.find((pl) => pl.id === selectedId)?.estructura_ids ?? []).join(',')
  useEffect(() => {
    setStructureIds(savedCoverage ? savedCoverage.split(',').map(Number) : [])
  }, [savedCoverage, selectedId])
  const availableStructures = scope?.estructuras.filter((structure) => structure.estado === 'ACTIVA'
    && scope.alcances.some((item) => item.id === structure.alcance_id && item.estado === 'CONFIRMADO')) ?? []
  const linked = scope?.packing_lists.find((pl) => pl.id === selectedId)?.estructura_ids ?? []
  const linkedSites = structureIds.map((id) => scope?.estructuras.find((row) => row.id === id)?.site?.nombre)
  const displayedSite = structureIds.length ? (linkedSites.every(Boolean) && new Set(linkedSites).size === 1 ? linkedSites[0]! : '') : site
  const coverageChanged = [...structureIds].sort().join(',') !== [...linked].sort().join(',')
  const selectedRows = draft.filter((row) => row.included)
  const changes = packingDraftChanges(draft)
  const draftError = packingDraftError(draft)

  function structureLabel(id: number) {
    const structure = scope?.estructuras.find((row) => row.id === id)
    const item = scope?.alcances.find((row) => row.id === structure?.alcance_id)
    const type = scope?.tipos?.find((row) => row.id === structure?.tipo_id)
    return `${structure?.site?.nombre || 'Site pendiente'} · ${item?.sub_ot?.numero || 'OT sin Sub-OT'} · ${structure?.codigo ?? id}${type ? ` · Tipo ${type.codigo}` : ''}`
  }
  function coveragePicker(ids: number[], change: (ids: number[]) => void, label: string) {
    const active = scope?.estructuras.filter((row) => row.estado === 'ACTIVA') ?? []
    const pending = active.filter((row) => !availableStructures.some((entry) => entry.id === row.id))
    return <div className="packing-manager__coverage">
      <label className="field"><span>{label}</span><select value={ids.length > 1 ? 'multiple' : ids[0] ?? ''} disabled={scopeLoading || scopeError} onChange={(event) => change(event.target.value ? [Number(event.target.value)] : [])}>
        <option value="">{scopeLoading ? 'Cargando destinos…' : 'Seleccionar site y Sub-OT'}</option>
        {ids.length > 1 && <option value="multiple" disabled>Varios destinos seleccionados</option>}
        {active.map((row) => <option key={row.id} value={row.id} disabled={!availableStructures.some((entry) => entry.id === row.id)}>{structureLabel(row.id)}{!availableStructures.some((entry) => entry.id === row.id) ? ' · Cantidad pendiente de confirmar' : ''}</option>)}
        {ids.filter((id) => !active.some((row) => row.id === id)).map((id) => <option key={id} value={id} disabled>{structureLabel(id)} · Estructura retirada</option>)}
      </select></label>
      <p className="field__hint">El site se vincula con su Sub-OT y unidad. Puedes corregir el destino antes de registrar trabajo.</p>
      {scopeError && <p className="field__hint" role="alert">No se pudieron cargar los destinos. <button type="button" className="button button--secondary" onClick={() => setScopeReloadKey((key) => key + 1)}>Reintentar</button></p>}
      {!scopeLoading && !scopeError && !active.length && <p className="field__hint">Todavía no hay destinos. Vincula primero un site con su Sub-OT.</p>}
      {scope?.permisos?.ampliar && <button type="button" className="button button--secondary" onClick={() => { setDestinationStructure(undefined); setDestinationOpen(true) }}>Vincular site a Sub-OT</button>}
      {pending.map((row) => <p key={row.id} className="field__hint">{structureLabel(row.id)}: su alcance no está confirmado.{scope?.permisos?.ampliar && <> <button type="button" className="button button--secondary" onClick={() => { setDestinationStructure(row); setDestinationOpen(true) }}>Corregir vínculo de {row.codigo}</button></>}</p>)}
      {availableStructures.length > 1 && <details open={ids.length > 1}><summary>Este PL incluye varias unidades</summary>
        {availableStructures.map((structure) => <label key={structure.id} className="packing-manager__confirm"><input type="checkbox" checked={ids.includes(structure.id)} onChange={(event) => change(event.target.checked ? [...ids, structure.id] : ids.filter((id) => id !== structure.id))} />{structureLabel(structure.id)}</label>)}
        <p className="field__hint">Usa un PL por unidad cuando necesites avances separados.</p>
      </details>}
      {ids.map((id) => {
        const structure = scope?.estructuras.find((row) => row.id === id)
        const item = scope?.alcances.find((row) => row.id === structure?.alcance_id)
        return <p className="field__hint" key={id}>{item?.descripcion || item?.documental?.texto} · Alcance: {item?.cantidad_confirmada} {item?.unidad}</p>
      })}
    </div>
  }

  // A workspace reload after route activation replaces the selected object but
  // keeps its id. Keying this reset to the id preserves a locally validated
  // Excel while the shared route editor opens, saves and closes.
  useEffect(() => {
    setName(selected?.name ?? '')
    setSite(selected?.site ?? '')
    setPreview(null)
    setConfirmStaleHeader(false)
    setArchiveArmed(false)
    setDeleteArmed(false)
    setNotice('')
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id])

  async function create(event: FormEvent) {
    event.preventDefault()
    const cleanName = newName.trim()
    if (!cleanName) return
    setBusy(true); setError(null); setNotice('')
    try {
      const response = await createPackingList(orderId, cleanName, !independent && newStructureIds.length ? newStructureIds : undefined)
      setNewName('')
      setName(cleanName)
      setSite('')
      setCreateOpen(false)
      setNewStructureIds([])
      setIndependent(false)
      setNotice('Packing List creado.')
      onChanged(response.pl.id)
      setSelectedId(response.pl.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo crear el Packing List.'))
    } finally { setBusy(false) }
  }

  async function saveIdentity() {
    if (!selected || !name.trim()) return
    setBusy(true); setError(null); setNotice('')
    try {
      await updatePackingListIdentity(selected.id, name.trim(), displayedSite.trim(), coverageChanged ? { structureIds, version: selected.version } : undefined)
      setNotice('Datos y alcance del lote actualizados.')
      onChanged(selected.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudieron guardar los datos del Packing List.'))
    } finally { setBusy(false) }
  }

  async function archive() {
    if (!selected) return
    if (!archiveArmed) { setArchiveArmed(true); return }
    setBusy(true); setError(null); setNotice('')
    try {
      await archivePackingList(selected.id)
      setNotice('Packing List archivado.')
      setSelectedId(null)
      onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo archivar el Packing List.'))
    } finally { setBusy(false); setArchiveArmed(false) }
  }

  async function remove() {
    if (!selected) return
    setBusy(true); setError(null); setNotice('')
    try {
      await deletePackingList(selected.id, selected.version)
      const nextId = packingLists.find((row) => row.id !== selected.id)?.id ?? null
      setSelectedId(nextId)
      setCreateOpen(nextId === null)
      setNotice(`Packing List ${selected.name} borrado.`)
      onChanged(nextId ?? undefined)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo borrar el Packing List.'))
    } finally { setBusy(false); setDeleteArmed(false) }
  }

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setParsing(true); setError(null); setNotice(''); setPreview(null); setConfirmStaleHeader(false)
    try {
      const result = await parsePackingListExcel(file, orderNumber, activeRouteCode || '')
      setPreview(result)
      setDraft(createPackingDraft(result.components))
      setConfirmChanges(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo leer el archivo Excel.'))
    } finally { setParsing(false) }
  }

  async function applyImport() {
    if (!selected || !preview) return
    if (draftError || (changes.length > 0 && !confirmChanges)) {
      setError(new Error(draftError || 'Confirma los cambios del Excel antes de importar.'))
      return
    }
    if (coverageChanged) { setError(new Error('Guarda primero el vínculo del lote con Alcance.')); return }
    if (selectedRows.some((row) => row.value.categoria === 'FABRICACION') && !activeRouteCode) {
      setError(new Error('Activa una ruta de fabricación antes de importar el archivo validado.'))
      return
    }
    if (preview.mismatchedOrderCodes.length && !confirmStaleHeader) {
      setError(new Error('Confirma la diferencia del encabezado OT antes de aplicar la importación.'))
      return
    }
    setBusy(true); setError(null); setNotice('')
    try {
      const response = await importPackingList({
        pl_id: selected.id,
        expected_version: selected.version,
        componentes: selectedRows.map(({ value: component }) => (
          component.categoria === 'FABRICACION'
            ? { ...component, ruta_codigo: activeRouteCode || '' }
            : component
        )),
        import_meta: {
          schema_version: 2,
          archivo: preview.fileName,
          hoja: preview.sheetName,
          site: displayedSite.trim(),
          ruta_codigo: activeRouteCode || '',
          ot_detectadas: preview.detectedOrderCodes,
          ot_diferencia_confirmada: confirmStaleHeader,
          advertencias: preview.warnings,
          ajustes: changes,
        },
      })
      setPreview(null)
      setNotice(response.message || 'Packing List importado correctamente.')
      onChanged(selected.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo importar el Packing List.'))
    } finally { setBusy(false) }
  }

  const importBlockedByRoute = Boolean(preview && selectedRows.some((row) => row.value.categoria === 'FABRICACION') && !activeRouteCode)

  if (destinationOpen && scope) return <SiteDestinationDialog orderId={orderId} scope={scope} initialStructure={destinationStructure} onClose={() => setDestinationOpen(false)} onConflict={() => setScopeReloadKey((key) => key + 1)} onSaved={(next, message) => {
    setScope(next); setDestinationOpen(false); setNotice(message); onChanged(selectedId ?? undefined)
  }} />

  return (
    <Modal onClose={onClose} busy={busy} label="Administrar Packing Lists" dialogClassName="packing-manager">
        <header className="workspace-modal__header">
          <div><h2>Packing List · OT {orderNumber}</h2><small>Alcance e importación de fabricación</small></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
        </header>
        <div className="workspace-modal__body packing-manager__body">
          {error && <ApiErrorNotice error={error} />}
          {notice && <p className="packing-manager__notice" role="status">{notice}</p>}

          <section className="packing-manager__scope" aria-label="Packing List seleccionado">
            <div className="packing-manager__selector">
              <label className="field"><span>Packing List</span><select value={selectedId ?? ''} disabled={!packingLists.length} onChange={(event) => setSelectedId(Number(event.target.value))}>{packingLists.length === 0 && <option value="">Sin Packing Lists</option>}{packingLists.map((item) => <option key={item.id} value={item.id}>{item.name} · v{item.version}</option>)}</select></label>
              <button type="button" className="button button--secondary" aria-expanded={createOpen} onClick={() => setCreateOpen((value) => !value)}>+ Nuevo</button>
            </div>

            {createOpen && <form className="packing-manager__create" onSubmit={create}>
              <label className="field"><span>Nombre del nuevo Packing List</span><input type="text" value={newName} maxLength={100} required onChange={(event) => setNewName(event.target.value)} placeholder="Ej. Torre principal" /></label>
              <div className="packing-manager__lot-context"><strong>Alcance del nuevo lote</strong>
                {!independent && coveragePicker(newStructureIds, setNewStructureIds, 'Site del nuevo Packing List')}
                <label className="packing-manager__confirm"><input type="checkbox" checked={independent} onChange={(event) => { setIndependent(event.target.checked); setNewStructureIds([]) }} />Continuar sin vincular; relacionaré el PL después</label>
              </div>
              <button className="button button--primary" disabled={busy || !newName.trim()}>Crear</button>
            </form>}

            {selected && <div className="packing-manager__identity">
              <div className="packing-manager__identity-fields">
                <label className="field"><span>Nombre del lote / Packing List</span><input type="text" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} /></label>
                <label className="field"><span>Site</span><input aria-label="Site" type="text" value={displayedSite} maxLength={150} disabled={structureIds.length > 0} onChange={(event) => setSite(event.target.value)} placeholder="Referencia escrita (opcional)" /><small className="field__hint">{structureIds.length > 0 ? 'Se toma del destino seleccionado.' : 'Elige el vínculo de site y Sub-OT abajo. Escribir aquí solo guarda una referencia.'}</small></label>
              </div>
              <div className="packing-manager__identity-actions">
                <button type="button" className="button button--secondary" disabled={busy || !name.trim() || (!coverageChanged && name.trim() === selected.name && displayedSite.trim() === (selected.site ?? ''))} onClick={saveIdentity}>Guardar datos</button>
                <button type="button" className="button button--secondary packing-manager__delete" disabled={busy || selected.component_count > 0} title={selected.component_count > 0 ? 'Tiene piezas registradas. Corrige el nombre o usa Archivar.' : undefined} onClick={() => { setDeleteArmed(true); setArchiveArmed(false) }}>Borrar</button>
                <button type="button" className="packing-manager__archive" disabled={busy} onClick={archive}>{archiveArmed ? 'Confirmar archivo' : 'Archivar'}</button>
              </div>
            </div>}
            {selected && deleteArmed && <div className="packing-manager__lot-context" role="region" aria-label="Confirmar borrado del Packing List"><p>¿Borrar el Packing List <strong>{selected.name}</strong>? Se eliminará definitivamente si está vacío y no tiene historial.</p><button type="button" className="button button--secondary" disabled={busy} onClick={() => setDeleteArmed(false)}>Cancelar borrado</button> <button type="button" className="button button--secondary packing-manager__delete" disabled={busy} onClick={remove}>Borrar Packing List</button></div>}
            {selected && selected.component_count > 0 && <p className="field__hint">Para corregir un nombre, edítalo y pulsa Guardar datos. Este PL tiene piezas: Archivar conserva su historial.</p>}
            {selected && <section className="packing-manager__lot-context" aria-label="Vínculo del Packing List"><strong>Site y Sub-OT · {structureIds.length ? `${structureIds.length} ${structureIds.length === 1 ? 'unidad' : 'unidades'} ${coverageChanged ? (structureIds.length === 1 ? 'seleccionada' : 'seleccionadas') : (structureIds.length === 1 ? 'vinculada' : 'vinculadas')}` : 'Sin vincular'}</strong>{coveragePicker(structureIds, setStructureIds, 'Destino del Packing List')}</section>}
          </section>

          {selected && <section className="packing-manager__import" aria-labelledby="import-pl-heading">
            <h3 id="import-pl-heading">Importar fabricación</h3>

            <div className={`packing-manager__route-state ${routeReady ? 'is-ready' : 'is-missing'}`}>
              <div>
                <span>Ruta de fabricación</span>
                <strong>{routeReady ? route.name : 'Sin ruta activa'}</strong>
                <small><i aria-hidden="true" />{routeStatus}</small>
              </div>
              <button
                type="button"
                className="button button--secondary"
                disabled={!canConfigureRoute}
                title={!canConfigureRoute ? route.lock_reason || 'La ruta no se puede modificar.' : undefined}
                onClick={(event) => onConfigureRoute(event.currentTarget)}
              >{routeAction}</button>
            </div>

            <div className="packing-manager__file-row">
              <label className={`button button--secondary packing-manager__file ${parsing ? 'is-disabled' : ''}`}>
                {parsing ? 'Validando Excel…' : 'Seleccionar archivo Excel'}
                <input type="file" accept=".xlsx" disabled={parsing || busy} onChange={selectFile} />
              </label>
              {preview ? <div className="packing-manager__file-state">
                <Icon name="document" />
                <span><strong>{preview.fileName}</strong><small><Icon name="check" /> Archivo seleccionado y validado localmente</small></span>
              </div> : <span className="packing-manager__file-empty">Ningún archivo seleccionado</span>}
            </div>

            {preview && <div className="packing-manager__preview">
              <h4>Revisar elementos de este lote</h4>
              <p className="field__hint">Si el Excel incluye varios sites o Sub-OT, conserva aquí solo lo que fabricarás en este lote. Ejemplo: MA 2 en el archivo → MA 1 para el primer mástil; importa el otro en un PL separado. Una estructura puede llevar varias piezas de una misma marca.</p>
              <dl><div><dt>Fabricación</dt><dd>{selectedRows.filter((row) => row.value.categoria === 'FABRICACION').length}</dd></div><div><dt>Suministros</dt><dd>{selectedRows.filter((row) => row.value.categoria !== 'FABRICACION').length}</dd></div><div><dt>Peso fab.</dt><dd>{selectedRows.filter((row) => row.value.categoria === 'FABRICACION').reduce((total, row) => total + Number(row.value.peso_total_kg || 0), 0).toLocaleString('es-PE', { maximumFractionDigits: 2 })} kg</dd></div></dl>
              <div className="packing-manager__table-wrap"><table className="packing-manager__elements"><thead><tr><th>Incluir</th><th>Marca</th><th>Descripción</th><th>Cant. Excel</th><th>Cant. lote</th><th>Peso total kg</th><th>Área total m²</th></tr></thead><tbody>{draft.map((row, index) => <tr key={index}>
                <td><input type="checkbox" aria-label={`Incluir fila ${index + 1}`} checked={row.included} onChange={(event) => { setDraft(draft.map((entry, i) => i === index ? { ...entry, included: event.target.checked } : entry)); setConfirmChanges(false) }} /></td>
                {(['marca', 'descripcion'] as const).map((field) => <td key={field}><input aria-label={`${field === 'marca' ? 'Marca' : 'Descripción'} fila ${index + 1}`} disabled={!row.included} value={String(row.value[field] ?? '')} onChange={(event) => { setDraft(draft.map((entry, i) => i === index ? { ...entry, value: { ...entry.value, [field]: event.target.value } } : entry)); setConfirmChanges(false) }} /></td>)}
                <td>{String(row.source.cantidad)}</td><td><input type="number" min="1" step="1" aria-label={`Cantidad lote fila ${index + 1}`} disabled={!row.included} value={String(row.value.cantidad ?? '')} onChange={(event) => { setDraft(draft.map((entry, i) => i === index ? editPackingQuantity(entry, Number(event.target.value)) : entry)); setConfirmChanges(false) }} /></td>
                {(['peso_total_kg', 'area_total_m2'] as const).map((field) => <td key={field}><input type="number" min="0" step="any" aria-label={`${field === 'peso_total_kg' ? 'Peso' : 'Área'} total fila ${index + 1}`} disabled={!row.included} value={row.value[field] == null ? '' : String(row.value[field])} onChange={(event) => { setDraft(draft.map((entry, i) => i === index ? { ...entry, value: { ...entry.value, [field]: event.target.value === '' ? null : Number(event.target.value) } } : entry)); setConfirmChanges(false) }} />{((field === 'peso_total_kg' && row.needsWeight) || (field === 'area_total_m2' && row.needsArea)) && <small>Revisar: sin valor unitario</small>}</td>)}
              </tr>)}</tbody></table></div>
              {changes.length > 0 && <label className="packing-manager__confirm"><input type="checkbox" checked={confirmChanges} onChange={(event) => setConfirmChanges(event.target.checked)} />Confirmo las {changes.length} filas modificadas o excluidas para este lote. Se registrarán sus valores originales y revisados.</label>}
              {draftError && <p className="field__hint" role="status">{draftError}</p>}
              {preview.warnings.length > 0 && <ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
              {preview.canConfirmStaleHeader && <label className="packing-manager__confirm"><input type="checkbox" checked={confirmStaleHeader} onChange={(event) => setConfirmStaleHeader(event.target.checked)} /> Confirmo que el encabezado {preview.mismatchedOrderCodes[0]} pertenece a la OT {orderNumber}; el nombre del archivo sí coincide.</label>}
              {importBlockedByRoute && <p className="packing-manager__route-block" role="status">El archivo ya está validado. Activa una ruta para habilitar la importación.</p>}
              <div className="packing-manager__apply"><button type="button" className="button button--primary" disabled={busy || importBlockedByRoute || Boolean(draftError) || coverageChanged || (changes.length > 0 && !confirmChanges) || (preview.mismatchedOrderCodes.length > 0 && !confirmStaleHeader)} onClick={applyImport}>{busy ? 'Importando…' : 'Importar'}</button></div>
            </div>}
          </section>}
        </div>
        <footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button></footer>
    </Modal>
  )
}
