import type { ReactNode } from 'react'
import { Icon } from '../../shared/ui/Icon'
import type { InboxPhoto } from './photoApi'

interface Props {
  photo: InboxPhoto
  source: string | undefined
  position: string
  capture: string
  destination: ReactNode
  blocked: boolean
  previous: boolean
  next: boolean
  onPrevious: () => void
  onNext: () => void
  onExpand: () => void
}

export function PhotoStage({ photo, source, position, capture, destination, blocked, previous, next, onPrevious, onNext, onExpand }: Props) {
  return <section className="photo-stage" aria-label="Vista completa de la fotografía">
    <header><div><strong>{photo.nombre}</strong><span>{capture}</span></div><button type="button" aria-label="Ampliar fotografía" disabled={blocked} onClick={onExpand}><Icon name="image" size={18} />Ampliar</button></header>
    <div className="photo-stage__canvas">{source ? <img src={source} alt={`Foto completa: ${photo.nombre}`} /> : <p>Vista previa no disponible</p>}</div>
    <footer><div><strong>{photo.ot ? destination : 'Destino pendiente'}</strong><span>{photo.es_material ? 'Material' : photo.personal.map(p => p.nombre).join(', ') || 'Personas por identificar'}</span></div><div className="photo-stage__navigation"><button type="button" aria-label="Foto anterior" disabled={blocked || !previous} onClick={onPrevious}><Icon name="chevronLeft" size={18} /></button><span>{position}</span><button type="button" aria-label="Foto siguiente" disabled={blocked || !next} onClick={onNext}><Icon name="chevron" size={18} /></button></div></footer>
  </section>
}
