import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  MAX_DATE_LENGTH,
  MAX_CLIENT_LENGTH,
  MAX_ORDER_NUMBER_LENGTH,
  MAX_PROCESS_LABEL_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_REPORT_IMAGES,
  MAX_SITE_LENGTH,
  MAX_STRUCTURE_LENGTH,
  PHOTO_REPORT_TEMPLATES,
  TEMPLATE_CONTROL,
  generatePhotoReport,
  getOrderPhotos,
  getOrderProcessScope,
  type OrderScopeProcess,
  type OtPhoto,
  type PhotoReportTemplate,
} from './api'
import {
  MAX_LOCAL_PHOTOS,
  type PhotoEdit,
  isEdited,
  nextLocalPhotoId,
  readLocalPhoto,
} from './photoEditing'
import type { PhotoEditorTarget } from './components/PhotoEditor'
import { preparePhotoReportDocument } from './photoReportDocument'

export interface PhotoReportTarget {
  id: number
  number: string
  client?: string | null
  description?: string | null
  site?: string | null
}

export interface ReportProcess {
  key: string
  name: string
  photos: string[]
  description: string
}

export interface LocalPhoto {
  id: string
  nombre: string
  dataUri: string
}

export interface PhotoDerivative {
  edit: PhotoEdit
  dataUri: string
}

const PROCESS_SEED = [
  'MATERIA PRIMA', 'HABILITADO', 'ARMADO', 'SOLDADO', 'LIMPIEZA',
  'LIBERACION', 'GALVANIZADO', 'ARENADO', 'PINTADO', 'DESPACHO',
] as const

function seedProcesses(): ReportProcess[] {
  return PROCESS_SEED.map((name, index) => ({ key: `seed-${index}`, name, photos: [], description: '' }))
}

export function fitToScope(current: ReportProcess[], scope: OrderScopeProcess[]): ReportProcess[] {
  const byName = new Map(current.map((process) => [process.name, process]))
  const wanted = [
    { key: 'seed-0', name: 'MATERIA PRIMA' },
    ...scope
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((item) => ({ key: `scope-${item.process_id}`, name: item.name.toLocaleUpperCase('es') })),
  ]
  const matched = new Set<string>()
  const fitted = wanted.map(({ key, name }) => {
    const existing = byName.get(name)
    if (existing && !matched.has(existing.key)) {
      matched.add(existing.key)
      return existing
    }
    return { key, name, photos: [] as string[], description: '' }
  })
  const kept = current.filter((process) => !matched.has(process.key) && (
    process.photos.length > 0 || process.description.trim() !== '' || process.key.startsWith('custom-')
  ))
  const taken = new Set(kept.map((process) => process.key))
  return [
    ...fitted.map((process) => (taken.has(process.key) && !matched.has(process.key)
      ? { ...process, key: `${process.key}-ruta` }
      : process)),
    ...kept,
  ]
}


interface StoredDraft {
  v: 1
  template: PhotoReportTemplate | null
  structure: string
  site: string
  reportDate: string
  client?: string
  orderNumber?: string
  processLabel?: string | null
  processes: ReportProcess[]
  localPhotos?: LocalPhoto[]
  derivatives?: Record<string, PhotoDerivative>
  savedAt: string
}

export function draftKey(orderId: number): string {
  return `tsm.reporte-fotografico.v1.${orderId}`
}

function readDraft(orderId: number): (StoredDraft & { removedDuplicatePhotos: boolean }) | null {
  try {
    const raw = localStorage.getItem(draftKey(orderId))
    if (!raw) return null
    const draft = JSON.parse(raw) as StoredDraft
    if (draft?.v !== 1 || !Array.isArray(draft.processes)) return null
    const known = new Set(PHOTO_REPORT_TEMPLATES.map((option) => option.id))
    // Keep the first saved assignment; a restored draft must obey the same
    // ownership rule as the picker, including duplicates within one process.
    const seenPhotos = new Set<string>()
    let removedDuplicatePhotos = false
    const processes = draft.processes
      .filter((process) => process && typeof process.key === 'string' && typeof process.name === 'string')
      .map((process) => ({
        key: process.key,
        name: process.name,
        photos: (Array.isArray(process.photos) ? process.photos : []).filter((id) => {
          if (typeof id !== 'string') return false
          if (seenPhotos.has(id)) {
            removedDuplicatePhotos = true
            return false
          }
          seenPhotos.add(id)
          return true
        }),
        description: typeof process.description === 'string' ? process.description.slice(0, MAX_DESCRIPTION_LENGTH) : '',
      }))
    return {
      ...draft,
      template: draft.template && known.has(draft.template) ? draft.template : null,
      processes,
      removedDuplicatePhotos,
    }
  } catch {
    return null
  }
}

function writeDraft(orderId: number, draft: StoredDraft): 'full' | 'lite' | 'none' {
  try {
    localStorage.setItem(draftKey(orderId), JSON.stringify(draft))
    return 'full'
  } catch {
    try {
      const localIds = new Set((draft.localPhotos || []).map((photo) => photo.id))
      const lite: StoredDraft = {
        ...draft,
        localPhotos: [],
        derivatives: {},
        processes: draft.processes.map((process) => ({
          ...process,
          photos: process.photos.filter((id) => !localIds.has(id)),
        })),
      }
      localStorage.setItem(draftKey(orderId), JSON.stringify(lite))
      return 'lite'
    } catch {
      return 'none'
    }
  }
}

export function discardDraft(orderId: number) {
  try { localStorage.removeItem(draftKey(orderId)) } catch {   }
}


export function usePhotoReportDraft(order: PhotoReportTarget) {
  const initial = useMemo(() => readDraft(order.id), [order.id])
  const [photos, setPhotos] = useState<OtPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [formError, setFormError] = useState<Error | null>(null)
  const [generating, setGenerating] = useState(false)
  const [reportUrl, setReportUrl] = useState<string | null>(null)
  const [template, setTemplate] = useState<PhotoReportTemplate | null>(initial?.template ?? null)
  const [processes, setProcesses] = useState<ReportProcess[]>(
    () => (initial?.processes.length ? initial.processes : seedProcesses()),
  )
  const [activeKey, setActiveKey] = useState<string>(() => (initial?.processes[0]?.key ?? 'seed-0'))
  const [brokenThumbnails, setBrokenThumbnails] = useState<string[]>([])
  const [localPhotos, setLocalPhotos] = useState<LocalPhoto[]>(initial?.localPhotos ?? [])
  const [derivatives, setDerivatives] = useState<Record<string, PhotoDerivative>>(initial?.derivatives ?? {})
  const [editing, setEditing] = useState<string | null>(null)
  const [reloading, setReloading] = useState(false)
  const [structure, setStructure] = useState(
    initial?.structure ?? (order.description || '').slice(0, MAX_STRUCTURE_LENGTH),
  )
  const [site, setSite] = useState(initial?.site ?? (order.site || '').slice(0, MAX_SITE_LENGTH))
  const [reportDate, setReportDate] = useState(initial?.reportDate ?? '')
  const [client, setClient] = useState(initial?.client ?? (order.client || '').slice(0, MAX_CLIENT_LENGTH))
  const [orderNumber, setOrderNumber] = useState(initial?.orderNumber ?? order.number.slice(0, MAX_ORDER_NUMBER_LENGTH))
  const [processLabel, setProcessLabel] = useState<string | null>(initial?.processLabel ?? null)
  const [notice, setNotice] = useState<string | null>(initial?.removedDuplicatePhotos
    ? 'Se retiraron fotos repetidas del borrador. Se conservó su primera asignación; revisa los procesos antes de generar.'
    : null)
  const [draftState, setDraftState] = useState<'full' | 'lite' | 'none'>('full')
  const [restored] = useState(Boolean(initial))
  const photosRef = useRef<OtPhoto[]>([])
  photosRef.current = photos
  const touched = useRef(Boolean(initial))

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getOrderPhotos(order.id, controller.signal)
      .then((loaded) => {
        setPhotos(loaded)
        const live = new Set(loaded.map((photo) => photo.id))
        setProcesses((current) => current.map((process) => ({
          ...process,
          photos: process.photos.filter((id) => live.has(id) || id.startsWith('local_')),
        })))
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudieron cargar las fotografías.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [order.id])

  useEffect(() => {
    const controller = new AbortController()
    getOrderProcessScope(order.id, controller.signal)
      .then((scope) => {
        if (controller.signal.aborted || scope.length === 0) return
        setProcesses((current) => fitToScope(current, scope))
      })
      .catch(() => {   })
    return () => controller.abort()
  }, [order.id])

  const latestDraft = useRef<StoredDraft | null>(null)
  latestDraft.current = {
    v: 1, template, structure, site, reportDate, client, orderNumber, processLabel, processes, localPhotos, derivatives,
    savedAt: new Date().toISOString(),
  }

  useEffect(() => {
    if (!touched.current) return
    const timer = window.setTimeout(() => {
      if (latestDraft.current) setDraftState(writeDraft(order.id, latestDraft.current))
    }, 400)
    return () => window.clearTimeout(timer)
  }, [order.id, template, structure, site, reportDate, client, orderNumber, processLabel, processes, localPhotos, derivatives])

  useEffect(() => {
    const flush = () => {
      if (touched.current && latestDraft.current) writeDraft(order.id, latestDraft.current)
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [order.id])

  useEffect(() => () => { if (reportUrl) URL.revokeObjectURL(reportUrl) }, [reportUrl])

  const touch = useCallback(() => { touched.current = true }, [])

  const reloadDrive = useCallback(() => {
    if (reloading) return
    setReloading(true)
    setNotice(null)
    setFormError(null)
    getOrderPhotos(order.id, undefined, { sync: true })
      .then((fresh) => {
        setError(null)
        const current = photosRef.current
        const known = new Set(current.map((photo) => photo.id))
        const live = new Set(fresh.map((photo) => photo.id))
        const survivors = current.filter((photo) => live.has(photo.id))
        const newcomers = fresh.filter((photo) => !known.has(photo.id))
        const added = newcomers.length
        const removed = current.length - survivors.length
        if (added > 0 || removed > 0) setPhotos([...newcomers, ...survivors])
        if (removed > 0) {
          setProcesses((state) => state.map((process) => ({
            ...process,
            photos: process.photos.filter((id) => live.has(id) || id.startsWith('local_')),
          })))
        }
        setNotice(added > 0
          ? `${added} ${added === 1 ? 'fotografía nueva' : 'fotografías nuevas'} desde Drive.`
          : 'La galería ya está al día con Drive.')
      })
      .catch((reason: unknown) => {
        setFormError(reason instanceof Error ? reason : new Error('No se pudo consultar Google Drive.'))
      })
      .finally(() => setReloading(false))
  }, [order.id, reloading])

  const ownerByPhoto = useMemo(() => {
    const owners = new Map<string, ReportProcess>()
    for (const process of processes) for (const photoId of process.photos) owners.set(photoId, process)
    return owners
  }, [processes])

  const selectedCount = ownerByPhoto.size
  const atLimit = selectedCount >= MAX_REPORT_IMAGES
  const active = processes.find((process) => process.key === activeKey) || processes[0]

  const gallery = useMemo<OtPhoto[]>(() => [
    ...localPhotos.map((photo) => ({ id: photo.id, nombre: photo.nombre, thumbnail: photo.dataUri, imagen: photo.dataUri })),
    ...photos,
  ], [localPhotos, photos])

  const sourceOf = useCallback((photoId: string): string | null => {
    const local = localPhotos.find((photo) => photo.id === photoId)
    if (local) return local.dataUri
    const photo = photos.find((item) => item.id === photoId)
    return photo?.imagen || photo?.thumbnail || null
  }, [localPhotos, photos])

  const displayOf = useCallback((photo: OtPhoto): string | null => (
    derivatives[photo.id]?.dataUri || photo.thumbnail
  ), [derivatives])

  const photoById = useCallback((photoId: string) => gallery.find((photo) => photo.id === photoId), [gallery])

  async function addLocalPhotos(files: FileList | null) {
    if (!files || files.length === 0) return
    setFormError(null)
    setNotice(null)
    const room = MAX_LOCAL_PHOTOS - localPhotos.length
    if (room <= 0) {
      setFormError(new Error(`Sólo se permiten ${MAX_LOCAL_PHOTOS} fotografías del equipo por reporte.`))
      return
    }
    const accepted: LocalPhoto[] = []
    const rejected: string[] = []
    for (const file of Array.from(files).slice(0, room)) {
      try {
        const draft = await readLocalPhoto(file)
        accepted.push({ id: nextLocalPhotoId(), nombre: file.name.slice(0, 100), dataUri: draft.dataUri })
      } catch (reason) {
        rejected.push(reason instanceof Error ? reason.message : `«${file.name}» no se pudo usar.`)
      }
    }
    if (accepted.length > 0) {
      touch()
      setLocalPhotos((current) => [...accepted, ...current])
      setProcesses((current) => current.map((process) => {
        if (process.key !== active.key) return process
        const take = accepted.slice(0, Math.max(0, MAX_REPORT_IMAGES - selectedCount))
        return { ...process, photos: [...process.photos, ...take.map((photo) => photo.id)] }
      }))
      setNotice(`${accepted.length} ${accepted.length === 1 ? 'fotografía añadida' : 'fotografías añadidas'} a ${active.name}.`)
    }
    if (files.length > room) rejected.push(`Sólo caben ${MAX_LOCAL_PHOTOS} fotografías del equipo por reporte.`)
    if (rejected.length > 0) setFormError(new Error(rejected.join(' ')))
  }

  function applyEdit(photoId: string, edit: PhotoEdit, dataUri: string) {
    touch()
    setDerivatives((current) => {
      const next = { ...current }
      if (!isEdited(edit) || !dataUri) delete next[photoId]
      else next[photoId] = { edit, dataUri }
      return next
    })
    setEditing(null)
  }

  const editorTarget = useMemo<PhotoEditorTarget | null>(() => {
    if (!editing) return null
    const source = sourceOf(editing)
    if (!source) return null
    return { id: editing, name: photoById(editing)?.nombre || editing, source, remote: !editing.startsWith('local_') }
  }, [editing, sourceOf, photoById])

  function toggle(photoId: string) {
    touch()
    setFormError(null)
    setProcesses((current) => {
      // Check the latest state: two queued clicks must not assign the same
      // photo to different processes or exceed the report's image limit.
      const owner = current.find((process) => process.photos.includes(photoId))
      if (owner && owner.key !== active.key) return current
      if (!owner && current.reduce((count, process) => count + process.photos.length, 0) >= MAX_REPORT_IMAGES) return current
      return current.map((process) => {
        if (process.key !== active.key) return process
        const position = process.photos.indexOf(photoId)
        return {
          ...process,
          photos: position === -1 ? [...process.photos, photoId] : process.photos.filter((id) => id !== photoId),
        }
      })
    })
  }

  function addProcess(): string {
    touch()
    const key = `custom-${Date.now()}`
    setProcesses((current) => [...current, { key, name: 'NUEVO PROCESO', photos: [], description: '' }])
    setActiveKey(key)
    return key
  }

  function renameProcess(key: string, value: string) {
    touch()
    const name = value.trim().toUpperCase().slice(0, 100) || 'NUEVO PROCESO'
    setProcesses((current) => current.map((process) => (process.key === key ? { ...process, name } : process)))
  }

  function removeProcess(key: string) {
    touch()
    setProcesses((current) => {
      if (current.length === 1) return current
      const next = current.filter((process) => process.key !== key)
      if (key === activeKey) setActiveKey(next[0].key)
      return next
    })
  }

  function describeProcess(key: string, value: string) {
    touch()
    const description = value.slice(0, MAX_DESCRIPTION_LENGTH)
    setProcesses((current) => current.map((process) => (process.key === key ? { ...process, description } : process)))
  }

  function clearProcess(key: string) {
    touch()
    setProcesses((current) => current.map((process) => (process.key === key ? { ...process, photos: [] } : process)))
  }

  function clearSelection() {
    touch()
    setProcesses((current) => current.map((process) => ({ ...process, photos: [] })))
  }

  function chooseTemplate(next: PhotoReportTemplate) {
    touch()
    setTemplate(next)
  }

  function editHeader(field: 'structure' | 'site' | 'reportDate' | 'client' | 'orderNumber' | 'processLabel', value: string) {
    touch()
    if (field === 'structure') setStructure(value.slice(0, MAX_STRUCTURE_LENGTH))
    else if (field === 'site') setSite(value.slice(0, MAX_SITE_LENGTH))
    else if (field === 'client') setClient(value.slice(0, MAX_CLIENT_LENGTH))
    else if (field === 'orderNumber') setOrderNumber(value.slice(0, MAX_ORDER_NUMBER_LENGTH))
    else if (field === 'processLabel') setProcessLabel(value.slice(0, MAX_PROCESS_LABEL_LENGTH))
    else setReportDate(value.slice(0, MAX_DATE_LENGTH))
  }

  function startOver() {
    discardDraft(order.id)
    touched.current = false
    setTemplate(null)
    setProcesses(seedProcesses())
    setActiveKey('seed-0')
    setLocalPhotos([])
    setDerivatives({})
    setStructure((order.description || '').slice(0, MAX_STRUCTURE_LENGTH))
    setSite((order.site || '').slice(0, MAX_SITE_LENGTH))
    setReportDate('')
    setClient((order.client || '').slice(0, MAX_CLIENT_LENGTH))
    setOrderNumber(order.number.slice(0, MAX_ORDER_NUMBER_LENGTH))
    setProcessLabel(null)
    setNotice(null)
    setFormError(null)
    getOrderProcessScope(order.id)
      .then((scope) => { if (scope.length && !touched.current) setProcesses((current) => fitToScope(current, scope)) })
      .catch(() => {   })
  }

  function generate() {
    if (selectedCount === 0 || generating || !template) return
    setGenerating(true)
    setFormError(null)
    if (reportUrl) {
      URL.revokeObjectURL(reportUrl)
      setReportUrl(null)
    }
    const selected_images = processes.flatMap((process) => process.photos.map((photoId) => {
      const photo = gallery.find((item) => item.id === photoId)
      const local = localPhotos.find((item) => item.id === photoId)
      const dataUri = derivatives[photoId]?.dataUri || local?.dataUri
      return {
        process_name: process.name,
        image_id: photoId,
        image_label: (photo?.nombre || `Fotografía ${photoId}`).slice(0, 100),
        ...(dataUri ? { data_uri: dataUri } : {}),
      }
    }))
    const process_descriptions = Object.fromEntries(
      processes
        .filter((process) => process.photos.length > 0 && process.description.trim())
        .map((process) => [process.name, process.description.trim().slice(0, MAX_DESCRIPTION_LENGTH)]),
    )
    generatePhotoReport(order.id, {
      selected_images,
      structure_custom: structure.trim().slice(0, MAX_STRUCTURE_LENGTH),
      client_custom: client.trim().slice(0, MAX_CLIENT_LENGTH),
      order_number_custom: orderNumber.trim().slice(0, MAX_ORDER_NUMBER_LENGTH),
      process_custom: (processLabel ?? TEMPLATE_CONTROL[template].processLabel).trim().slice(0, MAX_PROCESS_LABEL_LENGTH),
      date_custom: reportDate.trim().slice(0, MAX_DATE_LENGTH),
      site_custom: site.trim().slice(0, MAX_SITE_LENGTH),
      ...(Object.keys(process_descriptions).length ? { process_descriptions } : {}),
      template,
    })
      .then((result) => {
        const blob = new Blob([preparePhotoReportDocument(result.html_report)], { type: 'text/html;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        setReportUrl(url)
        window.open(url, '_blank', 'noopener')
      })
      .catch((reason: unknown) => {
        setFormError(reason instanceof Error ? reason : new Error('No se pudo generar el reporte.'))
      })
      .finally(() => setGenerating(false))
  }

  return {
    photos, loading, error, formError, generating, reportUrl, template, processes, active,
    brokenThumbnails, localPhotos, derivatives, editing, reloading, structure, site, reportDate, client, orderNumber,
    processLabel: processLabel ?? (template ? TEMPLATE_CONTROL[template].processLabel : ''),
    notice, draftState, restored, ownerByPhoto, selectedCount, atLimit, gallery, editorTarget,
    sourceOf, displayOf, photoById,
    setActiveKey, setEditing, setBrokenThumbnails, reloadDrive, addLocalPhotos, applyEdit, toggle,
    addProcess, renameProcess, removeProcess, describeProcess, clearProcess, clearSelection, chooseTemplate,
    editHeader, startOver, generate,
  }
}

export type PhotoReportDraft = ReturnType<typeof usePhotoReportDraft>
