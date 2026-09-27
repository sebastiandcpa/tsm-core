import { PHOTO_REPORT_TEMPLATES, type PhotoReportTemplate } from '../api'

/** Miniatura de la disposición de cada plantilla, para reconocerla de un vistazo. */
function Miniature({ id }: { id: PhotoReportTemplate }) {
  if (id === 'avance_mosaico') {
    return <div className="tg-mini tg-mini--mosaic" aria-hidden="true">
      <div className="tg-mini__head" /><div className="tg-mini__title" /><div className="tg-mini__panel" />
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
  onChoose,
  onCancel,
}: {
  current: PhotoReportTemplate | null
  onChoose: (template: PhotoReportTemplate) => void
  onCancel?: () => void
}) {
  return <section className="tg" aria-labelledby="tg-title">
    <header className="tg__head">
      <div>
        <h2 id="tg-title">Elige la plantilla</h2>
        <p>Elige cómo se organizarán las fotos. Después podrás editar los datos del reporte y añadir fotos por proceso.</p>
      </div>
      {onCancel && <button type="button" className="button button--secondary" onClick={onCancel}>Volver al reporte</button>}
    </header>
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
            <span className="tg-card__family">{option.family}</span>
            <strong>{option.label}</strong>
            <span className="tg-card__hint">{option.hint}</span>
            <span className="tg-card__cta">{current === option.id ? 'En uso · seguir con esta' : 'Usar esta plantilla'}</span>
          </button>
        </li>
      ))}
    </ul>
  </section>
}
