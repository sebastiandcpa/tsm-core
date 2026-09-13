import { Link } from 'react-router-dom'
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
 * «Documento de origen» en el detalle de la OT: el PDF que la originó y lo que
 * declara, tal como se confirmó. Es documental: no cambia fechas reales,
 * avance ni estado.
 */
export function OrderOriginSection({ origin, editPath, onPreview }: {
  origin: OrderOrigin | null | undefined
  /** Editar OT, donde se carga o reemplaza el PDF. `null` sin permiso. */
  editPath?: string | null
  onPreview: (document: WorkspaceDocument, trigger: HTMLElement | null) => void
}) {
  const data: Partial<OrderOrigin> = origin ?? {}
  const documento = data.documento ?? null
  const loadedAt = data.documento_cargado_en ? new Date(data.documento_cargado_en) : null
  const stamp = loadedAt && !Number.isNaN(loadedAt.getTime()) ? stampFormatter.format(loadedAt).replace(', ', ' ') : null
  const rows = data.sub_ot ?? []

  return (
    <section className="surface ot-card ot-origin" aria-labelledby="order-origin-title">
      <header className="ot-card__header">
        <span className="ot-card__icon"><Icon name="document" /></span>
        <h2 id="order-origin-title">Documento de origen</h2>
      </header>

      <div className="ot-origin__file">
        <span className="ot-origin__pdf" aria-hidden="true">PDF</span>
        <div className="ot-origin__file-text">
          <strong>{documento ? documento.name : 'Sin archivo cargado'}</strong>
          <small>{documento
            ? [data.documento_cargado_por ? `Cargado por ${data.documento_cargado_por}` : null, stamp].filter(Boolean).join(' · ') || 'Documento que originó la OT.'
            : 'No se ha cargado el documento que originó la OT.'}</small>
        </div>
        <div className="ot-origin__file-actions">
          <button
            type="button"
            className="button button--secondary"
            disabled={!documento}
            onClick={(event) => documento && onPreview({
              id: documento.id,
              name: documento.name,
              mime_type: documento.mime_type,
              size: documento.size,
              previewable: documento.previewable,
              preview_url: documento.preview_url,
              download_url: documento.download_url,
            }, event.currentTarget)}
          ><Icon name="view" /> Ver PDF</button>
          {editPath && <Link className="button button--secondary" to={editPath}><Icon name="download" /> {documento ? 'Reemplazar' : 'Cargar PDF'}</Link>}
        </div>
      </div>

      <div className="ot-origin__block">
        <h3><Icon name="calendar" /> Datos del documento</h3>
        <div className="ot-origin__data">
          <dl className="ot-rows">
            <div><dt>Tipo</dt><dd>{text(data.doc_tipo)}</dd></div>
            <div><dt>Número</dt><dd>{text(data.doc_numero)}</dd></div>
            <div><dt>Fecha emisión</dt><dd>{text(data.doc_fecha_emision)}</dd></div>
            <div><dt>Cliente documental</dt><dd>{text(data.cliente_documental)}</dd></div>
          </dl>
          <dl className="ot-rows">
            <div><dt>Lugar de entrega</dt><dd>{text(data.lugar_entrega)}</dd></div>
            <div><dt>Área responsable</dt><dd>{text(data.area_responsable)}</dd></div>
          </dl>
        </div>
      </div>

      <div className="ot-origin__block">
        <div className="ot-origin__block-head">
          <h3><Icon name="apps" /> Sub-OT</h3>
          {editPath && <Link to={editPath}>Gestionar Sub-OT</Link>}
        </div>
        <div className="ot-origin__table-wrap">
          <table className="ot-origin__table">
            <thead><tr><th scope="col">N°</th><th scope="col">Código Sub-OT</th><th scope="col">Descripción</th><th scope="col">Cantidad</th></tr></thead>
            <tbody>{rows.length ? rows.map((row, index) => (
              <tr key={`${row.numero}-${index}`}><td>{index + 1}</td><td>{row.numero || '—'}</td><td>{row.descripcion || '—'}</td><td>{row.cantidad ?? '—'}</td></tr>
            )) : <tr><td colSpan={4} className="ot-origin__empty">Sin Sub-OT registradas.</td></tr>}</tbody>
          </table>
        </div>
      </div>

      <div className="ot-origin__cards">
        <div className="ot-origin__card">
          <h3><Icon name="settings" /> Características</h3>
          <ul className="ot-origin__features">{ORIGIN_FEATURES.map(({ key, label }) => {
            const value = data.caracteristicas ? data.caracteristicas[key] : null
            return <li key={key} className={value === true ? 'is-yes' : value === false ? 'is-no' : 'is-unknown'}>
              <span>{label}</span><b>{value === true ? 'Sí' : value === false ? 'No' : 'Sin informar'}</b>
            </li>
          })}</ul>
        </div>
        <div className="ot-origin__card">
          <h3><Icon name="weight" /> Pesos</h3>
          <dl className="ot-rows">
            <div><dt>Peso acero</dt><dd>{weight(data.peso_acero_kg)}</dd></div>
            <div><dt>Peso pernería</dt><dd>{weight(data.peso_perneria_kg)}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  )
}
