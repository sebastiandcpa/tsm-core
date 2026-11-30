import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { ErrorState, LoadingState } from '../../shared/ui/PageState'
import { PackingProgressBars } from './components/PackingProgressBars'
import { SharedProgressTable } from './components/SharedProgressTable'
import { SharedReportFooter, SharedReportHeader, SharedReportHistory, SharedReportMasthead } from './components/SharedProgressReport'
import {
  distributionError, editDistribution, getSharedPackingProgress, saveSharedPackingProgress, summarizeDraft,
  type PieceState, type SharedPackingProgress, type SharedProgressRow,
} from './packingProgress'
import './packing-progress.css'
import './shared-packing-progress.css'

export default function SharedPackingProgressPage() {
  const token = useLocation().hash.slice(1)
  return <PlantSheet key={token} token={token} />
}

function PlantSheet({ token }: { token: string }) {
  const [data, setData] = useState<SharedPackingProgress | null>(null)
  const [search, setSearch] = useState('')
  const [drafts, setDrafts] = useState<Record<string, SharedProgressRow>>({})
  const [note, setNote] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const retry = useRef<{ signature: string; key: string } | null>(null)

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    getSharedPackingProgress(token, '', controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result.data)
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error('No se pudo abrir la hoja de planta.'))
    })
    return () => controller.abort()
  }, [token, reload])

  const rows = useMemo(() => (data?.rows ?? []).map(row => drafts[row.id] ?? row), [data, drafts])
  const invalid = rows.find(row => drafts[row.id] && distributionError(row))
  const summary = useMemo(() => summarizeDraft((data?.rows ?? []).map(row => {
    const draft = drafts[row.id]
    return draft && !distributionError(draft) ? draft : row
  })), [data, drafts])
  const changes = Object.values(drafts)
  const query = search.trim().toLocaleLowerCase('es-PE')
  const visible = rows.filter(row => `${row.code} ${row.description} ${row.location}`.toLocaleLowerCase('es-PE').includes(query))
  const count = data?.structures
  const structures = count && rows.every(row => row.quantity % count === 0) ? count : undefined
  const conflict = error instanceof ApiClientError && error.status === 409

  function refresh() {
    setDrafts({}); setNote(''); setNotice(''); setError(null)
    retry.current = null
    setReload(value => value + 1)
  }

  function edit(id: string, state: PieceState, quantity: number) {
    setNotice('')
    setDrafts(previous => {
      const saved = data?.rows.find(row => row.id === id)
      if (!saved) return previous
      const row = editDistribution(previous[id] ?? saved, state, quantity)
      const next = { ...previous }
      if (Object.keys(saved.counts).every(key => row.counts[key as PieceState] === saved.counts[key as PieceState])) delete next[id]
      else next[id] = row
      return next
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!data?.can_edit || invalid || saving || (!changes.length && !note.trim())) return
    const command = { action: 'save', expected_version: data.version, packing_version: data.packing_version,
      observation: note.trim(), rows: changes.map(row => ({ id: row.id, counts: row.counts })) }
    const signature = JSON.stringify(command)
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() }
    setSaving(true); setError(null); setNotice('')
    try {
      const result = await saveSharedPackingProgress(token, { ...command, retry_key: retry.current.key })
      setData(result.data); setDrafts({}); setNote(''); retry.current = null
      setNotice('Avance guardado.')
    } catch (reason) {
      if (reason instanceof ApiClientError && reason.status === 404) setData(null)
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar el avance.'))
    } finally { setSaving(false) }
  }

  return <main className="shared-progress progress-sheet">
    <SharedReportMasthead title="Hoja de avance de planta" context={data?.packing_name || 'Registro de planta'} order={data?.order} />
    {!data ? <section className="progress-sheet__section">
      {error || !token ? <ErrorState message={error?.message ?? 'Abre el enlace completo que te enviaron.'} retry={token ? refresh : undefined} />
        : <LoadingState label="Cargando hoja de avance" />}
    </section> : <>
      <SharedReportHeader data={data} />
      <section className="progress-sheet__section" aria-label="Resumen del avance">
        <h2>B. Avance general</h2>
        {changes.length > 0 && <p className="progress-sheet__status">Vista previa de los cambios pendientes de guardar.</p>}
        {invalid && <p role="alert">{distributionError(invalid)} El resumen muestra el último avance guardado para esa pieza.</p>}
        <PackingProgressBars summary={summary} report />
      </section>
      <form className="progress-sheet__section" onSubmit={save}>
        <h2>C. Avance por código · Packing list</h2>
        {!data.can_edit && <p role="status">La edición está pausada. Consulta al responsable de la OT.</p>}
        <div className="shared-progress__actions">
          <label className="field"><span>Código o nombre de la pieza</span><input type="search" value={search}
            placeholder={data.rows.length ? `Ej. ${data.rows[0].code}` : undefined} onChange={event => setSearch(event.target.value)} /></label>
          <button type="button" className="button button--secondary" disabled={saving} onClick={refresh}>
            {changes.length ? 'Descartar cambios y actualizar' : 'Actualizar'}
          </button>
        </div>
        <p className="progress-sheet__instruction">Escribe las cantidades en las columnas de estado. <strong>Pendiente se calcula automáticamente.</strong></p>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error.message}</p>}
        <SharedProgressTable rows={visible} structures={structures}
          onEdit={data.can_edit ? edit : undefined} disabled={saving || conflict} />
        {data.can_edit && <div className="progress-sheet__save">
          <label className="field"><span>Nota (opcional)</span><input value={note} maxLength={2000} disabled={saving || conflict} onChange={event => setNote(event.target.value)} /></label>
          <button type="submit" className="button button--primary" disabled={saving || conflict || Boolean(invalid) || (!changes.length && !note.trim())}>
            {saving ? 'Guardando…' : !changes.length && note.trim() ? 'Guardar nota' : 'Guardar avance'}
          </button>
        </div>}
      </form>
      <SharedReportHistory days={data.days} reports={data.reports} date="" />
      <SharedReportFooter order={data.order} scope={data.packing_name} />
    </>}
  </main>
}
