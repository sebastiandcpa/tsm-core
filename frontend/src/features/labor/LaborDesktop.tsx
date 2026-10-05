import { Fragment, useMemo, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'
import { EmptyState } from '../../shared/ui/PageState'
import { scopeLabel } from './LaborScopePicker'
import { workersByCode } from './workerOptions'
import { laborHoursLabel, laborHoursSummary, laborRowKey } from './desktopLabor'
import type { LaborDay, LaborInterval, LaborRecord, LaborRoster } from './api'

export type LaborDesktopSection = 'hours' | 'differences'

export function LaborDesktopNavigation({ section, differences, disabled, onHours, onDifferences }: {
  section: LaborDesktopSection; differences: number | null; disabled: boolean; onHours: () => void; onDifferences: () => void;
}) {
  return <nav className="labor-daily-views" aria-label="Vistas del tareo">
    <button type="button" aria-current={section === 'hours' ? 'page' : undefined} disabled={disabled} onClick={onHours}>Planilla del día</button>
    {differences !== null && <button type="button" aria-current={section === 'differences' ? 'page' : undefined} disabled={disabled} onClick={onDifferences}>Diferencias del día <span>{differences}</span></button>}
  </nav>
}

export function LaborDesktopRecords({ roster, day, residualRecords, canManage, disabled, lineFilters = false, onRegister, onEdit, onRemoveInterval, onRemoveRecord }: {
  roster: LaborRoster; day: LaborDay; residualRecords: LaborRecord[]; canManage: boolean; disabled: boolean;
  lineFilters?: boolean;
  onRegister: (personId: number) => void; onEdit: (interval: LaborInterval) => void;
  onRemoveInterval: (interval: LaborInterval, button: HTMLButtonElement) => void;
  onRemoveRecord: (record: LaborRecord, button: HTMLButtonElement) => void;
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'all' | 'pending' | 'recorded'>('all')
  const [line, setLine] = useState<'TELECOM' | 'GRATING' | 'all'>('TELECOM')
  const [expanded, setExpanded] = useState<number | null | undefined>(undefined)
  const processName = (row: { centro_costo: string | null; proceso_id: number | null; proceso_nombre?: string | null }) => row.centro_costo ? 'Actividad general' : row.proceso_nombre || roster.procesos.find(process => process.id === row.proceso_id)?.nombre || 'Sin proceso'
  const destinationName = (row: { centro_costo: string | null; ot_id: number | null }) => row.centro_costo
    ? roster.centros_costo.find(centre => centre.codigo === row.centro_costo)?.nombre || row.centro_costo
    : roster.ots.find(order => order.id === row.ot_id)?.ot || (row.ot_id === null ? 'Sin destino' : `OT ${row.ot_id}`)
  const rows = useMemo(() => {
    const people = new Map<number | null, { id: number | null; name: string; code: string | null; line: 'TELECOM' | 'GRATING' | null; current: boolean; records: LaborRecord[] }>()
    for (const person of workersByCode(roster.personal)) people.set(person.id, { id: person.id, name: person.nombre, code: person.codigo_trabajador, line: person.linea === 'GRATING' ? 'GRATING' : 'TELECOM', current: true, records: [] })
    for (const record of day.registros) {
      const id = record.personal?.id ?? null
      const person = people.get(id) || { id, name: record.personal?.nombre || 'Sin trabajador identificado', code: null, line: null, current: false, records: [] }
      person.records.push(record)
      people.set(id, person)
    }
    // Primero las personas pendientes del recorrido diario; dentro de cada
    // estado se conserva el orden por código y línea del selector existente.
    return [...people.values()].sort((left, right) => Number(left.records.length > 0) - Number(right.records.length > 0))
  }, [roster.personal, day.registros])
  const scoped = rows.filter(row => !lineFilters || line === 'all' || row.line === line)
  const pending = scoped.filter(row => !row.records.length).length
  const recorded = scoped.length - pending
  const filtered = scoped.filter(row => (lineFilters || status === 'all' || (status === 'pending' ? !row.records.length : row.records.length > 0))
    && `${row.name} ${row.code || ''}`.toLocaleLowerCase('es-PE').includes(query.toLocaleLowerCase('es-PE')))
  const summary = laborHoursSummary(scoped.flatMap(row => row.records))
  const visible = laborHoursSummary(filtered.flatMap(row => row.records))
  return <section className="surface labor-ledger labor-daily" aria-labelledby="labor-ledger-title">
    <header className="labor-daily__head">
      <div><h2 id="labor-ledger-title">Planilla del día</h2><p>{recorded} de {scoped.length} personas con horas registradas{pending > 0 && <span className="labor-ledger__pending"> · {pending} sin registros</span>}</p></div>
      <dl aria-label="Totales del día"><div><dt>Jornal</dt><dd>{laborHoursLabel(summary.regular)}</dd></div><div><dt>Extra</dt><dd>{laborHoursLabel(summary.extra)}</dd></div><div><dt>Total del día</dt><dd>{laborHoursLabel(summary.total)}</dd></div></dl>
    </header>
    <div className="labor-ledger__toolbar">
      <label className="labor-ledger__search"><Icon name="search" size={16} /><input type="search" aria-label="Buscar trabajador en el tareo" placeholder="Buscar trabajador o código" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className={`labor-daily__filters${lineFilters ? ' labor-daily__filters--lines' : ''}`} role="group" aria-label={lineFilters ? 'Línea de producción' : 'Estado del registro diario'}>
        {lineFilters ? ([['TELECOM', 'Producción Telecom'], ['GRATING', 'Producción Grating'], ['all', 'Todos']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={line === value} onClick={() => setLine(value)}>{label} <span>{value === 'all' ? rows.length : rows.filter(row => row.line === value).length}</span></button>) :
          ([['all', 'Todos', rows.length], ['pending', 'Sin registros', pending], ['recorded', 'Con registros', recorded]] as const).map(([value, label, count]) => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{label} <span>{count}</span></button>)}
      </div>
    </div>
    {!filtered.length ? <EmptyState icon={null} title={!lineFilters && status === 'pending' && !pending ? 'Todas las personas tienen registros' : 'No hay trabajadores con estos filtros'} message={query ? 'Prueba con otro nombre o código.' : lineFilters ? 'Elige otra línea para consultar la planilla.' : 'Elige otro estado para consultar la planilla.'} /> : <div className="labor-ledger__scroll">
      <table className="labor-ledger__table"><caption className="sr-only">Planilla diaria por trabajador</caption>
        <thead><tr><th scope="col">Trabajador</th><th scope="col">Trabajo registrado</th><th scope="col" className="labor-ledger__number">Jornal</th><th scope="col" className="labor-ledger__number">Extra</th><th scope="col" className="labor-ledger__number">Total</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
        <tbody>{filtered.map(row => {
          const totals = laborHoursSummary(row.records)
          const work = [...new Map(row.records.map(record => [laborRowKey(record, row.id), `${destinationName(record)} · ${processName(record)}`])).values()]
          const intervals = (day.tramos || []).filter(interval => interval.personal_id === row.id)
          const residuals = residualRecords.filter(record => (record.personal?.id ?? null) === row.id)
          const open = expanded === row.id
          const detailsId = `labor-person-${row.id ?? 'unknown'}`
          return <Fragment key={row.id ?? 'unknown'}><tr className={`${open ? 'is-expanded' : ''}${!row.records.length ? ' labor-daily__unrecorded' : ''}`}>
            <th scope="row"><span className="labor-daily__code">{row.code || '—'}</span><strong>{row.name}</strong></th>
            <td className="labor-daily__work">{!work.length ? <span className="labor-ledger__pending">Sin horas registradas</span> : <><span>{work[0]}</span>{work.length > 1 && <small>+ {work.length - 1} {work.length === 2 ? 'trabajo' : 'trabajos'} en el día</small>}{row.records.some(record => record.pendiente_valorizar) && <small className="labor-ledger__valuation">Pendiente de valorizar</small>}</>}</td>
            <td className="labor-ledger__number" data-label="Jornal">{totals.regular ? laborHoursLabel(totals.regular) : '—'}</td><td className="labor-ledger__number" data-label="Extra">{totals.extra ? laborHoursLabel(totals.extra) : '—'}</td><td className="labor-ledger__number" data-label="Total"><strong>{totals.total ? laborHoursLabel(totals.total) : '—'}</strong></td>
            <td><div className="labor-daily__actions">{canManage && row.current && row.id !== null && <button type="button" className="button button--secondary" disabled={disabled} aria-label={`Registrar horas de ${row.name}`} onClick={() => onRegister(row.id!)}>{row.records.length ? 'Agregar horas' : 'Registrar'}</button>}{row.records.length > 0 && <button type="button" className="labor-ledger__expand" aria-label={`Ver jornada de ${row.name}`} aria-expanded={open} aria-controls={detailsId} onClick={() => setExpanded(open ? undefined : row.id)}><Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} /></button>}</div></td>
          </tr>{open && <tr className="labor-ledger__details"><td colSpan={6}><div id={detailsId}>
            {intervals.map(interval => <div className="labor-ledger__entry" key={`interval-${interval.id}`}>
              <span><strong>{destinationName(interval)} · {processName(interval)}</strong><small>{interval.hora_inicio}–{interval.hora_fin}{interval.fin_dia_siguiente ? ' · día siguiente' : ''} · {interval.tipo_hora === 'H.S.' ? 'Horas extra' : interval.tipo_hora === 'JORNAL' ? 'Jornal' : 'Jornal y extra'}</small><small>{interval.packing_list_nombre || 'Sin Packing List'}{interval.estructuras?.length ? ` · ${interval.estructuras.map(scopeLabel).join(' · ')}` : ''}</small>{interval.nota && <small>{interval.nota}</small>}</span>
              <strong>{laborHoursLabel(Number(interval.horas))}</strong>
              {canManage && <span className="labor-ledger__entry-actions"><button type="button" className="button button--secondary" disabled={disabled} onClick={() => onEdit(interval)}>Corregir</button><button type="button" className="labor-entry__remove" disabled={disabled} onClick={event => onRemoveInterval(interval, event.currentTarget)}>Quitar</button></span>}
            </div>)}
            {residuals.map(record => <div className="labor-ledger__entry" key={`record-${record.id}`}>
              <span><strong>{destinationName(record)} · {processName(record)}</strong><small>{record.tipo_hora === 'H.S.' ? 'Horas extra' : 'Jornal'} · Sin horario vinculado</small>{record.nota && <small>{record.nota}</small>}</span><strong>{laborHoursLabel(Number(record.horas_trabajadas))}</strong>
              {canManage && <button type="button" className="labor-entry__remove" disabled={disabled} onClick={event => onRemoveRecord(record, event.currentTarget)}>Quitar</button>}
            </div>)}
          </div></td></tr>}</Fragment>
        })}</tbody>
        <tfoot><tr><th scope="row" colSpan={2}>Total visible · {filtered.length} {filtered.length === 1 ? 'persona' : 'personas'}</th><td className="labor-ledger__number">{laborHoursLabel(visible.regular)}</td><td className="labor-ledger__number">{laborHoursLabel(visible.extra)}</td><td className="labor-ledger__number"><strong>{laborHoursLabel(visible.total)}</strong></td><td /></tr></tfoot>
      </table>
    </div>}
  </section>
}
