import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { SectionHeading } from '../../../shared/ui/SectionHeading'
import {
  annulBatch,
  formatCodes,
  getStructureProgress,
  newIdempotencyKey,
  previewBatch,
  registerBatch,
  type BatchPayload,
  type BatchPreview,
  type StructureCellState,
  type StructureProgress,
} from '../structureProgress'
import './structure-batch.css'

const CELL_LABEL: Record<StructureCellState, string> = {
  COMPLETO: 'Completo',
  PARCIAL: 'Parcial',
  PENDIENTE: 'Pendiente',
  NO_APLICA: 'No aplica',
}

function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback
}

// --- Registrar un lote ---------------------------------------------------------------

function BatchDialog({ orderId, data, returnFocus, onClose, onSaved }: {
  orderId: number
  data: StructureProgress
  returnFocus: HTMLElement | null
  onClose: () => void
  onSaved: (next: StructureProgress, message: string) => void
}) {
  const titleId = useId()
  const eligible = data.estructuras.filter((row) => row.estado === 'ACTIVA' && row.con_plantilla)
  const [processId, setProcessId] = useState<number>(data.procesos[0]?.id)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [marksMode, setMarksMode] = useState(false)
  const [marks, setMarks] = useState<Set<number>>(new Set())
  const [markSearch, setMarkSearch] = useState('')
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState<BatchPreview | null>(null)
  const [previewKey, setPreviewKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newIdempotencyKey)

  const process = data.procesos.find((entry) => entry.id === processId)
  const processKey = String(processId)
  const availableMarks = useMemo(() => data.plantillas.flatMap((template) => template.marcas
    .filter((mark) => mark.procesos.includes(processId))
    .map((mark) => ({ ...mark, plantilla: template.nombre }))), [data.plantillas, processId])
  const shownMarks = availableMarks.filter((mark) => !markSearch.trim()
    || `${mark.marca} ${mark.descripcion ?? ''}`.toLowerCase().includes(markSearch.trim().toLowerCase()))

  const payload: BatchPayload | null = selected.size && processId && (!marksMode || marks.size)
    ? {
      proceso_id: processId,
      estructura_ids: eligible.filter((row) => selected.has(row.id)).map((row) => row.id),
      ...(marksMode ? { componente_ids: availableMarks.filter((mark) => marks.has(mark.componente_id)).map((mark) => mark.componente_id) } : {}),
      observacion: note.trim() || null,
    }
    : null
  const currentKey = JSON.stringify(payload && { ...payload, observacion: undefined })

  // La vista previa se recalcula sola: lo que se ve es siempre lo que se enviaría.
  useEffect(() => {
    if (!payload) {
      setPreview(null)
      setPreviewKey('')
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError('')
      previewBatch(orderId, payload, controller.signal)
        .then((result) => { setPreview(result); setPreviewKey(currentKey) })
        .catch((reason: unknown) => {
          if (reason instanceof DOMException && reason.name === 'AbortError') return
          setPreview(null)
          setError(errorText(reason, 'No se pudo calcular la vista previa.'))
        })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey, orderId])

  function toggle(ids: number[], on?: boolean) {
    const next = new Set(selected)
    const target = on ?? !ids.every((id) => next.has(id))
    for (const id of ids) {
      if (target) next.add(id)
      else next.delete(id)
    }
    setSelected(next)
  }

  const pendingHere = eligible.filter((row) => {
    const cell = row.procesos[processKey]
    return cell && cell.estado !== 'COMPLETO' && cell.estado !== 'NO_APLICA'
  })
  const shortcuts = [
    { label: 'Todas', ids: eligible.map((row) => row.id) },
    ...data.tipos.map((type) => ({ label: `Tipo ${type.codigo}`, ids: eligible.filter((row) => row.tipo?.id === type.id).map((row) => row.id) })),
    { label: `Pendientes de ${process?.nombre ?? 'este proceso'}`, ids: pendingHere.map((row) => row.id) },
  ].filter((shortcut) => shortcut.ids.length)

  const ready = preview !== null && previewKey === currentKey && !loading
  const blocked = ready && preview.bloqueos.length > 0
  const empty = ready && preview.marcas.length === 0
  const count = payload?.estructura_ids.length ?? 0

  function excludeBlocked() {
    if (!preview) return
    const blockedIds = new Set(preview.bloqueos.map((row) => row.componente_id))
    const base = marksMode ? [...marks] : availableMarks.map((mark) => mark.componente_id)
    setMarks(new Set(base.filter((id) => !blockedIds.has(id))))
    setMarksMode(true)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!payload || !ready || blocked || empty || busy) return
    setBusy(true)
    setError('')
    try {
      const next = await registerBatch(orderId, { ...payload, idempotency_key: key })
      onSaved(next, `${process?.nombre ?? 'Avance'} ×${count} registrado (${formatCodes(preview.estructuras)}). Se registró como un solo lote.`)
    } catch (reason) {
      setError(errorText(reason, 'No se pudo registrar el lote.'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal onClose={onClose} busy={busy} labelledBy={titleId} returnFocus={returnFocus} dialogClassName="batch-dialog">
    <form onSubmit={submit}>
      <header className="workspace-modal__header"><h2 id={titleId}>Registrar avance por lote</h2></header>
      <div className="workspace-modal__body batch-dialog__body">
        <fieldset className="batch-field">
          <legend>Proceso</legend>
          <div className="batch-segmented" role="radiogroup" aria-label="Proceso">
            {data.procesos.map((entry) => <button key={entry.id} type="button" role="radio" aria-checked={entry.id === processId} className={entry.id === processId ? 'is-selected' : undefined} onClick={() => setProcessId(entry.id)}>{entry.nombre}</button>)}
          </div>
        </fieldset>

        <fieldset className="batch-field">
          <legend>Estructuras <span className="batch-muted">{count ? `${count} elegidas` : 'ninguna elegida'}</span></legend>
          <div className="batch-shortcuts">
            {shortcuts.map((shortcut) => <button key={shortcut.label} type="button" className="button button--secondary button--compact" onClick={() => toggle(shortcut.ids, true)}>{shortcut.label}</button>)}
            {selected.size > 0 && <button type="button" className="button button--secondary button--compact" onClick={() => setSelected(new Set())}>Ninguna</button>}
          </div>
          {[...data.tipos.map((type) => ({ key: String(type.id), label: `Tipo ${type.codigo}`, rows: eligible.filter((row) => row.tipo?.id === type.id) })),
            { key: 'none', label: 'Sin tipo', rows: eligible.filter((row) => !row.tipo) }]
            .filter((group) => group.rows.length)
            .map((group) => <div key={group.key} className="batch-chips" role="group" aria-label={group.label}>
              <span className="batch-chips__label">{group.label}</span>
              {group.rows.map((row) => {
                const cell = row.procesos[processKey]
                const done = cell?.estado === 'COMPLETO'
                return <button key={row.id} type="button" aria-pressed={selected.has(row.id)} className={`batch-chip${selected.has(row.id) ? ' is-selected' : ''}${done ? ' is-done' : ''}`} onClick={() => toggle([row.id])}>
                  {row.codigo}{done && <Icon name="check" size={12} />}<span className="sr-only">{done ? ` · ${process?.nombre} completo` : ''}</span>
                </button>
              })}
            </div>)}
          {!eligible.length && <p className="batch-muted">Ninguna estructura activa tiene un Packing List vinculado. Selecciona su alcance en el gestor de Packing Lists.</p>}
        </fieldset>

        <fieldset className="batch-field">
          <legend>Alcance del avance</legend>
          <div className="batch-options">
            <label><input type="radio" name="batch-scope" checked={!marksMode} onChange={() => setMarksMode(false)} /> Estructura completa <small>Todas las marcas del Packing List vinculado que pasan por este proceso.</small></label>
            <label><input type="radio" name="batch-scope" checked={marksMode} onChange={() => setMarksMode(true)} /> Solo algunas marcas <small>Por ejemplo, las que tienen material.</small></label>
          </div>
          {marksMode && <div className="batch-marks">
            <div className="batch-marks__bar">
              <input type="search" aria-label="Buscar marca" placeholder="Buscar marca" value={markSearch} onChange={(event) => setMarkSearch(event.target.value)} />
              <button type="button" className="button button--secondary button--compact" onClick={() => setMarks(new Set(availableMarks.map((mark) => mark.componente_id)))}>Todas</button>
              <button type="button" className="button button--secondary button--compact" onClick={() => setMarks(new Set())}>Ninguna</button>
            </div>
            <ul aria-label="Marcas de la plantilla">{shownMarks.map((mark) => <li key={mark.componente_id}><label>
              <input type="checkbox" checked={marks.has(mark.componente_id)} onChange={(event) => {
                const next = new Set(marks)
                if (event.target.checked) next.add(mark.componente_id)
                else next.delete(mark.componente_id)
                setMarks(next)
              }} />
              <strong>{mark.marca}</strong>
              <span className="batch-muted">{mark.por_estructura !== null ? `${mark.por_estructura} por estructura` : 'no se reparte'}{mark.descripcion ? ` · ${mark.descripcion}` : ''}</span>
            </label></li>)}
            {!shownMarks.length && <li className="batch-muted">Sin marcas con ese filtro.</li>}</ul>
          </div>}
        </fieldset>

        <div className="field">
          <div className="field__label"><label htmlFor="batch-note">Observación</label><span className="field__optional">Opcional</span></div>
          <input id="batch-note" type="text" maxLength={2000} value={note} placeholder="Por ejemplo: armado parcial por falta de plancha de 1/2''" onChange={(event) => setNote(event.target.value)} />
        </div>

        <section className="batch-preview" aria-live="polite" aria-label="Vista previa del lote">
          {!payload && <p className="batch-muted">Elige el proceso y las estructuras para ver qué se registrará.</p>}
          {payload && loading && <p className="batch-muted">Calculando…</p>}
          {ready && <>
            <p className="batch-preview__headline">
              <strong>{preview.proceso.nombre} ×{preview.estructuras.length}</strong> ({preview.por_tipo.map((group) => `${group.tipo}: ${formatCodes(group.estructuras)}`).join(' · ')})
            </p>
            <dl className="batch-preview__totals">
              <div><dt>Marcas</dt><dd>{preview.totales.marcas}</dd></div>
              <div><dt>Avance nuevo</dt><dd>{preview.totales.nuevo} pzs</dd></div>
              <div><dt>Atribuido</dt><dd>{preview.totales.atribuir} pzs</dd></div>
            </dl>
            {preview.totales.atribuir > 0 && <p className="batch-note batch-note--info"><Icon name="info" size={14} />{preview.totales.atribuir} piezas ya estaban avanzadas en la matriz sin estructura: se atribuyen, no se vuelven a sumar.</p>}
            {blocked && <div className="batch-note batch-note--warning" role="alert">
              <Icon name="warning" size={14} />
              <div>
                <strong>{preview.bloqueos.length} marcas no pueden avanzar:</strong>
                <ul>{preview.bloqueos.slice(0, 8).map((row) => <li key={row.componente_id}>{row.marca}: {row.motivo}</li>)}</ul>
                <button type="button" className="button button--secondary button--compact" onClick={excludeBlocked}>Excluir las marcas bloqueadas</button>
              </div>
            </div>}
            {preview.excluidas.length > 0 && <p className="batch-note batch-note--info"><Icon name="info" size={14} />{preview.excluidas.length} marcas no se reparten por estructura y quedan fuera: {preview.excluidas.slice(0, 5).map((row) => row.marca).join(', ')}{preview.excluidas.length > 5 ? '…' : ''}</p>}
            {empty && !blocked && <p className="batch-muted">Estas estructuras ya tienen completo este proceso en las marcas elegidas.</p>}
            {preview.marcas.length > 0 && <div className="batch-table-wrap"><table className="batch-table">
              <thead><tr><th scope="col">Marca</th><th scope="col" className="col-num">Por estructura</th><th scope="col" className="col-num">Nuevo</th><th scope="col" className="col-num">Fila</th></tr></thead>
              <tbody>{preview.marcas.map((row) => <tr key={row.componente_id}>
                <th scope="row">{row.marca}</th>
                <td className="col-num">{row.por_estructura} × {row.estructuras}</td>
                <td className="col-num">{row.nuevo ? `+${row.nuevo}` : '—'}{row.atribuir ? <small> ({row.atribuir} atrib.)</small> : null}</td>
                <td className="col-num">{row.despues} / {row.requerido}</td>
              </tr>)}</tbody>
            </table></div>}
          </>}
        </section>
        {error && <p className="settings-form-error" role="alert">{error}</p>}
      </div>
      <footer className="workspace-modal__footer">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" className="button button--primary" disabled={!ready || blocked || empty || busy}>
          {busy ? 'Registrando…' : ready ? `Registrar ${preview.proceso.nombre} ×${preview.estructuras.length}` : 'Registrar'}
        </button>
      </footer>
    </form>
  </Modal>
}

function AnnulDialog({ orderId, batch, processName, returnFocus, onClose, onSaved }: {
  orderId: number
  batch: StructureProgress['lotes'][number]
  processName: string
  returnFocus: HTMLElement | null
  onClose: () => void
  onSaved: (next: StructureProgress, message: string) => void
}) {
  const titleId = useId()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newIdempotencyKey)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!reason.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const next = await annulBatch(orderId, batch.id, { motivo: reason, idempotency_key: key })
      onSaved(next, `Lote anulado: ${processName} de ${formatCodes(batch.estructuras)} volvió atrás con un ajuste compensatorio.`)
    } catch (caught) {
      setError(errorText(caught, 'No se pudo anular el lote.'))
    } finally {
      setBusy(false)
    }
  }
  return <Modal onClose={onClose} busy={busy} labelledBy={titleId} returnFocus={returnFocus} dialogClassName="batch-dialog batch-dialog--narrow">
    <form onSubmit={submit}>
      <header className="workspace-modal__header"><h2 id={titleId}>Anular lote</h2></header>
      <div className="workspace-modal__body batch-dialog__body">
        <p className="panel-note">{processName} de {formatCodes(batch.estructuras)}. El lote no se borra: se registra un ajuste que lo compensa. Si un proceso posterior ya depende de este avance, no se podrá anular.</p>
        <div className="field"><label htmlFor="annul-reason">Motivo</label><textarea id="annul-reason" rows={3} required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
        {error && <p className="settings-form-error" role="alert">{error}</p>}
      </div>
      <footer className="workspace-modal__footer">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" className="button button--danger" disabled={busy || !reason.trim()}>{busy ? 'Anulando…' : 'Anular lote'}</button>
      </footer>
    </form>
  </Modal>
}

// --- Panel ------------------------------------------------------------------------------

/**
 * Avance por estructuras de la OT: cuántas están completas en cada proceso y
 * el registro por lote («Habilitado ×4», «Armado ×2»). La matriz de abajo
 * sigue siendo el detalle por componente; esto no la reemplaza.
 *
 * No aparece en OTs sin plantillas vinculadas: esas siguen trabajando igual.
 */
export function StructureBatchPanel({ orderId, canEdit, refreshKey, onChanged }: {
  orderId: number
  canEdit: boolean
  /** Cambia cuando la matriz registra algo: el estado se relee. */
  refreshKey: number
  onChanged: () => void
}) {
  const [data, setData] = useState<StructureProgress | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<{ kind: 'batch' } | { kind: 'annul'; batch: StructureProgress['lotes'][number] } | null>(null)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getStructureProgress(orderId, controller.signal)
      .then((next) => { setData(next); setError('') })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        // Sin la revisión 0074 el panel simplemente no existe.
        if (reason instanceof ApiClientError && reason.code === 'SCHEMA_REQUIRED') { setData(null); return }
        setError(errorText(reason, 'No se pudo cargar el avance por estructuras.'))
      })
    return () => controller.abort()
  }, [orderId, refreshKey])

  if (error) return <p className="batch-panel__error" role="alert"><Icon name="warning" size={14} />{error}</p>
  // Sin plantillas (o sin la revisión 0074) la OT trabaja como siempre: no hay panel.
  if (!data || !Array.isArray(data.plantillas) || data.plantillas.length === 0) return null

  const processName = (id: number) => data.procesos.find((entry) => entry.id === id)?.nombre ?? 'Proceso'
  const rows = data.estructuras.filter((row) => row.con_plantilla || row.estado === 'ACTIVA')
  const saved = (next: StructureProgress, message: string) => {
    setData(next)
    setNotice(message)
    setDialog(null)
    onChanged()
  }

  return <section className="surface batch-panel" aria-labelledby="batch-panel-title">
    <SectionHeading
      icon="apps"
      id="batch-panel-title"
      title="Avance por estructuras"
      description="Registra un proceso para varias estructuras de una vez. La matriz sigue siendo el detalle por elemento."
      actions={canEdit && <button type="button" className="button button--primary" onClick={(event) => { setTrigger(event.currentTarget); setNotice(''); setDialog({ kind: 'batch' }) }}>
        <Icon name="add" size={14} />Registrar avance por lote
      </button>}
    />
    {notice && <p className="batch-panel__notice" role="status"><Icon name="success" size={14} />{notice}</p>}

    <ul className="batch-summary" aria-label="Estructuras completas por proceso">
      {data.resumen.map((entry) => <li key={entry.proceso_id} className={entry.total && entry.completas === entry.total ? 'is-complete' : undefined}>
        <span>{processName(entry.proceso_id)}</span>
        <strong>{entry.completas}/{entry.total}</strong>
        <small>{entry.pendientes.length ? `Falta ${formatCodes(entry.pendientes)}` : entry.total ? 'Completo' : 'No aplica'}{entry.sin_asignar ? ` · ${entry.sin_asignar} piezas sin estructura` : ''}</small>
      </li>)}
    </ul>

    <div className="batch-table-wrap">
      <table className="batch-table batch-status">
        <caption className="sr-only">Estado por estructura y proceso</caption>
        <thead><tr>
          <th scope="col">Estructura</th><th scope="col">Tipo</th>
          {data.procesos.map((entry) => <th key={entry.id} scope="col" className="col-status">{entry.nombre}</th>)}
        </tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className={row.estado === 'RETIRADA' ? 'is-retired' : undefined}>
          <th scope="row">{row.codigo}{!row.con_plantilla && <small className="batch-muted"> · sin PL vinculado</small>}</th>
          <td>{row.tipo?.codigo ?? '—'}</td>
          {data.procesos.map((entry) => {
            const cell = row.procesos[String(entry.id)]
            const state = cell?.estado ?? 'NO_APLICA'
            return <td key={entry.id} className={`col-status batch-cell batch-cell--${state.toLowerCase()}`}>
              {state === 'COMPLETO' ? <><Icon name="check" size={14} /><span className="sr-only">{CELL_LABEL[state]}</span></>
                : state === 'PARCIAL' ? <span title={`${cell.hecho} de ${cell.requerido} piezas`}>{cell.hecho}/{cell.requerido}<span className="sr-only"> {CELL_LABEL[state]}</span></span>
                  : state === 'PENDIENTE' ? <span title={`0 de ${cell.requerido} piezas`}>0/{cell.requerido}<span className="sr-only"> {CELL_LABEL[state]}</span></span>
                    : <span aria-label={CELL_LABEL[state]}>—</span>}
            </td>
          })}
        </tr>)}</tbody>
      </table>
    </div>

    {data.lotes.length > 0 && <details className="batch-history">
      <summary>Lotes registrados ({data.lotes.length})</summary>
      <div className="batch-table-wrap"><table className="batch-table">
        <thead><tr><th scope="col">Fecha</th><th scope="col">Proceso</th><th scope="col">Estructuras</th><th scope="col" className="col-num">Nuevo</th><th scope="col">Registró</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
        <tbody>{data.lotes.map((batch) => <tr key={batch.id} className={batch.anulado ? 'is-retired' : undefined}>
          <td>{batch.fecha ? formatBusinessDateTime(batch.fecha) : '—'}</td>
          <td>{processName(batch.proceso_id)}{batch.alcance === 'MARCAS' && <small className="batch-muted"> · marcas</small>}</td>
          <td>{formatCodes(batch.estructuras)}</td>
          <td className="col-num">{batch.nuevo}{batch.atribuido ? <small className="batch-muted"> +{batch.atribuido} atrib.</small> : null}</td>
          <td>{batch.registrado_por ?? '—'}</td>
          <td className="col-num">{batch.anulado ? <span className="batch-muted">Anulado</span>
            : canEdit ? <button type="button" className="button button--secondary button--compact" onClick={(event) => { setTrigger(event.currentTarget); setNotice(''); setDialog({ kind: 'annul', batch }) }}>Anular</button> : null}</td>
        </tr>)}</tbody>
      </table></div>
    </details>}

    {dialog?.kind === 'batch' && <BatchDialog orderId={orderId} data={data} returnFocus={trigger} onClose={() => setDialog(null)} onSaved={saved} />}
    {dialog?.kind === 'annul' && <AnnulDialog orderId={orderId} batch={dialog.batch} processName={processName(dialog.batch.proceso_id)} returnFocus={trigger} onClose={() => setDialog(null)} onSaved={saved} />}
  </section>
}
