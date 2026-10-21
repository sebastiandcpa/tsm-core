import { useCallback, useEffect, useRef, useState } from 'react'
import { getOrderPhotos, type OtPhoto } from './api'
import { MAX_LOCAL_PHOTOS, nextLocalPhotoId, readLocalPhoto, type PhotoEdit } from './photoEditing'
import { preparePhotoReportDocument } from './photoReportDocument'
import type { PhotoReportTarget } from './usePhotoReportDraft'
import { generateWrittenReport, hasReportPhotos, newWrittenReport, restoreWrittenReport, writtenDraftKey, type WrittenPhoto, type WrittenReport, type WrittenReportKind } from './writtenReport'

export function useWrittenReportDraft(order: PhotoReportTarget, kind: WrittenReportKind) {
  const [notice, setNotice] = useState<string | null>(() => {
    try {
      const savedDraft = JSON.parse(localStorage.getItem(writtenDraftKey(order.id, kind)) || 'null')
      return savedDraft?.localPhotosOmitted ? 'Se recuperaron los textos y las fotos de la OT. Vuelve a agregar las fotos del equipo que no cupieron en el borrador.' : savedDraft?.photoEditsOmitted ? 'Se recuperaron los textos y las fotos de la OT. Vuelve a aplicar los recortes y giros que no cupieron en el borrador.' : null
    } catch { return null }
  })
  const [report, setReport] = useState<WrittenReport>(() => {
    try { return restoreWrittenReport(localStorage.getItem(writtenDraftKey(order.id, kind)), order) }
    catch { return newWrittenReport(order) }
  })
  const [saved, setSaved] = useState<'full' | 'lite' | 'none'>('full')
  const [gallery, setGallery] = useState<OtPhoto[]>([])
  const [loadingPhotos, setLoadingPhotos] = useState(hasReportPhotos(kind))
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [reportUrl, setReportUrl] = useState<string | null>(null)
  const mounted = useRef(true)
  const generation = useRef<AbortController | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; generation.current?.abort() }
  }, [])
  useEffect(() => {
    setReportUrl(null)
    const key = writtenDraftKey(order.id, kind)
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, report }))
      setSaved('full')
    } catch {
      try {
        const editsOmitted = report.photos.some(p => p.editedDataUri)
        localStorage.setItem(key, JSON.stringify({ version: 1, localPhotosOmitted: report.photos.some((p) => p.id.startsWith('local_')), photoEditsOmitted: editsOmitted, report: { ...report, photos: report.photos.filter((p) => !p.id.startsWith('local_')).map(({ editedDataUri: _edited, edit: _edit, ...photo }) => photo) } }))
        setSaved(report.photos.some((p) => p.id.startsWith('local_')) || editsOmitted ? 'lite' : 'full')
      } catch { setSaved('none') }
    }
  }, [report, order.id, kind])
  useEffect(() => () => { if (reportUrl) URL.revokeObjectURL(reportUrl) }, [reportUrl])

  useEffect(() => {
    if (!hasReportPhotos(kind)) return
    const controller = new AbortController()
    setLoadingPhotos(true)
    setPhotoError(null)
    getOrderPhotos(order.id, controller.signal, { sync: reload > 0 }).then(setGallery).catch((reason: unknown) => {
      if (controller.signal.aborted) return
      setPhotoError(reason instanceof Error ? reason.message : 'No se pudieron cargar las fotos.')
    }).finally(() => { if (!controller.signal.aborted) setLoadingPhotos(false) })
    return () => controller.abort()
  }, [order.id, kind, reload])

  function togglePhoto(photo: OtPhoto) {
    setReport((current) => {
      if (current.photos.some((p) => p.id === photo.id)) return { ...current, photos: current.photos.filter((p) => p.id !== photo.id) }
      if (current.photos.length >= 40) return current
      return { ...current, photos: [...current.photos, { id: photo.id, name: photo.nombre, title: '', description: '' }] }
    })
  }
  function replacePhoto(previousId: string, photo: OtPhoto) {
    setReport((current) => {
      if (current.photos.some((p) => p.id === photo.id && p.id !== previousId)) return current
      return { ...current, photos: current.photos.map((p) => p.id === previousId
        ? { ...p, id: photo.id, name: photo.nombre, dataUri: undefined, editedDataUri: undefined, edit: undefined } : p) }
    })
  }
  async function addLocal(files: FileList | null, replacingId?: string) {
    if (!files || adding) return
    setAdding(true)
    setError(null)
    const replacing = report.photos.find((p) => p.id === replacingId)
    const localRoom = MAX_LOCAL_PHOTOS - report.photos.filter((p) => p.id.startsWith('local_')).length + (replacing?.id.startsWith('local_') ? 1 : 0)
    const room = replacing ? Math.min(1, localRoom) : Math.min(40 - report.photos.length, localRoom)
    const additions: WrittenPhoto[] = []
    try {
      if (files.length > room) throw new Error(`Puedes agregar ${Math.max(0, room)} fotos más de tu equipo (máximo ${MAX_LOCAL_PHOTOS}).`)
      for (const file of Array.from(files)) {
        const image = await readLocalPhoto(file)
        additions.push({ id: nextLocalPhotoId(), name: file.name.slice(0, 100), title: '', description: '', dataUri: image.dataUri })
      }
      if (mounted.current) setReport((current) => {
        if (replacingId) {
          const old = current.photos.find((p) => p.id === replacingId)
          const localCount = current.photos.filter((p) => p.id.startsWith('local_')).length
          if (!old || !additions[0] || localCount - (old.id.startsWith('local_') ? 1 : 0) >= MAX_LOCAL_PHOTOS) return current
          return { ...current, photos: current.photos.map((p) => p.id === replacingId ? { ...additions[0], title: p.title, description: p.description } : p) }
        }
        const available = Math.max(0, Math.min(40 - current.photos.length, MAX_LOCAL_PHOTOS - current.photos.filter((p) => p.id.startsWith('local_')).length))
        return { ...current, photos: [...current.photos, ...additions.slice(0, available)] }
      })
      if (mounted.current) return additions[0]?.id
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'No se pudo agregar la foto.') }
    finally { if (mounted.current) setAdding(false) }
  }
  function movePhoto(id: string, delta: number) {
    setReport((current) => {
      const index = current.photos.findIndex((p) => p.id === id)
      const target = index + delta
      if (index < 0 || target < 0 || target >= current.photos.length) return current
      const photos = [...current.photos]
      ;[photos[index], photos[target]] = [photos[target], photos[index]]
      return { ...current, photos }
    })
  }
  async function generate() {
    if (generating || adding) return
    setGenerating(true)
    setError(null)
    const controller = new AbortController()
    generation.current = controller
    try {
      const result = await generateWrittenReport(order.id, kind, report, controller.signal)
      if (!mounted.current) return
      const url = URL.createObjectURL(new Blob([preparePhotoReportDocument(result.html_report)], { type: 'text/html;charset=utf-8' }))
      setReportUrl(url)
      window.open(url, '_blank', 'noopener')
    } catch (reason) {
      if (mounted.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo generar el informe.')
    } finally { if (mounted.current) setGenerating(false) }
  }
  const originalSourceOf = useCallback((photo: WrittenPhoto) => photo.dataUri || gallery.find((p) => p.id === photo.id)?.imagen || gallery.find((p) => p.id === photo.id)?.thumbnail || '', [gallery])
  const sourceOf = useCallback((photo: WrittenPhoto) => photo.editedDataUri || photo.dataUri || gallery.find((p) => p.id === photo.id)?.thumbnail || '', [gallery])
  return { report, setReport, saved, notice, gallery, loadingPhotos, photoError, error, adding, generating, reportUrl,
    togglePhoto, replacePhoto, addLocal, movePhoto, generate, sourceOf, originalSourceOf,
    applyPhotoEdit: (id: string, edit: PhotoEdit, editedDataUri: string) => setReport(current => ({ ...current, photos: current.photos.map(photo => photo.id === id ? { ...photo, edit, editedDataUri } : photo) })),
    restorePhoto: (id: string) => setReport(current => ({ ...current, photos: current.photos.map(photo => photo.id === id ? { ...photo, edit: undefined, editedDataUri: undefined } : photo) })),
    reloadPhotos: () => setReload((value) => value + 1),
    startOver: () => {
      if (generating || adding) return
      setReport(newWrittenReport(order)); setError(null); setNotice(null)
    },
  }
}
