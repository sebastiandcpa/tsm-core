import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import {
  type CropRect,
  type PhotoEdit,
  NO_EDIT,
  clampCrop,
  isEdited,
  loadImage,
  renderEdit,
  rotateEdit,
} from '../photoEditing'

/**
 * Editor de una fotografía del reporte.
 *
 * «Aplicar» no guarda nada: devuelve el derivado temporal que usará *este*
 * reporte. El original de Drive —o el archivo que el usuario eligió— queda
 * intacto, y «Cancelar» deja la fotografía exactamente como estaba.
 *
 * El recorte se dibuja sobre la imagen y después puede moverse o ajustarse por
 * sus manijas; girar descarta el encuadre porque el área elegida deja de
 * significar lo mismo al rotar.
 *
 * COORDENADAS: el recorte se guarda normalizado (0..1) respecto de la imagen
 * **ya rotada**, que es lo que `renderEdit` espera. Por eso el escenario que
 * recibe el puntero mide exactamente lo que mide la imagen en pantalla: si se
 * midiera sobre un marco más grande, una selección quedaría desplazada y más
 * pequeña de lo dibujado, y el resultado saldría ampliado.
 */
export interface PhotoEditorTarget {
  id: string
  name: string
  /** Fuente original: miniatura de Drive o data URI de una foto del equipo. */
  source: string
  /** Drive necesita CORS para poder leerse en un lienzo. */
  remote: boolean
}

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const HANDLE_LABELS: Record<Handle, string> = {
  nw: 'esquina superior izquierda',
  n: 'borde superior',
  ne: 'esquina superior derecha',
  e: 'borde derecho',
  se: 'esquina inferior derecha',
  s: 'borde inferior',
  sw: 'esquina inferior izquierda',
  w: 'borde izquierdo',
}

/** Proporciones de uso habitual. El reporte imprime a 4:3. */
const ASPECTS: Array<{ id: string; label: string; value: number | null; hint?: string }> = [
  { id: 'free', label: 'Libre', value: null },
  { id: '4-3', label: '4:3', value: 4 / 3, hint: 'Proporción del reporte' },
  { id: '3-4', label: '3:4', value: 3 / 4, hint: 'Vertical' },
  { id: '1-1', label: '1:1', value: 1 },
]

type Point = { x: number; y: number }

type Interaction =
  | { mode: 'new'; origin: Point; rect: DOMRect }
  | { mode: 'move'; start: Point; crop: CropRect; rect: DOMRect }
  | { mode: 'resize'; handle: Handle; crop: CropRect; rect: DOMRect }

/** Alto disponible para la imagen; el resto del diálogo ya está contado. */
const VIEWPORT_FALLBACK = { width: 640, height: 420 }

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

export function PhotoEditor({
  photo,
  edit,
  onCancel,
  onApply,
}: {
  photo: PhotoEditorTarget
  edit: PhotoEdit
  onCancel: () => void
  onApply: (edit: PhotoEdit, dataUri: string) => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const interaction = useRef<Interaction | null>(null)
  const [draft, setDraft] = useState<PhotoEdit>(edit)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [box, setBox] = useState(VIEWPORT_FALLBACK)
  const [aspect, setAspect] = useState<string>('free')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setImage(null)
    setLoadError(null)
    loadImage(photo.source, photo.remote)
      .then((loaded) => { if (!cancelled) setImage(loaded) })
      .catch(() => {
        if (!cancelled) setLoadError('No se pudo cargar la fotografía para editarla.')
      })
    return () => { cancelled = true }
  }, [photo.source, photo.remote])

  useEffect(() => {
    dialog.current?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // El editor está por encima del diálogo del reporte: se cierra él, no el
      // reporte entero, así que la tecla no sigue viajando.
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  // El escenario se dimensiona contra el hueco real del diálogo, así que hay
  // que volver a medirlo cuando la ventana cambia de tamaño.
  useLayoutEffect(() => {
    const element = viewport.current
    if (!element) return
    function measure() {
      const rect = element!.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) setBox({ width: rect.width, height: rect.height })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [image])

  const quarterTurn = draft.rotation === 90 || draft.rotation === 270

  /**
   * Tamaño de la imagen rotada en pantalla. La imagen se muestra completa
   * (contenida): nunca se recorta ni se amplía por debajo del encuadre, que es
   * justo lo que hacía que la foto se viera «acercada».
   */
  const view = useMemo(() => {
    const naturalWidth = image?.naturalWidth || image?.width || 0
    const naturalHeight = image?.naturalHeight || image?.height || 0
    if (naturalWidth <= 0 || naturalHeight <= 0) return null
    const rotatedWidth = quarterTurn ? naturalHeight : naturalWidth
    const rotatedHeight = quarterTurn ? naturalWidth : naturalHeight
    const scale = Math.min(box.width / rotatedWidth, box.height / rotatedHeight)
    const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1
    return {
      naturalWidth,
      naturalHeight,
      rotatedWidth,
      rotatedHeight,
      width: Math.max(1, Math.round(rotatedWidth * safeScale)),
      height: Math.max(1, Math.round(rotatedHeight * safeScale)),
      imageWidth: Math.max(1, Math.round(naturalWidth * safeScale)),
      imageHeight: Math.max(1, Math.round(naturalHeight * safeScale)),
    }
  }, [image, quarterTurn, box.width, box.height])

  const ratio = ASPECTS.find((item) => item.id === aspect)?.value ?? null

  /**
   * Impone la proporción elegida. Las coordenadas son normalizadas y el
   * escenario rara vez es cuadrado, así que la relación se calcula en píxeles
   * de pantalla y se devuelve otra vez normalizada.
   */
  const applyRatio = useCallback((rect: CropRect, anchor: Point): CropRect => {
    if (!ratio || !view || view.width <= 0 || view.height <= 0) return rect
    const pixelWidth = rect.width * view.width
    const pixelHeight = rect.height * view.height
    // Manda el lado que más se movió, para que el encuadre siga al puntero.
    const fromWidth = pixelWidth >= pixelHeight * ratio
    const width = fromWidth ? pixelWidth : pixelHeight * ratio
    const height = fromWidth ? pixelWidth / ratio : pixelHeight
    const next = {
      x: anchor.x === rect.x ? rect.x : rect.x + rect.width - width / view.width,
      y: anchor.y === rect.y ? rect.y : rect.y + rect.height - height / view.height,
      width: width / view.width,
      height: height / view.height,
    }
    return {
      x: clamp01(Math.min(next.x, 1 - next.width)),
      y: clamp01(Math.min(next.y, 1 - next.height)),
      width: Math.min(next.width, 1),
      height: Math.min(next.height, 1),
    }
  }, [ratio, view])

  function pointFrom(event: { clientX: number; clientY: number }, rect: DOMRect): Point {
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    }
  }

  function stageRect(): DOMRect | null {
    const rect = stage.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return null
    return rect
  }

  function startInteraction(event: React.PointerEvent<HTMLDivElement>) {
    if (!image) return
    const rect = stageRect()
    if (!rect) return
    const target = event.target as HTMLElement
    const handle = target.dataset.handle as Handle | undefined
    const point = pointFrom(event, rect)
    event.currentTarget.setPointerCapture?.(event.pointerId)

    if (handle && draft.crop) {
      interaction.current = { mode: 'resize', handle, crop: draft.crop, rect }
      return
    }
    if (draft.crop && target.closest('.photo-editor__selection')) {
      interaction.current = { mode: 'move', start: point, crop: draft.crop, rect }
      return
    }
    interaction.current = { mode: 'new', origin: point, rect }
    setDraft((current) => ({ ...current, crop: null }))
  }

  function moveInteraction(event: React.PointerEvent<HTMLDivElement>) {
    const state = interaction.current
    if (!state) return
    const point = pointFrom(event, state.rect)

    if (state.mode === 'new') {
      const raw = {
        x: Math.min(state.origin.x, point.x),
        y: Math.min(state.origin.y, point.y),
        width: Math.abs(point.x - state.origin.x),
        height: Math.abs(point.y - state.origin.y),
      }
      const anchor = { x: Math.min(state.origin.x, point.x), y: Math.min(state.origin.y, point.y) }
      setDraft((current) => ({ ...current, crop: clampCrop(applyRatio(raw, anchor)) }))
      return
    }

    if (state.mode === 'move') {
      const dx = point.x - state.start.x
      const dy = point.y - state.start.y
      const crop = state.crop
      setDraft((current) => ({
        ...current,
        crop: {
          ...crop,
          x: clamp01(Math.min(Math.max(crop.x + dx, 0), 1 - crop.width)),
          y: clamp01(Math.min(Math.max(crop.y + dy, 0), 1 - crop.height)),
        },
      }))
      return
    }

    const crop = state.crop
    let { x, y, width, height } = crop
    const right = crop.x + crop.width
    const bottom = crop.y + crop.height
    if (state.handle.includes('w')) { x = Math.min(point.x, right - 0.02); width = right - x }
    if (state.handle.includes('e')) { width = Math.max(point.x - crop.x, 0.02) }
    if (state.handle.includes('n')) { y = Math.min(point.y, bottom - 0.02); height = bottom - y }
    if (state.handle.includes('s')) { height = Math.max(point.y - crop.y, 0.02) }
    const anchor = {
      x: state.handle.includes('w') ? x : crop.x,
      y: state.handle.includes('n') ? y : crop.y,
    }
    setDraft((current) => ({ ...current, crop: clampCrop(applyRatio({ x, y, width, height }, anchor)) }))
  }

  function endInteraction() {
    interaction.current = null
  }

  /** Teclado: mover con las flechas, redimensionar con Shift. */
  function onSelectionKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const crop = draft.crop
    if (!crop) return
    const step = event.altKey ? 0.002 : 0.01
    const deltas: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()
    if (event.shiftKey) {
      const grown = {
        ...crop,
        width: Math.max(0.02, crop.width + delta.x),
        height: Math.max(0.02, crop.height + delta.y),
      }
      const anchor = { x: crop.x, y: crop.y }
      setDraft((current) => ({ ...current, crop: clampCrop(applyRatio(grown, anchor)) }))
      return
    }
    setDraft((current) => ({
      ...current,
      crop: {
        ...crop,
        x: clamp01(Math.min(Math.max(crop.x + delta.x, 0), 1 - crop.width)),
        y: clamp01(Math.min(Math.max(crop.y + delta.y, 0), 1 - crop.height)),
      },
    }))
  }

  /**
   * Un recorte que ocupa todo el ancho (o todo el alto) no se puede arrastrar:
   * no le queda margen hacia ningún lado y parece que la selección se trabó.
   * Al imponer una proporción se deja holgura para que siempre pueda moverse;
   * quien quiera el máximo lo consigue estirando las manijas.
   */
  const MARGIN = 0.9

  function withMargin(rect: CropRect): CropRect {
    if (rect.width < 0.995 && rect.height < 0.995) return rect
    const width = rect.width * MARGIN
    const height = rect.height * MARGIN
    return {
      width,
      height,
      x: rect.x + (rect.width - width) / 2,
      y: rect.y + (rect.height - height) / 2,
    }
  }

  /** El recorte más grande con esa proporción que cabe en la imagen. */
  function largestForRatio(value: number): CropRect {
    const widthFirst = !view || view.width / view.height <= value
    const width = widthFirst ? 1 : ((view!.height * value) / view!.width)
    const height = widthFirst && view ? ((view.width / value) / view.height) : 1
    return { x: (1 - width) / 2, y: (1 - height) / 2, width, height }
  }

  function selectAspect(id: string) {
    setAspect(id)
    const next = ASPECTS.find((item) => item.id === id)?.value ?? null
    if (!next || !view) return
    // Sin recorte previo, la proporción encuadra la foto en lugar de no hacer
    // nada: elegirla ya es pedir ese encuadre.
    if (!draft.crop) {
      setDraft((current) => ({ ...current, crop: clampCrop(withMargin(largestForRatio(next))) }))
      return
    }
    // Reencuadra lo ya seleccionado en lugar de obligar a dibujarlo otra vez.
    const crop = draft.crop
    const pixelWidth = crop.width * view.width
    const height = (pixelWidth / next) / view.height
    const fitted = height <= 1
      ? { ...crop, height }
      : { ...crop, width: (crop.height * view.height * next) / view.width }
    const framed = withMargin(fitted)
    setDraft((current) => ({
      ...current,
      crop: clampCrop({
        ...framed,
        x: Math.min(Math.max(framed.x, 0), 1 - Math.min(framed.width, 1)),
        y: Math.min(Math.max(framed.y, 0), 1 - Math.min(framed.height, 1)),
      }),
    }))
  }

  /** Encuadre centrado, con holgura suficiente para poder reubicarlo. */
  function centerCrop() {
    if (!view) return
    const framed = ratio ? withMargin(largestForRatio(ratio)) : { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }
    setDraft((current) => ({ ...current, crop: clampCrop(framed) }))
  }

  function apply() {
    if (!image || busy) return
    setBusy(true)
    setApplyError(null)
    try {
      // Sin cambios no hay derivado: la fotografía vuelve a ser la original.
      if (!isEdited(draft)) {
        onApply(NO_EDIT, '')
        return
      }
      onApply(draft, renderEdit(image, draft))
    } catch (error) {
      setApplyError(error instanceof Error && error.name === 'SecurityError'
        ? 'Google Drive no permitió leer esta fotografía para editarla.'
        : (error instanceof Error ? error.message : 'No se pudo aplicar la edición.'))
    } finally {
      setBusy(false)
    }
  }

  const crop = draft.crop
  const cropStyle = crop
    ? {
      left: `${crop.x * 100}%`,
      top: `${crop.y * 100}%`,
      width: `${crop.width * 100}%`,
      height: `${crop.height * 100}%`,
    }
    : undefined

  // Píxeles reales que se conservan del original, no del tamaño en pantalla.
  const outputWidth = view ? Math.round(view.rotatedWidth * (crop?.width ?? 1)) : 0
  const outputHeight = view ? Math.round(view.rotatedHeight * (crop?.height ?? 1)) : 0

  return <div className="workspace-modal photo-editor" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onCancel()
  }}>
    <div
      ref={dialog}
      className="workspace-modal__dialog photo-editor__dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="workspace-modal__header">
        <div className="report-identity">
          <p className="page-eyebrow">Editar para este reporte</p>
          <h2 id={titleId}>{photo.name}</h2>
          <small>El original no se modifica.</small>
        </div>
        <button type="button" className="icon-button" onClick={onCancel} aria-label="Cerrar editor">
          <Icon name="close" />
        </button>
      </header>

      <div className="workspace-modal__body photo-editor__body">
        {loadError && <p className="photo-editor__error" role="alert">{loadError}</p>}
        {applyError && <p className="photo-editor__error" role="alert">{applyError}</p>}

        <div className="photo-editor__toolbar">
          <div className="photo-editor__aspects" role="group" aria-label="Proporción del recorte">
            {ASPECTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`photo-editor__aspect${aspect === item.id ? ' is-active' : ''}`}
                aria-pressed={aspect === item.id}
                title={item.hint}
                onClick={() => selectAspect(item.id)}
                disabled={!image}
              >{item.label}</button>
            ))}
          </div>
          <button
            type="button"
            className="photo-editor__quiet"
            onClick={centerCrop}
            disabled={!image}
          >Encuadre centrado</button>
          <p className="photo-editor__readout" aria-live="polite">
            {crop
              ? <><strong>{outputWidth} × {outputHeight}</strong> px del original</>
              : <>Foto completa · <strong>{outputWidth} × {outputHeight}</strong> px</>}
          </p>
        </div>

        <div className="photo-editor__viewport" ref={viewport}>
          {!image && !loadError && <p className="photo-editor__hint">Cargando fotografía…</p>}
          {image && view && (
            <div
              ref={stage}
              className="photo-editor__stage"
              style={{ width: `${view.width}px`, height: `${view.height}px` }}
              onPointerDown={startInteraction}
              onPointerMove={moveInteraction}
              onPointerUp={endInteraction}
              onPointerCancel={endInteraction}
              data-testid="photo-editor-frame"
            >
              <img
                src={photo.source}
                alt={photo.name}
                draggable={false}
                style={{
                  width: `${view.imageWidth}px`,
                  height: `${view.imageHeight}px`,
                  transform: `translate(-50%, -50%) rotate(${draft.rotation}deg)`,
                }}
              />
              {cropStyle && (
                <>
                  <div className="photo-editor__shade" style={cropStyle} aria-hidden="true" />
                  <div
                    className="photo-editor__selection"
                    style={cropStyle}
                    role="group"
                    tabIndex={0}
                    aria-label={`Recorte de ${outputWidth} por ${outputHeight} píxeles. Flechas para mover, Shift y flechas para ajustar.`}
                    onKeyDown={onSelectionKey}
                  >
                    {HANDLES.map((handle) => (
                      <span
                        key={handle}
                        className={`photo-editor__handle is-${handle}`}
                        data-handle={handle}
                        aria-label={`Ajustar ${HANDLE_LABELS[handle]}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <p className="photo-editor__hint">
          {crop
            ? 'Arrastra dentro para mover el recorte o usa las manijas para ajustarlo. Girar lo descarta.'
            : 'Arrastra sobre la fotografía para elegir el recorte.'}
        </p>
      </div>

      <footer className="workspace-modal__footer photo-editor__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft((current) => rotateEdit(current, -1))}
          disabled={!image}
        ><Icon name="refresh" /> Girar izquierda</button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft((current) => rotateEdit(current, 1))}
          disabled={!image}
        ><Icon name="refresh" /> Girar derecha</button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft((current) => ({ ...current, crop: null }))}
          disabled={!crop}
        >Quitar recorte</button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setDraft(NO_EDIT)}
          disabled={!isEdited(draft)}
        >Restaurar original</button>
        <span className="photo-editor__spacer" />
        <button type="button" className="button button--secondary" onClick={onCancel}>Cancelar</button>
        <button
          type="button"
          className="button button--primary"
          onClick={apply}
          disabled={!image || busy}
        >Aplicar</button>
      </footer>
    </div>
  </div>
}
