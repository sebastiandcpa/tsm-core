import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Modal } from '../../shared/ui/Modal'
import { formatBusinessDateTime } from '../../shared/businessTime'
import { listSheets, originalSheetUrl, saveSheet, sheetRevisions, uploadSheet,
  type LaborSheet, type SheetDraft, type SheetRevision, type SheetRow } from './sheetApi'
import type { LaborRoster } from './api'
import { ClockField } from './ClockField'
import { workersByCode } from './workerOptions'
import './laborSheets.css'

const stateLabel = { RECIBIDA: 'Recibida', BORRADOR: 'Borrador revisado', CON_OBSERVACIONES: 'Con observaciones' }
const emptyDraft = (): SheetDraft => ({ personal_id: null, codigo_trabajador: null,
  nombre_escrito: null, fecha_escrita: null, observaciones: null, filas: [] })
const emptyRow = (): SheetRow => ({ ot_id: null, proceso_id: null, centro_costo: null,
  hora_inicio: null, hora_fin: null, fin_dia_siguiente: false, horas_trabajadas: null, tipo_hora: null, nota: null })
const message = (error: unknown) => error instanceof Error ? error.message : 'No se pudo guardar. Intenta nuevamente.'

export function LaborSheets({ date, roster, canManage, onClose, returnFocus, onPendingChange }: {
  date: string; roster: LaborRoster; canManage: boolean; onClose: () => void; returnFocus: HTMLElement | null;
  onPendingChange?: (dirty: boolean, busy: boolean) => void;
}) {
  const [sheets, setSheets] = useState<LaborSheet[]>([])
  const [nextOffset, setNextOffset] = useState<number | null>(null)
  const [total, setTotal] = useState(0)
  const [sheet, setSheet] = useState<LaborSheet | null>(null)
  const [draft, setDraft] = useState<SheetDraft>(emptyDraft)
  const [reason, setReason] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [revisions, setRevisions] = useState<SheetRevision[] | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const day = date.split('-').reverse().join('/')
  useEffect(() => { onPendingChange?.(dirty || Boolean(reason.trim()), busy || historyLoading) }, [dirty, reason, busy, historyLoading, onPendingChange])
  useEffect(() => () => { onPendingChange?.(false, false) }, [onPendingChange])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    listSheets(date, 0, controller.signal).then(result => {
      setSheets(result.hojas); setTotal(result.total); setNextOffset(result.next_offset)
    }).catch(error => { if (!controller.signal.aborted) setError(message(error)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [date, reloadKey])

  function leave(action: () => void) {
    if (!busy && (!(dirty || reason.trim()) || window.confirm('Hay cambios sin guardar. ¿Quieres descartarlos?'))) action()
  }
  function openSheet(value: LaborSheet) {
    setSheet(value); setDraft({ ...emptyDraft(), ...value.borrador }); setReason('')
    setDirty(false); setRevisions(null); setError(null); setNotice(null)
  }
  function change(values: Partial<SheetDraft>) {
    setDraft(current => ({ ...current, ...values })); setDirty(true); setNotice(null)
  }
  function changeRow(index: number, values: Partial<SheetRow>) {
    change({ filas: draft.filas.map((row, position) => position === index ? { ...row, ...values } : row) })
  }
  async function receive(event: FormEvent) {
    event.preventDefault()
    const file = fileInput.current?.files?.[0]
    if (!file) { setError('Selecciona una fotografía de la hoja.'); return }
    if (file.size > 8 * 1024 * 1024) { setError('La fotografía debe pesar como máximo 8 MB.'); return }
    setBusy(true); setError(null); setNotice(null)
    try {
      const result = await uploadSheet(file, date)
      openSheet(result.data)
      setNotice(result.duplicada ? 'Esta hoja ya estaba recibida para esta fecha. Se conserva su revisión.' : 'Hoja recibida. Puedes comenzar la transcripción.')
      setReloadKey(key => key + 1)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!sheet || !reason.trim()) { setError('Escribe el motivo de esta revisión.'); return }
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await saveSheet(sheet, draft, reason.trim())
      openSheet(updated)
      setNotice('Borrador guardado. Las horas oficiales no han cambiado.')
      setReloadKey(key => key + 1)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  async function history() {
    if (!sheet) return
    setHistoryLoading(true); setError(null)
    try { setRevisions(await sheetRevisions(sheet.id)) }
    catch (error) { setError(message(error)) }
    finally { setHistoryLoading(false) }
  }
  async function more() {
    if (nextOffset === null) return
    setBusy(true); setError(null)
    try {
      const result = await listSheets(date, nextOffset)
      setSheets(current => [...current, ...result.hojas]); setNextOffset(result.next_offset)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }

  return <Modal labelledBy="labor-sheets-title" dialogClassName="labor-sheets" busy={busy || historyLoading}
    onClose={() => leave(onClose)} returnFocus={returnFocus}>
    <header className="labor-sheets__header">
      <div><h2 id="labor-sheets-title">Hojas de tareo</h2><p>Jornada del {day} · Recepción y revisión</p></div>
      <button className="button button--secondary" type="button" disabled={busy || historyLoading} onClick={() => leave(onClose)}>Cerrar</button>
    </header>
    <p className="labor-sheets__help">Las hojas se conservan como borradores. La lectura automática y la validación al tareo aún no están habilitadas.</p>
    {error && <div role="alert" className="labor-sheets__error">{error} {!sheet && <button type="button" className="button button--secondary" disabled={busy} onClick={() => setReloadKey(key => key + 1)}>Recargar bandeja</button>}</div>}
    {notice && <p role="status">{notice}</p>}
    {!sheet ? <>
      {canManage && <form className="labor-sheets__upload" onSubmit={receive} noValidate>
        <label>Fotografía de la hoja<input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} required /></label>
        <p>Se recibirá para el {day}, aunque la envíes otro día. JPG, PNG o WebP, hasta 8 MB.</p>
        <button className="button button--primary" type="submit" disabled={busy || loading}>{busy ? 'Recibiendo…' : 'Recibir hoja'}</button>
      </form>}
      <h3>Hojas recibidas · {total}</h3>
      {loading ? <p role="status">Cargando hojas…</p> : !sheets.length ? <p>No hay hojas recibidas para esta jornada.</p> : <ul className="labor-sheets__list">
        {sheets.map(value => <li key={value.id}><div><strong>{value.nombre}</strong><span>{stateLabel[value.estado]} · Versión {value.version}</span></div>
          <button type="button" className="button button--secondary" aria-label={`${canManage ? 'Revisar' : 'Ver hoja'} ${value.nombre}`} disabled={busy} onClick={() => openSheet(value)}>{canManage ? 'Revisar' : 'Ver hoja'}</button></li>)}
      </ul>}
      {nextOffset !== null && <button type="button" className="button button--secondary" disabled={busy} onClick={more}>Ver más hojas</button>}
    </> : <>
      <div className="labor-sheets__toolbar"><button type="button" className="button button--secondary" disabled={busy || historyLoading} onClick={() => leave(() => { setSheet(null); setDirty(false); setError(null); setNotice(null); setReloadKey(key => key + 1) })}>Volver a la bandeja</button>
        <span>{stateLabel[sheet.estado]} · Versión {sheet.version}</span>
        <button type="button" className="button button--secondary" disabled={busy || historyLoading} onClick={history}>{historyLoading ? 'Cargando historial…' : 'Ver historial'}</button>
      </div>
      {revisions && <ol className="labor-sheets__history" aria-label="Historial de la hoja">{revisions.map(revision => <li key={revision.version}>
        <strong>Versión {revision.version}</strong> · {revision.motivo}<span>{formatBusinessDateTime(revision.fecha_creacion)} · Usuario {revision.actor_id ?? 'no disponible'}</span>
      </li>)}</ol>}
      <div className="labor-sheets__review">
        <figure><a href={originalSheetUrl(sheet)} target="_blank" rel="noreferrer">Abrir original en otra pestaña</a>
          <img src={originalSheetUrl(sheet)} alt={`Hoja original: ${sheet.nombre}`} /><figcaption>{sheet.nombre} · Jornada elegida: {day}</figcaption></figure>
        <form onSubmit={save} className="labor-sheets__draft" noValidate>
          <h3>Transcripción de la jornada</h3>
          <fieldset disabled={!canManage || busy}>
            <label>Trabajador de la hoja<select value={draft.personal_id ?? ''} onChange={event => change({ personal_id: Number(event.target.value) || null })}>
              <option value="">Sin identificar</option>{workersByCode(roster.personal).map(person => <option key={person.id} value={person.id}>{person.codigo_trabajador || 'Sin código'} · {person.nombre}</option>)}
              {draft.personal_id && !roster.personal.some(person => person.id === draft.personal_id) && <option value={draft.personal_id}>Trabajador {draft.personal_id} · no disponible</option>}
            </select></label>
            <div className="labor-sheets__fields"><label>Código escrito<input value={draft.codigo_trabajador ?? ''} maxLength={20} onChange={event => change({ codigo_trabajador: event.target.value || null })} /></label>
              <label>Fecha escrita<input type="date" value={draft.fecha_escrita ?? ''} onChange={event => change({ fecha_escrita: event.target.value || null })} /></label></div>
            <label>Nombre escrito<input value={draft.nombre_escrito ?? ''} maxLength={120} onChange={event => change({ nombre_escrito: event.target.value || null })} /></label>
            <p>No completes casillas vacías por suposición. Separa el almuerzo y cada cambio de OT o proceso.</p>
            {draft.filas.map((row, index) => <fieldset key={index} className="labor-sheets__row"><legend>Tramo {index + 1}</legend>
              <label>OT o centro de costo<select value={row.centro_costo ? `cc:${row.centro_costo}` : row.ot_id ?? ''} onChange={event => {
                const value = event.target.value
                changeRow(index, { ot_id: value.startsWith('cc:') ? null : Number(value) || null,
                  centro_costo: value.startsWith('cc:') ? value.slice(3) : null, proceso_id: null })
              }}><option value="">Sin identificar</option>{roster.ots.map(order => <option key={order.id} value={order.id}>OT {order.ot}</option>)}
                {row.ot_id && !roster.ots.some(order => order.id === row.ot_id) && <option value={row.ot_id}>OT {row.ot_id} · no disponible</option>}
                {roster.centros_costo.map(centre => <option key={centre.codigo} value={`cc:${centre.codigo}`}>{centre.nombre}</option>)}
              </select></label>
              {!row.centro_costo && <label>Proceso declarado<select value={row.proceso_id ?? ''} onChange={event => changeRow(index, { proceso_id: Number(event.target.value) || null })}>
                <option value="">Sin identificar</option>{roster.procesos.map(process => <option key={process.id} value={process.id}>{process.codigo} · {process.nombre}</option>)}
                {row.proceso_id && !roster.procesos.some(process => process.id === row.proceso_id) && <option value={row.proceso_id}>Proceso {row.proceso_id} · no disponible</option>}
              </select></label>}
              <div className="labor-sheets__fields"><ClockField label="Desde" value={row.hora_inicio ?? ''} onChange={value => changeRow(index, { hora_inicio: value || null })} />
                <ClockField label="Hasta" value={row.hora_fin ?? ''} onChange={value => changeRow(index, { hora_fin: value || null })} /></div>
              <label className="labor-sheets__checkbox"><input type="checkbox" checked={row.fin_dia_siguiente} onChange={event => changeRow(index, { fin_dia_siguiente: event.target.checked })} />Termina al día siguiente</label>
              <div className="labor-sheets__fields"><label>HH anotadas (si constan)<input type="number" min="0.001" step="0.001" value={row.horas_trabajadas ?? ''} onChange={event => changeRow(index, { horas_trabajadas: event.target.value || null })} /></label>
                <label>Tipo de hora<select value={row.tipo_hora ?? ''} onChange={event => changeRow(index, { tipo_hora: event.target.value || null })}><option value="">Por confirmar</option><option value="JORNAL">Jornal</option><option value="H.S.">Horas adicionales</option></select></label></div>
              <label>Observación del tramo<input value={row.nota ?? ''} maxLength={1000} onChange={event => changeRow(index, { nota: event.target.value || null })} /></label>
              <button type="button" className="button button--secondary" onClick={() => change({ filas: draft.filas.filter((_, position) => position !== index) })}>Quitar tramo {index + 1}</button>
            </fieldset>)}
            <button type="button" className="button button--secondary" disabled={draft.filas.length >= 100} onClick={() => change({ filas: [...draft.filas, emptyRow()] })}>Agregar tramo</button>
            <label>Observaciones de la hoja<textarea value={draft.observaciones ?? ''} maxLength={1000} onChange={event => change({ observaciones: event.target.value || null })} /></label>
            {canManage && <label>Motivo de esta revisión<input value={reason} required maxLength={1000} onChange={event => setReason(event.target.value)} /></label>}
          </fieldset>
          <div className="labor-sheets__observations"><h4>Pendientes de la última revisión guardada</h4>
            {sheet.observaciones.length ? <ul>{sheet.observaciones.map((issue, index) => <li key={index}>{issue}</li>)}</ul> : <p>Sin observaciones de transcripción. El borrador sigue pendiente de validación.</p>}</div>
          {canManage && <button className="button button--primary" type="submit" disabled={busy || !reason.trim()}>{busy ? 'Guardando…' : 'Guardar borrador'}</button>}
        </form>
      </div>
    </>}
  </Modal>
}
