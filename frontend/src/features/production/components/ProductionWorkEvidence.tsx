import { useEffect, useRef, useState } from 'react'
import { ApiClientError, getJson } from '../../../shared/api/client'
import './work-evidence.css'

interface Person {
  id: number; name: string; hours_in_order: string | null; first_day: string; last_day: string
  outside_manufacturing_dates: boolean
  photos: Array<{ id: number; name: string; capture: string; thumbnail_url: string }>
}
interface Evidence { people: Person[]; truncated: boolean }
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const dayLabel = (value: string) => value.split('-').reverse().join('/')

export function ProductionWorkEvidence({ progressId, realStart, realEnd, canEdit, canSuggest, busy, save, choose, assignedIds = [] }: {
  progressId: number; realStart?: string | null; realEnd?: string | null
  canEdit: boolean; canSuggest: boolean; busy: boolean
  save: (command: string, values: Record<string, unknown>) => Promise<void>
  choose: (person: { id: number; name: string }) => void
  assignedIds?: number[]
}) {
  const [start, setStart] = useState(realStart || '')
  const [end, setEnd] = useState(realEnd || '')
  const [reason, setReason] = useState('')
  const [since, setSince] = useState(realStart || today())
  const [until, setUntil] = useState(realEnd || today())
  const [result, setResult] = useState<Evidence | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    setStart(realStart || ''); setEnd(realEnd || '')
    setSince(realStart || today()); setUntil(realEnd || today())
    setReason(''); setResult(null)
  }, [realStart, realEnd])
  useEffect(() => () => request.current?.abort(), [])
  const correction = !!(realStart || realEnd) && (start !== realStart || (end || null) !== (realEnd || null))
  function changePeriod(field: 'since' | 'until', value: string) {
    request.current?.abort(); setLoading(false); setResult(null); setError('')
    if (field === 'since') setSince(value); else setUntil(value)
  }
  async function consult() {
    request.current?.abort()
    const controller = new AbortController(); request.current = controller
    setLoading(true); setError(''); setResult(null)
    try {
      const response = await getJson<{ data: Evidence }>(`/api/v1/production/progress/${progressId}/personnel-evidence?since=${since}&until=${until}`, controller.signal)
      if (!controller.signal.aborted) setResult(response.data)
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof ApiClientError ? cause.message : 'No se pudieron consultar las personas.')
    } finally { if (!controller.signal.aborted) setLoading(false) }
  }
  return <>
    <section className="execution-section work-evidence" aria-labelledby="manufacturing-days-title">
      <header className="execution-section__header"><h3 id="manufacturing-days-title">Fechas de fabricación</h3></header>
      <p className="execution-field-note">Registra cuándo se trabajó este elemento y proceso. Las horas se registran en el tareo.</p>
      {canEdit ? <fieldset disabled={busy}>
        <legend className="visually-hidden">Periodo real de fabricación</legend>
        <div className="execution-form-grid">
          <label><span>Inicio real</span><input type="date" value={start} max={today()} onInput={(e) => setStart(e.currentTarget.value)} onChange={(e) => setStart(e.target.value)} /></label>
          <label><span>Término real · opcional</span><input type="date" value={end} min={start || undefined} max={today()} onInput={(e) => setEnd(e.currentTarget.value)} onChange={(e) => setEnd(e.target.value)} /></label>
          {correction && <label className="is-wide"><span>Motivo de la corrección</span><input value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} /></label>}
        </div>
        <button className="execution-button is-primary" type="button" disabled={!start || (!!realStart && !correction) || !!(end && end < start) || (correction && !reason.trim())} onClick={() => save('dates', { real_start: start, real_end: end || null, reason })}>Guardar fechas</button>
      </fieldset> : <p>{realStart || 'Sin inicio registrado'} → {realEnd || 'Sin término registrado'}</p>}
    </section>
    {canSuggest && <section className="execution-section work-evidence" aria-labelledby="suggested-team-title">
      <header className="execution-section__header"><h3 id="suggested-team-title">Personas sugeridas según tareo</h3></header>
      <p className="execution-field-note">Trabajaron en esta OT y proceso. Confirma quién participó en este packing list; las horas mostradas pertenecen a la OT.</p>
      <fieldset disabled={busy}>
        <legend className="visually-hidden">Periodo de tareo a consultar</legend>
        <div className="execution-form-grid">
          <label><span>Desde</span><input type="date" value={since} onInput={(e) => changePeriod('since', e.currentTarget.value)} onChange={(e) => changePeriod('since', e.target.value)} /></label>
          <label><span>Hasta</span><input type="date" value={until} min={since || undefined} onInput={(e) => changePeriod('until', e.currentTarget.value)} onChange={(e) => changePeriod('until', e.target.value)} /></label>
        </div>
        <button className="execution-button is-secondary" type="button" disabled={loading || !since || !until || until < since} onClick={consult}>{loading ? 'Consultando…' : 'Consultar personas'}</button>
      </fieldset>
      {error && <p role="alert" className="execution-banner is-error">{error}</p>}
      {result && <div aria-live="polite">
        {!result.people.length && <p className="execution-field-note">Sin tareo registrado para esta OT, proceso y periodo.</p>}
        {result.truncated && <p className="execution-field-note">Hay más resultados. Acorta el periodo para revisar toda la evidencia.</p>}
        {result.people.map((person) => <article className="work-evidence-person" key={person.id}>
          <header><div><strong>{person.name}</strong><p>{person.hours_in_order !== null && <>{Number(person.hours_in_order).toLocaleString('es-PE')} h en la OT · </>}{dayLabel(person.first_day)}{person.last_day !== person.first_day && <> a {dayLabel(person.last_day)}</>}</p></div><button type="button" className="execution-button is-secondary" disabled={busy || assignedIds.includes(person.id)} onClick={() => choose(person)}>Elegir {person.name}</button></header>
          <p className="execution-field-note">{assignedIds.includes(person.id) ? 'Ya asignada a este elemento y proceso.' : 'Pendiente confirmar este packing list.'}</p>
          {person.outside_manufacturing_dates && <p className="work-evidence-warning">Hay tareo fuera de las fechas de fabricación declaradas. Revisa el periodo y el lote trabajado.</p>}
          {person.photos.length ? <div className="work-evidence-photos">{person.photos.map((photo) => <a key={photo.id} href={photo.thumbnail_url} target="_blank" rel="noreferrer"><img src={photo.thumbnail_url} alt={photo.name} loading="lazy" /><span>{dayLabel(photo.capture.slice(0, 10))} · {photo.capture.slice(11, 16)}</span></a>)}</div> : <p className="execution-field-note">Sin fotos coincidentes. Puedes confirmar su participación con el tareo.</p>}
        </article>)}
      </div>}
    </section>}
  </>
}
