import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import {
  archivePackingList,
  createPackingList,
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
  const [name, setName] = useState(selected?.name ?? '')
  const [site, setSite] = useState(selected?.site ?? '')
  const [preview, setPreview] = useState<PackingListPreview | null>(null)
  const [confirmStaleHeader, setConfirmStaleHeader] = useState(false)
  const [archiveArmed, setArchiveArmed] = useState(false)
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

  // A workspace reload after route activation replaces the selected object but
  // keeps its id. Keying this reset to the id preserves a locally validated
  // Excel while the shared route editor opens, saves and closes.
  useEffect(() => {
    setName(selected?.name ?? '')
    setSite(selected?.site ?? '')
    setPreview(null)
    setConfirmStaleHeader(false)
    setArchiveArmed(false)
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
      const response = await createPackingList(orderId, cleanName)
      setNewName('')
      setName(cleanName)
      setSite('')
      setCreateOpen(false)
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
      await updatePackingListIdentity(selected.id, name.trim(), site.trim())
      setNotice('Estructura y site actualizados.')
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

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setParsing(true); setError(null); setNotice(''); setPreview(null); setConfirmStaleHeader(false)
    try {
      setPreview(await parsePackingListExcel(file, orderNumber, activeRouteCode || ''))
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo leer el archivo Excel.'))
    } finally { setParsing(false) }
  }

  async function applyImport() {
    if (!selected || !preview) return
    if (preview.fabricationCount > 0 && !activeRouteCode) {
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
        componentes: preview.components.map((component) => (
          component.categoria === 'FABRICACION'
            ? { ...component, ruta_codigo: activeRouteCode || '' }
            : component
        )),
        import_meta: {
          schema_version: 2,
          archivo: preview.fileName,
          hoja: preview.sheetName,
          site: site.trim(),
          ruta_codigo: activeRouteCode || '',
          ot_detectadas: preview.detectedOrderCodes,
          ot_diferencia_confirmada: confirmStaleHeader,
          advertencias: preview.warnings,
        },
      })
      setPreview(null)
      setNotice(response.message || 'Packing List importado correctamente.')
      onChanged(selected.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo importar el Packing List.'))
    } finally { setBusy(false) }
  }

  const importBlockedByRoute = Boolean(preview && preview.fabricationCount > 0 && !activeRouteCode)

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
              <button className="button button--primary" disabled={busy || !newName.trim()}>Crear</button>
            </form>}

            {selected && <div className="packing-manager__identity">
              <div className="packing-manager__identity-fields">
                <label className="field"><span>Nombre de la estructura</span><input type="text" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} /></label>
                <label className="field"><span>Site</span><input type="text" value={site} maxLength={100} onChange={(event) => setSite(event.target.value)} placeholder="Ubicación o frente" /></label>
              </div>
              <div className="packing-manager__identity-actions">
                <button type="button" className="button button--secondary" disabled={busy || !name.trim() || (name.trim() === selected.name && site.trim() === (selected.site ?? ''))} onClick={saveIdentity}>Guardar datos</button>
                <button type="button" className="packing-manager__archive" disabled={busy} onClick={archive}>{archiveArmed ? 'Confirmar archivo' : 'Archivar'}</button>
              </div>
            </div>}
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
              <dl><div><dt>Fabricación</dt><dd>{preview.fabricationCount}</dd></div><div><dt>Suministros</dt><dd>{preview.supplyCount}</dd></div><div><dt>Peso fab.</dt><dd>{preview.totalWeightKg.toLocaleString('es-PE', { maximumFractionDigits: 1 })} kg</dd></div></dl>
              {preview.warnings.length > 0 && <ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
              {preview.canConfirmStaleHeader && <label className="packing-manager__confirm"><input type="checkbox" checked={confirmStaleHeader} onChange={(event) => setConfirmStaleHeader(event.target.checked)} /> Confirmo que el encabezado {preview.mismatchedOrderCodes[0]} pertenece a la OT {orderNumber}; el nombre del archivo sí coincide.</label>}
              {importBlockedByRoute && <p className="packing-manager__route-block" role="status">El archivo ya está validado. Activa una ruta para habilitar la importación.</p>}
              <div className="packing-manager__apply"><button type="button" className="button button--primary" disabled={busy || importBlockedByRoute || (preview.mismatchedOrderCodes.length > 0 && !confirmStaleHeader)} onClick={applyImport}>{busy ? 'Importando…' : 'Importar'}</button></div>
            </div>}
          </section>}
        </div>
        <footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button></footer>
    </Modal>
  )
}
