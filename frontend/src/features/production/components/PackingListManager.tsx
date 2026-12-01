import { useEffect, useState, type ChangeEvent } from 'react'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { getJson } from '../../../shared/api/client'
import { useCan } from '../../../shared/session'
import { createPackingDraft, editPackingQuantity, packingDraftError, packingDraftChanges, type PackingDraftRow } from '../packingListDraft'
import { archivePackingList, createPackingList, deletePackingList, importNewPackingList, importPackingList, updatePackingListIdentity } from '../api'
import { parsePackingListExcel, type PackingListPreview } from '../packingListExcel'
import { plantDate, progressPath } from '../packingProgress'
import type { ProductionOrderWorkspace } from '../types'

type PackingList = ProductionOrderWorkspace['packing_lists'][number]

interface PackingListManagerProps {
  orderId: number
  orderNumber: string
  packingLists: PackingList[]
  activeId: number | null
  startNew?: boolean
  returnFocus?: HTMLElement | null
  productionDay?: boolean
  onClose: () => void
  onChanged: (selectedId?: number) => void
}

export function PackingListManager({
  orderId, orderNumber, packingLists, activeId, startNew, returnFocus, productionDay = false, onClose, onChanged,
}: PackingListManagerProps) {
  const suggestedName = `Lote ${1 + Math.max(0, ...packingLists.map(item => Number(/^lote\s+(\d+)$/i.exec(item.name)?.[1] ?? 0)))}`
  const [selectedId, setSelectedId] = useState(startNew ? null : activeId ?? packingLists[0]?.id ?? null)
  const selected = packingLists.find(item => item.id === selectedId)
  const [name, setName] = useState(selected?.name ?? (startNew ? suggestedName : ''))
  const [site, setSite] = useState(selected?.site ?? '')
  const [preview, setPreview] = useState<PackingListPreview | null>(null)
  const [draft, setDraft] = useState<PackingDraftRow[]>([])
  const [structureCount, setStructureCount] = useState('')
  const [quantityBase, setQuantityBase] = useState<'total' | 'estructura'>('total')
  const [confirmChanges, setConfirmChanges] = useState(false)
  const [confirmStaleHeader, setConfirmStaleHeader] = useState(false)
  const [progressVersion, setProgressVersion] = useState(0)
  const [confirmRevision, setConfirmRevision] = useState(false)
  const [revisionObservation, setRevisionObservation] = useState('')
  // Archivar un lote y revisar uno que ya tiene avance es sólo del administrador.
  const canCorrect = useCan('production.lot.correct')
  const [archiveArmed, setArchiveArmed] = useState(false)
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const selectedRows = draft.filter(row => row.included)
  const changes = packingDraftChanges(draft)
  const draftError = packingDraftError(draft)
  const structures = Number(structureCount)
  const validStructures = Number.isInteger(structures) && structures >= 1 && structures <= 100000
  const needsStructures = quantityBase === 'estructura' || structureCount !== ''
  const multiplier = quantityBase === 'estructura' && validStructures ? structures : 1
  const lotQuantity = selectedRows.reduce((sum, row) => sum + Number(row.value.cantidad || 0), 0) * multiplier
  const weight = selectedRows.reduce((sum, row) => sum + Number(row.value.peso_total_kg ?? 0), 0) * multiplier

  useEffect(() => {
    const controller = new AbortController()
    setProgressVersion(0)
    setConfirmRevision(false)
    if (selected) getJson<{ data: { version: number; structures?: number | null } }>(progressPath(orderId, selected.id) + '/avance', controller.signal)
      .then(result => {
        if (controller.signal.aborted) return
        setProgressVersion(result.data.version)
        if (result.data.structures) setStructureCount(current => current || String(result.data.structures))
      })
      .catch(() => { /* The import endpoint also guards existing progress. */ })
    return () => controller.abort()
  }, [orderId, selectedId, selected?.version])

  function selectTarget(id: number | null) {
    const target = packingLists.find(item => item.id === id)
    setSelectedId(id)
    setName(target?.name ?? suggestedName)
    setSite(target?.site ?? '')
    setPreview(null)
    setDraft([])
    setStructureCount('')
    setQuantityBase('total')
    setRevisionObservation('')
    setArchiveArmed(false)
    setDeleteArmed(false)
    setNotice('')
    setError(null)
  }

  function changeRow(index: number, change: (row: PackingDraftRow) => PackingDraftRow) {
    setDraft(previous => previous.map((row, rowIndex) => rowIndex === index ? change(row) : row))
    setConfirmChanges(false)
  }

  async function createEmpty() {
    if (selected || !name.trim() || busy || parsing) return
    setBusy(true)
    setError(null)
    try {
      const { pl } = await createPackingList(orderId, name.trim(), undefined, site.trim())
      onChanged(pl.id)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo crear el lote.'))
    } finally { setBusy(false) }
  }

  async function saveIdentity() {
    if (!selected || !name.trim()) return
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      await updatePackingListIdentity(selected.id, name.trim(), site.trim())
      setNotice('Datos del packing list guardados.')
      onChanged(selected.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudieron guardar los datos del packing list.'))
    } finally { setBusy(false) }
  }

  async function archive() {
    if (!selected) return
    if (!archiveArmed) {
      setArchiveArmed(true)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await archivePackingList(selected.id)
      onChanged()
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo archivar el packing list.'))
    } finally {
      setBusy(false)
      setArchiveArmed(false)
    }
  }

  async function remove() {
    if (!selected) return
    setBusy(true)
    setError(null)
    try {
      await deletePackingList(selected.id, selected.version)
      onChanged(packingLists.find(row => row.id !== selected.id)?.id)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo borrar el packing list.'))
    } finally {
      setBusy(false)
      setDeleteArmed(false)
    }
  }

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setParsing(true)
    setError(null)
    setNotice('')
    setPreview(null)
    setConfirmStaleHeader(false)
    setConfirmChanges(false)
    try {
      const result = await parsePackingListExcel(file, orderNumber, '')
      setPreview(result)
      setDraft(createPackingDraft(result.components))
      if (!selected) setName(current => current.trim() ? current : result.fileName.replace(/\.xlsx$/i, '').slice(0, 100))
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo leer el archivo Excel.'))
    } finally { setParsing(false) }
  }

  const canImport = Boolean(preview && (selected || name.trim()) && !draftError
    && (!needsStructures || validStructures)
    && (changes.length === 0 || confirmChanges)
    && (!preview.mismatchedOrderCodes.length || confirmStaleHeader)
    && (progressVersion === 0 || (canCorrect && confirmRevision && revisionObservation.trim())))

  async function applyImport() {
    if (!preview || !canImport || busy) return
    setBusy(true)
    setError(null)
    setNotice('')
    const editedRows = selectedRows.map(({ value }) => value)
    const workbook = {
      ...(productionDay ? { production_day_import: true } : {}),
      ...(preview.sourceBase64 ? { source_file: { base64: preview.sourceBase64, rows: preview.components } } : {}),
      componentes: multiplier === 1 ? editedRows : createPackingDraft(editedRows, multiplier).map(row => row.value),
      import_meta: {
        schema_version: 2,
        archivo: preview.fileName,
        hoja: preview.sheetName,
        site: (selected ? selected.site ?? '' : site).trim(),
        ruta_codigo: '',
        ot_detectadas: preview.detectedOrderCodes,
        ot_diferencia_confirmada: confirmStaleHeader,
        advertencias: preview.warnings,
        ajustes: changes,
        ...(validStructures ? { alcance_fabricacion: { base: quantityBase, estructuras: structures } } : {}),
        avance_sin_ruta: true,
      },
    }
    try {
      let importedId = selected?.id
      if (selected) {
        await importPackingList({
          ...workbook,
          pl_id: selected.id,
          expected_version: selected.version,
          ...(progressVersion ? {
            reconcile_avance: confirmRevision,
            expected_progress_version: progressVersion,
            revision_observation: revisionObservation,
            revision_retry_key: crypto.randomUUID(),
            revision_date: plantDate(),
          } : {}),
        })
      } else {
        const result = await importNewPackingList(orderId, name.trim(), workbook)
        importedId = result.pl.id
      }
      onChanged(importedId)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo importar el packing list.'))
    } finally { setBusy(false) }
  }

  return (
    <Modal onClose={onClose} returnFocus={returnFocus} busy={busy || parsing} label="Administrar Packing Lists" dialogClassName="packing-manager">
      <header className="workspace-modal__header">
        <div><h2>Packing list · OT {orderNumber}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar" disabled={busy || parsing}><Icon name="close" /></button>
      </header>
      <div className="workspace-modal__body packing-manager__body">
        {error && <ApiErrorNotice error={error} />}
        {notice && <p className="packing-manager__notice" role="status">{notice}</p>}
        <section className="packing-manager__scope" aria-label="Packing list seleccionado">
          {packingLists.length > 0 && <label className="field"><span>Packing list</span>
            <select value={selectedId ?? ''} disabled={parsing || busy} onChange={event => selectTarget(event.target.value ? Number(event.target.value) : null)}>
              <option value="">Nuevo packing list</option>
              {packingLists.map(item => <option key={item.id} value={item.id}>{item.name} · v{item.version}</option>)}
            </select>
          </label>}
          <div className="packing-manager__identity">
            <div className="packing-manager__identity-fields">
              <label className="field"><span>Nombre del packing list</span><input value={name} maxLength={100} disabled={busy} onChange={event => setName(event.target.value)} /></label>
              <label className="field"><span>Site (opcional)</span><input aria-label="Site" value={site} maxLength={150} disabled={busy} onChange={event => setSite(event.target.value)} /></label>
            </div>
            {selected && <div className="packing-manager__identity-actions">
              <button type="button" className="button button--secondary" disabled={busy || !name.trim() || (name.trim() === selected.name && site.trim() === (selected.site ?? ''))} onClick={saveIdentity}>Guardar datos</button>
              {canCorrect && <button type="button" className="button button--secondary packing-manager__delete" disabled={busy || selected.component_count > 0}
                title={selected.component_count > 0 ? 'Tiene piezas registradas. Usa Archivar.' : undefined}
                onClick={() => { setDeleteArmed(true); setArchiveArmed(false) }}>Borrar</button>}
              {canCorrect && <button type="button" className="packing-manager__archive" disabled={busy} onClick={archive}>{archiveArmed ? 'Confirmar archivo' : 'Archivar'}</button>}
            </div>}
            {!selected && !preview && <button type="button" className="button button--secondary"
              disabled={busy || parsing || !name.trim()} onClick={createEmpty}>Crear lote vacío</button>}
          </div>
          {selected && deleteArmed && <div className="packing-manager__lot-context" role="region" aria-label="Confirmar borrado del Packing List">
            <p>¿Borrar <strong>{selected.name}</strong>? El borrado es definitivo para un packing list vacío y sin historial.</p>
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => setDeleteArmed(false)}>Cancelar borrado</button>
            <button type="button" className="button button--secondary packing-manager__delete" disabled={busy} onClick={remove}>Borrar Packing List</button>
          </div>}
          {selected && selected.component_count > 0 && canCorrect && <p className="field__hint">Este packing list tiene piezas. Archivar lo quita de la producción y conserva su historial.</p>}
        </section>

        <section className="packing-manager__import" aria-labelledby="import-pl-heading">
          <h3 id="import-pl-heading">Importar Excel</h3>
          <div className="packing-manager__file-row">
            <label className={'button button--secondary packing-manager__file' + (busy || parsing ? ' is-disabled' : '')}>
              {parsing ? 'Validando Excel…' : 'Seleccionar archivo Excel'}
              <input type="file" accept=".xlsx" disabled={parsing || busy} onChange={selectFile} />
            </label>
            {preview && <div className="packing-manager__file-state"><Icon name="document" /><span><strong>{preview.fileName}</strong></span></div>}
          </div>

          {preview && <div className="packing-manager__preview">
            <h4>Revisar elementos</h4>
            <div className="packing-manager__identity-fields">
              <div className="packing-manager__multiplier" role="group" aria-label="Cantidades del Excel">
                <span className="packing-manager__multiplier-label">Las cantidades del Excel son</span>
                <div className="packing-manager__segments" role="radiogroup" aria-label="Base de las cantidades">
                  <button type="button" role="radio" aria-checked={quantityBase === 'total'} disabled={busy}
                    onClick={() => setQuantityBase('total')}>Totales del lote</button>
                  <button type="button" role="radio" aria-checked={quantityBase === 'estructura'} disabled={busy}
                    onClick={() => { setQuantityBase('estructura'); if (!validStructures) setStructureCount('1') }}>Por estructura</button>
                </div>
                {quantityBase === 'estructura' ? <div className="packing-manager__factor">
                  <span>Multiplicar por</span>
                  <div className="packing-manager__chips" role="radiogroup" aria-label="Multiplicador">
                    {[1, 2, 3, 4, 5, 10].map(value => <button key={value} type="button" role="radio" disabled={busy}
                      aria-checked={structures === value} onClick={() => setStructureCount(String(value))}>×{value}</button>)}
                  </div>
                  <label className="packing-manager__factor-other"><span>Otro</span>
                    <input type="number" inputMode="numeric" min={1} max={100000} step={1} aria-label="Estructuras del lote"
                      value={structureCount} disabled={busy} onChange={event => setStructureCount(event.target.value)} /></label>
                </div> : <label className="field packing-manager__structures-optional"><span>Estructuras del lote (opcional)</span>
                  <input type="number" inputMode="numeric" min={1} max={100000} step={1} aria-label="Estructuras del lote"
                    value={structureCount} disabled={busy} onChange={event => setStructureCount(event.target.value)} /></label>}
              </div>
            </div>
            <p className="field__hint packing-manager__factor-result" role="status">{quantityBase === 'estructura'
              ? (validStructures
                ? `Cada cantidad del Excel se multiplica por ${structures}: ${selectedRows.length} códigos · ${lotQuantity.toLocaleString('es-PE')} piezas${selectedRows.some(row => row.value.peso_total_kg != null) ? ` · ${weight.toLocaleString('es-PE', { maximumFractionDigits: 2 })} kg` : ''}.`
                : 'Ingresa cuántas estructuras lleva el lote (entero entre 1 y 100 000).')
              : 'Las cantidades del Excel se usan tal cual. Indicar las estructuras es opcional y sólo sirve para ver el desglose.'}</p>
            {progressVersion > 0 && !canCorrect && <p className="field__hint" role="status">Este lote ya tiene avance: sólo el administrador puede revisarlo o cambiar su multiplicador.</p>}
            {progressVersion > 0 && canCorrect && <div className="production-integrity">
              <p>Este packing list tiene avance registrado. La revisión conserva las cantidades por estado y el historial.</p>
              <label className="field"><span>Motivo de la revisión</span><input value={revisionObservation} onChange={event => setRevisionObservation(event.target.value)} maxLength={2000} /></label>
              <label><input type="checkbox" checked={confirmRevision} onChange={event => setConfirmRevision(event.target.checked)} />Confirmo la revisión conservando el avance.</label>
            </div>}
            <dl>
              <div><dt>Códigos</dt><dd>{selectedRows.length}</dd></div>
              <div><dt>Piezas del lote</dt><dd>{lotQuantity}</dd></div>
              <div><dt>Peso registrado</dt><dd>{selectedRows.some(row => row.value.peso_total_kg != null) ? weight.toLocaleString('es-PE', { maximumFractionDigits: 4 }) + ' kg' : 'S/D'}</dd></div>
            </dl>
            <div className="packing-manager__table-wrap"><table className="packing-manager__elements">
              <thead><tr><th>Incluir</th><th>Marca</th><th>Descripción</th><th>Sección</th>
                <th>{quantityBase === 'estructura' ? 'Cantidad por estructura' : 'Cantidad'}</th><th>Peso total kg</th><th>Área total m²</th></tr></thead>
              <tbody>{draft.map((row, index) => <tr key={index}>
                <td><input type="checkbox" aria-label={'Incluir fila ' + (index + 1)} checked={row.included} disabled={busy}
                  onChange={({ target: { checked } }) => changeRow(index, entry => ({ ...entry, included: checked }))} /></td>
                {(['marca', 'descripcion'] as const).map(field => <td key={field}><input
                  aria-label={(field === 'marca' ? 'Marca' : 'Descripción') + ' fila ' + (index + 1)}
                  disabled={busy || !row.included} value={String(row.value[field] ?? '')}
                  onChange={({ target: { value } }) => changeRow(index, entry => ({ ...entry, value: { ...entry.value, [field]: value } }))} /></td>)}
                <td>{row.value.categoria === 'FABRICACION' && (!row.value.subcategoria || row.value.subcategoria === 'MASTILES' || row.value.subcategoria === 'EEMM_CERCO')
                  ? <select aria-label={'Sección fila ' + (index + 1)} value={String(row.value.subcategoria ?? '')} disabled={busy || !row.included}
                    onChange={({ target: { value } }) => changeRow(index, entry => ({ ...entry, value: { ...entry.value, subcategoria: value || null } }))}>
                    <option value="">General</option><option value="MASTILES">Mástiles</option><option value="EEMM_CERCO">EEMM y cerco</option>
                  </select> : '—'}</td>
                <td><input type="number" min="1" step="1" aria-label={'Cantidad fila ' + (index + 1)}
                  disabled={busy || !row.included} value={String(row.value.cantidad ?? '')}
                  onChange={({ target: { value } }) => changeRow(index, entry => editPackingQuantity(entry, Number(value)))} /></td>
                {(['peso_total_kg', 'area_total_m2'] as const).map(field => <td key={field}><input
                  type="number" min="0" step="any" aria-label={(field === 'peso_total_kg' ? 'Peso' : 'Área') + ' total fila ' + (index + 1)}
                  disabled={busy || !row.included} value={String(row.value[field] ?? '')}
                  onChange={({ target: { value } }) => changeRow(index, entry => ({
                    ...entry, value: { ...entry.value, [field]: value === '' ? null : Number(value) },
                  }))} />
                  {((field === 'peso_total_kg' && row.needsWeight && row.value[field] == null)
                    || (field === 'area_total_m2' && row.needsArea && row.value[field] == null)) && <small>Registrar total revisado</small>}
                </td>)}
              </tr>)}</tbody>
            </table></div>
            {changes.length > 0 && <label className="packing-manager__confirm"><input type="checkbox" checked={confirmChanges} onChange={event => setConfirmChanges(event.target.checked)} />Confirmo las {changes.length} filas modificadas o excluidas.</label>}
            {draftError && <p className="field__hint" role="status">{draftError}</p>}
            {preview.warnings.length > 0 && <ul>{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
            {preview.canConfirmStaleHeader && <label className="packing-manager__confirm"><input type="checkbox" checked={confirmStaleHeader} onChange={event => setConfirmStaleHeader(event.target.checked)} />Confirmo que el encabezado {preview.mismatchedOrderCodes[0]} pertenece a la OT {orderNumber}.</label>}
            <div className="packing-manager__apply"><button type="button" className="button button--primary" disabled={busy || !canImport} onClick={applyImport}>{busy ? 'Importando…' : 'Importar'}</button></div>
          </div>}
        </section>
      </div>
      <footer className="workspace-modal__footer"><button type="button" className="button button--secondary" disabled={busy || parsing} onClick={onClose}>Cerrar</button></footer>
    </Modal>
  )
}
