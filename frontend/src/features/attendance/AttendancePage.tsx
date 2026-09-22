import { useCallback, useMemo, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'
import { FilterMenu, type FilterMenuOption } from '../../shared/ui/FilterMenu'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { MovementFeed } from './components/MovementFeed'
import { PersonDrawer } from './components/PersonDrawer'
import { PresenceTable } from './components/PresenceTable'
import { dayKey, derivePresence, normalizeText } from './presence'
import { formatHours, workdayHours, type WorkdayHours } from './workday'
import { GROUP_LABELS, GROUP_ORDER, type AttendanceGroup, type PresenceStatus } from './types'
import { useAttendanceToday } from './useAttendanceToday'
import './attendance.css'

const STATUS_ORDER: PresenceStatus[] = ['IN_PLANT', 'LEFT', 'NO_RECORD']

const STATUS_OPTIONS: FilterMenuOption[] = [
  { value: 'all', label: 'Todos los estados' },
  { value: 'IN_PLANT', label: 'En planta' },
  { value: 'LEFT', label: 'Fuera de planta' },
  { value: 'NO_RECORD', label: 'Sin registro' },
]

/** Cuántas marcaciones muestra la columna lateral antes de cortar. */
const FEED_LIMIT = 60

function syncedLabel(from: Date | null, now: Date): string {
  if (!from) return 'Sin sincronizar'
  const seconds = Math.max(0, Math.round((now.getTime() - from.getTime()) / 1000))
  if (seconds < 10) return 'Actualizado ahora'
  if (seconds < 60) return `Actualizado hace ${seconds} s`
  return `Actualizado hace ${Math.round(seconds / 60)} min`
}

/**
 * Control de asistencia · jornada en curso.
 *
 * Lee `/api/v1/attendance/today`: personas del padrón y marcaciones que
 * entregó el terminal de la puerta. Independiente del MES: no consulta ni
 * escribe OT, procesos ni asignaciones.
 *
 * La pantalla no inventa nada. Si el padrón está vacío o el terminal todavía
 * no entregó nada, eso es lo que muestra: un módulo sin conectar se ve como
 * un módulo sin conectar, con el paso siguiente a la vista.
 */
export function AttendancePage() {
  const { snapshot, now, lastSyncAt, loading, error, staleError, refreshing, refresh } =
    useAttendanceToday()
  const { people, events, devices } = snapshot

  const [group, setGroup] = useState<'' | AttendanceGroup>('')
  const [status, setStatus] = useState<'all' | PresenceStatus>('all')
  const [search, setSearch] = useState('')
  const [openPerson, setOpenPerson] = useState<{ id: number; trigger: HTMLElement | null } | null>(null)

  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const devicesById = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices])
  const todayKey = snapshot.date || dayKey(now)

  // El estado del día depende de las marcaciones, no del reloj: se recalcula
  // cuando llega un evento o cambia la jornada, no una vez por segundo.
  const presence = useMemo(
    () => derivePresence(people, events, new Date(`${todayKey}T12:00:00`)),
    [people, events, todayKey],
  )

  const counts = useMemo(() => ({
    IN_PLANT: presence.filter((row) => row.status === 'IN_PLANT').length,
    LEFT: presence.filter((row) => row.status === 'LEFT').length,
    NO_RECORD: presence.filter((row) => row.status === 'NO_RECORD').length,
  }), [presence])

  const groupCounts = useMemo(() => {
    const totals = new Map<AttendanceGroup, number>()
    for (const person of people) totals.set(person.group, (totals.get(person.group) || 0) + 1)
    return totals
  }, [people])

  const query = normalizeText(search.trim())
  const matches = useCallback((personId: number) => {
    const person = peopleById.get(personId)
    if (!person) return false
    if (group && person.group !== group) return false
    if (!query) return true
    return normalizeText(person.name).includes(query)
      || person.document.includes(query)
      || person.hikvisionPersonId.includes(query)
  }, [peopleById, group, query])

  const rows = useMemo(() => presence
    .filter((row) => matches(row.person.id))
    .filter((row) => status === 'all' || row.status === status)
    .sort((left, right) => {
      const byStatus = STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status)
      if (byStatus !== 0) return byStatus
      return left.person.name.localeCompare(right.person.name, 'es')
    }), [presence, matches, status])

  const feed = useMemo(() => events
    .filter((event) => matches(event.personId))
    .slice()
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, FEED_LIMIT),
  [events, matches])

  // Las horas se muestran en minutos: el padrón y el detalle se redibujan una
  // vez por minuto, no con cada tic del reloj de la cabecera.
  const minuteMark = Math.floor(now.getTime() / 60_000)
  const minuteNow = useMemo(() => new Date(minuteMark * 60_000), [minuteMark])

  // Mediodía de la jornada mostrada: fija el día de calendario sin que el
  // cambio de hora de la cabecera lo mueva.
  const dayDate = useMemo(() => new Date(`${todayKey}T12:00:00`), [todayKey])

  const eventsByPerson = useMemo(() => {
    const grouped = new Map<number, typeof events>()
    for (const event of events) {
      const list = grouped.get(event.personId)
      if (list) list.push(event)
      else grouped.set(event.personId, [event])
    }
    return grouped
  }, [events])

  /**
   * Jornal y horas suplementarias de cada persona según el horario de su
   * grupo (ver `workday.ts`). Se calcula aquí una sola vez porque lo necesitan
   * la tabla y el resumen del día.
   */
  const hoursByPerson = useMemo(() => {
    const computed = new Map<number, WorkdayHours>()
    for (const row of presence) {
      computed.set(row.person.id, workdayHours(
        eventsByPerson.get(row.person.id) || [], row.person.group, dayDate, minuteNow,
      ))
    }
    return computed
  }, [presence, eventsByPerson, dayDate, minuteNow])

  const overtimeTotal = useMemo(
    () => Array.from(hoursByPerson.values())
      .reduce((total, worked) => total + worked.overtimeMinutes, 0),
    [hoursByPerson],
  )

  const openRow = openPerson ? presence.find((row) => row.person.id === openPerson.id) : undefined
  const onOpen = useCallback(
    (id: number, trigger: HTMLElement) => setOpenPerson({ id, trigger }),
    [],
  )

  const online = devices.filter((device) => device.status === 'ONLINE')
  const terminal = online[0] || devices[0] || null
  const hasFilters = Boolean(group || search) || status !== 'all'
  const unconnected = !loading && !error && people.length === 0 && devices.length === 0

  const groupOptions: FilterMenuOption[] = [
    { value: '', label: 'Todos los grupos' },
    ...GROUP_ORDER.map((id) => ({
      value: id,
      label: `${GROUP_LABELS[id]} · ${groupCounts.get(id) || 0}`,
    })),
  ]

  const longDate = now.toLocaleDateString('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long',
  })
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  return (
    <section className="page attendance-page" aria-label="Control de asistencia">
      <header className="page-header">
        <div>
          <h1 className="page-title">Control de asistencia</h1>
          <p className="page-subtitle">
            Quién está en planta hoy, desde cuándo y con qué marcación
          </p>
        </div>
        <div className="page-header__actions attendance-header__actions">
          <p className="attendance-when">
            <span className="attendance-when__date">{longDate}</span>
            <time className="attendance-when__clock" dateTime={now.toISOString()}>{clock}</time>
          </p>
          <button
            type="button"
            className="button button--secondary"
            onClick={refresh}
            disabled={refreshing}
          >
            <Icon name="refresh" /> {refreshing ? 'Actualizando' : 'Actualizar'}
          </button>
        </div>
      </header>

      <section className="summary-strip attendance-summary" aria-label="Resumen de la jornada">
        <div className="summary-cell summary-cell--dark">
          <span>En planta</span>
          <strong>{loading || error ? '—' : counts.IN_PLANT}</strong>
          <small>{error ? 'Datos no disponibles' : 'Con ingreso vigente'}</small>
        </div>
        <div className="summary-cell">
          <span>Fuera de planta</span>
          <strong>{loading || error ? '—' : counts.LEFT}</strong>
          <small>{error ? 'Datos no disponibles' : 'Ya registraron su salida'}</small>
        </div>
        <div className="summary-cell">
          <span>Sin registro hoy</span>
          <strong>{loading || error ? '—' : counts.NO_RECORD}</strong>
          <small>{error ? 'Datos no disponibles' : 'Del padrón activo'}</small>
        </div>
        <div className="summary-cell">
          <span>Horas suplementarias</span>
          <strong>{loading || error ? '—' : formatHours(overtimeTotal)}</strong>
          <small>{error ? 'Datos no disponibles' : 'Acumuladas hoy, todo el padrón'}</small>
        </div>
        <div className="summary-cell attendance-summary__device">
          <span>Terminal</span>
          <strong>{terminal ? terminal.name : 'Sin registrar'}</strong>
          <small>
            {terminal
              ? <span className={`attendance-link ${terminal.status === 'ONLINE' ? 'is-online' : 'is-offline'}`}>
                  <span className="attendance-link__dot" aria-hidden="true" />
                  {terminal.status === 'ONLINE' ? 'Conectado' : 'Sin conexión'}
                  {devices.length > 1 ? ` · ${online.length}/${devices.length}` : ` · ${terminal.model}`}
                </span>
              : 'Ningún equipo dado de alta'}
          </small>
        </div>
      </section>

      {staleError && (
        <ApiErrorNotice error={staleError} retry={refresh} />
      )}

      {unconnected ? (
        <section className="workspace-panel">
          <EmptyState
            icon="clock"
            title="El control de asistencia todavía no está conectado"
            message={
              'No hay terminales dados de alta ni personas en el padrón. Registra el '
              + 'equipo de la puerta, empareja a cada persona con su número de empleado '
              + 'y el agente empezará a entregar las marcaciones.'
            }
          />
        </section>
      ) : (
        <div className="attendance-board">
          <section className="workspace-panel" aria-label="Personal de la jornada">
            <header className="panel-header">
              <h2>Personal de la jornada</h2>
              <span>
                {error || loading
                  ? 'Datos no disponibles'
                  : `${rows.length} de ${people.length} personas`}
              </span>
            </header>

            <div className="workspace-toolbar attendance-toolbar">
              <label className="toolbar-search">
                <span className="sr-only">Buscar por nombre, DNI o número de empleado</span>
                <Icon name="search" />
                <input
                  type="search"
                  value={search}
                  placeholder="Nombre, DNI o empleado"
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="attendance-toolbar__filters">
                <FilterMenu
                  label="Grupo"
                  ariaLabel="Filtrar asistencia por grupo"
                  value={group}
                  options={groupOptions}
                  onChange={(value) => setGroup(value as '' | AttendanceGroup)}
                />
                <FilterMenu
                  label="Estado"
                  ariaLabel="Filtrar asistencia por estado"
                  value={status}
                  options={STATUS_OPTIONS}
                  onChange={(value) => setStatus(value as 'all' | PresenceStatus)}
                />
                {hasFilters && (
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => { setGroup(''); setStatus('all'); setSearch('') }}
                  >Limpiar</button>
                )}
              </div>
            </div>

            {loading && <SkeletonTable rows={8} />}
            {!loading && error && <ApiErrorState error={error} retry={refresh} />}
            {!loading && !error && rows.length === 0 && (
              <EmptyState
                icon="people"
                title={people.length ? 'Sin coincidencias' : 'El padrón está vacío'}
                message={people.length
                  ? 'Ajusta la búsqueda o limpia los filtros para ver más personas.'
                  : 'Registra a las personas del terminal para que sus marcaciones se atribuyan.'}
              />
            )}
            {!loading && !error && rows.length > 0 && (
              <PresenceTable rows={rows} hours={hoursByPerson} onOpen={onOpen} />
            )}
          </section>

          <aside className="workspace-panel attendance-side" aria-label="Movimientos de hoy">
            <header className="panel-header">
              <h2>Movimientos de hoy</h2>
              <span className={`attendance-sync${refreshing ? ' is-busy' : ''}`}>
                {syncedLabel(lastSyncAt, now)}
              </span>
            </header>
            <div className="attendance-side__body">
              {loading
                ? <SkeletonTable rows={5} />
                : <MovementFeed events={feed} people={peopleById} onOpen={onOpen} />}
            </div>
          </aside>
        </div>
      )}

      {openRow && (
        <PersonDrawer
          key={openRow.person.id}
          row={openRow}
          events={events}
          devices={devicesById}
          now={minuteNow}
          onClose={() => setOpenPerson(null)}
          returnFocus={openPerson?.trigger}
        />
      )}
    </section>
  )
}
