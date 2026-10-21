import { useId, useState } from 'react'
import { Modal } from '../../../shared/ui/Modal'
import './reportPhotoPreview.css'

export function ReportPhotoPreview({ source, name, returnFocus, onClose }: {
  source: string
  name: string
  returnFocus: HTMLElement | null
  onClose: () => void
}) {
  const titleId = useId()
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  return <Modal labelledBy={titleId} returnFocus={returnFocus} onClose={onClose} closeOnBackdrop dialogClassName="report-photo-preview">
    <header className="report-photo-preview__header">
      <div><span>Vista ampliada</span><h2 id={titleId}>{name}</h2></div>
      <button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button>
    </header>
    <div className="report-photo-preview__stage">
      {!loaded && !failed && <p role="status">Cargando fotografía…</p>}
      {!failed && <img key={attempt} src={source} alt={name} decoding="async" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
      {failed && <div className="report-photo-preview__error" role="alert">
        <p>No se pudo cargar la fotografía.</p>
        <button type="button" className="button button--secondary" onClick={() => { setFailed(false); setLoaded(false); setAttempt(value => value + 1) }}>Reintentar</button>
      </div>}
    </div>
  </Modal>
}
