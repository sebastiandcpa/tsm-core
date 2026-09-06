import { useEffect, useMemo, useState } from 'react'
import {
  MAX_REPORT_IMAGES,
  generatePhotoReport,
  getOrderPhotos,
  type OtPhoto,
} from '../api'
import { Icon } from '../../../shared/ui/Icon'
import { ApiErrorNotice, ApiErrorState, EmptyState, LoadingState } from '../../../shared/ui/PageState'

export interface PhotoReportTarget {
  id: number
  number: string
  client?: string | null
  description?: string | null
}

// Process groups the operator can assign to each photograph. These are the
// canonical TSM process names (utils/production_metrics.PROCESS_DEFINITIONS)
// plus the raw-material group the report builder renders first. Classification
// is a user decision: nothing is inferred from the image.
const PROCESS_GROUPS = [
  'MATERIA PRIMA', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA',
  'LIBERACION', 'GALVANIZADO', 'ARENADO', 'PINTADO', 'DESPACHO',
] as const

export function PhotoReportDialog({ order, onClose }: { order: PhotoReportTarget; onClose: () => void }) {
  const [photos, setPhotos] = useState<OtPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [formError, setFormError] = useState<Error | null>(null)
  const [generating, setGenerating] = useState(false)
  const [reportUrl, setReportUrl] = useState<string | null>(null)
  const [activeGroup, setActiveGroup] = useState<string>(PROCESS_GROUPS[0])
  const [selection, setSelection] = useState<Record<string, string>>({})
  const [structure, setStructure] = useState('')
  const [reportDate, setReportDate] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderPhotos(order.id, controller.signal)
      .then(setPhotos)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudieron cargar las fotografías.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [order.id])

  useEffect(() => () => { if (reportUrl) URL.revokeObjectURL(reportUrl) }, [reportUrl])

  useEffect(() => {
    function handleKey(event: KeyboardEvent) { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  const selectedIds = useMemo(() => Object.keys(selection), [selection])

  function toggle(photo: OtPhoto) {
    setFormError(null)
    setSelection((prev) => {
      const next = { ...prev }
      if (next[photo.id]) {
        delete next[photo.id]
        return next
      }
      if (Object.keys(next).length >= MAX_REPORT_IMAGES) return prev
      next[photo.id] = activeGroup
      return next
    })
  }

  function handleGenerate() {
    if (selectedIds.length === 0) return
    setGenerating(true)
    setFormError(null)
    if (reportUrl) {
      URL.revokeObjectURL(reportUrl)
      setReportUrl(null)
    }
    generatePhotoReport(order.id, {
      selected_images: selectedIds.map((id) => {
        const photo = photos.find((item) => item.id === id)
        return {
          process_name: selection[id],
          image_id: id,
          image_label: (photo?.nombre || `Fotografía ${id}`).slice(0, 100),
        }
      }),
      structure_custom: structure.trim(),
      date_custom: reportDate.trim(),
    })
      .then((result) => {
        const blob = new Blob([result.html_report], { type: 'text/html;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        setReportUrl(url)
        // The report opens in its own window so the browser handles print/PDF.
        // If the popup is blocked the dialog keeps a visible link instead.
        window.open(url, '_blank', 'noopener')
      })
      .catch((reason: unknown) => {
        setFormError(reason instanceof Error ? reason : new Error('No se pudo generar el reporte.'))
      })
      .finally(() => setGenerating(false))
  }

  return (
    <div className="workspace-modal" role="dialog" aria-modal="true" aria-label={`Reporte fotográfico de la OT ${order.number}`}>
      <div className="workspace-modal__dialog photo-report-dialog">
        <header className="workspace-modal__header">
          <div>
            <p className="page-eyebrow">Reporte fotográfico</p>
            <h2>OT {order.number}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <Icon name="close" />
          </button>
        </header>

        <div className="workspace-modal__body">
          {formError && <ApiErrorNotice error={formError} />}
          {reportUrl && (
            <p className="photo-report-ready">
              <Icon name="reports" /> Reporte generado.{' '}
              <a href={reportUrl} target="_blank" rel="noopener noreferrer">Abrir en una pestaña nueva</a>
            </p>
          )}

          <div className="photo-report-fields">
            <p className="photo-report-context">
              <strong>{order.client || 'Sin cliente'}</strong>
              <span>{order.description || 'Sin descripción registrada'}</span>
            </p>
            <div className="field">
              <label htmlFor="photo-report-structure">Estructura / descripción</label>
              <input
                id="photo-report-structure"
                type="text"
                maxLength={500}
                value={structure}
                onChange={(event) => setStructure(event.target.value)}
                placeholder={order.description || 'Opcional'}
              />
            </div>
            <div className="field">
              <label htmlFor="photo-report-date">Fecha del reporte</label>
              <input
                id="photo-report-date"
                type="text"
                maxLength={40}
                value={reportDate}
                onChange={(event) => setReportDate(event.target.value)}
                placeholder="Opcional — por defecto la fecha de hoy"
              />
            </div>
          </div>

          <div className="workspace-toolbar photo-report-toolbar">
            <div className="toolbar-group">
              <label className="toolbar-select">
                <span className="sr-only">Proceso que se asignará a la siguiente fotografía</span>
                <select value={activeGroup} onChange={(event) => setActiveGroup(event.target.value)}>
                  {PROCESS_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
                </select>
              </label>
              <span className="toolbar-chip">Asigna el proceso y luego elige las fotografías</span>
            </div>
            <div className="toolbar-group">
              <span className={`toolbar-chip ${selectedIds.length >= MAX_REPORT_IMAGES ? 'is-warning' : ''}`}>
                {selectedIds.length} / {MAX_REPORT_IMAGES} seleccionadas
              </span>
              {selectedIds.length > 0 && (
                <button type="button" className="toolbar-tab" onClick={() => setSelection({})}>Limpiar</button>
              )}
            </div>
          </div>

          {loading && <LoadingState label="Consultando fotografías de la OT" />}
          {!loading && error && <ApiErrorState error={error} />}
          {!loading && !error && photos.length === 0 && (
            <EmptyState
              title="Sin fotografías disponibles"
              message="Esta OT no tiene fotografías registradas en el repositorio."
            />
          )}
          {!loading && !error && photos.length > 0 && (
            <ul className="photo-report-grid">
              {photos.map((photo) => {
                const assigned = selection[photo.id]
                return (
                  <li key={photo.id}>
                    <button
                      type="button"
                      className={`photo-report-card ${assigned ? 'is-selected' : ''}`}
                      onClick={() => toggle(photo)}
                      aria-pressed={Boolean(assigned)}
                      title={photo.nombre}
                    >
                      {photo.thumbnail
                        ? <img src={photo.thumbnail} alt="" loading="lazy" />
                        : <span className="photo-report-card__placeholder"><Icon name="reports" /></span>}
                      <strong>{photo.nombre}</strong>
                      {assigned && <em className="chip">{assigned}</em>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <footer className="workspace-modal__footer">
          <button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button>
          <button
            type="button"
            className="button button--primary"
            onClick={handleGenerate}
            disabled={generating || selectedIds.length === 0}
          >
            {generating ? 'Generando…' : `Generar reporte (${selectedIds.length})`}
          </button>
        </footer>
      </div>
    </div>
  )
}
