import { useCallback, useMemo, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'
import { FilterMenu, type FilterMenuOption } from '../../shared/ui/FilterMenu'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { MovementFeed } from './components/MovementFeed'
import { PersonDrawer } from './components/PersonDrawer'
import { PresenceTable } from './components/PresenceTable'
import { deviceLabel, deviceWhere, offlineCause } from './device'
import { dayKey, derivePresence, normalizeText } from './presence'
import { formatHours, workdayHours, type WorkdayHours } from './workday'
import { GROUP_LABELS, GROUP_ORDER, type AttendanceGroup, type PresenceStatus } from './types'
import { useAttendanceToday } from './useAttendanceToday'
import './attendance.css'
import { ATTENDANCE_VIEWS, AttendanceDevices, AttendancePeople, AttendanceReport, type AttendanceView } from './AttendanceViews'
import { AttendanceExports } from './AttendanceExports'

const VIEW_ICONS: Record<AttendanceView, 'clock' | 'calendar' | 'reports' | 'people' | 'activity' | 'warning'> = {
  today: 'clock', history: 'calendar', exports: 'reports', people: 'people', devices: 'activity', incidents: 'warning',
}

const STATUS_ORDER: PresenceStatus[] = ['IN_PLANT', 'LEFT', 'NO_RECORD']

const STATUS_OPTIONS: FilterMenuOption[] = [
  { value: 'all', label: 'Todos los estados' },
  { value: 'IN_PLANT', label: 'En planta' },
  { value: 'LEFT', label: 'Fuera de planta' },
  { value: 'NO_RECORD', label: 'Sin registro' },
]

/**
 * Los tres estados de la jornada, como KPI que además filtran la tabla: la
 * misma mecánica de la tira de Órdenes de trabajo. Se pulsa el número y la
 * lista queda en ese estado; se vuelve a pulsar y se suelta.
 */
const STATUS_KPIS: { id: PresenceStatus; label: string; hint: string; tone?: string }[] = [
  { id: 'IN_PLANT', label: 'En planta', hint: 'Con ingreso vigente', tone: 'summary-cell--dark' },
  { id: 'LEFT', label: 'Fuera de planta', hint: 'Ya registraron su salida' },
  { id: 'NO_RECORD', label: 'Sin registro hoy', hint: 'Del personal activo' },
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
 * Lee `/api/v1/attendance/today`: el personal registrado y las marcaciones
 * que entregó el terminal de la puerta. Independiente del MES: no consulta ni
 * escribe OT, procesos ni asignaciones.
 *
 * La pantalla no inventa nada. Si no hay nadie registrado o el terminal
 * todavía no entregó nada, eso es lo que muestra: un módulo sin conectar se ve como
 * un módulo sin conectar, con el paso siguiente a la vista.
 */
export function AttendancePage() {
  const [view, setView] = useState<AttendanceView>('today')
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

  // Lo que el grupo y la búsqueda dejan a la vista. El estado no entra aquí:
  // es justamente lo que eligen los KPI, y sus números tienen que seguir
  // sumando el total de lo que se está mirando aunque haya uno seleccionado.
  const visible = useMemo(
    () => presence.filter((row) => matches(row.person.id)),
    [presence, matches],
  )

  const counts = useMemo(() => ({
    IN_PLANT: visible.filter((row) => row.status === 'IN_PLANT').length,
    LEFT: visible.filter((row) => row.status === 'LEFT').length,
    NO_RECORD: visible.filter((row) => row.status === 'NO_RECORD').length,
  }), [visible])

  const applyStatus = useCallback(
    (next: PresenceStatus) => setStatus((current) => (current === next ? 'all' : next)),
    [],
  )

  const rows = useMemo(() => visible
    .filter((row) => status === 'all' || row.status === status)
    .sort((left, right) => {
      const byStatus = STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status)
      if (byStatus !== 0) return byStatus
      return left.person.name.localeCompare(right.person.name, 'es')
    }), [visible, status])

  const feed = useMemo(() => events
    .filter((event) => matches(event.personId))
    .slice()
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, FEED_LIMIT),
  [events, matches])

  // Las horas se muestran en minutos: la tabla y el detalle se redibujan una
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
   * Jornal y horas extras de cada persona según el horario de su grupo (ver
   * `workday.ts`). Se calcula aquí una sola vez porque lo necesitan la tabla
   * y el resumen del día.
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
  // Por qué no entrega: el hecho comprobable, desde cuándo, y qué revisar.
  const outage = terminal && terminal.status === 'OFFLINE'
    ? offlineCause(terminal, minuteNow)
    : null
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
            {view === 'today' ? 'Quién está en planta hoy, desde cuándo y con qué marcación' : 'Jornadas, personal y conexión de los equipos de asistencia'}
          </p>
        </div>
        <div className="page-header__actions attendance-header__actions">
          <p className="attendance-when">
            <span className="attendance-when__date">{longDate}</span>
            <time className="attendance-when__clock" dateTime={now.toISOString()}>{clock}</time>
          </p>
          {view === 'today' && <button
            type="button"
            className="button button--secondary"
            onClick={refresh}
            disabled={refreshing}
          >
            <Icon name="refresh" /> {refreshing ? 'Actualizando' : 'Actualizar'}
          </button>}
        </div>
      </header>

      <nav className="attendance-nav" aria-label="Vistas de asistencia">
        {ATTENDANCE_VIEWS.map(([id, label]) => <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}><Icon name={VIEW_ICONS[id]} size={16} />{label}</button>)}
      </nav>
      {view === 'history' && <AttendanceReport key="history" />}
      {view === 'exports' && <AttendanceExports />}
      {view === 'incidents' && <AttendanceReport key="incidents" incidents />}
      {view === 'people' && <AttendancePeople />}
      {view === 'devices' && <AttendanceDevices />}
      {view === 'today' && <>

      <section className="summary-strip attendance-summary" aria-label="Resumen de la jornada">
        {STATUS_KPIS.map((kpi) => {
          const selected = status === kpi.id
          return (
            <button
              key={kpi.id}
              type="button"
              className={`summary-cell summary-cell--filter ${kpi.tone ?? ''}${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => applyStatus(kpi.id)}
            >
              <span>{kpi.label}</span>
              <strong>{loading || error ? '—' : counts[kpi.id]}</strong>
              <small>{error ? 'Datos no disponibles' : kpi.hint}</small>
            </button>
          )
        })}
        <div className="summary-cell">
          <span>Horas extras de hoy</span>
          <strong>{loading || error ? '—' : formatHours(overtimeTotal)}</strong>
          <small>{error ? 'Datos no disponibles' : 'Acumuladas hoy, todo el personal'}</small>
        </div>
        <div className="summary-cell attendance-summary__device">
          <span>Terminal</span>
          <strong>{terminal ? deviceLabel(terminal) : 'Sin registrar'}</strong>
          <small>
            {terminal
              ? <span className={`attendance-link ${terminal.status === 'ONLINE' ? 'is-online' : 'is-offline'}`}>
                  <span className="attendance-link__dot" aria-hidden="true" />
                  {terminal.status === 'ONLINE'
                    ? `Conectado · ${deviceWhere(terminal)}`
                    : `Sin conexión · ${outage?.summary}`}
                  {devices.length > 1 ? ` · ${online.length}/${devices.length}` : ''}
                </span>
              : 'Ningún equipo dado de alta'}
          </small>
        </div>
      </section>

      {staleError && (
        <ApiErrorNotice error={staleError} retry={refresh} />
      )}

      {/* Un terminal callado no es un error de la pantalla: es el equipo que
          dejó de entregar. Se dice desde cuándo y qué revisar, porque «sin
          conexión» a secas obliga a adivinar. */}
      {terminal && outage && (
        <div className="attendance-outage" role="status">
          <Icon name="alert" />
          <div>
            <strong>{deviceLabel(terminal)} sin conexión{deviceWhere(terminal) ? ` · ${deviceWhere(terminal)}` : ''}</strong>
            <p>{outage.detail}</p>
          </div>
          <button
            type="button"
            className="button button--secondary"
            onClick={refresh}
            disabled={refreshing}
          >Reintentar</button>
        </div>
      )}

      {unconnected ? (
        <section className="workspace-panel">
          <EmptyState
            icon="clock"
            title="El control de asistencia todavía no está conectado"
            message={
              'No hay terminales dados de alta ni personal registrado. El administrador '
              + 'del sistema debe registrar el equipo de la puerta y emparejar a cada '
              + 'persona con su número de empleado para recibir las marcaciones.'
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
                title={people.length ? 'Sin coincidencias' : 'Todavía no hay personal registrado'}
                message={people.length
                  ? 'Ajusta la búsqueda o limpia los filtros para ver más personas.'
                  : 'El administrador del sistema debe registrar al personal del terminal para atribuir sus marcaciones.'}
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
      </>}
    </section>
  )
}
