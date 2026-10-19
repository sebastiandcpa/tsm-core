import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getJson, postJson } from '../../../shared/api/client'
import { ApiErrorState, LoadingState } from '../../../shared/ui/PageState'
import { useUnsavedChanges } from '../../../shared/ui/useUnsavedChanges'
import { Icon } from '../../../shared/ui/Icon'
import { orderPath } from '../../orders/orderRef'
import { businessDayKey } from '../../../shared/businessTime'
import { SimpleProductionHistoryDrawer, type SimpleProductionHistoryEvent } from './SimpleProductionHistoryDrawer'
import './simple-production.css'

interface Item { id: number; description: string; unit: string; planned: string; completed: string }
interface SimpleWork {
  version: number; locked: boolean; status: string; responsible_id: number | null; responsible_name: string | null
  started_on: string | null; finished_on: string | null; total: number; done: number
  can_edit: boolean; can_assign: boolean; can_report?: boolean; personnel: Array<{ id: number; name: string }>; items: Item[]
  history: SimpleProductionHistoryEvent[]
}
type WorkDetails = { responsible_id: string; started_on: string; finished_on: string }
const detailsOf = (data: SimpleWork): WorkDetails => ({ responsible_id: String(data.responsible_id || ''), started_on: data.started_on || '', finished_on: data.finished_on || '' })
const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })
const day = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
const displayDay = (value: string | null) => value ? day.format(new Date(`${value}T00:00:00Z`)) : 'Por registrar'

export function SimpleProductionPanel({ orderId, orderNumber, onChanged, readOnly = false, onDirtyChange }: {
  orderId: number; orderNumber: string; onChanged?: () => void; readOnly?: boolean; onDirtyChange?: (dirty: boolean) => void
}) {
  const [data, setData] = useState<SimpleWork | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')
  const [note, setNote] = useState('')
  const [details, setDetails] = useState<WorkDetails>({ responsible_id: '', started_on: '', finished_on: '' })
  const [reason, setReason] = useState('')
  const [editor, setEditor] = useState<Item | 'new' | null>(null)
  const [line, setLine] = useState({ description: '', planned: '', unit: 'UND' })
  const [lineReason, setLineReason] = useState('')
  const [amounts, setAmounts] = useState<Record<number, string>>({})
  const [recordReasons, setRecordReasons] = useState<Record<number, string>>({})
  const [historyOpen, setHistoryOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const historyTrigger = useRef<HTMLButtonElement>(null)
  const retry = useRef<{ signature: string; key: string; version: number } | null>(null)
  const changedDetails = !!data && JSON.stringify(details) !== JSON.stringify(detailsOf(data))
  const quantityChanged = (item: Item) => amounts[item.id] !== undefined && (amounts[item.id] === '' || Number(amounts[item.id]) !== Number(item.completed))
  const dirty = changedDetails || editor !== null || !!note.trim() || !!data?.items.some(quantityChanged) || !!reason.trim() || Object.values(recordReasons).some((value) => value.trim())
  const { navigationPrompt } = useUnsavedChanges(dirty, { busy })
  useEffect(() => { onDirtyChange?.(dirty || busy) }, [dirty, busy, onDirtyChange])
  useEffect(() => () => { onDirtyChange?.(false) }, [onDirtyChange])

  function accept(value: SimpleWork) {
    setData(value); setDetails(detailsOf(value)); setReason(''); setNote(''); setAmounts({}); setRecordReasons({}); setEditor(null); retry.current = null
  }
  useEffect(() => {
    const controller = new AbortController()
    getJson<{ data: SimpleWork }>(`/api/v1/orders/${orderId}/simple-production${readOnly ? '/summary' : ''}`, controller.signal)
      .then(({ data: value }) => { accept(value); setError(null) })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error('No se pudo cargar el trabajo.')) })
    return () => controller.abort()
  }, [orderId, reload, readOnly])

  async function send(command: string, body: Record<string, unknown>) {
    if (!data || busy) return
    const signature = JSON.stringify({ command, body })
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID(), version: data.version }
    setBusy(true); setError(null); setNotice('')
    try {
      const response = await postJson<{ data: SimpleWork }>(`/api/v1/orders/${orderId}/simple-production/${command}`, { ...body, expected_version: retry.current.version, idempotency_key: retry.current.key })
      setData(response.data); retry.current = null
      if (command === 'details') { setDetails(detailsOf(response.data)); setReason(''); setDetailsOpen(false) }
      if (command === 'record') {
        const itemId = body.item_id as number
        setAmounts((current) => { const next = { ...current }; delete next[itemId]; return next })
        setRecordReasons((current) => { const next = { ...current }; delete next[itemId]; return next })
      }
      if (['add-item', 'update-item', 'remove-item'].includes(command)) setEditor(null)
      if (command === 'note') setNote('')
      setNotice('Trabajo actualizado.'); onChanged?.()
    } catch (cause) { setError(cause instanceof Error ? cause : new Error('No se pudo guardar.')) }
    finally { setBusy(false) }
  }

  if (!data) return error ? <ApiErrorState error={error} retry={() => setReload((key) => key + 1)} /> : <LoadingState label="Cargando trabajo" />
  const editable = data.can_edit && !readOnly
  const canRecord = editable && !!data.started_on && !!data.responsible_id
  const saveDetails = (event: FormEvent) => { event.preventDefault(); void send('details', { ...details, responsible_id: details.responsible_id ? Number(details.responsible_id) : null, reason }) }

  return <>
    <section className="simple-production surface" aria-labelledby="simple-work-title" aria-busy={busy || undefined}>
      <header className="simple-production__heading">
        <div><h2 id="simple-work-title">Trabajo y entregables</h2><p><span>{data.status}</span><span className="simple-production__count">{data.done} de {data.total} entregables terminados</span></p></div>
        <div className="simple-production__actions">
          {!readOnly && <button ref={historyTrigger} type="button" className="button button--secondary" aria-haspopup="dialog" aria-expanded={historyOpen} onClick={() => setHistoryOpen(true)}><Icon name="history" />Historial del trabajo</button>}
          {data.can_report && <a className="button button--secondary" href={`/api/v1/orders/${orderId}/simple-production/report`} target="_blank" rel="noreferrer"><Icon name="reports" />Ver reporte</a>}
          {!readOnly && <Link className="button button--secondary" to={orderPath(orderNumber)}><Icon name="document" />Fotos, documentos y tareo</Link>}
        </div>
      </header>
      {notice && <p className="simple-production__notice" role="status"><Icon name="check" />{notice}</p>}
      {error && <div className="simple-production__error" role="alert"><p>{error.message}</p><button type="button" className="button button--secondary" disabled={busy} onClick={() => { setError(null); setReload((key) => key + 1) }}>Descartar cambios y recargar</button></div>}
      {editable && (detailsOpen || !data.started_on || !data.responsible_id) ? <form className="simple-production__details" onSubmit={saveDetails}>
        <fieldset disabled={busy}>
          <legend>Responsable y fechas reales</legend>
          <div className="simple-production__fields simple-production__fields--details">
            <label className="field"><span>Responsable</span><select disabled={!data.can_assign} value={details.responsible_id} onChange={(event) => setDetails({ ...details, responsible_id: event.target.value })}><option value="">Seleccionar responsable</option>{data.responsible_id && !data.personnel.some((p) => p.id === data.responsible_id) && <option value={data.responsible_id}>{data.responsible_name}</option>}{data.personnel.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="field"><span>Inicio real</span><input type="date" value={details.started_on} onChange={(event) => setDetails({ ...details, started_on: event.target.value })} /></label>
            <label className="field"><span>Término real (opcional)</span><input type="date" value={details.finished_on} onChange={(event) => setDetails({ ...details, finished_on: event.target.value })} /></label>
            <div className="simple-production__actions simple-production__save-details"><button className="button button--primary" disabled={!changedDetails}>Guardar responsable y fechas</button>{detailsOpen && data.started_on && data.responsible_id && <button className="button button--secondary" type="button" onClick={() => { setDetails(detailsOf(data)); setReason(''); setDetailsOpen(false) }}>Cancelar</button>}</div>
          </div>
          <div className="simple-production__details-help"><p className="field__hint">Al terminar fabricación se usa hoy si no indicas una fecha de término.</p>{!data.started_on && <button type="button" className="button button--secondary" onClick={() => setDetails({ ...details, started_on: businessDayKey(new Date()) || '' })}>Usar hoy como inicio</button>}</div>
          {((data.started_on && details.started_on !== data.started_on) || (data.finished_on && details.finished_on !== data.finished_on)) && <label className="field simple-production__date-reason"><span>Motivo de la corrección de fechas</span><input required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
        </fieldset>
      </form> : <div className="simple-production__details-summary"><dl className="simple-production__fields simple-production__summary"><div><dt>Responsable</dt><dd>{data.responsible_name || 'Pendiente'}</dd></div><div><dt>Inicio real</dt><dd>{displayDay(data.started_on)}</dd></div><div><dt>Término real</dt><dd>{displayDay(data.finished_on)}</dd></div></dl>{editable && <button className="button button--secondary" type="button" disabled={busy} onClick={() => setDetailsOpen(true)}><Icon name="edit" />Editar responsable y fechas</button>}</div>}

      <section className="simple-production__deliverables" aria-labelledby="simple-deliverables-title">
        <div className="simple-production__section-heading"><div><h3 id="simple-deliverables-title">Cantidades por entregable</h3>{editable && <p>Registra el total terminado o completa lo que queda pendiente.</p>}</div>{editable && editor === null && <button type="button" className="button button--secondary" disabled={busy || dirty || !!data.finished_on} onClick={() => { setEditor('new'); setLine({ description: '', planned: '', unit: 'UND' }); setLineReason('') }}><Icon name="add" />Agregar entregable</button>}</div>
        <div className="simple-production__table" role="region" aria-label="Cantidades por entregable">
          <table>
            <colgroup><col className="simple-production__col-work" /><col className="simple-production__col-number" /><col className="simple-production__col-number" /><col className="simple-production__col-number" />{editable && <><col className="simple-production__col-record" /><col className="simple-production__col-actions" /></>}</colgroup>
            <thead><tr><th scope="col">Trabajo</th><th className="simple-production__number" scope="col">Previsto</th><th className="simple-production__number" scope="col">Terminado</th><th className="simple-production__number" scope="col">Pendiente</th>{editable && <><th scope="col">Registrar total terminado</th><th className="simple-production__action-heading" scope="col">Acciones</th></>}</tr></thead>
            <tbody>{data.items.map((item) => {
              const remaining = Number(item.planned) - Number(item.completed)
              const recordDisabled = busy || !canRecord || changedDetails || editor !== null
              return <tr key={item.id} className={remaining === 0 ? 'is-complete' : undefined}>
                <th scope="row"><strong>{item.description}</strong><small>{item.unit}{remaining === 0 && <span className="simple-production__complete"><Icon name="check" />Terminado</span>}</small></th>
                <td className="simple-production__number" data-label="Previsto">{number.format(Number(item.planned))}</td><td className="simple-production__number simple-production__completed" data-label="Terminado">{number.format(Number(item.completed))}</td><td className="simple-production__number" data-label="Pendiente">{number.format(remaining)}</td>
                {editable && <>
                  <td className="simple-production__record-cell"><form className="simple-production__record" onSubmit={(event) => { event.preventDefault(); void send('record', { item_id: item.id, completed: amounts[item.id] ?? item.completed, reason: recordReasons[item.id] || '' }) }}>
                    <label className="field simple-production__quantity"><span>Total terminado</span><input aria-label={`Total terminado: ${item.description}`} type="number" min="0" max={item.planned} step="0.001" required disabled={recordDisabled} value={amounts[item.id] ?? String(Number(item.completed))} onChange={(event) => setAmounts({ ...amounts, [item.id]: event.target.value })} /></label>
                    <button className="button button--primary" aria-label={`Guardar cantidad: ${item.description}`} disabled={recordDisabled || !quantityChanged(item)}>Guardar</button>
                    {Number(amounts[item.id] ?? item.completed) < Number(item.completed) && <label className="field simple-production__record-reason"><span>Motivo de reducción</span><input required maxLength={2000} disabled={recordDisabled} value={recordReasons[item.id] || ''} onChange={(event) => setRecordReasons({ ...recordReasons, [item.id]: event.target.value })} /></label>}
                  </form></td>
                  <td className="simple-production__row-actions"><div className="simple-production__actions">{remaining > 0 && <button type="button" className="button button--secondary" disabled={recordDisabled || quantityChanged(item)} onClick={() => void send('record', { item_id: item.id, completed: item.planned, reason: '' })}><Icon name="check" />Completar pendiente</button>}<button type="button" className="button button--secondary simple-production__edit" aria-label={`Corregir entregable: ${item.description}`} title="Corregir entregable" disabled={busy || dirty} onClick={() => { setEditor(item); setLine({ description: item.description, planned: item.planned, unit: item.unit }); setLineReason('') }}><Icon name="edit" /><span>Corregir</span></button></div></td>
                </>}
              </tr>
            })}</tbody>
          </table>
        </div>
        {!data.total && <p className="simple-production__empty">Agrega un entregable para definir el trabajo.</p>}
        {editable && !canRecord && <p className="simple-production__record-help"><Icon name="info" />Guarda el responsable y el inicio real antes de registrar cantidades.</p>}
        {editable && editor !== null && <form className="simple-production__editor" onSubmit={(event) => { event.preventDefault(); void send(editor === 'new' ? 'add-item' : 'update-item', { ...line, ...(editor === 'new' ? {} : { item_id: editor.id }), reason: lineReason }) }}>
          <fieldset disabled={busy}><legend>{editor === 'new' ? 'Nuevo entregable' : 'Corregir entregable'}</legend><div className="simple-production__fields"><label className="field"><span>Descripción del trabajo</span><input autoFocus required maxLength={500} value={line.description} onChange={(event) => setLine({ ...line, description: event.target.value })} /></label><label className="field"><span>Cantidad prevista</span><input required type="number" min="0.001" max="999999999" step="0.001" value={line.planned} onChange={(event) => setLine({ ...line, planned: event.target.value })} /></label><label className="field"><span>Unidad</span><input required maxLength={30} value={line.unit} onChange={(event) => setLine({ ...line, unit: event.target.value })} /></label></div>{editor !== 'new' && <label className="field"><span>Motivo de la corrección o retiro</span><input required maxLength={2000} value={lineReason} onChange={(event) => setLineReason(event.target.value)} /></label>}<div className="simple-production__actions simple-production__editor-actions"><button className="button button--primary">Guardar entregable</button><button type="button" className="button button--secondary" onClick={() => setEditor(null)}>Cancelar</button>{editor !== 'new' && Number(editor.completed) === 0 && <button type="button" className="button button--secondary simple-production__remove" disabled={!lineReason.trim()} onClick={() => void send('remove-item', { item_id: editor.id, reason: lineReason })}>Retirar entregable sin producción</button>}</div></fieldset>
        </form>}
      </section>
      {editable && <form className="simple-production__note" onSubmit={(event) => { event.preventDefault(); void send('note', { reason: note }) }}>
        <div className="simple-production__note-heading"><h3><label htmlFor={`simple-note-${orderId}`}>Observación del trabajo <span>(opcional)</span></label></h3><p>Las observaciones guardadas quedan en el historial.</p></div>
        <label className="field"><span className="sr-only">Observación del trabajo (opcional)</span><textarea id={`simple-note-${orderId}`} aria-label="Observación del trabajo (opcional)" placeholder="Agrega una indicación o un detalle del trabajo…" maxLength={2000} rows={3} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} /></label>
        <div className="simple-production__note-footer"><span>{note.length} / 2000</span><button className="button button--primary" disabled={busy || !note.trim()}>Guardar observación</button></div>
      </form>}
    </section>
    {historyOpen && <SimpleProductionHistoryDrawer orderNumber={orderNumber} history={data.history} returnFocus={historyTrigger.current} onClose={() => setHistoryOpen(false)} />}
    {navigationPrompt}
  </>
}
