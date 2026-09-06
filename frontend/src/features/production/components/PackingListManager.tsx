import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { Icon } from '../../../shared/ui/Icon'
import {
  archivePackingList,
  createPackingList,
  getProductionRoutes,
  importPackingList,
  renamePackingList,
} from '../api'
import { parsePackingListExcel, type PackingListPreview } from '../packingListExcel'
import type { ProductionOrderWorkspace } from '../types'

type PackingList = ProductionOrderWorkspace['packing_lists'][number]

interface PackingListManagerProps {
  orderId: number
  orderNumber: string
  packingLists: PackingList[]
  activeId: number | null
  onClose: () => void
  onChanged: (selectedId?: number) => void
}

export function PackingListManager({
  orderId, orderNumber, packingLists, activeId, onClose, onChanged,
}: PackingListManagerProps) {
  const [selectedId, setSelectedId] = useState<number | null>(activeId ?? packingLists[0]?.id ?? null)
  const selected = useMemo(() => packingLists.find((item) => item.id === selectedId) ?? null, [packingLists, selectedId])
  const [newName, setNewName] = useState('')
  const [name, setName] = useState(selected?.name ?? '')
  const [site, setSite] = useState(selected?.site ?? '')
  const [routeCode, setRouteCode] = useState('')
  const [routes, setRoutes] = useState<Array<{ id: number; codigo: string; nombre: string }>>([])
  const [preview, setPreview] = useState<PackingListPreview | null>(null)
  const [confirmStaleHeader, setConfirmStaleHeader] = useState(false)
  const [archiveArmed, setArchiveArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getProductionRoutes(controller.signal)
      .then((response) => setRoutes(response.rutas))
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setError(reason instanceof Error ? reason : new Error('No se pudieron cargar las rutas de fabricación.'))
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    setName(selected?.name ?? '')
    setSite(selected?.site ?? '')
    setPreview(null)
    setConfirmStaleHeader(false)
    setArchiveArmed(false)
    setNotice('')
    setError(null)
  }, [selected])

  async function create(event: FormEvent) {
    event.preventDefault()
    const cleanName = newName.trim()
    if (!cleanName) return
    setBusy(true); setError(null); setNotice('')
    try {
      const response = await createPackingList(orderId, cleanName)
      setNewName('')
      setNotice('Packing List creado.')
      onChanged(response.pl.id)
      setSelectedId(response.pl.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo crear el Packing List.'))
    } finally { setBusy(false) }
  }

  async function saveName() {
    if (!selected || !name.trim()) return
    setBusy(true); setError(null); setNotice('')
    try {
      await renamePackingList(selected.id, name.trim())
      setNotice('Nombre actualizado.')
      onChanged(selected.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo renombrar el Packing List.'))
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
      setPreview(await parsePackingListExcel(file, orderNumber, routeCode))
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo leer el archivo Excel.'))
    } finally { setParsing(false) }
  }

  async function applyImport() {
    if (!selected || !preview) return
    if (preview.mismatchedOrderCodes.length && !confirmStaleHeader) {
      setError(new Error('Confirma la diferencia del encabezado OT antes de aplicar la importación.'))
      return
    }
    setBusy(true); setError(null); setNotice('')
    try {
      const response = await importPackingList({
        pl_id: selected.id,
        expected_version: selected.version,
        componentes: preview.components,
        import_meta: {
          schema_version: 2,
          archivo: preview.fileName,
          hoja: preview.sheetName,
          site: site.trim(),
          ruta_codigo: routeCode,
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

  return (
    <div className="workspace-modal" role="dialog" aria-modal="true" aria-label="Administrar Packing Lists">
      <div className="workspace-modal__dialog packing-manager">
        <header className="workspace-modal__header">
          <div><h2>Packing Lists de {orderNumber}</h2><small>Alta, edición e importación operativa</small></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
        </header>
        <div className="workspace-modal__body">
          {error && <ApiErrorNotice error={error} />}
          {notice && <p className="packing-manager__notice" role="status">{notice}</p>}

          <section className="packing-manager__section" aria-labelledby="new-pl-heading">
            <h3 id="new-pl-heading">Nuevo Packing List</h3>
            <form className="packing-manager__inline" onSubmit={create}>
              <label className="field"><span>Nombre</span><input value={newName} maxLength={100} required onChange={(event) => setNewName(event.target.value)} placeholder="Ej. Torre principal" /></label>
              <button className="button button--primary" disabled={busy || !newName.trim()}>Crear</button>
            </form>
          </section>

          <section className="packing-manager__section" aria-labelledby="manage-pl-heading">
            <h3 id="manage-pl-heading">Packing List activo</h3>
            {packingLists.length ? <>
              <label className="field"><span>Seleccionar</span><select value={selectedId ?? ''} onChange={(event) => setSelectedId(Number(event.target.value))}>{packingLists.map((item) => <option key={item.id} value={item.id}>{item.name} · v{item.version}</option>)}</select></label>
              <div className="packing-manager__inline">
                <label className="field"><span>Nombre</span><input value={name} maxLength={100} onChange={(event) => setName(event.target.value)} /></label>
                <button type="button" className="button button--secondary" disabled={busy || !selected || !name.trim() || name.trim() === selected.name} onClick={saveName}>Renombrar</button>
                <button type="button" className="button button--danger" disabled={busy || !selected} onClick={archive}>{archiveArmed ? 'Confirmar archivo' : 'Archivar'}</button>
              </div>
            </> : <p className="packing-manager__empty">Crea el primer Packing List para habilitar la importación.</p>}
          </section>

          {selected && <section className="packing-manager__section" aria-labelledby="import-pl-heading">
            <h3 id="import-pl-heading">Importar Excel</h3>
            <div className="packing-manager__grid">
              <label className="field"><span>Site</span><input value={site} maxLength={100} onChange={(event) => setSite(event.target.value)} placeholder="Ubicación o frente" /></label>
              <label className="field"><span>Ruta de fabricación</span><select value={routeCode} onChange={(event) => { setRouteCode(event.target.value); setPreview(null) }}><option value="">Seleccionar ruta</option>{routes.map((route) => <option key={route.id} value={route.codigo}>{route.codigo} · {route.nombre}</option>)}</select></label>
            </div>
            <label className={`button button--secondary packing-manager__file ${parsing ? 'is-disabled' : ''}`}>
              {parsing ? 'Leyendo Excel…' : 'Seleccionar archivo Excel'}
              <input type="file" accept=".xlsx" disabled={parsing || busy} onChange={selectFile} />
            </label>
            <p className="packing-manager__hint">El archivo se valida localmente. Aplicarlo reemplaza el contenido actual usando la versión v{selected.version}.</p>

            {preview && <div className="packing-manager__preview">
              <header><strong>{preview.fileName}</strong><span>{preview.sheetName}</span></header>
              <dl><div><dt>Fabricación</dt><dd>{preview.fabricationCount}</dd></div><div><dt>Suministros</dt><dd>{preview.supplyCount}</dd></div><div><dt>Peso fab.</dt><dd>{preview.totalWeightKg.toLocaleString('es-PE', { maximumFractionDigits: 1 })} kg</dd></div></dl>
              {preview.warnings.length > 0 && <ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
              {preview.canConfirmStaleHeader && <label className="packing-manager__confirm"><input type="checkbox" checked={confirmStaleHeader} onChange={(event) => setConfirmStaleHeader(event.target.checked)} /> Confirmo que el encabezado {preview.mismatchedOrderCodes[0]} pertenece a la OT {orderNumber}; el nombre del archivo sí coincide.</label>}
              <button type="button" className="button button--primary" disabled={busy || (preview.mismatchedOrderCodes.length > 0 && !confirmStaleHeader)} onClick={applyImport}>{busy ? 'Aplicando…' : 'Validar y aplicar'}</button>
            </div>}
          </section>}
        </div>
        <footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button></footer>
      </div>
    </div>
  )
}
