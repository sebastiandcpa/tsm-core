import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '../../shared/session'
import { getLaborDay, type LaborDay, type LaborRoster } from './api'
import { laborHoursLabel } from './desktopLabor'

export function PhotoDayContext({ date, roster, reload }: { date: string; roster: LaborRoster; reload: number }) {
  const canViewOrders = useCan('ot.view')
  const [day, setDay] = useState<LaborDay | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setDay(null); setError(false)
    getLaborDay(date, controller.signal).then(result => {
      if (!controller.signal.aborted) setDay(result)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [date, reload, retry])
  const orderIds = [...new Set([
    ...(day?.registros || []).map(record => record.ot_id),
    ...(day?.tramos || []).filter(row => row.activo).map(row => row.ot_id),
  ].filter((id): id is number => id !== null))]
  const orders = orderIds.map(id => {
    const order = roster.ots.find(row => row.id === id)
    const records = day!.registros.filter(row => row.ot_id === id)
    const intervals = (day!.tramos || []).filter(row => row.ot_id === id && row.activo)
    const people = [...new Set([...records.map(row => row.personal?.nombre), ...intervals.map(row => roster.personal.find(person => person.id === row.personal_id)?.nombre)].filter((name): name is string => Boolean(name)))]
    const processes = [...new Set([...records.map(row => row.proceso_nombre), ...intervals.map(row => roster.procesos.find(process => process.id === row.proceso_id)?.nombre)].filter((name): name is string => Boolean(name)))]
    return { id, ot: order?.ot, people, processes, intervals }
  }).sort((a, b) => (a.ot || '').localeCompare(b.ot || '', 'es', { numeric: true }))
  return <section className="photo-inbox__day-context" aria-labelledby="photo-day-context-title" aria-busy={!day && !error}>
    <div className="photo-inbox__context-heading"><h2 id="photo-day-context-title">OT con tareo del día{day ? ` · ${orders.length}` : ''}</h2><Link to={`/labor?date=${date}`} className="button button--secondary">Consultar tareo</Link></div>
    <p>Trabajo registrado en esta fecha; la OT puede haberse creado antes. El cruce con tareo usa la fecha y hora de captura y las personas identificadas. También puedes asignar la OT y el proceso manualmente desde cada foto.</p>
    {error ? <div role="status">No se pudo consultar el tareo. Puedes continuar subiendo fotos y asignar su OT y proceso manualmente. <button className="button button--secondary" onClick={() => setRetry(n => n + 1)}>Reintentar consulta</button></div> : !day ? <p role="status">Consultando las OT del día…</p> : !orders.length ? <p>No hay OT con tareo en esta fecha. Puedes ingresar OT y proceso manualmente, o identificar a las personas y esperar un tramo coincidente para el cruce con tareo.</p> : <ul className="photo-inbox__day-orders">{orders.map(order => <li key={order.id}>
      <div className="photo-inbox__order-work">
        <strong>{order.ot && canViewOrders ? <Link to={`/orders/${encodeURIComponent(order.ot)}`}>{order.ot}</Link> : order.ot || 'OT fuera del catálogo disponible'}</strong>
        <span>{order.processes.join(' · ') || 'Proceso sin identificar'}</span>
        <small>{order.people.join(', ') || 'Personal sin identificar'}</small>
      </div>
      <div className="photo-inbox__order-hours">
        <strong>{order.intervals.length ? `${order.intervals.length} ${order.intervals.length === 1 ? 'tramo con horario' : 'tramos con horario'}` : 'Horas sin horario'}</strong>
        <small>{order.intervals.length ? 'Cruce por captura disponible' : 'Completar horarios para cruzar las fotos'}</small>
        {order.intervals.map(interval => <div className="photo-inbox__time-slot" key={interval.id}>
          <span>{roster.personal.find(person => person.id === interval.personal_id)?.nombre || 'Personal sin identificar'}</span>
          <time>{interval.hora_inicio}–{interval.hora_fin}{interval.fin_dia_siguiente ? ' · día siguiente' : ''}</time>
          <strong>{laborHoursLabel(Number(interval.horas))}</strong>
        </div>)}
      </div>
    </li>)}</ul>}
  </section>
}
