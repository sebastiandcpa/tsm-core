import { useEffect, useRef, useState } from 'react'
import { getJson } from '../../../shared/api/client'
import { useCan } from '../../../shared/session'
import { ApiErrorNotice, SkeletonTable } from '../../../shared/ui/PageState'
import { Modal } from '../../../shared/ui/Modal'
import { preparePhotoReportDocument } from '../../reports/photoReportDocument'
import { columnStates, distributionError, editDistribution, getPackingProgress, plantDate, progressDocument, progressPath, savePackingProgress, stateLabels, summarizeDraft, type PackingProgress, type PieceState, type ProgressRow } from '../packingProgress'
import { PackingProgressBars, formatProgressNumber as format } from './PackingProgressBars'
import { PackingProgressSharing } from './PackingProgressSharing'
import { SharedReportFooter, SharedReportHeader, SharedReportMasthead } from './SharedProgressReport'
import { SharedProgressTable } from './SharedProgressTable'
import '../packing-progress.css'
import '../shared-packing-progress.css'

const actionLabels: Record<string, string> = { initialize: 'Distribución inicial', save: 'Edición de distribución', move: 'Mover cantidad', reconcile: 'Revisión de alcance' }

export function PackingProgressPanel({ orderId, packingListId, canEdit, refreshKey, onManage, onChanged, onDirtyChange }: {
  orderId: number; packingListId: number; canEdit: boolean; refreshKey: number; onManage: () => void
  onChanged?: () => void; onDirtyChange?: (dirty: boolean) => void
}) {
  const canExport = useCan('reports.generate')
  const [data, setData] = useState<PackingProgress | null>(null)
  const [rows, setRows] = useState<ProgressRow[]>([])
  const [client, setClient] = useState('')
  const [date, setDate] = useState(plantDate)
  const [asOf, setAsOf] = useState('')
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const [state, setState] = useState('')
  const [observation, setObservation] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)
  const [sharingOpen, setSharingOpen] = useState(false)
  const [scopeEditing, setScopeEditing] = useState(false)
  const [moveRow, setMoveRow] = useState<ProgressRow | null>(null)
  const [origin, setOrigin] = useState<PieceState>('process')
  const [destination, setDestination] = useState<PieceState>('ready')
  const [amount, setAmount] = useState(1)
  const [sources, setSources] = useState<Array<{ id: number; filename: string; packing_version: number; corrections: unknown[]; imported_rows: unknown[]; scope?: { base: 'total' | 'estructura'; estructuras: number | null } }>>([])
  const retry = useRef<{ signature: string; key: string } | null>(null)
  const documentUrls = useRef<string[]>([])
  useEffect(() => () => { documentUrls.current.forEach(url => URL.revokeObjectURL(url)) }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(null); setConfirmed(false); setScopeEditing(false); setNotice('')
    getPackingProgress(orderId, packingListId, asOf, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setData(result.data); setRows(result.data.rows); setClient(result.data.client); retry.current = null
    }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error('No se pudo cargar Avance.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    getJson<{ data: typeof sources }>(`${progressPath(orderId, packingListId)}/sources`, controller.signal)
      .then(result => { if (!controller.signal.aborted) setSources(result.data) })
      .catch(() => { if (!controller.signal.aborted) setSources([]) })
    return () => controller.abort()
  }, [orderId, packingListId, asOf, refreshKey, reload])

  const savedRows = new Map(data?.rows.map(row => [row.id, row]))
  const dirtyRows = rows.filter(row => JSON.stringify(row) !== JSON.stringify(savedRows.get(row.id)))
  const dirty = !!data && (dirtyRows.length > 0 || client !== data.client)
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  useEffect(() => () => { onDirtyChange?.(false) }, [onDirtyChange])

  if (loading) return <SkeletonTable rows={8} />
  if (!data) return <div>{error && <ApiErrorNotice error={error} />}<button className="button button--secondary" onClick={() => setReload(n => n + 1)}>Reintentar Avance</button></div>
  const importedScope = sources[0]?.scope
  const invalid = rows.map(distributionError).find(Boolean)
  const reconciliation = data.reconciliation.length > 0
  const editable = canEdit && !asOf && !busy && !reconciliation
  const includeControls = !data.initialized || scopeEditing
  const scopeUnits = importedScope?.base === 'estructura' ? importedScope.estructuras : null
  const structures = scopeUnits && rows.every(row => row.quantity % scopeUnits === 0) ? scopeUnits : undefined
  const summary = dirtyRows.length && !reconciliation && !asOf
    ? summarizeDraft(rows.filter(row => row.included).map(row => distributionError(row) ? savedRows.get(row.id) ?? row : row))
    : data.summary
  const lastUpdate = data.history[0]?.registered_at
  const shown = rows.filter(r => (includeControls || r.included)
    && (!search || `${r.code} ${r.description}`.toLowerCase().includes(search.toLowerCase()))
    && (!location || r.location === location) && (!state || (state === 'mixed' ? Object.values(r.counts).filter(n => n > 0).length > 1 : r.counts[state as PieceState] > 0)))

  async function save(action: string, move?: Record<string, unknown>) {
    if (!data) return
    const rowUpdates = action === 'initialize' ? rows : action === 'reconcile' && !scopeEditing ? [] : dirtyRows
    const command = { action, expected_version: data.version, packing_version: data.current_packing_version,
      date, observation, client, confirmed,
      ...(move ? { move } : { rows: rowUpdates.map(r => ({
        id: r.id, ...(scopeEditing ? {} : { counts: r.counts }),
        ...(includeControls ? { included: r.included } : {}),
      })) }) }
    const signature = JSON.stringify(command)
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() }
    setBusy(true); setError(null); setNotice('')
    try {
      const result = await savePackingProgress(orderId, packingListId, { ...command, retry_key: retry.current.key })
      setData(result.data); setRows(result.data.rows); setClient(result.data.client); setConfirmed(false); setScopeEditing(false); setObservation(''); setMoveRow(null)
      retry.current = null; setNotice('Avance guardado y compartido con los usuarios autorizados.')
      onChanged?.()
    } catch (reason) { setError(reason instanceof Error ? reason : new Error('No se pudo guardar Avance.')) }
    finally { setBusy(false) }
  }

  async function exportReport(manual: boolean) {
    const target = window.open('', '_blank')
    setBusy(true); setError(null)
    try {
      const result = await progressDocument(orderId, packingListId, manual, asOf)
      const url = URL.createObjectURL(new Blob([preparePhotoReportDocument(result.data.html_report)], { type: 'text/html;charset=utf-8' }))
      documentUrls.current.push(url)
      if (target) target.location.href = url
      else { URL.revokeObjectURL(url); throw new Error('Permite abrir la ventana del informe para imprimir o guardar PDF.') }
    } catch (reason) { target?.close(); setError(reason instanceof Error ? reason : new Error('No se pudo exportar el informe.')) }
    finally { setBusy(false) }
  }

  return <section className="packing-progress progress-sheet progress-sheet--office" aria-label="Control de avance del packing list">
    <SharedReportMasthead title="Control de avance de producción" order={data.order} context={data.packing_name} />
    <div className="packing-progress__actions progress-sheet__toolbar">
      {canEdit && <button className="button button--secondary" disabled={busy || dirty} onClick={onManage}>Importar / revisar Excel</button>}
      {canEdit && data.initialized && !asOf && !reconciliation && <button className="button button--secondary" disabled={busy || (!scopeEditing && dirty)} onClick={() => {
        if (scopeEditing) { setRows(data.rows); setObservation(''); setConfirmed(false) }
        setScopeEditing(open => !open)
      }}>{scopeEditing ? 'Cancelar edición de elementos' : 'Editar elementos incluidos'}</button>}
      {canEdit && data.initialized && <button className="button button--secondary" aria-expanded={sharingOpen} onClick={() => setSharingOpen(open => !open)}>Enlaces y fotos</button>}
      {canExport && data.initialized && <><button className="button button--secondary" disabled={busy || dirty || reconciliation || !data.exists_at_date} onClick={() => exportReport(false)}>Informe PDF</button><button className="button button--secondary" disabled={busy || dirty || reconciliation || !data.exists_at_date} onClick={() => exportReport(true)}>Completar a mano</button></>}
    </div>
    {sharingOpen && <PackingProgressSharing orderId={orderId} packingListId={packingListId} />}
    {importedScope?.estructuras && <p>{importedScope.estructuras} estructuras · Excel {importedScope.base === 'estructura' ? 'por estructura' : 'con cantidades totales'}.</p>}
    {error && <ApiErrorNotice error={error} />}{notice && <p role="status">{notice}</p>}
    <SharedReportHeader data={{ ...data, start_date: data.history.at(-1)?.date ?? null, updated_at: lastUpdate ? `${lastUpdate}Z` : null }}
      clientField={<input aria-label="Cliente" value={client} maxLength={250} disabled={!editable || scopeEditing} placeholder="Completar cliente" onChange={e => setClient(e.target.value)} />} />
    <div className="packing-progress__meta">
      <label className="field"><span>Acumulado a una fecha</span><input type="date" value={asOf} max={plantDate()} disabled={busy || dirty} onChange={e => setAsOf(e.target.value)} /></label>
      {asOf && <button className="button button--secondary" onClick={() => setAsOf('')}>Volver al estado actual</button>}
      <button className="button button--secondary" disabled={busy} onClick={() => { setReload(n => n + 1); onChanged?.() }}>{dirty ? 'Descartar cambios y recargar' : 'Actualizar'}</button>
    </div>
    {!data.initialized && <div className="packing-progress__review"><h3>Revisar distribución inicial</h3><p>Distribuye las piezas que ya estén trabajadas y selecciona los elementos que entran en el avance.</p></div>}
    {scopeEditing && <p className="packing-progress__review">Marca los códigos que deben aparecer en el avance.</p>}
    {asOf && <p role="status">{data.exists_at_date ? `Acumulado al ${asOf}.` : 'No había un control confirmado en esta fecha.'} Esta consulta no representa las piezas trabajadas durante el día.</p>}
    {reconciliation && !asOf && <div className="packing-progress__review"><h3>Revisión del packing list pendiente</h3><p>Se detectaron cambios. El control conserva la distribución anterior hasta confirmar la reconciliación.</p><table className="data-table"><thead><tr><th>Código</th><th>Cantidad anterior → nueva</th><th>Peso anterior → nuevo kg</th></tr></thead><tbody>{data.reconciliation.map(c => <tr key={c.id}><td>{c.code}</td><td>{String(c.before?.quantity ?? '—')} → {String(c.after?.quantity ?? '—')}</td><td>{format(c.before?.weight as string | null ?? null)} → {format(c.after?.weight as string | null ?? null)}</td></tr>)}</tbody></table></div>}
    <section className="progress-sheet__section" aria-label="Resumen del avance">
      <h2>B. Avance general</h2>
      <PackingProgressBars summary={summary} report />
      {dirty && <p className="progress-sheet__status" role="status">Cambios pendientes de guardar.</p>}
    </section>
    <section className="progress-sheet__section" aria-label="Avance por código">
      <h2>C. Avance por código · Packing list</h2>
    <div className="packing-progress__filters"><label className="field"><span>Buscar código o descripción</span><input value={search} onChange={e => setSearch(e.target.value)} type="search" /></label><label className="field"><span>Ubicación</span><select value={location} onChange={e => setLocation(e.target.value)}><option value="">Todas</option>{[...new Set(rows.map(r => r.location).filter(Boolean))].map(l => <option key={l}>{l}</option>)}</select></label><label className="field"><span>Estado</span><select value={state} onChange={e => setState(e.target.value)}><option value="">Todos</option>{Object.entries(stateLabels).map(([s, label]) => <option value={s} key={s}>{label}</option>)}<option value="mixed">Parcial (distribución mixta)</option></select></label></div>
    <SharedProgressTable rows={shown} structures={structures} totals={summary} disabled={!editable || scopeEditing}
      rowDisabled={row => !row.included}
      onEdit={(id, state, quantity) => {
        setRows(previous => previous.map(row => row.id === id ? editDistribution(row, state, quantity) : row))
        setConfirmed(false)
      }}
      include={includeControls ? row => <input type="checkbox" aria-label={`Incluir ${row.code}`} checked={row.included}
        disabled={!editable || row.quantity <= 0} onChange={event => {
          const included = event.target.checked
          setRows(previous => previous.map(item => item.id === row.id ? { ...item, included } : item))
          setConfirmed(false)
        }} /> : undefined}
      action={data.initialized && canEdit ? row => <button type="button" className="button button--secondary button--compact"
        disabled={!editable || dirty || scopeEditing} onClick={() => { setMoveRow(row); setAmount(1) }}>Mover cantidad</button> : undefined} />
    {canEdit && !asOf && <div className="packing-progress__save"><label className="field"><span>Fecha del avance</span><input type="date" value={date} max={plantDate()} disabled={busy} onChange={e => setDate(e.target.value)} /></label><label className="field"><span>Observación / motivo de revisión</span><input maxLength={2000} value={observation} disabled={busy} onChange={e => setObservation(e.target.value)} /></label>
      {(!data.initialized || reconciliation || scopeEditing) && <label className="packing-progress__confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />Confirmo {scopeEditing ? 'los elementos incluidos' : data.initialized ? 'la revisión del packing list' : 'la distribución inicial'}.</label>}
      {invalid && <p role="alert">{invalid}</p>}
      <button className="button button--primary" disabled={busy || !!invalid || !rows.length || (data.initialized && !reconciliation && !dirty) || ((!data.initialized || reconciliation || scopeEditing) && !confirmed) || ((reconciliation || scopeEditing) && !observation.trim())} onClick={() => save(!data.initialized ? 'initialize' : reconciliation || scopeEditing ? 'reconcile' : 'save')}>{busy ? 'Guardando…' : !data.initialized ? 'Crear control de avance' : reconciliation ? 'Confirmar revisión' : scopeEditing ? 'Guardar elementos incluidos' : `Guardar ${dirtyRows.length} filas`}</button>
    </div>}
    </section>
    <p className="packing-progress__legend"><b>Leyenda:</b> Pendiente: sin habilitar / no disponible. Habilitado: tronzadora o cizalla. En proceso: trazado, perforación, armado, soldadura, codificación o limpieza. Listo: fierro negro terminado. Galvanizado: enviado, pendiente de retorno. Completo: retornó o terminó sin requerir galvanizado. Parcial: varios estados, sin duplicar piezas.</p>
    <details className="packing-progress__history"><summary>Historial compartido · {data.history.length} registros</summary><p>Las distribuciones son acumuladas. Sus diferencias son cambios de estado o correcciones, no piezas fabricadas durante un día.</p>{data.history.map(event => <details key={event.id}><summary>{event.date} · {event.user} · {actionLabels[event.kind]} · v{event.version}</summary><p>{event.observation || 'Sin observación'} · Registrado {new Date(`${event.registered_at}Z`).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</p><div className="data-table-scroll"><table className="data-table"><thead><tr><th>Código</th><th>Cantidad / peso anterior → nuevo</th>{columnStates.map(s => <th key={s}>{stateLabels[s]} antes → después (variación)</th>)}</tr></thead><tbody>{event.after.rows.filter(r => JSON.stringify(r) !== JSON.stringify(event.before?.rows.find(b => b.id === r.id))).map(r => { const previous = event.before?.rows.find(b => b.id === r.id); return <tr key={r.id}><td>{r.code}{!r.included && ' (excluido)'}</td><td>{previous?.quantity ?? '—'} / {format(previous?.weight ?? null)} → {r.quantity} / {format(r.weight)}</td>{columnStates.map(s => <td key={s}>{previous?.counts[s] ?? '—'} → {r.counts[s]} ({r.counts[s] - (previous?.counts[s] ?? 0)})</td>)}</tr> })}{event.before?.rows.filter(r => !event.after.rows.some(a => a.id === r.id)).map(r => <tr key={r.id}><td>{r.code}</td><td colSpan={7}>Retirado en revisión · antes: {r.quantity} piezas / {format(r.weight)} kg</td></tr>)}</tbody></table></div></details>)}</details>
    <details><summary>Archivos originales y correcciones · {sources.length}</summary>{sources.length ? sources.map(source => <details key={source.id}><summary>{source.filename} · packing v{source.packing_version}</summary><a href={`${progressPath(orderId, packingListId)}/sources/${source.id}`} download>Descargar original</a><p>{source.imported_rows.length} filas importadas · {source.corrections.length} correcciones</p><pre>{JSON.stringify(source.corrections, null, 2)}</pre></details>) : <p>Los archivos importados antes de esta función pueden no tener un original conservado.</p>}</details>
    {moveRow && <Modal label={`Mover cantidad · ${moveRow.code}`} onClose={() => setMoveRow(null)} busy={busy}><div className="workspace-modal__body packing-progress__move"><h3>Mover cantidad · {moveRow.code}</h3><p>El origen se descontará y el destino se incrementará en una sola operación.</p><label className="field"><span>Desde</span><select value={origin} onChange={e => setOrigin(e.target.value as PieceState)}>{Object.entries(stateLabels).map(([s, label]) => <option value={s} key={s}>{label} ({moveRow.counts[s as PieceState]})</option>)}</select></label><label className="field"><span>Hacia</span><select value={destination} onChange={e => setDestination(e.target.value as PieceState)}>{Object.entries(stateLabels).map(([s, label]) => <option value={s} key={s}>{label}</option>)}</select></label><label className="field"><span>Piezas a mover</span><input type="number" min="1" max={moveRow.counts[origin]} step="1" value={amount} onChange={e => setAmount(Number(e.target.value))} /></label>{error && <ApiErrorNotice error={error} />}<button className="button button--primary" disabled={busy || origin === destination || !Number.isInteger(amount) || amount <= 0 || amount > moveRow.counts[origin]} onClick={() => save('move', { id: moveRow.id, from: origin, to: destination, quantity: amount })}>Confirmar movimiento</button></div></Modal>}
    <SharedReportFooter order={data.order} scope={data.packing_name} />
  </section>
}
