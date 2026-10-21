import { useEffect, useMemo, useRef, useState } from 'react'
import { previewWrittenReport, type WrittenPhoto, type WrittenReport, type WrittenReportKind } from './writtenReport'

export function WrittenReportPreview({ orderId, kind, report, sourceOf }: {
  orderId: number; kind: WrittenReportKind; report: WrittenReport; sourceOf: (photo: WrittenPhoto) => string
}) {
  const [html, setHtml] = useState('')
  const [status, setStatus] = useState('Preparando la vista previa…')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [scale, setScale] = useState(1)
  const [height, setHeight] = useState(1123)
  const shell = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setStatus('Actualizando la vista previa…')
    setError(null)
    const timer = setTimeout(() => {
      previewWrittenReport(orderId, kind, report, controller.signal).then((value) => {
        if (controller.signal.aborted) return
        setHtml(value)
        setStatus('Vista previa actualizada')
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : 'No se pudo preparar la vista previa.')
      })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [orderId, kind, report, attempt])

  useEffect(() => {
    const element = shell.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setScale(Math.max(.2, entry.contentRect.width / 794)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const documentHtml = useMemo(() => {
    if (!html) return ''
    const doc = new DOMParser().parseFromString(html, 'text/html')
    doc.querySelector('.document-actions')?.remove()
    doc.body.style.padding = '0'
    for (const image of doc.querySelectorAll<HTMLImageElement>('img[data-report-image]')) {
      const photo = report.photos.find((p) => p.id === image.dataset.reportImage)
      const source = photo && sourceOf(photo)
      if (source) image.src = new URL(source, window.location.href).href
      else image.remove()
    }
    return `<!DOCTYPE html>${doc.documentElement.outerHTML}`
  }, [html, report.photos, sourceOf])

  function measure() {
    const doc = frame.current?.contentDocument
    if (!doc) return
    const update = () => setHeight(Math.ceil(doc.querySelector('article')?.getBoundingClientRect().height || 1123) + 2)
    // Crop only the preview pixels. Generation applies the same crop to the
    // validated source image; neither path changes the OT's original photo.
    for (const image of doc.querySelectorAll<HTMLImageElement>('img[data-crop-bottom]')) {
      const crop = Number(image.dataset.cropBottom)
      if (!crop) continue
      const apply = () => {
        if (!image.naturalWidth || image.dataset.cropApplied) return
        const canvas = doc.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = Math.max(1, Math.round(image.naturalHeight * (1 - crop / 100)))
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        try {
          ctx.drawImage(image, 0, 0)
          const data = canvas.toDataURL('image/jpeg', .9)
          image.dataset.cropApplied = 'true'
          image.src = data
        } catch { /* A failed preview crop must not hide the photo. */ }
      }
      if (image.complete) apply()
      else image.addEventListener('load', apply, { once: true })
    }
    update()
    void doc.fonts?.ready.then(update)
  }
  return <section className="written-preview" aria-label="Vista previa del informe">
    <div className="written-preview__heading"><strong>Vista previa · A4</strong><span role="status">{error ? 'Vista previa sin actualizar' : status}</span></div>
    {error && <div className="written-notice" role="alert">{error} <button className="studio-link" type="button" onClick={() => setAttempt((v) => v + 1)}>Reintentar vista previa</button></div>}
    <div className="written-preview__canvas" ref={shell}>
      {!html && !error && <p>Preparando el documento…</p>}
      {html && <div style={{ height: height * scale, position: 'relative' }}>
        <iframe ref={frame} title="Documento del informe" sandbox="allow-same-origin" srcDoc={documentHtml} onLoad={measure}
          style={{ width: 794, height, transform: `scale(${scale})`, transformOrigin: 'top left' }} />
      </div>}
    </div>
  </section>
}
