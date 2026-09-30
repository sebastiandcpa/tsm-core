import { PHOTO_REPORT_TEMPLATES, type PhotoReportTemplate } from '../api'
import { Icon } from '../../../shared/ui/Icon'

/** Miniatura de la disposición de cada plantilla, para reconocerla de un vistazo. */
function Miniature({ id }: { id: PhotoReportTemplate }) {
  if (id === 'avance_mosaico') {
    return <div className="tg-mini tg-mini--mosaic" aria-hidden="true">
      <div className="tg-mini__head"><i /><i /><i /></div><div className="tg-mini__bar" /><div className="tg-mini__panel" />
      <div className="tg-mini__mosaic"><i className="big" /><i /><i /></div>
      <div className="tg-mini__mosaic"><i className="big" /><i /><i /></div>
    </div>
  }
  if (id === 'avance_formato') {
    return <div className="tg-mini tg-mini--form" aria-hidden="true">
      <div className="tg-mini__grid-head"><i /><i /><i /></div>
      <div className="tg-mini__table" />
      <div className="tg-mini__bar" />
      <div className="tg-mini__row"><i /><i /><i /></div>
      <div className="tg-mini__labels"><i /><i /><i /></div>
      <div className="tg-mini__bar" />
      <div className="tg-mini__row"><i /><i /><i /></div>
    </div>
  }
  return <div className="tg-mini tg-mini--process" aria-hidden="true">
    <div className="tg-mini__grid-head"><i /><i /><i /></div>
    <div className="tg-mini__bar" />
    <div className="tg-mini__table" />
    <div className="tg-mini__row"><i /><i /><i /></div>
    <div className="tg-mini__bar" />
    <div className="tg-mini__row"><i /><i /><i /></div>
    <div className="tg-mini__bar" />
  </div>
}

export function TemplateGallery({
  current,
  photoCount,
  onChoose,
  onResume,
}: {
  current: PhotoReportTemplate | null
  /** Fotos ya elegidas en el reporte en curso, si lo hay. */
  photoCount: number
  onChoose: (template: PhotoReportTemplate) => void
  /** Volver al reporte en curso con su plantilla, sin cambiar nada. */
  onResume?: () => void
}) {
  const currentLabel = PHOTO_REPORT_TEMPLATES.find((option) => option.id === current)?.label
  return <section className="tg" aria-labelledby="tg-title">
    <header className="tg__head">
      <h2 id="tg-title">Elige la plantilla</h2>
      <p>Define cómo se ordenan las fotos en el documento. Luego completas los datos y eliges las fotos de cada proceso.</p>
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
            <Miniature id={option.id} />
            <span className="tg-card__body">
              <span className="tg-card__family">
                {option.family}
                {current === option.id && <em>En uso</em>}
              </span>
              <strong>{option.label}</strong>
              <span className="tg-card__hint">{option.hint}</span>
            </span>
            <span className="tg-card__cta">
              {current === option.id ? 'Seguir con esta' : 'Usar esta plantilla'}
              <Icon name="forward" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  </section>
}
