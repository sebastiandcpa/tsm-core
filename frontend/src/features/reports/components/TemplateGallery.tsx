import type { ReactNode } from 'react'
import { PHOTO_REPORT_TEMPLATES, TEMPLATE_CONTROL, type PhotoReportTemplate } from '../api'
import { Icon } from '../../../shared/ui/Icon'
import logo from '../../../assets/report-logo.png'

function Miniature({ id, photos }: { id: PhotoReportTemplate; photos: string[] }) {
  const control = TEMPLATE_CONTROL[id]
  return <div className="tg-preview" aria-hidden="true">
    <div className={`tg-document tg-document--${id}`}>
      <div className="tg-document__head"><img src={logo} alt="" /><b>{control.title}</b><span>{control.code}<br />V. {control.version}</span></div>
      <div className="tg-document__data"><span>CLIENTE</span><span>ORDEN DE TRABAJO</span><span>ESTRUCTURA</span><span>FECHA</span></div>
      {[0, 1].map(row => <div className="tg-document__section" key={row}>
        <div className="tg-document__process">{row === 0 ? 'MATERIA PRIMA' : 'PROCESO DE FABRICACIÓN'}</div>
        <div className="tg-document__photos">{[0, 1, 2].map(index => <div className="tg-document__photo" key={index}>
          <Icon name="image" size={12} />
          {photos[index] && <img key={photos[index]} src={photos[index]} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true }} />}
          {id === 'avance_formato' && <span>Foto {row + 1}.{index + 1}</span>}
        </div>)}</div>
        <div className="tg-document__note"><i /><i /></div>
      </div>)}
      <div className="tg-document__foot"><span>REGISTRO FOTOGRÁFICO</span><span>1</span></div>
    </div>
  </div>
}

export function TemplateGallery({
  current,
  photoCount,
  photos = [],
  onChoose,
  onResume,
  navigation,
}: {
  current: PhotoReportTemplate | null
  photoCount: number
  photos?: string[]
  onChoose: (template: PhotoReportTemplate) => void
  onResume?: () => void
  navigation?: ReactNode
}) {
  const currentLabel = PHOTO_REPORT_TEMPLATES.find((option) => option.id === current)?.label
  return <section className="tg" aria-labelledby="tg-title">
    <header className="tg__head">
      <div className="tg__intro">
        <h2 id="tg-title">Elige la plantilla</h2>
        <p>Elige cómo presentar las fotos y los textos de cada proceso.</p>
      </div>
      {navigation && <div className="tg__actions">{navigation}</div>}
    </header>
    {onResume && current && <div className="tg-resume" role="group" aria-label="Reporte en curso">
      <span className="tg-resume__icon" aria-hidden="true"><Icon name="history" /></span>
      <div className="tg-resume__text">
        <strong>Tienes un reporte en curso</strong>
        <span>{currentLabel} · {photoCount === 1 ? '1 foto elegida' : `${photoCount} fotos elegidas`}. Cambiar de plantilla conserva las fotos y los textos.</span>
      </div>
      <button type="button" className="button button--primary" onClick={onResume}>Continuar con el reporte</button>
    </div>}
    <ul className="tg__list">
      {PHOTO_REPORT_TEMPLATES.map((option) => (
        <li key={option.id}>
          <button
            type="button"
            className={`tg-card ${current === option.id ? 'is-current' : ''}`}
            aria-pressed={current === option.id}
            onClick={() => onChoose(option.id)}
          >
            <Miniature id={option.id} photos={photos} />
            <span className="tg-card__body">
              <strong>{option.label}</strong>
              <span className="tg-card__hint">{option.hint}</span>
              <span className="tg-card__layout"><Icon name="image" size={14} />{option.id === 'proceso' ? 'Tres fotos por fila' : option.id === 'avance_formato' ? 'Cada foto con su rótulo' : 'Una foto principal y dos de apoyo'}{current === option.id && <em>En uso</em>}</span>
            </span>
            <span className="tg-card__cta">
              {current === option.id ? 'Seguir con esta' : 'Usar esta plantilla'}
              <Icon name="forward" />
            </span>
          </button>
        </li>
      ))}
    </ul>
    <p className="tg__note"><Icon name="info" size={15} /><span>Las miniaturas ilustran la distribución. Puedes cambiar de plantilla después sin perder las fotos ni los textos.</span></p>
  </section>
}
