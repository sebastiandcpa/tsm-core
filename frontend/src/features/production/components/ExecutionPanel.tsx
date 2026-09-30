import { useEffect, useRef, useState } from 'react'
import { ApiClientError, getJson, postJson } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import { ProductionWorkEvidence } from './ProductionWorkEvidence'
import './execution.css'

interface Execution {
  progress_id: number
  component_code: string
  process_name: string
  state: string
  required_quantity: number
  completed_quantity: number
  packing_list_version: number
  real_start?: string | null
  real_end?: string | null
  assignments: Array<{ id: number; personnel_id: number; personnel_name: string; role: string; state: string }>
  sessions: Array<{ id: number; assignment_id: number; state: string; started_at: string; ended_at: string | null; observation: string | null }>
  events: Array<{ id: number; type: string; actor: string; occurred_at: string; reason: string | null; quantity_delta: number | null; session_id: number | null; entry_mode?: string; dates?: { real_start: string; real_end: string | null } }>
  next_event_cursor: number | null
  incidents: Array<{ id: number; type: string; severity: string; state: string; description: string; resolution: string | null; reporter: string }>
  capabilities: { edit: boolean; assign: boolean; incident: boolean; evidence?: boolean }
}

const eventLabels: Record<string, string> = {
  PROCESS_STARTED: 'Trabajo iniciado',
  PROCESS_PAUSED: 'Trabajo pausado',
  PROCESS_RESUMED: 'Trabajo reanudado',
  PRODUCTION_PROGRESS_RECORDED: 'Cantidad registrada',
  PROCESS_COMPLETED: 'Proceso finalizado',
  PRODUCTION_ADJUSTED: 'Cantidad ajustada',
}

const stateLabels: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  LISTO: 'Listo',
  EN_EJECUCION: 'En ejecución',
  PAUSADO: 'Pausado',
  BLOQUEADO: 'Bloqueado',
  COMPLETADO: 'Completado',
  OMITIDO: 'Omitido',
  ABIERTA: 'En ejecución',
  PAUSADA: 'Pausada',
  CERRADA: 'Finalizada',
  ANULADA: 'Anulada',
  ACTIVA: 'Activa',
}

const errorMessage = (error: unknown) => (
  error instanceof ApiClientError ? error.message : 'No se pudo cargar la ejecución.'
)
const dateTime = (value: string) => new Date(value).toLocaleString('es-PE')
const time = (value: string) => new Date(value).toLocaleTimeString('es-PE', {
  hour: '2-digit', minute: '2-digit',
})
const labelState = (value: string) => stateLabels[value] ?? value.replaceAll('_', ' ')

export function ExecutionPanel({ progressId, heading, titleId, onChanged, onClose }: {
  progressId: number
  heading?: string
  titleId?: string
  onChanged: () => void
  onClose: () => void
}) {
  const [data, setData] = useState<Execution | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [noticeType, setNoticeType] = useState<'info' | 'success'>('info')
  const [busy, setBusy] = useState(false)
  const [people, setPeople] = useState<Array<{ id: number; name: string }>>([])
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [personSearch, setPersonSearch] = useState('')
  const [personId, setPersonId] = useState('')
  const [role, setRole] = useState('RESPONSABLE')
  const [quantity, setQuantity] = useState('')
  const [recordSessionId, setRecordSessionId] = useState('')
  const [observationOpen, setObservationOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [adjustmentOpen, setAdjustmentOpen] = useState(false)
  const [adjustmentQuantity, setAdjustmentQuantity] = useState('')
  const [incidentOpen, setIncidentOpen] = useState(false)
  const [incidentDescription, setIncidentDescription] = useState('')
  const [incidentType, setIncidentType] = useState('PRODUCCION')
  const [severity, setSeverity] = useState('MEDIA')
  const [resolvingIncidentId, setResolvingIncidentId] = useState<number | null>(null)
  const [finalizeArmed, setFinalizeArmed] = useState(false)
  const pending = useRef<{ signature: string; key: string } | null>(null)
  const base = `/api/v1/production/progress/${progressId}`
  useEffect(() => {
    if (assignmentOpen) document.getElementById('execution-assignment-form')?.scrollIntoView?.({ block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [assignmentOpen])

  async function refresh(signal?: AbortSignal) {
    const response = await getJson<{ data: Execution }>(`${base}/execution`, signal)
    setData(response.data)
  }

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(cause))
    })
    return () => controller.abort()
    // A different process mounts a fresh panel keyed by progressId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressId])

  useEffect(() => {
    if (!assignmentOpen || !data?.capabilities.assign) return
    const controller = new AbortController()
    getJson<{ data: Array<{ id: number; name: string }> }>(
      `/api/v1/production/personnel?search=${encodeURIComponent(personSearch)}`,
      controller.signal,
    ).then((result) => setPeople(result.data)).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(cause))
    })
    return () => controller.abort()
  }, [assignmentOpen, data?.capabilities.assign, personSearch])

  async function run(command: string, payload: Record<string, unknown> = {}) {
    if (!data || busy) return
    const request = { expected_version: data.packing_list_version, ...payload }
    const signature = JSON.stringify({ command, request })
    if (pending.current?.signature !== signature) {
      pending.current = { signature, key: crypto.randomUUID() }
    }
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      const result = await postJson<{ data: Omit<Execution, 'capabilities'> }>(
        `${base}/commands/${command}`,
        { ...request, idempotency_key: pending.current.key },
      )
      setData({ ...result.data, capabilities: data.capabilities })
      pending.current = null
      setQuantity('')
      setAdjustmentQuantity('')
      setReason('')
      setIncidentDescription('')
      if (command === 'assign') setAssignmentOpen(false)
      if (command === 'adjust') setAdjustmentOpen(false)
      if (command === 'report-incident') setIncidentOpen(false)
      if (command === 'resolve-incident') setResolvingIncidentId(null)
      if (command === 'complete') setFinalizeArmed(false)
      setNoticeType('success')
      setNotice('Operación guardada.')
      onChanged()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function olderEvents() {
    if (!data?.next_event_cursor) return
    setBusy(true)
    try {
      const result = await getJson<{ data: Execution }>(
        `${base}/execution?before_event_id=${data.next_event_cursor}`,
      )
      setData({ ...data, events: [...data.events, ...result.data.events], next_event_cursor: result.data.next_event_cursor })
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  function requireObservation(action: () => void) {
    if (reason.trim()) {
      action()
      return
    }
    setObservationOpen(true)
    setNoticeType('info')
    setNotice('Añade el motivo en Observación para continuar.')
  }

  const canEdit = data?.capabilities.edit ?? false
  const activeAssignments = data?.assignments.filter(
    (assignment) => assignment.state === 'ACTIVA' || assignment.state === 'PENDIENTE',
  ) ?? []
  const openSessions = data?.sessions.filter(
    (session) => session.state === 'ABIERTA' || session.state === 'PAUSADA',
  ) ?? []
  const recordSessions = openSessions.filter((session) => session.state === 'ABIERTA')
  const selectedRecordSession = recordSessions.find(
    (session) => String(session.id) === recordSessionId,
  ) ?? recordSessions[0]
  const quantityNumber = Number(quantity)
  const validQuantity = quantity.trim() !== '' && Number.isSafeInteger(quantityNumber) && quantityNumber > 0
  const adjustmentNumber = Number(adjustmentQuantity)
  const validAdjustment = adjustmentQuantity.trim() !== '' && Number.isSafeInteger(adjustmentNumber) && adjustmentNumber >= 0
  const terminal = !!data && ['COMPLETADO', 'OMITIDO', 'BLOQUEADO'].includes(data.state)
  const remaining = data ? Math.max(data.required_quantity - data.completed_quantity, 0) : 0
  const canComplete = !!data && !terminal && data.completed_quantity >= data.required_quantity && openSessions.length <= 1
  const assignmentName = (assignmentId: number) => (
    data?.assignments.find((assignment) => assignment.id === assignmentId)?.personnel_name ?? 'Personal no disponible'
  )

  return (
    <section className="execution-panel execution-panel--manufacturing" aria-label="Detalle de ejecución" aria-busy={busy}>
      <header className="execution-panel__header">
        <div className="execution-panel__identity">
          <div className="execution-panel__title-row">
            <h2 id={titleId}>{data ? `${data.component_code} · ${data.process_name}` : (heading || 'Ejecución de fabricación')}</h2>
            {data && <span className={`execution-status is-${data.state.toLowerCase()}`}>{labelState(data.state)}</span>}
          </div>
          <p>{data ? `${data.completed_quantity} / ${data.required_quantity} unidades` : 'Consultando operación…'}</p>
        </div>
        <div className="execution-panel__header-actions">
          <button type="button" className="execution-icon-button" disabled={busy} onClick={() => {
            setError(null)
            refresh().catch((cause) => setError(errorMessage(cause)))
          }} aria-label="Recargar operación" title="Recargar"><Icon name="refresh" /></button>
          <button type="button" className="execution-icon-button" disabled={busy} onClick={onClose} aria-label="Cerrar operación"><Icon name="close" /></button>
        </div>
      </header>

      <div className="execution-panel__body">
        {error && <p className="execution-banner is-error" role="alert">{error}</p>}
        {notice && <p className={`execution-banner ${noticeType === 'success' ? 'is-notice' : 'is-info'}`} role="status">{notice}</p>}
        {!data && !error && <div className="execution-loading" aria-label="Cargando operación"><i /><i /><i /></div>}

        {data && <>
          {!canEdit && <p className="execution-banner is-readonly">Modo consulta. Tu cuenta no puede registrar fabricación.</p>}
          <ProductionWorkEvidence progressId={progressId} realStart={data.real_start} realEnd={data.real_end}
            canEdit={canEdit} canSuggest={!!data.capabilities.evidence && !terminal} busy={busy} save={run}
            assignedIds={activeAssignments.map((assignment) => assignment.personnel_id)}
            choose={(person) => { setPersonSearch(person.name); setPersonId(String(person.id)); setPeople([person]); setAssignmentOpen(true); setNoticeType('info'); setNotice('Confirma la responsabilidad y pulsa Asignar para vincularla a este elemento y proceso.') }} />

          <section className="execution-section" aria-labelledby="execution-team-title">
            <header className="execution-section__header">
              <div><h3 id="execution-team-title">Equipo</h3><span>{activeAssignments.length} {activeAssignments.length === 1 ? 'persona asignada' : 'personas asignadas'}</span></div>
              {data.capabilities.assign && !terminal && <button type="button" className="execution-button is-secondary" disabled={busy} aria-expanded={assignmentOpen} aria-controls="execution-assignment-form" onClick={() => setAssignmentOpen((current) => !current)}>{assignmentOpen ? 'Cancelar' : '+ Asignar personal'}</button>}
            </header>

            {activeAssignments.length === 0 ? <p className="execution-empty">No hay personal asignado.</p> : <div className="execution-team-list">
              {activeAssignments.map((assignment) => {
                const session = openSessions.find((item) => item.assignment_id === assignment.id)
                return <article className="execution-team-row" key={assignment.id}>
                  <div className="execution-team-row__person">
                    <span className="execution-avatar" aria-hidden="true">{assignment.personnel_name.trim().slice(0, 1).toUpperCase()}</span>
                    <div><strong>{assignment.personnel_name}</strong><p><span className={`execution-live-dot ${session?.state === 'ABIERTA' ? 'is-live' : ''}`} />{session ? `${labelState(session.state)} · desde ${time(session.started_at)}` : `${labelState(assignment.role)} · ${labelState(assignment.state)}`}</p></div>
                  </div>
                  <div className="execution-row-actions">
                    {canEdit && !terminal && !session && assignment.state === 'ACTIVA' && <button type="button" disabled={busy} onClick={() => run('start', { assignment_id: assignment.id })}>Iniciar sesión</button>}
                    {canEdit && session?.state === 'ABIERTA' && <button type="button" disabled={busy || terminal} onClick={() => run('pause', { session_id: session.id, reason })}>Pausar</button>}
                    {canEdit && session?.state === 'PAUSADA' && <button type="button" disabled={busy || terminal} onClick={() => run('resume', { session_id: session.id })}>Reanudar</button>}
                    {canEdit && session && <button type="button" disabled={busy} onClick={() => run('close-session', { session_id: session.id, reason })}>Finalizar sesión</button>}
                    {data.capabilities.assign && !session && <button type="button" disabled={busy} onClick={() => run('end-assignment', { assignment_id: assignment.id })}>Finalizar asignación</button>}
                    {canEdit && session && <button type="button" className="is-danger-text" disabled={busy} onClick={() => requireObservation(() => run('annul-session', { session_id: session.id, reason }))}>Anular…</button>}
                  </div>
                </article>
              })}
            </div>}

            {assignmentOpen && data.capabilities.assign && <fieldset id="execution-assignment-form" className="execution-expandable" disabled={busy || terminal}>
              <legend>Asignar personal existente</legend>
              <div className="execution-form-grid is-assignment">
                <label><span>Buscar persona</span><input type="text" value={personSearch} onChange={(event) => { setPersonSearch(event.target.value); setPersonId('') }} /></label>
                <label><span>Persona</span><select value={personId} onChange={(event) => setPersonId(event.target.value)}><option value="">Seleccionar</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
                <label><span>Responsabilidad</span><select value={role} onChange={(event) => setRole(event.target.value)}><option>RESPONSABLE</option><option>APOYO</option></select></label>
              </div>
              <button type="button" className="execution-button is-primary" disabled={!personId} onClick={() => run('assign', { personnel_id: Number(personId), role })}>Asignar</button>
            </fieldset>}
          </section>

          <section className="execution-section execution-production" aria-labelledby="execution-production-title">
            <header className="execution-section__header"><h3 id="execution-production-title">Producción</h3></header>
            <dl className="execution-quantity-summary">
              <div><dt>Planificado</dt><dd>{data.required_quantity}</dd></div>
              <div><dt>Realizado</dt><dd>{data.completed_quantity}</dd></div>
              <div className={remaining > 0 ? 'is-pending' : 'is-complete'}><dt>Pendiente</dt><dd>{remaining}</dd></div>
            </dl>

            {canEdit && <fieldset className="execution-record" disabled={busy}>
              <div className="execution-record__fields">
                <label><span>Cantidad a registrar</span><input type="number" min="1" step="1" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
                {recordSessions.length > 1 && <label><span>Sesión de registro</span><select value={selectedRecordSession?.id ?? ''} onChange={(event) => setRecordSessionId(event.target.value)}>{recordSessions.map((session) => <option key={session.id} value={session.id}>{assignmentName(session.assignment_id)}</option>)}</select></label>}
              </div>
              {recordSessions.length === 1 && <p className="execution-field-note">Sesión activa: {assignmentName(recordSessions[0].assignment_id)}</p>}
              {recordSessions.length === 0 && !terminal && <p className="execution-field-note is-warning">Inicia una sesión para registrar avance.</p>}
              <button type="button" className="execution-button is-primary execution-record__submit" disabled={terminal || !validQuantity || !selectedRecordSession} onClick={() => run('record', { quantity_delta: quantityNumber, session_id: selectedRecordSession?.id })}>{busy ? 'Registrando…' : 'Registrar avance'}</button>
            </fieldset>}

            {canEdit && <div className="execution-optional-actions">
              <button type="button" aria-expanded={observationOpen} aria-controls="execution-observation" onClick={() => setObservationOpen((current) => !current)}>{observationOpen ? 'Ocultar observación' : '+ Añadir observación'}</button>
              {!['BLOQUEADO', 'OMITIDO'].includes(data.state) && <button type="button" aria-expanded={adjustmentOpen} aria-controls="execution-adjustment" onClick={() => setAdjustmentOpen((current) => !current)}>{adjustmentOpen ? 'Ocultar ajuste' : 'Ajuste excepcional'}</button>}
            </div>}

            {observationOpen && canEdit && <label id="execution-observation" className="execution-observation"><span>Observación</span><textarea rows={2} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo para pausas, cierres o anulaciones" /></label>}

            {adjustmentOpen && canEdit && <fieldset id="execution-adjustment" className="execution-expandable" disabled={busy}>
              <legend>Ajuste excepcional</legend><p>Reemplaza el total realizado. Requiere motivo y ninguna sesión abierta.</p>
              <div className="execution-form-grid">
                <label><span>Nuevo total</span><input type="number" min="0" step="1" value={adjustmentQuantity} onChange={(event) => setAdjustmentQuantity(event.target.value)} /></label>
                <label><span>Motivo</span><textarea rows={2} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
              </div>
              <button type="button" className="execution-button is-secondary" disabled={!validAdjustment || !reason.trim() || openSessions.length > 0} onClick={() => run('adjust', { quantity: adjustmentNumber, reason })}>Aplicar ajuste</button>
            </fieldset>}
          </section>

          {(data.incidents.length > 0 || data.capabilities.incident) && <section className="execution-section" aria-labelledby="execution-incidents-title">
            <header className="execution-section__header"><div><h3 id="execution-incidents-title">Incidencias</h3><span>{data.incidents.length} registradas</span></div></header>
            {data.incidents.length > 0 && <div className="execution-incident-list">{data.incidents.map((incident) => <article className="execution-incident" key={incident.id}>
              <header><div><strong>{incident.type}</strong><span>{incident.severity} · {labelState(incident.state)}</span></div>
                {canEdit && ['ABIERTA', 'EN_REVISION'].includes(incident.state) && <div className="execution-row-actions">
                  {incident.state === 'ABIERTA' && <button type="button" disabled={busy} onClick={() => run('review-incident', { incident_id: incident.id })}>Revisar</button>}
                  <button type="button" disabled={busy} aria-expanded={resolvingIncidentId === incident.id} onClick={() => setResolvingIncidentId((current) => current === incident.id ? null : incident.id)}>Resolver…</button>
                </div>}
              </header>
              <p>{incident.description}</p>{incident.resolution && <small>Resolución: {incident.resolution}</small>}
              {resolvingIncidentId === incident.id && <div className="execution-incident__resolution">
                <label><span>Detalle de resolución</span><textarea rows={2} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
                <button type="button" className="execution-button is-primary" disabled={busy || !reason.trim()} onClick={() => run('resolve-incident', { incident_id: incident.id, resolution: reason })}>Confirmar resolución</button>
              </div>}
            </article>)}</div>}

            {data.capabilities.incident && <>
              <label className="execution-switch"><input type="checkbox" role="switch" checked={incidentOpen} aria-controls="execution-new-incident" onChange={(event) => setIncidentOpen(event.target.checked)} /><span aria-hidden="true"><i /></span>Registrar incidencia</label>
              {incidentOpen && <fieldset id="execution-new-incident" className="execution-expandable" disabled={busy}>
                <legend>Nueva incidencia</legend>
                <div className="execution-form-grid">
                  <label><span>Tipo</span><input type="text" maxLength={60} value={incidentType} onChange={(event) => setIncidentType(event.target.value)} /></label>
                  <label><span>Severidad</span><select value={severity} onChange={(event) => setSeverity(event.target.value)}>{['BAJA', 'MEDIA', 'ALTA', 'CRITICA'].map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label className="is-wide"><span>Descripción</span><textarea rows={3} maxLength={2000} value={incidentDescription} onChange={(event) => setIncidentDescription(event.target.value)} /></label>
                </div>
                <button type="button" className="execution-button is-primary" disabled={!incidentDescription.trim() || !incidentType.trim()} onClick={() => run('report-incident', { type: incidentType, severity, description: incidentDescription })}>Guardar incidencia</button>
              </fieldset>}
            </>}
          </section>}

          <section className="execution-section execution-completion" aria-labelledby="execution-completion-title">
            <div><h3 id="execution-completion-title">Cierre del proceso</h3><p>{terminal ? 'Este proceso ya no admite cambios.' : remaining > 0 ? `Faltan ${remaining} unidades para habilitar el cierre.` : openSessions.length > 1 ? 'Finaliza las sesiones adicionales antes de cerrar.' : 'La cantidad planificada está completa.'}</p>{finalizeArmed && <p className="execution-completion__warning">Confirma para cerrar el proceso. Esta acción es terminal.</p>}</div>
            {canEdit && <div className="execution-completion__actions">
              {finalizeArmed && <button type="button" className="execution-button is-secondary" disabled={busy} onClick={() => setFinalizeArmed(false)}>Cancelar</button>}
              <button type="button" className="execution-button is-danger" disabled={busy || !canComplete} onClick={() => { if (!finalizeArmed) setFinalizeArmed(true); else run('complete', { session_id: openSessions[0]?.id ?? null }) }}>{finalizeArmed ? 'Confirmar finalización' : 'Finalizar proceso'}</button>
            </div>}
          </section>

          <details className="execution-trace">
            <summary>Trazabilidad · {data.events.length} eventos</summary>
            <div className="execution-trace__content">
              <section><h3>Historial de fabricación</h3>{data.events.length === 0 ? <p className="execution-empty">Aún no hay eventos productivos.</p> : <ol className="execution-history">{data.events.map((event) => <li key={event.id}><strong>{event.entry_mode === 'MANUFACTURING_DATES' ? 'Fechas de fabricación registradas' : eventLabels[event.type] || labelState(event.type)}</strong><span>{event.actor} · {dateTime(event.occurred_at)}</span>{event.quantity_delta !== null && <b>Variación {event.quantity_delta > 0 ? '+' : ''}{event.quantity_delta}</b>}{event.dates && <p>{event.dates.real_start} → {event.dates.real_end || 'En curso'}</p>}{event.reason && <p>{event.reason}</p>}</li>)}</ol>}{data.next_event_cursor && <button type="button" className="execution-button is-secondary" disabled={busy} onClick={olderEvents}>Cargar eventos anteriores</button>}</section>
              <section><h3>Sesiones registradas</h3>{data.sessions.length === 0 ? <p className="execution-empty">Sin sesiones.</p> : data.sessions.map((session) => <p className="execution-trace-row" key={session.id}><strong>{assignmentName(session.assignment_id)}</strong><span>{labelState(session.state)} · {dateTime(session.started_at)} → {session.ended_at ? dateTime(session.ended_at) : 'sin cierre'}</span></p>)}</section>
              <section><h3>Asignaciones registradas</h3>{data.assignments.length === 0 ? <p className="execution-empty">Sin asignaciones.</p> : data.assignments.map((assignment) => <p className="execution-trace-row" key={assignment.id}><strong>{assignment.personnel_name}</strong><span>{labelState(assignment.role)} · {labelState(assignment.state)}</span></p>)}</section>
            </div>
          </details>
        </>}
      </div>
    </section>
  )
}
