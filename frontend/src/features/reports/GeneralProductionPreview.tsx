import { useEffect, useMemo, useRef, useState } from 'react'
import { generalPhotoSource, previewGeneralReport, type GeneralReport } from './generalProductionReport'

export function GeneralProductionPreview({ report }: { report: GeneralReport }) {
  const [html, setHtml] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [scale, setScale] = useState(1)
  const [height, setHeight] = useState(1123)
  const shell = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      previewGeneralReport(report, controller.signal).then(value => { if (!controller.signal.aborted) { setHtml(value); setError('') } })
        .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la vista previa.') })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [report, attempt])
  useEffect(() => {
    if (!shell.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / 794)))
    observer.observe(shell.current)
    return () => observer.disconnect()
  }, [])
  const documentHtml = useMemo(() => {
    if (!html) return ''
    const doc = new DOMParser().parseFromString(html, 'text/html')
    doc.querySelector('.document-actions')?.remove()
    const footer = doc.querySelector('.general-page-footer')
    if (footer) doc.body.append(footer)
    for (const image of doc.querySelectorAll<HTMLImageElement>('img[data-report-image]')) {
      const photo = report.photos.find(p => p.id === image.dataset.reportImage)
      const source = photo && generalPhotoSource(photo)
      if (source && (source.startsWith('data:image/') || source.startsWith('/reporte/api/fotos/'))) image.src = source
    }
    return '<!doctype html>' + doc.documentElement.outerHTML
  }, [html, report.photos])
  function measure() {
    const doc = frame.current?.contentDocument
    if (!doc) return
    const update = () => setHeight(Math.ceil(doc.body.scrollHeight) + 3)
    update()
    void doc.fonts?.ready.then(update)
    doc.querySelectorAll('img').forEach(img => img.addEventListener('load', update, { once: true }))
  }
  return <section className="written-preview general-preview" aria-label="Vista previa del informe">
    <div className="written-preview__heading"><strong>Vista previa · A4</strong><span role="status">{error ? 'Sin actualizar' : loading ? 'Actualizando…' : 'Actualizada'}</span></div>
    <p className="general-preview-note">La paginación final se revisa al imprimir. Guarda como PDF en A4, sin encabezados del navegador.</p>
    {error && <div role="alert" className="written-notice">{error} <button className="studio-link" onClick={() => setAttempt(v => v + 1)}>Reintentar vista previa</button></div>}
    <div className="written-preview__canvas" ref={shell}>
      {documentHtml && <div style={{ height: height * scale, position: 'relative' }}><iframe ref={frame} title="Documento del informe general" sandbox="allow-same-origin" srcDoc={documentHtml} onLoad={measure} style={{ width: 794, height, transform: `scale(${scale})`, transformOrigin: 'top left' }} /></div>}
    </div>
  </section>
}
