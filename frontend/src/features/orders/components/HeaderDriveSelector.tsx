import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { MediaWave } from '../../../shared/ui/MediaWave'
import { ApiErrorState, EmptyState } from '../../../shared/ui/PageState'
import { getHeaderDriveCandidates } from '../api'
import type { DriveCandidate, DriveCandidateList } from '../types'

/** An explicit, single selection from this OT's existing Drive photographs. */
export function HeaderDriveSelector({ orderId, selectedId, onSelect }: {
  orderId: number
  selectedId?: string | null
  onSelect: (file: DriveCandidate) => void
}) {
  const [listing, setListing] = useState<DriveCandidateList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [broken, setBroken] = useState<string[]>([])
  const searchInput = useRef<HTMLInputElement>(null)
  useEffect(() => { searchInput.current?.focus() }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(null)
    getHeaderDriveCandidates(orderId, controller.signal)
      .then(setListing)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason : new Error('No se pudieron consultar las fotografías de Drive.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [orderId, attempt])
  const images = (listing?.files || []).filter(file => ['image/jpeg', 'image/png', 'image/webp'].includes(file.mime_type))
  const normalized = search.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es')
  const files = images.filter(file => file.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es').includes(normalized))
  return <section className="header-drive-selector" aria-label="Fotografías de Drive para la referencia">
    <p>Elige una fotografía de la carpeta de esta OT. Después podrás ajustar el encuadre y publicarla.</p>
    <label className="header-drive-selector__search"><Icon name="search" /><span className="editorial-header__sr-only">Buscar foto por nombre</span><input ref={searchInput} type="search" placeholder="Buscar foto por nombre" value={search} onChange={event => setSearch(event.target.value)} /></label>
    {loading ? <div className="drive-picker__loading"><MediaWave label="Consultando fotografías de Drive" /></div>
      : error ? <ApiErrorState error={error} retry={() => setAttempt(current => current + 1)} />
        : !listing?.ot_folder_found ? <EmptyState title="Sin carpeta de Drive" message="Todavía no se encontró la carpeta de esta OT. Puedes volver al encuadre o reintentar la consulta." />
          : images.length === 0 ? <EmptyState title="Sin fotografías disponibles" message="La carpeta de esta OT no contiene fotos JPG, PNG o WebP. Puedes volver y elegir una imagen de tu equipo." />
            : files.length === 0 ? <EmptyState title="Sin coincidencias" message="Prueba otro nombre o borra la búsqueda para ver todas las fotografías." />
              : <><p className="header-drive-selector__scope"><Icon name="folder" />{listing.folder_name || 'Carpeta de la OT'}<span>{files.length} fotografías</span></p><ul className="drive-picker__gallery">{files.map(file => <li key={file.id}>
                <button type="button" className={`drive-picker__photo${file.id === selectedId ? ' is-selected' : ''}`} aria-label={`Elegir ${file.name}`} aria-pressed={file.id === selectedId} onClick={() => onSelect(file)}>
                  <span className="drive-picker__thumb">{file.thumbnail_url && !broken.includes(file.id) ? <img src={file.thumbnail_url} alt="" loading="lazy" onError={() => setBroken(previous => [...previous, file.id])} /> : <span className="drive-picker__placeholder"><Icon name="image" /><small>Vista previa no disponible</small></span>}</span>
                  <strong>{file.name}</strong>
                </button>
              </li>)}</ul></>}
    {!loading && !error && !listing?.ot_folder_found && <button type="button" className="button button--secondary" onClick={() => setAttempt(current => current + 1)}><Icon name="refresh" />Consultar de nuevo</button>}
  </section>
}
