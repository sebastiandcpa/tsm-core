import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import { analyzeOriginDocument } from '../api'
import type {
  OriginComparisonRow,
  OriginDocumentAnalysis,
  OriginDocumentData,
  OriginFeatures,
  OriginSubOt,
  WorkspaceDocument,
} from '../types'
import { DocumentPreviewModal } from './DocumentPreviewModal'

type ScalarKey = Exclude<keyof OriginDocumentData, 'caracteristicas' | 'sub_ot'>

interface FieldSpec {
  key: ScalarKey
  label: string
  kind?: 'text' | 'date' | 'integer' | 'decimal' | 'multiline'
  maxLength?: number
}

const GENERAL: FieldSpec[] = [
  { key: 'doc_tipo', label: 'Tipo de documento', maxLength: 40 },
  { key: 'doc_numero', label: 'Número OT', maxLength: 80 },
  { key: 'doc_fecha_emision', label: 'Fecha de emisión', kind: 'date' },
  { key: 'cliente_documental', label: 'Cliente documental', maxLength: 160 },
  { key: 'ruc_cliente', label: 'RUC cliente', maxLength: 20 },
  { key: 'doc_presupuesto', label: 'Número presupuesto', maxLength: 60 },
  { key: 'doc_orden_compra', label: 'O/C', maxLength: 80 },
  { key: 'cantidad', label: 'Cantidad', kind: 'integer' },
]

const SUPPLY: FieldSpec[] = [
  { key: 'suministro', label: 'Suministro', kind: 'multiline', maxLength: 1000 },
  { key: 'lugar_entrega', label: 'Lugar de entrega', maxLength: 120 },
  { key: 'area_responsable', label: 'Área responsable', maxLength: 60 },
  { key: 'doc_fecha_inicio', label: 'Fecha inicio documental', kind: 'date' },
  { key: 'doc_fecha_termino', label: 'Fecha término documental', kind: 'date' },
]

const WEIGHTS: FieldSpec[] = [
  { key: 'peso_acero_kg', label: 'Peso acero kg', kind: 'decimal' },
  { key: 'peso_perneria_kg', label: 'Peso pernería kg', kind: 'decimal' },
]

export const ORIGIN_FEATURES: Array<{ key: keyof OriginFeatures; label: string }> = [
  { key: 'tratamiento', label: 'Tipo tratamiento' },
  { key: 'accesorios', label: 'Accesorios' },
  { key: 'perneria', label: 'Pernería' },
  { key: 'plantilla', label: 'Plantilla' },
  { key: 'pintura', label: 'Pintura' },
  { key: 'sistema', label: 'Sistema' },
  { key: 'montaje', label: 'Montaje' },
  { key: 'transporte', label: 'Transporte' },
]

const SCALAR_KEYS: ScalarKey[] = [...GENERAL, ...SUPPLY, ...WEIGHTS].map((spec) => spec.key)

export function emptyOriginData(): OriginDocumentData {
  const data = Object.fromEntries(SCALAR_KEYS.map((key) => [key, null])) as Record<ScalarKey, null>
  return {
    ...data,
    caracteristicas: Object.fromEntries(ORIGIN_FEATURES.map(({ key }) => [key, null])) as unknown as OriginFeatures,
    sub_ot: [],
  }
}

function present(value: unknown) {
  return value !== null && value !== undefined && value !== ''
}

/**
 * Lo que se muestra para revisar. En el alta, la propuesta del documento. En
 * una OT existente, lo que ya tenía la OT gana: un valor del documento sólo
 * entra solo donde la OT no tenía nada, y cada diferencia se decide a mano.
 */
export function initialReview(analysis: OriginDocumentAnalysis): OriginDocumentData {
  const empty = emptyOriginData()
  const proposal: OriginDocumentData = {
    ...empty,
    ...analysis.propuesta,
    caracteristicas: { ...empty.caracteristicas, ...analysis.propuesta.caracteristicas },
    sub_ot: (analysis.propuesta.sub_ot || []).map((row) => ({ ...row })),
  }
  const actual = analysis.actual
  if (!actual) return proposal
  const merged = proposal as unknown as Record<string, unknown>
  for (const key of SCALAR_KEYS) {
    if (present(actual[key])) merged[key] = actual[key]
  }
  for (const { key } of ORIGIN_FEATURES) {
    if (actual.caracteristicas[key] !== null) proposal.caracteristicas[key] = actual.caracteristicas[key]
  }
  if (actual.sub_ot.length) proposal.sub_ot = actual.sub_ot.map((row) => ({ ...row }))
  return proposal
}

const dayFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})

export function describeOriginValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'sin dato'
  if (value === true) return 'Sí'
  if (value === false) return 'No'
  if (Array.isArray(value)) return value.length === 1 ? '1 fila' : `${value.length} filas`
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return dayFormatter.format(new Date(`${value}T00:00:00Z`))
  }
  return String(value)
}

/** Una Sub-OT guardada trae su `id`: es identidad, no contenido, y no cuenta al comparar. */
function withoutIdentity(rows: unknown) {
  if (!Array.isArray(rows)) return rows ?? []
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row
    const { id: _id, ...content } = row as Record<string, unknown>
    return content
  })
}

function sameValue(left: unknown, right: unknown) {
  if (Array.isArray(left) || Array.isArray(right)) {
    return JSON.stringify(withoutIdentity(left)) === JSON.stringify(withoutIdentity(right))
  }
  return String(left ?? '') === String(right ?? '')
}

function FilePicker({ label, onPick, primary = false, disabled = false }: {
  label: string
  onPick: (event: ChangeEvent<HTMLInputElement>) => void
  primary?: boolean
  disabled?: boolean
}) {
  return (
    <label className={`button ${primary ? 'button--primary' : 'button--secondary'} origin-doc__picker ${disabled ? 'is-disabled' : ''}`}>
      {label}
      <input className="origin-doc__input" type="file" accept="application/pdf,.pdf" disabled={disabled} onChange={onPick} />
    </label>
  )
}

type UploadStatus = 'idle' | 'analyzing' | 'done' | 'error'

/**
 * Subir el PDF de origen y analizarlo. Lo que devuelve es una propuesta: el
 * formulario la muestra para revisión y sólo se guarda al confirmar.
 */
export function OriginDocumentUpload({ orderId, intro, manualLabel, onManual, onAnalyzing, onAnalyzed, onRemoved }: {
  orderId: number | null
  intro: string
  manualLabel?: string
  onManual?: () => void
  onAnalyzing: () => void
  onAnalyzed: (analysis: OriginDocumentAnalysis) => void
  onRemoved: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [status, setStatus] = useState<UploadStatus>('idle')
  const [analysis, setAnalysis] = useState<OriginDocumentAnalysis | null>(null)
  const [error, setError] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const previewTrigger = useRef<HTMLButtonElement>(null)
  // Reemplazar mientras se analiza no debe dejar ganar a la respuesta vieja.
  const attempt = useRef(0)

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  async function analyze(next: File) {
    const current = ++attempt.current
    setFile(next)
    setStatus('analyzing')
    setAnalysis(null)
    setError('')
    onAnalyzing()
    try {
      const result = await analyzeOriginDocument(next, orderId)
      if (current !== attempt.current) return
      setAnalysis(result)
      setStatus('done')
      onAnalyzed(result)
    } catch (cause) {
      if (current !== attempt.current) return
      setStatus('error')
      setError(cause instanceof ApiClientError ? cause.message : 'No se pudo analizar el documento.')
    }
  }

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0]
    event.target.value = ''
    if (next) void analyze(next)
  }

  function remove() {
    attempt.current += 1
    setFile(null)
    setAnalysis(null)
    setStatus('idle')
    setError('')
    onRemoved()
  }

  function openPreview() {
    if (!file || typeof URL.createObjectURL !== 'function') return
    setPreviewUrl(URL.createObjectURL(file))
  }

  const analyzing = status === 'analyzing'
  const previewDocument: WorkspaceDocument | null = file && previewUrl ? {
    id: 0, name: file.name, mime_type: 'application/pdf', size: file.size,
    previewable: true, preview_url: previewUrl, download_url: previewUrl,
  } : null

  if (status === 'idle' || !file) {
    return (
      <div className="origin-doc origin-doc--start">
        <p className="field__hint">{intro}</p>
        <div className="origin-doc__actions">
          <FilePicker label="Seleccionar PDF" primary onPick={pick} />
          {onManual && manualLabel && <button type="button" className="button button--secondary" onClick={onManual}>{manualLabel}</button>}
        </div>
      </div>
    )
  }

  return (
    <div className={`origin-doc origin-doc--${status}`}>
      <div className="origin-doc__file">
        <span className="origin-doc__glyph"><Icon name="document" /></span>
        <div className="origin-doc__state">
          <strong>{file.name}</strong>
          {analyzing && <span role="status" className="origin-doc__progress">Analizando documento...</span>}
          {status === 'done' && analysis?.estado === 'ANALIZADO' && <span role="status" className="origin-doc__ok"><span aria-hidden="true">✓</span> Documento analizado</span>}
          {status === 'done' && analysis?.estado === 'SIN_TEXTO' && <span role="alert" className="origin-doc__warn">{analysis.aviso || 'No se pudo extraer automáticamente la información. Completa los datos manualmente.'}</span>}
          {status === 'error' && <span role="alert" className="origin-doc__error">{error}</span>}
        </div>
      </div>
      <div className="origin-doc__actions">
        <button ref={previewTrigger} type="button" className="button button--secondary" onClick={openPreview}><Icon name="view" /> Ver PDF</button>
        <FilePicker label="Reemplazar" onPick={pick} disabled={analyzing} />
        <button type="button" className="button button--secondary" disabled={analyzing} onClick={() => void analyze(file)}><Icon name="refresh" /> Volver a analizar</button>
        <button type="button" className="button button--secondary" onClick={remove}>Quitar</button>
      </div>
      {previewDocument && <DocumentPreviewModal
        document={previewDocument}
        returnFocus={previewTrigger.current}
        onClose={() => setPreviewUrl(null)}
      />}
    </div>
  )
}

/**
 * «Información detectada»: los datos del PDF, editables antes de guardar. En
 * una OT existente cada diferencia con lo guardado se ve y se decide; por
 * defecto se conserva lo que ya tenía la OT.
 */
export function OriginDocumentReview({ analysis, data, onChange }: {
  analysis: OriginDocumentAnalysis
  data: OriginDocumentData
  onChange: (data: OriginDocumentData) => void
}) {
  const baseId = useId()
  const existing = analysis.actual !== null
  const differences = new Map<string, OriginComparisonRow>(
    (analysis.comparacion || [])
      .filter((row) => row.estado === 'DIFERENTE')
      .map((row) => [row.campo, row]),
  )
  const flagged = new Set(analysis.revisar)
  const termLocked = existing && present(analysis.actual?.doc_fecha_termino)

  function setScalar(key: ScalarKey, value: string | number | null) {
    onChange({ ...data, [key]: value === '' ? null : value })
  }

  function setFeature(key: keyof OriginFeatures, value: boolean | null) {
    onChange({ ...data, caracteristicas: { ...data.caracteristicas, [key]: value } })
  }

  function setRows(rows: OriginSubOt[]) {
    onChange({ ...data, sub_ot: rows })
  }

  function updateRow(index: number, patch: Partial<OriginSubOt>) {
    setRows(data.sub_ot.map((row, position) => (position === index ? { ...row, ...patch } : row)))
  }

  function DiffNote({ diff, current, onUse, onKeep }: {
    diff: OriginComparisonRow
    current: unknown
    onUse: () => void
    onKeep: () => void
  }) {
    const usingDocument = sameValue(current, diff.detectado)
    return (
      <small className={`origin-review__diff ${usingDocument ? 'is-document' : ''}`}>
        <span>En la OT: <b>{describeOriginValue(diff.actual)}</b> · Documento: <b>{describeOriginValue(diff.detectado)}</b></span>
        <button type="button" className="origin-review__choice" onClick={usingDocument ? onKeep : onUse}>
          {usingDocument ? 'Mantener valor de la OT' : 'Usar documento'}
        </button>
      </small>
    )
  }

  function renderField(spec: FieldSpec) {
    const id = `${baseId}-${spec.key}`
    const value = data[spec.key]
    const diff = differences.get(spec.key)
    const locked = spec.key === 'doc_fecha_termino' && termLocked
    const common = {
      id,
      value: value === null || value === undefined ? '' : String(value),
      disabled: locked,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setScalar(spec.key, event.target.value),
    }
    return (
      <div key={spec.key} className={`field ${spec.kind === 'multiline' ? 'origin-review__wide' : ''} ${flagged.has(spec.key) ? 'is-flagged' : ''} ${diff ? 'is-different' : ''}`}>
        <label htmlFor={id}>{spec.label}</label>
        {spec.kind === 'multiline' ? <textarea rows={2} maxLength={spec.maxLength} {...common} />
          : spec.kind === 'date' ? <input type="date" {...common} />
            : spec.kind === 'integer' ? <input type="text" inputMode="numeric" placeholder="Sin informar" {...common} />
              : spec.kind === 'decimal' ? <input type="text" inputMode="decimal" placeholder="Sin informar" {...common} />
                : <input type="text" maxLength={spec.maxLength} {...common} />}
        {flagged.has(spec.key) && <small className="origin-review__flag">Revisar este dato</small>}
        {diff && !locked && <DiffNote
          diff={diff}
          current={value}
          onUse={() => setScalar(spec.key, diff.detectado as string | number | null)}
          onKeep={() => setScalar(spec.key, diff.actual as string | number | null)}
        />}
        {diff && locked && <small className="origin-review__diff">El término original de la OT no se modifica. El documento dice {describeOriginValue(diff.detectado)}.</small>}
      </div>
    )
  }

  const subOtDiff = differences.get('sub_ot')
  const changes = differences.size

  return (
    <section className="origin-review" aria-labelledby={`${baseId}-title`}>
      <header className="origin-review__header">
        <h3 id={`${baseId}-title`}>Información detectada</h3>
        <p>{existing
          ? changes
            ? `${changes === 1 ? 'Hay 1 diferencia' : `Hay ${changes} diferencias`} con la OT. Se conserva lo que ya tenía; elige «Usar documento» donde corresponda.`
            : 'Revisa los datos antes de guardar. Nada cambia en la OT hasta que confirmes.'
          : 'Revisa y corrige antes de guardar. Nada se guarda hasta que confirmes.'}</p>
      </header>

      <fieldset className="origin-review__group">
        <legend>General</legend>
        <div className="origin-review__grid">{GENERAL.map(renderField)}</div>
      </fieldset>

      <fieldset className="origin-review__group">
        <legend>Suministro</legend>
        <div className="origin-review__grid">{SUPPLY.map(renderField)}</div>
      </fieldset>

      <fieldset className="origin-review__group">
        <legend>Sub-OT</legend>
        {subOtDiff && <DiffNote
          diff={subOtDiff}
          current={data.sub_ot}
          onUse={() => setRows(((subOtDiff.detectado as OriginSubOt[]) || []).map((row) => ({ ...row })))}
          onKeep={() => setRows(((subOtDiff.actual as OriginSubOt[]) || []).map((row) => ({ ...row })))}
        />}
        {data.sub_ot.length > 0 ? (
          <div className="origin-review__table-wrap">
            <table className="origin-review__table">
              <thead><tr><th scope="col">Número Sub OT</th><th scope="col">Descripción Sub OT</th><th scope="col">Cantidad</th><th scope="col"><span className="origin-doc__input-label">Acciones</span></th></tr></thead>
              <tbody>{data.sub_ot.map((row, index) => (
                <tr key={index}>
                  <td><input type="text" maxLength={40} aria-label={`Número Sub-OT ${index + 1}`} value={row.numero ?? ''} onChange={(event) => updateRow(index, { numero: event.target.value || null })} /></td>
                  <td><input type="text" maxLength={500} aria-label={`Descripción Sub-OT ${index + 1}`} value={row.descripcion ?? ''} onChange={(event) => updateRow(index, { descripcion: event.target.value || null })} /></td>
                  <td><input type="text" inputMode="numeric" aria-label={`Cantidad Sub-OT ${index + 1}`} value={row.cantidad === null ? '' : String(row.cantidad)} onChange={(event) => updateRow(index, { cantidad: event.target.value === '' ? null : event.target.value })} /></td>
                  <td><button type="button" className="origin-review__choice" aria-label={`Quitar Sub-OT ${index + 1}`} onClick={() => setRows(data.sub_ot.filter((_, position) => position !== index))}>Quitar</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="field__hint">El documento no trae Sub-OT.</p>}
        <button type="button" className="button button--secondary origin-review__add" onClick={() => setRows([...data.sub_ot, { numero: null, descripcion: null, cantidad: null }])}>Agregar Sub-OT</button>
      </fieldset>

      <fieldset className="origin-review__group">
        <legend>Características</legend>
        <p className="field__hint">"Sin informar" indica que el documento dejó la casilla en blanco.</p>
        <div className="origin-review__grid origin-review__grid--features">{ORIGIN_FEATURES.map(({ key, label }) => {
          const id = `${baseId}-feature-${key}`
          const value = data.caracteristicas[key]
          const diff = differences.get(`caracteristicas.${key}`)
          return (
            <div key={key} className={`field ${diff ? 'is-different' : ''} ${flagged.has(key) ? 'is-flagged' : ''}`}>
              <label htmlFor={id}>{label}</label>
              <select id={id} value={value === true ? 'si' : value === false ? 'no' : ''} onChange={(event) => setFeature(key, event.target.value === 'si' ? true : event.target.value === 'no' ? false : null)}>
                <option value="">Sin informar</option>
                <option value="si">Sí</option>
                <option value="no">No</option>
              </select>
              {diff && <DiffNote
                diff={diff}
                current={value}
                onUse={() => setFeature(key, diff.detectado as boolean | null)}
                onKeep={() => setFeature(key, diff.actual as boolean | null)}
              />}
            </div>
          )
        })}</div>
      </fieldset>

      <fieldset className="origin-review__group">
        <legend>Pesos</legend>
        <p className="field__hint">Déjalo vacío si el documento no lo indica.</p>
        <div className="origin-review__grid">{WEIGHTS.map(renderField)}</div>
      </fieldset>
    </section>
  )
}
