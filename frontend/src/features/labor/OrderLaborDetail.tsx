import { useState } from 'react'
import type { LaborDailyPersonProcessRow, LaborOrderBreakdown, LaborPersonProcessRow } from './api'

type HourFilter = 'all' | 'normal' | 'extra'
type OpenFilter = 'day' | 'process' | 'hours' | null

function hours(value: string | number | null | undefined): string {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric.toLocaleString('es-PE', { maximumFractionDigits: 2 }) : '—'
}

function money(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return Number(value).toLocaleString('es-PE', { style: 'currency', currency: 'PEN' })
}

function dayLabel(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString('es-PE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  })
}

function filteredDetail(rows: LaborDailyPersonProcessRow[], date: string, process: string, hourFilter: HourFilter) {
  const groups = new Map<string, LaborPersonProcessRow & { dates: Set<string> }>()
  const dates = new Set<string>()
  let normalTotal = 0, extraTotal = 0, costCents = 0
  for (const row of rows) {
    if (date && row.fecha !== date) continue
    if (process && String(row.proceso_id ?? 'none') !== process) continue
    const normal = hourFilter === 'extra' ? 0 : Number(row.horas_jornal)
    const extra = hourFilter === 'normal' ? 0 : Number(row.horas_extra)
    if (normal + extra <= 0) continue
    const cost = hourFilter === 'normal' ? Number(row.costo_jornal ?? 0)
      : hourFilter === 'extra' ? Number(row.costo_extra ?? 0) : Number(row.costo ?? 0)
    const unpriced = hourFilter === 'normal' ? Number(row.horas_sin_valorizar_jornal)
      : hourFilter === 'extra' ? Number(row.horas_sin_valorizar_extra)
        : Number(row.horas_sin_valorizar_jornal) + Number(row.horas_sin_valorizar_extra)
    const key = `${row.personal_id}-${row.proceso_id ?? 'none'}`
    let group = groups.get(key)
    if (!group) {
      group = { ...row, horas_jornal: '0', horas_extra: '0', horas_total: '0',
        horas_sin_valorizar: '0', costo: '0', dias: 0, dates: new Set<string>() }
      groups.set(key, group)
    }
    group.horas_jornal = String(Number(group.horas_jornal) + normal)
    group.horas_extra = String(Number(group.horas_extra) + extra)
    group.horas_total = String(Number(group.horas_total) + normal + extra)
    group.horas_sin_valorizar = String(Number(group.horas_sin_valorizar) + unpriced)
    group.costo = ((Math.round(Number(group.costo ?? 0) * 100) + Math.round(cost * 100)) / 100).toFixed(2)
    group.dates.add(row.fecha)
    group.dias = group.dates.size
    dates.add(row.fecha)
    normalTotal += normal
    extraTotal += extra
    costCents += Math.round(cost * 100)
  }
  return {
    rows: [...groups.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.proceso.localeCompare(b.proceso, 'es')),
    totals: { horas_jornal: String(normalTotal), horas_extra: String(extraTotal),
      horas_total: String(normalTotal + extraTotal), costo: (costCents / 100).toFixed(2), dias: dates.size },
  }
}

export function OrderLaborDetail({ data }: { data: LaborOrderBreakdown }) {
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedProcess, setSelectedProcess] = useState('')
  const [hourFilter, setHourFilter] = useState<HourFilter>('all')
  const [openFilter, setOpenFilter] = useState<OpenFilter>(null)
  const daily = data.detalle_diario
  const filterActive = Boolean(selectedDate || selectedProcess || hourFilter !== 'all')
  const filtered = daily && filterActive ? filteredDetail(daily, selectedDate, selectedProcess, hourFilter) : null
  const detail = filtered?.rows ?? data.detalle ?? []
  const totals = filtered?.totals ?? data.totales
  const availableDates = daily ? [...new Set(daily.map((row) => row.fecha))].sort().reverse() : []
  const dateOptions = [{ value: '', label: 'Todos los días' }, ...availableDates.map((value) => ({ value, label: dayLabel(value) }))]
  const processOptions = [{ value: '', label: 'Todos los procesos' }, ...data.procesos.map((row) => ({ value: String(row.proceso_id ?? 'none'), label: row.proceso }))]
  const hourOptions = [{ value: 'all', label: 'Normales y extras' }, { value: 'normal', label: 'Solo normales' }, { value: 'extra', label: 'Solo extras' }]
  const options = openFilter === 'day' ? dateOptions : openFilter === 'process' ? processOptions : hourOptions
  const selectedOption = openFilter === 'day' ? selectedDate : openFilter === 'process' ? selectedProcess : hourFilter

  function chooseFilter(value: string) {
    if (openFilter === 'day') setSelectedDate(value)
    if (openFilter === 'process') setSelectedProcess(value)
    if (openFilter === 'hours') setHourFilter(value as HourFilter)
    setOpenFilter(null)
  }

  return <section className="labor-detail" aria-labelledby="labor-detail-title">
    <div className="labor-detail__heading"><h3 id="labor-detail-title">Detalle por persona y proceso</h3><span>{detail.length} {detail.length === 1 ? 'asignación' : 'asignaciones'}</span></div>
    {daily && <div className="labor-detail__filters" aria-label="Filtros del detalle de horas" onKeyDown={(event) => { if (event.key === 'Escape') setOpenFilter(null) }}>
      <div className="labor-detail__controls">
        {([
          { key: 'day', label: 'Día', value: selectedDate ? dayLabel(selectedDate) : 'Todos los días' },
          { key: 'process', label: 'Proceso', value: processOptions.find((option) => option.value === selectedProcess)?.label ?? 'Todos los procesos' },
          { key: 'hours', label: 'Tipo de hora', value: hourOptions.find((option) => option.value === hourFilter)?.label ?? 'Normales y extras' },
        ] as const).map((filter) => <div className="labor-detail__field" key={filter.key}>
          <span>{filter.label}</span>
          <button type="button" className="labor-detail__trigger" aria-label={`${filter.label}: ${filter.value}`}
            aria-expanded={openFilter === filter.key} aria-controls={openFilter === filter.key ? 'labor-detail-options' : undefined}
            onClick={() => setOpenFilter(openFilter === filter.key ? null : filter.key)}><span>{filter.value}</span></button>
        </div>)}
        {filterActive && <button type="button" className="labor-detail__clear" onClick={() => { setSelectedDate(''); setSelectedProcess(''); setHourFilter('all'); setOpenFilter(null) }}>Limpiar filtros</button>}
      </div>
      {openFilter && <div id="labor-detail-options" className="labor-detail__options" role="group" aria-label={`Opciones de ${openFilter === 'day' ? 'día' : openFilter === 'process' ? 'proceso' : 'tipo de hora'}`}>
        {options.map((option) => <button type="button" key={option.value} aria-pressed={selectedOption === option.value}
          onClick={() => chooseFilter(option.value)}>{option.label}</button>)}
      </div>}
    </div>}
    {detail.length > 0 ? <div className="labor-detail__scroll"><table className="labor-detail__table">
      <thead><tr>
        <th scope="col">Personal</th><th scope="col">Proceso</th>
        <th scope="col" className="labor-detail__number">Días</th>
        <th scope="col" className="labor-detail__number">H. normales</th>
        <th scope="col" className="labor-detail__number">H. extras</th>
        <th scope="col" className="labor-detail__number">Total HH</th>
        {data.incluye_costo && <th scope="col" className="labor-detail__number">Costo registrado</th>}
      </tr></thead>
      <tbody>{detail.map((row) => <tr key={`${row.personal_id}-${row.proceso_id ?? 'none'}`}>
        <th scope="row"><strong>{row.nombre}</strong><small>{row.puesto ?? 'Sin puesto'}</small></th>
        <td>{row.proceso}</td><td className="labor-detail__number">{row.dias}</td>
        <td className="labor-detail__number">{hours(row.horas_jornal)}</td>
        <td className="labor-detail__number">{hours(row.horas_extra)}</td>
        <td className="labor-detail__number labor-detail__number--strong">{hours(row.horas_total)}</td>
        {data.incluye_costo && <td className="labor-detail__number">{money(row.costo)}{Number(row.horas_sin_valorizar) > 0 && <small className="labor-detail__pending">+ {hours(row.horas_sin_valorizar)} HH sin valorizar</small>}</td>}
      </tr>)}</tbody>
      <tfoot><tr>
        <th scope="row" colSpan={2}>{filterActive ? 'Total filtrado' : 'Total de la OT'}</th>
        <td className="labor-detail__number">{totals.dias}</td>
        <td className="labor-detail__number">{hours(totals.horas_jornal)}</td>
        <td className="labor-detail__number">{hours(totals.horas_extra)}</td>
        <td className="labor-detail__number">{hours(totals.horas_total)}</td>
        {data.incluye_costo && <td className="labor-detail__number">{money(totals.costo)}</td>}
      </tr></tfoot>
    </table></div> : <p className="labor-detail__empty">{filterActive ? 'No hay horas que coincidan con estos filtros.' : 'El detalle por persona y proceso aún no está disponible.'}</p>}
  </section>
}
