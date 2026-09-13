import { Icon } from '../../../shared/ui/Icon'
import type { OrderOrigin, WorkspaceDocument } from '../types'
import { ORIGIN_FEATURES, describeOriginValue } from './OriginDocumentField'

const stampFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima',
})
const weightFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })

function text(value: unknown) {
  const described = describeOriginValue(value)
  return described === 'sin dato' ? '—' : described
}

function weight(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  return Number.isFinite(number) ? `${weightFormatter.format(number)} kg` : String(value)
}

/**
 * «Documento de origen» en el detalle de la OT: lo que declara el papel que la
 * originó, tal como se confirmó. Es documental: el término del documento
 * convive aquí con el término real de producción, que vive en otra parte.
 */
export function OrderOriginSection({ origin, onPreview }: {
  origin: OrderOrigin | null | undefined
  onPreview: (document: WorkspaceDocument, trigger: HTMLElement | null) => void
}) {
  if (!origin) return null
  const documento = origin.documento ?? null
  const loadedAt = origin.documento_cargado_en ? new Date(origin.documento_cargado_en) : null
  const features = origin.caracteristicas
  const rows = origin.sub_ot ?? []

  const general: Array<[string, string]> = [
    ['Tipo', text(origin.doc_tipo)],
    ['Número', text(origin.doc_numero)],
    ['Fecha emisión', text(origin.doc_fecha_emision)],
    ['Cliente documental', text(origin.cliente_documental)],
    ['Suministro', text(origin.suministro)],
    ['Lugar de entrega', text(origin.lugar_entrega)],
    ['Área responsable', text(origin.area_responsable)],
    ['Inicio documental', text(origin.doc_fecha_inicio)],
    ['Término documental', text(origin.doc_fecha_termino ?? origin.comp_termino_original)],
  ]

  return (
    <section className="surface order-origin" aria-labelledby="order-origin-title">
      <header className="section-heading">
        <div>
          <h2 id="order-origin-title">Documento de origen</h2>
          <p>{documento
            ? `Archivo PDF: ${documento.name}${origin.documento_cargado_por ? ` · cargado por ${origin.documento_cargado_por}` : ''}${loadedAt && !Number.isNaN(loadedAt.getTime()) ? ` · ${stampFormatter.format(loadedAt).replace(', ', ' ')}` : ''}`
            : 'Archivo PDF: no se ha cargado el documento que originó la OT.'}</p>
        </div>
        {documento && <button
          type="button"
          className="button button--secondary"
          onClick={(event) => onPreview({
            id: documento.id,
            name: documento.name,
            mime_type: documento.mime_type,
            size: documento.size,
            previewable: documento.previewable,
            preview_url: documento.preview_url,
            download_url: documento.download_url,
          }, event.currentTarget)}
        ><Icon name="view" /> Ver PDF original</button>}
      </header>

      <dl className="order-origin__grid">
        {general.map(([label, value]) => (
          <div key={label} className={label === 'Suministro' ? 'order-origin__wide' : undefined}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="order-origin__blocks">
        <div>
          <h3>Sub-OT</h3>
          {rows.length ? (
            <div className="origin-review__table-wrap">
              <table className="order-origin__table">
                <thead><tr><th scope="col">Número</th><th scope="col">Descripción</th><th scope="col">Cantidad</th></tr></thead>
                <tbody>{rows.map((row, index) => (
                  <tr key={`${row.numero}-${index}`}><td>{row.numero || '—'}</td><td>{row.descripcion || '—'}</td><td>{row.cantidad ?? '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="field__hint">Sin Sub-OT registradas.</p>}
        </div>
        <div>
          <h3>Características</h3>
          <ul className="order-origin__features">{ORIGIN_FEATURES.map(({ key, label }) => {
            const value = features ? features[key] : null
            return <li key={key} className={value === true ? 'is-yes' : value === false ? 'is-no' : 'is-unknown'}>
              <span>{label}</span><b>{value === true ? 'Sí' : value === false ? 'No' : 'Sin informar'}</b>
            </li>
          })}</ul>
        </div>
        <div>
          <h3>Pesos</h3>
          <dl className="order-origin__weights">
            <div><dt>Peso acero</dt><dd>{weight(origin.peso_acero_kg)}</dd></div>
            <div><dt>Peso pernería</dt><dd>{weight(origin.peso_perneria_kg)}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  )
}
