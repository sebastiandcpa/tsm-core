/**
 * Edición temporal de fotografías para el reporte.
 *
 * Nada de lo que hay aquí persiste: ni en Drive, ni en la base de datos, ni en
 * el servidor. Una fotografía editada es un derivado que vive en el estado de
 * React mientras el diálogo está abierto, y viaja al backend como `data_uri`
 * dentro de la propia petición de generación — el contrato que
 * `reporte_fotografico_controller` ya acepta (`_decode_client_image`).
 *
 * El original nunca se toca: rotación y recorte se guardan como *instrucción*
 * (`PhotoEdit`) y se aplican sobre la fuente cada vez, de modo que «restaurar»
 * es olvidar la instrucción, no deshacer píxeles.
 */

/** Igual que `ALLOWED_CLIENT_IMAGE_MIME_TYPES` del backend. */
export const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const

/** Igual que `MAX_REPORT_LOCAL_IMAGES` (por defecto 4). */
export const MAX_LOCAL_PHOTOS = 4

/** Archivo de origen. Se reduce antes de enviarlo, así que admite más que el
 *  límite del backend (4 MB por imagen ya codificada). */
export const MAX_LOCAL_FILE_BYTES = 12 * 1024 * 1024

/** Igual que `MAX_REPORT_IMAGE_PIXELS`. */
export const MAX_IMAGE_PIXELS = 16_000_000

/** Lado mayor del derivado. El reporte imprime a 4:3 en media página: más
 *  resolución sólo engorda la petición. */
export const EDIT_MAX_EDGE = 1600

export const EDIT_QUALITY = 0.85

export type Rotation = 0 | 90 | 180 | 270

/** Recorte en coordenadas normalizadas (0..1) de la imagen **ya rotada**. */
export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PhotoEdit {
  rotation: Rotation
  crop: CropRect | null
}

export const NO_EDIT: PhotoEdit = { rotation: 0, crop: null }

export function isEdited(edit: PhotoEdit | undefined | null): boolean {
  if (!edit) return false
  return edit.rotation !== 0 || edit.crop !== null
}

export function rotateBy(rotation: Rotation, quarters: number): Rotation {
  const next = (((rotation / 90 + quarters) % 4) + 4) % 4
  return (next * 90) as Rotation
}

/** El recorte se define sobre la imagen rotada, así que al girar deja de
 *  significar lo mismo: se descarta en lugar de mover el encuadre a ciegas. */
export function rotateEdit(edit: PhotoEdit, quarters: number): PhotoEdit {
  return { rotation: rotateBy(edit.rotation, quarters), crop: null }
}

export function clampCrop(rect: CropRect): CropRect {
  const x = Math.min(Math.max(rect.x, 0), 1)
  const y = Math.min(Math.max(rect.y, 0), 1)
  return {
    x,
    y,
    width: Math.min(Math.max(rect.width, 0.02), 1 - x),
    height: Math.min(Math.max(rect.height, 0.02), 1 - y),
  }
}

const MAGIC: Array<{ mime: string; test: (bytes: Uint8Array) => boolean }> = [
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/png',
    test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  {
    mime: 'image/webp',
    test: (b) => (
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
    ),
  },
]

async function headBytes(file: File): Promise<Uint8Array> {
  const slice = file.slice(0, 12)
  if (typeof slice.arrayBuffer === 'function') return new Uint8Array(await slice.arrayBuffer())
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'))
    reader.readAsArrayBuffer(slice)
  })
}

/**
 * Tipo real del archivo, leído de sus primeros bytes.
 *
 * La extensión y `file.type` los decide quien sube el archivo; la cabecera no.
 */
export async function sniffImageMime(file: File): Promise<string | null> {
  const bytes = await headBytes(file)
  if (bytes.length < 12) return null
  return MAGIC.find((entry) => entry.test(bytes))?.mime ?? null
}

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'))
    reader.readAsDataURL(file)
  })
}

/**
 * ¿La fuente vive en otro origen?
 *
 * Las miniaturas de TSM Core son rutas propias servidas con la sesión del
 * usuario; sólo lo que venga de fuera necesita CORS para poder leerse en un
 * lienzo. Pedir CORS donde no hace falta no aporta nada y complica el caso
 * habitual.
 */
export function isCrossOrigin(source: string): boolean {
  if (!source || source.startsWith('data:') || source.startsWith('blob:')) return false
  try {
    return new URL(source, window.location.href).origin !== window.location.origin
  } catch {
    return false
  }
}

export function loadImage(source: string, allowCrossOrigin = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    // Sin CORS el lienzo queda «contaminado» y `toDataURL` lanza SecurityError:
    // así es como una fuente externa deja de poder editarse, y hay que decirlo.
    if (allowCrossOrigin && isCrossOrigin(source)) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('No se pudo cargar la fotografía.'))
    image.src = source
  })
}

function naturalSize(image: HTMLImageElement) {
  return {
    width: image.naturalWidth || image.width || 0,
    height: image.naturalHeight || image.height || 0,
  }
}

function encode(canvas: HTMLCanvasElement): string {
  const encoded = canvas.toDataURL('image/jpeg', EDIT_QUALITY)
  if (!encoded || !encoded.startsWith('data:image/jpeg')) {
    throw new Error('No se pudo preparar la fotografía.')
  }
  return encoded
}

/**
 * Aplica rotación y recorte sobre la fuente y devuelve el derivado JPEG.
 *
 * La fuente no se modifica: se dibuja en un lienzo nuevo cada vez.
 */
export function renderEdit(image: HTMLImageElement, edit: PhotoEdit): string {
  const { width, height } = naturalSize(image)
  if (width <= 0 || height <= 0) throw new Error('La fotografía no tiene dimensiones válidas.')

  const quarterTurn = edit.rotation === 90 || edit.rotation === 270
  const rotatedWidth = quarterTurn ? height : width
  const rotatedHeight = quarterTurn ? width : height

  const crop = edit.crop ? clampCrop(edit.crop) : { x: 0, y: 0, width: 1, height: 1 }
  const cropWidth = Math.max(1, Math.round(rotatedWidth * crop.width))
  const cropHeight = Math.max(1, Math.round(rotatedHeight * crop.height))

  const scale = Math.min(1, EDIT_MAX_EDGE / Math.max(cropWidth, cropHeight))
  const targetWidth = Math.max(1, Math.round(cropWidth * scale))
  const targetHeight = Math.max(1, Math.round(cropHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('El navegador no permitió preparar la fotografía.')

  context.save()
  // El lienzo es el recorte: se traslada el origen para que el área elegida
  // caiga en (0,0) y después se gira alrededor del centro de la imagen.
  context.scale(scale, scale)
  context.translate(-rotatedWidth * crop.x, -rotatedHeight * crop.y)
  context.translate(rotatedWidth / 2, rotatedHeight / 2)
  context.rotate((edit.rotation * Math.PI) / 180)
  context.drawImage(image, -width / 2, -height / 2, width, height)
  context.restore()

  return encode(canvas)
}

export interface LocalPhotoDraft {
  dataUri: string
  width: number
  height: number
  bytes: number
}

/** Reduce la imagen al lado máximo del reporte y la recodifica como JPEG. */
function downscale(image: HTMLImageElement): { dataUri: string; width: number; height: number } {
  const { width, height } = naturalSize(image)
  const scale = Math.min(1, EDIT_MAX_EDGE / Math.max(width, height))
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('El navegador no permitió preparar la fotografía.')
  context.drawImage(image, 0, 0, targetWidth, targetHeight)
  return { dataUri: encode(canvas), width: targetWidth, height: targetHeight }
}

export function approximateBytes(dataUri: string): number {
  const encoded = dataUri.slice(dataUri.indexOf(',') + 1)
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((encoded.length * 3) / 4) - padding)
}

/**
 * Valida y prepara una fotografía elegida del equipo.
 *
 * Se comprueba el tipo real, el tamaño, que la imagen abra de verdad y que sus
 * dimensiones estén dentro de lo que el backend acepta. Sólo entonces se
 * convierte en el derivado temporal que usará el reporte.
 */
export async function readLocalPhoto(file: File): Promise<LocalPhotoDraft> {
  if (file.size <= 0) throw new Error(`«${file.name}» está vacío.`)
  if (file.size > MAX_LOCAL_FILE_BYTES) {
    throw new Error(`«${file.name}» supera los ${Math.round(MAX_LOCAL_FILE_BYTES / (1024 * 1024))} MB permitidos.`)
  }

  const mime = await sniffImageMime(file)
  if (!mime || !ALLOWED_IMAGE_MIME.includes(mime as typeof ALLOWED_IMAGE_MIME[number])) {
    throw new Error(`«${file.name}» no es una imagen JPEG, PNG o WEBP.`)
  }

  const source = await readAsDataUrl(file)
  let image: HTMLImageElement
  try {
    image = await loadImage(source)
  } catch {
    throw new Error(`«${file.name}» no se pudo abrir: el archivo parece dañado.`)
  }

  const { width, height } = naturalSize(image)
  if (width <= 0 || height <= 0) {
    throw new Error(`«${file.name}» no se pudo abrir: el archivo parece dañado.`)
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new Error(`«${file.name}» tiene demasiados píxeles para el reporte.`)
  }

  const reduced = downscale(image)
  return { ...reduced, bytes: approximateBytes(reduced.dataUri) }
}

let localSequence = 0

/** Identificador que el backend reconoce como imagen local
 *  (`LOCAL_IMAGE_ID_PATTERN` = `^local_[A-Za-z0-9_-]{1,100}$`). */
export function nextLocalPhotoId(): string {
  localSequence += 1
  const random = Math.random().toString(36).slice(2, 8)
  return `local_${Date.now().toString(36)}${localSequence}${random}`
}
