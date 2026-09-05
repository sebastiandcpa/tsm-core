import { useEffect, useRef, useState } from 'react'
import { ApiClientError, getJson, postJson } from '../../../shared/api/client'
import './execution.css'

interface Execution {
  progress_id: number
  component_code: string
  process_name: string
  state: string
  required_quantity: number
  completed_quantity: number
  packing_list_version: number
  assignments: Array<{ id: number; personnel_id: number; personnel_name: string; role: string; state: string }>
  sessions: Array<{ id: number; assignment_id: number; state: string; started_at: string; ended_at: string | null; observation: string | null }>
  events: Array<{ id: number; type: string; actor: string; occurred_at: string; reason: string | null; quantity_delta: number | null; session_id: number | null }>
  next_event_cursor: number | null
  incidents: Array<{ id: number; type: string; severity: string; state: string; description: string; resolution: string | null; reporter: string }>
  capabilities: { edit: boolean; assign: boolean; incident: boolean }
}

const labels: Record<string, string> = {
  PROCESS_STARTED: 'Trabajo iniciado', PROCESS_PAUSED: 'Trabajo pausado',
  PROCESS_RESUMED: 'Trabajo reanudado', PRODUCTION_PROGRESS_RECORDED: 'Cantidad registrada',
  PROCESS_COMPLETED: 'Proceso finalizado', PRODUCTION_ADJUSTED: 'Cantidad ajustada / retrospectiva',
}
const message = (error: unknown) => error instanceof ApiClientError ? error.message : 'No se pudo cargar la ejecución.'
const dateTime = (value: string) => new Date(value).toLocaleString('es-PE')

export function ExecutionPanel({ progressId, onChanged, onClose }: {
  progressId: number; onChanged: () => void; onClose: () => void
}) {
  const [data, setData] = useState<Execution | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [people, setPeople] = useState<Array<{ id: number; name: string }>>([])
  const [personSearch, setPersonSearch] = useState('')
  const [personId, setPersonId] = useState('')
  const [role, setRole] = useState('RESPONSABLE')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [incidentDescription, setIncidentDescription] = useState('')
  const [incidentType, setIncidentType] = useState('PRODUCCION')
  const [severity, setSeverity] = useState('MEDIA')
  const pending = useRef<{ signature: string; key: string } | null>(null)
  const panel = useRef<HTMLElement>(null)
  const base = `/api/v1/production/progress/${progressId}`

  async function refresh(signal?: AbortSignal) {
    const response = await getJson<{ data: Execution }>(`${base}/execution`, signal)
    setData(response.data)
  }

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(message(cause))
    })
    panel.current?.focus()
    return () => controller.abort()
    // This component is keyed by progressId; a different process starts a fresh form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressId])

  useEffect(() => {
    if (!data?.capabilities.assign) return
    const controller = new AbortController()
    getJson<{ data: Array<{ id: number; name: string }> }>(
      `/api/v1/production/personnel?search=${encodeURIComponent(personSearch)}`, controller.signal,
    ).then((result) => setPeople(result.data)).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(message(cause))
    })
    return () => controller.abort()
  }, [data?.capabilities.assign, personSearch])

  async function run(command: string, payload: Record<string, unknown> = {}) {
    if (!data || busy) return
    const request = { expected_version: data.packing_list_version, ...payload }
    const signature = JSON.stringify({ command, request })
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() }
    setBusy(true); setError(null); setNotice('')
    try {
      const result = await postJson<{ data: Omit<Execution, 'capabilities'> }>(
        `${base}/commands/${command}`, { ...request, idempotency_key: pending.current.key },
      )
      // Use the committed receipt; a failed follow-up read is not a failed write.
      setData({ ...result.data, capabilities: data.capabilities })
      pending.current = null
      setQuantity(''); setReason(''); setIncidentDescription('')
      setNotice('Operación guardada.'); onChanged()
    } catch (cause) {
      setError(message(cause))
    } finally { setBusy(false) }
  }

  async function olderEvents() {
    if (!data?.next_event_cursor) return
    setBusy(true)
    try {
      const result = await getJson<{ data: Execution }>(`${base}/execution?before_event_id=${data.next_event_cursor}`)
      setData({ ...data, events: [...data.events, ...result.data.events], next_event_cursor: result.data.next_event_cursor })
    } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }

  const canEdit = data?.capabilities.edit
  const activeAssignments = data?.assignments.filter((a) => a.state === 'ACTIVA' || a.state === 'PENDIENTE') ?? []
  const openSessions = data?.sessions.filter((s) => s.state === 'ABIERTA' || s.state === 'PAUSADA') ?? []
  const quantityNumber = Number(quantity)
  const validQuantity = quantity.trim() !== '' && Number.isSafeInteger(quantityNumber) && quantityNumber >= 0
  const terminal = data && ['COMPLETADO', 'OMITIDO', 'BLOQUEADO'].includes(data.state)

  return (
    <section ref={panel} tabIndex={-1} className="execution-panel" aria-label="Detalle de ejecución">
      <header className="execution-panel__header">
        <div><h3>{data ? `${data.component_code} · ${data.process_name}` : 'Ejecución de fabricación'}</h3>
          <p>{data ? `${data.completed_quantity} / ${data.required_quantity} unidades · ${data.state}` : 'Consultando registros…'}</p></div>
        <div className="execution-actions">
          <button type="button" disabled={busy} onClick={() => { setError(null); refresh().catch((cause) => setError(message(cause))) }}>Recargar</button>
          <button type="button" disabled={busy} onClick={onClose}>Cerrar detalle</button>
        </div>
      </header>
      {error && <p className="execution-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {data && <>
        <p className="execution-note">El usuario registra; la persona asignada ejecuta. Iniciar registra la hora actual, no una hora histórica. Una incidencia no libera ni bloquea automáticamente la OT.</p>
        {!canEdit && <p>Consulta de ejecución. Tu cuenta no tiene permiso para registrar fabricación.</p>}
        <div className="execution-grid">
          <section><h4>Equipo y sesiones</h4>
            {activeAssignments.length === 0 && <p>No hay personal asignado.</p>}
            {activeAssignments.map((assignment) => {
              const session = openSessions.find((s) => s.assignment_id === assignment.id)
              return <div className="execution-row" key={assignment.id}>
                <div><strong>{assignment.personnel_name}</strong><p>{assignment.role} · {session?.state ?? assignment.state}</p></div>
                <div className="execution-actions">
                  {canEdit && !terminal && !session && assignment.state === 'ACTIVA' && <button disabled={busy} onClick={() => run('start', { assignment_id: assignment.id })}>Iniciar</button>}
                  {canEdit && session?.state === 'ABIERTA' && <button disabled={busy || !!terminal} onClick={() => run('pause', { session_id: session.id, reason })}>Pausar</button>}
                  {canEdit && session?.state === 'PAUSADA' && <button disabled={busy || !!terminal} onClick={() => run('resume', { session_id: session.id })}>Reanudar</button>}
                  {canEdit && session && <button disabled={busy} onClick={() => run('close-session', { session_id: session.id, reason })}>Cerrar sesión</button>}
                  {data.capabilities.assign && !session && <button disabled={busy} onClick={() => run('end-assignment', { assignment_id: assignment.id })}>Finalizar asignación</button>}
                  {canEdit && session && <button disabled={busy || !reason.trim()} title="Requiere un motivo en el campo de observación" onClick={() => run('annul-session', { session_id: session.id, reason })}>Anular sesión</button>}
                </div>
              </div>
            })}
            {data.capabilities.assign && <fieldset disabled={busy || !!terminal}>
              <legend>Asignar personal existente</legend>
              <label>Buscar persona<input value={personSearch} onChange={(e) => { setPersonSearch(e.target.value); setPersonId('') }} /></label>
              <label>Persona<select value={personId} onChange={(e) => setPersonId(e.target.value)}><option value="">Seleccionar</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label>Responsabilidad<select value={role} onChange={(e) => setRole(e.target.value)}><option>RESPONSABLE</option><option>APOYO</option></select></label>
              <button disabled={!personId} onClick={() => run('assign', { personnel_id: Number(personId), role })}>Asignar</button>
            </fieldset>}
          </section>
          {canEdit && <section><h4>Registrar fabricación</h4>
            <fieldset disabled={busy}>
              <label>Cantidad<input type="number" min="0" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
              <label>Motivo / observación<textarea maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
              <p>Registrar suma unidades a una sesión abierta. Ajustar reemplaza el total y exige motivo, sin sesiones abiertas.</p>
              {openSessions.filter((s) => s.state === 'ABIERTA').map((session) => <button key={session.id}
                disabled={!!terminal || !validQuantity || quantityNumber <= 0}
                onClick={() => run('record', { quantity_delta: quantityNumber, session_id: session.id })}>
                Registrar +{quantity || '0'} · {data.assignments.find((a) => a.id === session.assignment_id)?.personnel_name}
              </button>)}
              <button disabled={!validQuantity || !reason.trim() || openSessions.length > 0 || ['BLOQUEADO', 'OMITIDO'].includes(data.state)}
                onClick={() => run('adjust', { quantity: quantityNumber, reason })}>Ajustar total con motivo</button>
              <button disabled={!!terminal || data.completed_quantity < data.required_quantity || openSessions.length > 1}
                onClick={() => run('complete', { session_id: openSessions[0]?.id ?? null })}>Finalizar proceso</button>
            </fieldset>
          </section>}
        </div>
        <section><h4>Incidencias de este proceso</h4>
          {data.incidents.length === 0 && <p>No hay incidencias registradas.</p>}
          {data.incidents.map((incident) => <div className="execution-row" key={incident.id}>
            <div><strong>#{incident.id} · {incident.type} · {incident.severity} · {incident.state}</strong><p>{incident.description}</p><p>{incident.resolution}</p></div>
            {canEdit && ['ABIERTA', 'EN_REVISION'].includes(incident.state) && <div className="execution-actions">
              {incident.state === 'ABIERTA' && <button disabled={busy} onClick={() => run('review-incident', { incident_id: incident.id })}>Revisar</button>}
              <button disabled={busy || !reason.trim()} title="Escribe la resolución en Motivo / observación" onClick={() => run('resolve-incident', { incident_id: incident.id, resolution: reason })}>Resolver con detalle</button>
            </div>}
          </div>)}
          {data.capabilities.incident && <fieldset disabled={busy}>
            <legend>Reportar incidencia</legend>
            <label>Tipo<input maxLength={60} value={incidentType} onChange={(e) => setIncidentType(e.target.value)} /></label>
            <label>Severidad<select value={severity} onChange={(e) => setSeverity(e.target.value)}>{['BAJA', 'MEDIA', 'ALTA', 'CRITICA'].map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Descripción<textarea maxLength={2000} value={incidentDescription} onChange={(e) => setIncidentDescription(e.target.value)} /></label>
            <button disabled={!incidentDescription.trim() || !incidentType.trim()} onClick={() => run('report-incident', { type: incidentType, severity, description: incidentDescription })}>Registrar incidencia</button>
          </fieldset>}
        </section>
        <details><summary>Sesiones registradas ({data.sessions.length}, máximo 200)</summary>
          {data.sessions.map((session) => <p key={session.id}>#{session.id} · {data.assignments.find((a) => a.id === session.assignment_id)?.personnel_name} · {session.state} · {dateTime(session.started_at)} → {session.ended_at ? dateTime(session.ended_at) : 'Sin cierre'} {session.observation && `· ${session.observation}`}</p>)}
        </details>
        <details><summary>Asignaciones registradas ({data.assignments.length}, máximo 200)</summary>
          {data.assignments.map((a) => <p key={a.id}>#{a.id} · {a.personnel_name} · {a.role} · {a.state}</p>)}
        </details>
        <section><h4>Historial de fabricación</h4>
          {data.events.length === 0 && <p>Aún no hay eventos productivos. Asignar personal no equivale a fabricar.</p>}
          <ol className="execution-history">{data.events.map((event) => <li key={event.id}>
            <strong>{labels[event.type] || event.type}</strong> · {event.actor} · {dateTime(event.occurred_at)}
            {event.quantity_delta !== null && ` · variación ${event.quantity_delta > 0 ? '+' : ''}${event.quantity_delta}`}
            {event.session_id && ` · sesión #${event.session_id}`} {event.reason && <p>{event.reason}</p>}
          </li>)}</ol>
          {data.next_event_cursor && <button disabled={busy} onClick={olderEvents}>Cargar eventos anteriores</button>}
        </section>
      </>}
    </section>
  )
}
