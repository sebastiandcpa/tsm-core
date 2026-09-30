import { Link } from 'react-router-dom'
import { SectionHeading } from '../../../shared/ui/SectionHeading'
import type { OrderOrigin } from '../types'
import { ORIGIN_FEATURES, describeOriginValue } from './OriginDocumentField'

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
 * «Documento de origen» en el detalle de la OT: lo que un PDF declaró y se
 * confirmó, tal como quedó revisado. El PDF en sí no se conserva —sólo sirvió
 * para extraer estos datos—, así que aquí no hay nada que ver o descargar.
 * Es documental: no cambia fechas reales, avance ni estado.
 */
export function OrderOriginSection({ origin, editPath, orderClient, inOverview = false }: {
  origin: OrderOrigin | null | undefined
  /** Editar OT, donde se carga un PDF para (re)extraer estos datos. `null` sin permiso. */
  editPath?: string | null
  orderClient?: string | null
  /** Los campos operativos de entrega ya se muestran en Datos generales. */
  inOverview?: boolean
}) {
  const data: Partial<OrderOrigin> = origin ?? {}
  const rows = data.sub_ot ?? []
  const distinctDocumentClient = data.cliente_documental && data.cliente_documental.trim().toLocaleLowerCase() !== orderClient?.trim().toLocaleLowerCase()

  return (
    <section className="surface ot-card ot-origin" aria-labelledby="order-origin-title">
      <SectionHeading
        icon="document"
        id="order-origin-title"
        title="Documento de origen"
        description="Datos confirmados del documento que originó esta OT."
      />

      <div className="ot-origin__block">
        <h3>Referencia documental</h3>
        <div className="ot-origin__data">
          <dl className="ot-rows">
            <div><dt>Tipo</dt><dd>{text(data.doc_tipo)}</dd></div>
            <div><dt>Número</dt><dd>{text(data.doc_numero)}</dd></div>
            <div><dt>Fecha de emisión</dt><dd>{text(data.doc_fecha_emision)}</dd></div>
            <div><dt>Presupuesto</dt><dd>{text(data.doc_presupuesto)}</dd></div>
            {distinctDocumentClient && <div><dt>Cliente documental</dt><dd>{text(data.cliente_documental)}</dd></div>}
          </dl>
          <dl className="ot-rows">
            <div><dt>Orden de compra</dt><dd>{text(data.doc_orden_compra)}</dd></div>
            <div><dt>RUC cliente</dt><dd>{text(data.ruc_cliente)}</dd></div>
            {!inOverview && <div><dt>Lugar de entrega</dt><dd>{text(data.lugar_entrega)}</dd></div>}
            {!inOverview && <div><dt>Área responsable</dt><dd>{text(data.area_responsable)}</dd></div>}
          </dl>
        </div>
      </div>

      <div className="ot-origin__block">
        <div className="ot-origin__block-head">
          <h3>Sub-OT</h3>
          {editPath && <Link to={editPath}>Gestionar Sub-OT</Link>}
        </div>
        <div className="ot-origin__table-wrap">
          <table className="ot-origin__table">
            <thead><tr><th scope="col" className="col-num">N°</th><th scope="col">Sub-OT</th><th scope="col">Descripción</th><th scope="col" className="col-num">Cantidad</th></tr></thead>
            <tbody>{rows.length ? rows.map((row, index) => (
              <tr key={`${row.numero}-${index}`}><td className="col-num">{index + 1}</td><td><strong>{row.numero || '—'}</strong></td><td>{row.descripcion || '—'}</td><td className="col-num">{row.cantidad ?? '—'}</td></tr>
            )) : <tr><td colSpan={4} className="ot-origin__empty">Sin Sub-OT registradas.</td></tr>}</tbody>
          </table>
        </div>
      </div>

      <div className="ot-origin__cards">
        <div className="ot-origin__card">
          <h3>Características</h3>
          <ul className="ot-origin__features">{ORIGIN_FEATURES.map(({ key, label }) => {
            const value = data.caracteristicas ? data.caracteristicas[key] : null
            return <li key={key} className={value === true ? 'is-yes' : value === false ? 'is-no' : 'is-unknown'}>
              <span>{label}</span><b>{value === true ? 'Sí' : value === false ? 'No' : 'Sin informar'}</b>
            </li>
          })}</ul>
        </div>
        <div className="ot-origin__card">
          <h3>Pesos</h3>
          <dl className="ot-rows">
            <div><dt>Peso acero</dt><dd>{weight(data.peso_acero_kg)}</dd></div>
            <div><dt>Peso pernería</dt><dd>{weight(data.peso_perneria_kg)}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  )
}
