import { Fragment, useEffect, useMemo, useState } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { useCan } from '../../shared/session'
import { ApiErrorNotice, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { Icon } from '../../shared/ui/Icon'
import {
  getHoursComparison, saveProductionLink, HOURS_LINK_PERMISSION,
  type ComparisonDay, type ComparisonFlag, type ComparisonPerson, type HoursComparison,
} from './api'
import './hoursComparison.css'

type Period = 'week' | 'fortnight' | 'custom'

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/** Lo que dice cada color, en palabras de quien revisa. */
export const FLAG_LABELS: Record<ComparisonFlag, string> = {
  UNALLOCATED: 'Horas sin cargar a OT',
  OVER_ALLOCATED: 'Más horas en OT que en el marcador',
  NO_MARKS: 'Horas en OT sin marcación',
  NO_LABOR: 'Marcación sin horas en OT',
}

/** Hoy en hora de planta, `AAAA-MM-DD`. */
const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())

function shift(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Del 1 al 15, o del 16 a fin de mes; nunca pasa de hoy. */
function fortnightRange(key: string): [string, string] {
  const [year, month, day] = key.split('-').map(Number)
  const first = `${key.slice(0, 8)}${day <= 15 ? '01' : '16'}`
  const last = day <= 15 ? `${key.slice(0, 8)}15` : new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  return [first, last < key ? last : key]
}

function weekRange(key: string): [string, string] {
  const weekday = (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7
  return [shift(key, -weekday), key]
}

/** `8` / `7.5`: horas como las escribe el tareo. Vacío si no hay nada. */
export function hoursOf(minutes: number | null): string {
  if (!minutes) return ''
  return String(Math.round((minutes / 60) * 100) / 100)
}

/** Diferencia con signo: `+1.5` sobra en el marcador, `−2` sobra en OT. */
export function signedHours(minutes: number | null): string {
  if (minutes === null) return '—'
  if (!minutes) return '0'
  return `${minutes > 0 ? '+' : '−'}${hoursOf(Math.abs(minutes))}`
}

const shortDate = (key: string) => `${key.slice(8)}/${key.slice(5, 7)}`

function describe(day: ComparisonDay): string {
  const lines = [
    `Marcador: J ${hoursOf(day.attendance_jornal_minutes) || '0'} · H.S. ${hoursOf(day.attendance_overtime_minutes) || '0'}`,
  ]
  if (day.labor_minutes === null) {
    lines.push('Sin vincular con Personal de producción.')
  } else {
    lines.push(`OT: J ${hoursOf(day.labor_jornal_minutes) || '0'} · H.S. ${hoursOf(day.labor_overtime_minutes) || '0'}`)
    lines.push(`Diferencia: ${signedHours(day.difference_minutes)} h`)
  }
  if (day.flag) lines.push(FLAG_LABELS[day.flag])
  return lines.join('\n')
}

function cellClass(day: ComparisonDay | undefined, special: boolean): string {
  const classes = []
  if (special) classes.push('is-special')
  if (day?.flag) classes.push(`is-${day.flag.toLowerCase().replace('_', '-')}`)
  else if (!day?.attendance_minutes && !day?.labor_minutes) classes.push('is-empty')
  return classes.join(' ')
}

/**
 * Horas del marcador frente a horas cargadas a OT, sólo del obrero de
 * producción. Control de asistencia y Tareo de producción siguen siendo
 * independientes: aquí sólo se leen lado a lado. Ninguna cifra se corrige
 * desde esta pantalla; cada diferencia se resuelve en el módulo que la tiene.
 */
export function HoursComparisonPage() {
  const canLink = useCan(HOURS_LINK_PERMISSION)
  const [period, setPeriod] = useState<Period>('fortnight')
  const [range, setRange] = useState<[string, string]>(() => fortnightRange(today()))
  const [draft, setDraft] = useState<[string, string]>(range)
  useEffect(() => { setDraft(range) }, [range])
  const pending = draft[0] !== range[0] || draft[1] !== range[1]
  const draftValid = !!draft[0] && !!draft[1] && draft[0] <= draft[1] && draft[1] <= today()
  const applyDates = () => { if (draftValid) { setPeriod('custom'); setRange(draft) } }
  const choosePeriod = (next: Period) => {
    setPeriod(next)
    if (next === 'week') setRange(weekRange(today()))
    if (next === 'fortnight') setRange(fortnightRange(today()))
  }
  const [search, setSearch] = useState('')
  const [onlyFlagged, setOnlyFlagged] = useState(false)

  const [data, setData] = useState<HoursComparison | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  const refresh = () => setVersion((value) => value + 1)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getHoursComparison(range[0], range[1], controller.signal)
      .then((result) => { setData(result); setLoading(false) })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar la comparación.'))
        setLoading(false)
      })
    return () => controller.abort()
  }, [range, version])

  const query = search.trim().toLocaleLowerCase()
  const people = useMemo(() => (data?.people || []).filter((person) =>
    (!onlyFlagged || person.totals.flagged_days > 0)
    && (!query || `${person.name} ${person.code} ${person.production?.nombre || ''}`.toLocaleLowerCase().includes(query)),
  ), [data, onlyFlagged, query])
  const unlinked = (data?.people || []).filter((person) => !person.production).length
  const summary = data?.summary

  // Mismo encabezado que los demás módulos: título y la descripción del menú.
  // La explicación de alcance sigue como nota del panel.
  return <div className="page">
    <header className="page-header">
      <div>
        <h1 className="page-title">Comparación de horas</h1>
        <p className="page-subtitle">{moduleDescription('/hours-comparison')}</p>
      </div>
    </header>
    <section className="workspace-panel hours-compare" aria-label="Comparación de horas">
    <p className="hours-compare__intro">
      Horas del marcador (tareo de planilla) frente a las horas cargadas a OT en el tareo de producción.
      Solo obreros de producción. Aquí no se cambia ninguna cifra: cada diferencia se corrige en su módulo.
    </p>
    <div className="hours-compare__filters">
      <label>Periodo<select value={period} onChange={(event) => choosePeriod(event.target.value as Period)}>
        <option value="week">Esta semana</option>
        <option value="fortnight">Quincena en curso</option>
        <option value="custom">Fechas elegidas</option>
      </select></label>
      <label>Desde<input type="date" value={draft[0]} max={draft[1] || today()} onChange={(event) => setDraft([event.target.value, draft[1]])} onKeyDown={(event) => { if (event.key === 'Enter') applyDates() }} /></label>
      <label>Hasta<input type="date" value={draft[1]} min={draft[0]} max={today()} onChange={(event) => setDraft([draft[0], event.target.value])} onKeyDown={(event) => { if (event.key === 'Enter') applyDates() }} /></label>
      <button type="button" className="button button--primary hours-compare__apply" disabled={!pending || !draftValid} onClick={applyDates}>Aplicar</button>
      <label>Buscar obrero<input type="search" value={search} placeholder="Nombre o código" onChange={(event) => setSearch(event.target.value)} /></label>
      <label className="hours-compare__toggle"><input type="checkbox" checked={onlyFlagged} onChange={(event) => setOnlyFlagged(event.target.checked)} />Solo con diferencias</label>
      <button type="button" className="button button--secondary hours-compare__refresh" onClick={refresh} disabled={loading}><Icon name="refresh" size={15} />Actualizar</button>
    </div>

    {error && <ApiErrorNotice error={error} retry={refresh} />}
    {loading && !data && <SkeletonTable rows={8} />}

    {data && summary && <dl className="hours-compare__summary" aria-label="Resumen del periodo">
      <div><dt>Obreros vinculados</dt><dd>{summary.linked} de {summary.people}</dd></div>
      <div><dt>Marcador</dt><dd>{hoursOf(summary.attendance_minutes) || '0'} h</dd></div>
      <div><dt>Cargadas a OT</dt><dd>{hoursOf(summary.labor_minutes) || '0'} h</dd></div>
      <div><dt>Diferencia</dt><dd>{signedHours(summary.difference_minutes)} h</dd></div>
      <div><dt>Días por revisar</dt><dd>{summary.flagged_days}</dd></div>
    </dl>}
    {data && <p className="hours-compare__note">
      Los totales suman solo a los obreros vinculados. Una diferencia de hasta {hoursOf(data.tolerance_minutes)} h no se marca: el tareo se escribe en medias horas.
    </p>}
    {!!data?.uncategorized && <p className="hours-compare__note hours-compare__note--warn">
      {data.uncategorized === 1 ? 'Una persona' : `${data.uncategorized} personas`} de Producción no {data.uncategorized === 1 ? 'tiene' : 'tienen'} categoría en Control de asistencia › Personal. Clasifícalas como Obrero para que entren en la comparación.
    </p>}

    {data && !data.people.length && <EmptyState icon="people" title="Sin obreros de producción" message="Nadie del marcador está en el grupo Producción con categoría Obrero." />}

    {!!data?.people.length && <div className="hours-compare__legend" role="group" aria-label="Colores">
      {(Object.keys(FLAG_LABELS) as ComparisonFlag[]).map((flag) => <span key={flag}>
        <i className={`is-${flag.toLowerCase().replace('_', '-')}`} aria-hidden="true" />{FLAG_LABELS[flag]}
      </span>)}
    </div>}

    {!!people.length && data && <div className="hours-compare__table-wrap" role="region" aria-label="Tabla de comparación" tabIndex={0}>
      <table className="hours-compare__table">
        <thead>
          <tr>
            <th rowSpan={2} scope="col" className="hours-compare__who">Obrero</th>
            {data.days.map((day) => <th key={day.date} colSpan={2} scope="colgroup" className={day.sunday || day.holiday ? 'is-special' : undefined}>
              <span>{WEEKDAYS[day.weekday]}</span><small>{shortDate(day.date)}</small>
            </th>)}
            <th rowSpan={2} scope="col" className="is-total">Marcador</th>
            <th rowSpan={2} scope="col" className="is-total">OT</th>
            <th rowSpan={2} scope="col" className="is-total">Diferencia</th>
          </tr>
          <tr>{data.days.map((day) => <Fragment key={day.date}>
            <th scope="col" className="is-sub" title="Horas del marcador">Marc.</th>
            <th scope="col" className="is-sub" title="Horas cargadas a OT">OT</th>
          </Fragment>)}</tr>
        </thead>
        <tbody>
          {people.map((person) => <PersonRow key={person.person_id} person={person} days={data.days} />)}
        </tbody>
      </table>
    </div>}
    {!!data?.people.length && !people.length && <EmptyState icon="search" title="Sin coincidencias" message="Ningún obrero cumple los filtros elegidos." />}

    {!!data?.unlinked_labor.length && <p className="hours-compare__note hours-compare__note--warn">
      Horas cargadas a OT de personal sin ficha del marcador vinculada: {data.unlinked_labor.map((item) => `${item.nombre} (${hoursOf(item.labor_minutes)} h)`).join(', ')}.
    </p>}

    {canLink && data && !!data.people.length && <LinkPanel data={data} open={unlinked > 0} onSaved={refresh} />}
  </section>
  </div>
}

function PersonRow({ person, days }: { person: ComparisonPerson; days: HoursComparison['days'] }) {
  return <tr className={person.totals.flagged_days ? 'has-flag' : undefined}>
    <th scope="row" className="hours-compare__who">
      <span>{person.name}</span>
      <small>
        {person.production ? `Tareo: ${person.production.nombre}` : 'Sin vincular con Personal de producción'}
        {person.totals.flagged_days ? ` · ${person.totals.flagged_days} ${person.totals.flagged_days === 1 ? 'día' : 'días'} por revisar` : ''}
      </small>
    </th>
    {days.map((day) => {
      const item = person.days[day.date]
      const className = cellClass(item, day.sunday || day.holiday)
      const title = item ? describe(item) : undefined
      return <Fragment key={day.date}>
        <td className={className} title={title}>{hoursOf(item?.attendance_minutes ?? 0)}</td>
        <td className={`${className} is-labor`} title={title}>{item?.labor_minutes === null ? '—' : hoursOf(item?.labor_minutes ?? 0)}</td>
      </Fragment>
    })}
    <td className="is-total">{hoursOf(person.totals.attendance_minutes) || '0'}</td>
    <td className="is-total">{person.totals.labor_minutes === null ? '—' : hoursOf(person.totals.labor_minutes) || '0'}</td>
    <td className={`is-total${person.totals.difference_minutes ? ' is-diff' : ''}`}>{signedHours(person.totals.difference_minutes)}</td>
  </tr>
}

/**
 * Quién es quién en los dos padrones. La sugerencia sale del DNI o del
 * nombre, pero sólo se guarda cuando alguien la confirma: un homónimo mal
 * emparejado cruzaría las horas de dos trabajadores.
 */
function LinkPanel({ data, open, onSaved }: { data: HoursComparison; open: boolean; onSaved: () => void }) {
  const initial = useMemo(() => Object.fromEntries(data.people.map((person) => [
    person.person_id, String(person.production?.id ?? person.suggestion?.id ?? ''),
  ])), [data])
  const [choice, setChoice] = useState<Record<number, string>>(initial)
  useEffect(() => { setChoice(initial) }, [initial])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const current = (person: ComparisonPerson) => String(person.production?.id ?? '')
  // Dos filas con la misma persona de producción: ninguna se guarda hasta
  // que se aclare cuál es.
  const chosen = new Map<string, number>()
  for (const person of data.people) {
    const value = choice[person.person_id]
    if (value) chosen.set(value, (chosen.get(value) || 0) + 1)
  }
  const clashes = (person: ComparisonPerson) => (chosen.get(choice[person.person_id] || '') || 0) > 1
  const suggested = data.people.filter((person) => !person.production && person.suggestion
    && choice[person.person_id] === String(person.suggestion.id) && !clashes(person))

  async function save(targets: ComparisonPerson[]) {
    setBusy(true); setError(null); setSaved(null)
    try {
      for (const person of targets) {
        const value = choice[person.person_id]
        await saveProductionLink(person.person_id, value ? Number(value) : null)
      }
      setSaved(targets.length === 1 ? 'Vinculación guardada.' : `${targets.length} vinculaciones guardadas.`)
      onSaved()
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar la vinculación.'))
    } finally { setBusy(false) }
  }

  return <details className="hours-compare__links" open={open}>
    <summary>Vincular con Personal de producción</summary>
    <p className="hours-compare__note">
      Solo sirve para comparar: no cambia horas, bajas ni datos en Control de asistencia ni en el Tareo de producción.
    </p>
    {error && <ApiErrorNotice error={error} />}
    {saved && <p className="hours-compare__note" role="status">{saved}</p>}
    {!!suggested.length && <button type="button" className="button button--secondary" disabled={busy} onClick={() => void save(suggested)}>
      {busy ? 'Guardando…' : `Vincular ${suggested.length === 1 ? 'la sugerida' : `las ${suggested.length} sugeridas`}`}
    </button>}
    <table className="hours-compare__link-table">
      <thead><tr><th scope="col">Obrero del marcador</th><th scope="col">Personal de producción</th><th scope="col"><span className="sr-only">Acción</span></th></tr></thead>
      <tbody>
        {data.people.map((person) => {
          const value = choice[person.person_id] ?? ''
          const clash = !!value && clashes(person)
          return <tr key={person.person_id}>
            <th scope="row">{person.name}<small>Código {person.code}</small></th>
            <td>
              <select aria-label={`Personal de producción de ${person.name}`} value={value} onChange={(event) => setChoice({ ...choice, [person.person_id]: event.target.value })}>
                <option value="">— Sin vincular —</option>
                {data.production_options.map((option) => <option key={option.id} value={option.id}
                  disabled={option.linked && String(option.id) !== current(person)}>
                  {option.nombre}{option.codigo_trabajador ? ` · ${option.codigo_trabajador}` : ''}
                </option>)}
              </select>
              {!person.production && person.suggestion && value === String(person.suggestion.id) && <small>Sugerido por {person.suggestion.basis === 'DNI' ? 'DNI' : 'nombre'}: revísalo antes de guardar.</small>}
              {clash && <small className="hours-compare__clash">Esa persona ya está elegida en otra fila.</small>}
            </td>
            <td><button type="button" className="button button--secondary" disabled={busy || clash || value === current(person)} onClick={() => void save([person])}>Guardar</button></td>
          </tr>
        })}
      </tbody>
    </table>
  </details>
}
