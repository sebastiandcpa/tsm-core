import { useState } from 'react'
import { DEFAULT_HEADER_COVER, type HeaderCover, type HeaderCoverController } from '../../features/orders/components/OrderEditorialHeader'
export { CoverEditor, DEFAULT_HEADER_COVER, EditorialHeader } from '../../features/orders/components/OrderEditorialHeader'
export type { HeaderCover, HeaderCoverController } from '../../features/orders/components/OrderEditorialHeader'

const storageKey = (number: string) => `tsm-preview-ot-cover:${number}`

export function readHeaderCover(number: string): HeaderCover {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(number)) || 'null') as Partial<HeaderCover> | null
    if (value && !value.illustrative && (value.src === null || /^data:image\/(jpeg|png|webp);base64,/.test(value.src || '')) && typeof value.name === 'string' && [value.x, value.y, value.zoom].every(v => typeof v === 'number' && Number.isFinite(v)) && value.x! >= 0 && value.x! <= 100 && value.y! >= 0 && value.y! <= 100 && value.zoom! >= 100 && value.zoom! <= 160) return { ...value, illustrative: false } as HeaderCover
  } catch { /* Missing or invalid local preference leaves the OT without a photo. */ }
  return { ...DEFAULT_HEADER_COVER }
}

export function useHeaderCover(number: string): HeaderCoverController {
  const [photo, setPhoto] = useState(() => readHeaderCover(number))
  const [notice, setNotice] = useState('')
  function save(next: HeaderCover) {
    setPhoto({ ...next })
    try {
      localStorage.setItem(storageKey(number), JSON.stringify(next))
      setNotice(next.src ? 'Foto y encuadre guardados para esta OT en este navegador.' : 'Cabecera sin foto guardada en este navegador.')
    } catch { setNotice('Aplicado en esta vista. No se pudo guardar en el navegador; se perderá al recargar.') }
  }
  return { photo, notice, save, demo: true }
}
