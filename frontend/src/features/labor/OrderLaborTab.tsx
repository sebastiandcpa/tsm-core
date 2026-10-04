import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import {
  getOrderLaborBreakdown,
  type LaborBreakdownRow,
  type LaborOrderBreakdown,
} from './api'
import { OrderLaborDetail } from './OrderLaborDetail'
import { OrderReader } from '../orders/components/OrderReader'
import { SectionHeading } from '../../shared/ui/SectionHeading'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import './orderLaborTab.css'

/**
 * Horas hombre de una OT, abiertas por proceso y por persona.
 *
 * El tareo es la única fuente de horas pagadas, así que esta es la lectura
 * real del esfuerzo puesto en la orden. Jornal y horas extra van separados
 * porque se pagan distinto: ver sólo el total esconde justamente lo que
 * encarece una OT.
 *
 * El costo no se oculta en la pantalla, no llega. Quien registra en planta no
 * tiene ese permiso y el servidor no le envía un solo sol.
 */

function number(value: string | null | undefined): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Las horas se leen mejor sin ceros de relleno: 8 antes que 8.000. */
function hours(value: string | null | undefined): string {
  const parsed = number(value)
  return parsed.toLocaleString('es-PE', { maximumFractionDigits: 2 })
}

function money(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return number(value).toLocaleString('es-PE', {
    style: 'currency', currency: 'PEN', maximumFractionDigits: 2,
  })
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}

function Cells({ row, withCost }: { row: LaborBreakdownRow; withCost: boolean }) {
  return <>
    <td className="labor-tab__number">{hours(row.horas_jornal)}</td>
    <td className="labor-tab__number">{hours(row.horas_extra)}</td>
    <td className="labor-tab__number labor-tab__number--strong">{hours(row.horas_total)}</td>
    <td className="labor-tab__number">{row.dias}</td>
    {withCost && <td className="labor-tab__number">{money(row.costo)}</td>}
  </>
}

export function OrderLaborTab({ orderId, presentation = 'table' }: { orderId: number; presentation?: 'table' | 'processes' | 'reader' }) {
  const [data, setData] = useState<LaborOrderBreakdown | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError('')
    getOrderLaborBreakdown(orderId, controller.signal)
      .then(setData)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(
          reason instanceof Error ? reason.message
            : 'No se pudieron cargar las horas de esta OT.',
        )
      })
    return () => controller.abort()
  }, [orderId])

  if (error) {
    return <p className="labor-tab__notice labor-tab__notice--error" role="alert">{error}</p>
  }
  if (!data) return <p className="labor-tab__notice">Cargando las horas…</p>

  const withCost = data.incluye_costo
  const { totales } = data
  if (data.procesos.length === 0 && presentation !== 'reader') {
    return <div className="labor-tab__empty">
      <h3>Todavía no hay horas en esta OT</h3>
      <p>
        Las horas aparecen aquí cuando el coordinador de planta las registra en
        el tareo diario. Esta pantalla no las inventa a partir del avance.
      </p>
    </div>
  }

  const planned = number(data.horas_hombre_previstas)
  const used = number(totales.horas_total)
  const unpriced = number(data.sin_valorizar.horas)
  const ProcessHeading = presentation === 'reader' ? 'h3' : 'h4'

  const summary = <>
    <section className={`labor-tab__kpis${withCost ? '' : ' labor-tab__kpis--three'}`} aria-label={presentation === 'reader' ? 'Cifras del tareo' : 'Resumen de horas hombre'}>
      <article className="labor-tab__kpi">
        <span>Horas totales</span>
        <strong>{hours(totales.horas_total)}</strong>
        <small>
          {hours(totales.horas_jornal)} de jornal y {hours(totales.horas_extra)} extra
        </small>
      </article>
      <article className="labor-tab__kpi">
        <span>Personas</span>
        <strong>{totales.personas}</strong>
        <small>
          en {totales.procesos} {plural(totales.procesos, 'proceso', 'procesos')}
        </small>
      </article>
      {withCost && <article className="labor-tab__kpi">
        <span>Costo de mano de obra</span>
        <strong>{money(totales.costo)}</strong>
        <small>
          {unpriced > 0
            ? `Faltan ${hours(data.sin_valorizar.horas)} h por valorizar`
            : 'Todas las horas están valorizadas'}
        </small>
      </article>}
      <article className="labor-tab__kpi">
        <span>Horas previstas</span>
        <strong>{data.horas_hombre_previstas ? hours(data.horas_hombre_previstas) : '—'}</strong>
        <small>
          {planned > 0
            ? `${((used / planned) * 100).toFixed(0)}% consumido`
            : 'Sin HH previstas cargadas'}
        </small>
      </article>
    </section>

    {unpriced > 0 && <p className="labor-tab__notice labor-tab__notice--warn">
      {hours(data.sin_valorizar.horas)} h en {data.sin_valorizar.registros}{' '}
      {plural(data.sin_valorizar.registros, 'registro', 'registros')} todavía no
      tienen costo porque a esa persona le falta el jornal. Las horas sí cuentan.
    </p>}

  </>

  const distribution = <section className="ot-labor-processes" aria-labelledby={presentation === 'reader' ? undefined : 'labor-process-distribution'}>
      {presentation !== 'reader' && <h3 id="labor-process-distribution">Horas por proceso</h3>}
      <div className="ot-labor-processes__list">{data.procesos.map((row, index) => <article key={row.proceso_id ?? row.proceso} style={{ '--ot-process-delay': `${Math.min(index, 5) * 60}ms` } as CSSProperties}>
        <header><ProcessHeading>{row.proceso}</ProcessHeading><strong>{hours(row.horas_total)} <small>HH</small></strong></header>
        <ProgressBar value={used > 0 ? number(row.horas_total) / used * 100 : 0} label={`Proporción de horas · ${row.proceso}`} showLabel={false} />
        <dl><div><dt>Personas</dt><dd>{row.personas}</dd></div><div><dt>Jornal</dt><dd>{hours(row.horas_jornal)} h</dd></div><div><dt>Horas extra</dt><dd>{hours(row.horas_extra)} h</dd></div><div><dt>Días</dt><dd>{row.dias}</dd></div>{withCost && <div><dt>Costo</dt><dd>{money(row.costo)}</dd></div>}</dl>
      </article>)}</div>
    </section>

  const processTable = <section className="labor-tab__table-wrap">
      <h3>Por proceso</h3>
      <table className="labor-tab__table">
        <thead>
          <tr>
            <th scope="col">Proceso</th>
            <th scope="col" className="labor-tab__number">Personas</th>
            <th scope="col" className="labor-tab__number">Jornal</th>
            <th scope="col" className="labor-tab__number">H.S.</th>
            <th scope="col" className="labor-tab__number">Total</th>
            <th scope="col" className="labor-tab__number">Días</th>
            {withCost && <th scope="col" className="labor-tab__number">Costo</th>}
          </tr>
        </thead>
        <tbody>
          {data.procesos.map((row) => <tr key={row.proceso_id ?? row.proceso}>
            <th scope="row">{row.proceso}</th>
            <td className="labor-tab__number">{row.personas}</td>
            <Cells row={row} withCost={withCost} />
          </tr>)}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="labor-tab__number">{totales.personas}</td>
            <Cells row={totales} withCost={withCost} />
          </tr>
        </tfoot>
      </table>
    </section>

  const people = <section className="labor-tab__table-wrap">
      {presentation !== 'reader' && <h3>Por persona</h3>}
      <table className="labor-tab__table">
        <thead>
          <tr>
            <th scope="col">Persona</th>
            <th scope="col">Puesto</th>
            <th scope="col" className="labor-tab__number">Jornal</th>
            <th scope="col" className="labor-tab__number">H.S.</th>
            <th scope="col" className="labor-tab__number">Total</th>
            <th scope="col" className="labor-tab__number">Días</th>
            {withCost && <th scope="col" className="labor-tab__number">Costo</th>}
          </tr>
        </thead>
        <tbody>
          {data.personas.map((row) => <tr key={row.personal_id}>
            <th scope="row">{row.nombre}</th>
            <td>{row.puesto ?? '—'}</td>
            <Cells row={row} withCost={withCost} />
          </tr>)}
        </tbody>
      </table>
    </section>

  if (presentation === 'reader') {
    const chapter = (id: string, title: string, description: string, content: ReactNode) => <section className="ot-labor-chapter" aria-labelledby={id}>
      <SectionHeading icon="timer" id={id} title={title} description={description} />
      {content}
    </section>
    return <OrderReader key={orderId} label="Consultar horas hombre de la OT" className="ot-labor-reader" keepMounted items={[
      { id: 'general', label: 'Resumen general', meta: 'Horas, personas y previsión', icon: 'info', content: chapter('ot-labor-general', 'Resumen de horas hombre', 'Horas registradas en el tareo diario de esta OT.', <>{summary}{!data.procesos.length && <p className="labor-detail__empty">Todavía no hay horas en esta OT.</p>}</>) },
      { id: 'processes', label: 'Horas por proceso', meta: withCost ? 'Jornal, extras y costo' : 'Jornal, extras y días', icon: 'activity', content: chapter('ot-labor-processes-title', 'Horas por proceso', 'Distribución de las horas registradas por proceso.', data.procesos.length ? distribution : <p className="labor-detail__empty">Todavía no hay horas registradas por proceso.</p>) },
      { id: 'people', label: 'Horas por persona', meta: withCost ? 'Trabajo y costo por persona' : 'Trabajo y días por persona', icon: 'people', content: chapter('ot-labor-people-title', 'Horas por persona', 'Totales de cada persona en esta OT.', data.personas.length ? people : <p className="labor-detail__empty">Todavía no hay horas registradas por persona.</p>) },
      { id: 'detail', label: 'Detalle del tareo', meta: 'Día, proceso y tipo de hora', icon: 'calendar', content: chapter('ot-labor-detail-title', 'Detalle del tareo', 'Consulta las asignaciones con los filtros existentes.', <OrderLaborDetail data={data} />) },
    ]} />
  }

  return <div className="labor-tab">
    {summary}
    {presentation === 'processes' && distribution}
    <OrderLaborDetail data={data} />
    {presentation === 'table' && processTable}
    {people}
  </div>
}
