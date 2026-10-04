import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Icon } from '../../shared/ui/Icon'
import { useCan } from '../../shared/session'
import { FilterMenu, type FilterMenuOption } from '../../shared/ui/FilterMenu'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { MovementFeed } from './components/MovementFeed'
import { PersonDrawer } from './components/PersonDrawer'
import { PresenceTable } from './components/PresenceTable'
import { deviceLabel, deviceWhere, offlineCause } from './device'
import { dayKey, derivePresence, normalizeText, withoutRepeatedMarks } from './presence'
import { formatHours, shiftShape, workdayHours, type ShiftShape, type WorkdayHours } from './workday'
import { shiftAxis } from './AttendanceVisuals'
import {
  ATTENDANCE_DEVICES_PERMISSION, GROUP_LABELS, GROUP_ORDER,
  type AttendanceGroup, type PresenceStatus,
} from './types'
import { useAttendanceToday } from './useAttendanceToday'
import { usePreviousDayExits } from './usePreviousDayExits'
import { useMovementNoticeQueue } from './useMovementNoticeQueue'
import { enableMovementSound, playMovementSound } from './movementSound'
import './attendance.css'
import './attendance-approved.css'
import { AttendanceNavigation } from './AttendanceNavigation'
import { ATTENDANCE_VIEWS, AttendanceDevices, AttendancePeople, AttendanceReport, type AttendanceView } from './AttendanceViews'
import { AttendanceSchedules } from './AttendanceSchedules'
import { AttendanceTimesheet } from './AttendanceTimesheet'
import { AttendanceExports } from './AttendanceExports'
import { AttendanceCalendar } from './AttendanceCalendar'
const STATUS_ORDER: PresenceStatus[] = ['IN_PLANT', 'LEFT', 'NO_RECORD', 'JUSTIFIED']

/**
 * Lo que la tira de cifras puede dejar a la vista. Cada celda es un KPI y a la
 * vez el filtro de la tabla —la misma mecánica de Órdenes de trabajo—: se
 * pulsa el número y la lista queda en eso; se vuelve a pulsar y se suelta.
 */
type AttendanceFocus = 'all' | PresenceStatus | 'OVERTIME'

const FOCUS_KPIS: {
  id: Exclude<AttendanceFocus, 'all'>
  label: string
  hint: string
  /** El mismo punto de color que lleva la fila en la tabla. */
  dot: string
  tone?: string
}[] = [
  { id: 'IN_PLANT', label: 'En planta', hint: 'Con ingreso vigente', dot: 'is-in', tone: 'summary-cell--dark' },
  { id: 'LEFT', label: 'Fuera de planta', hint: 'Ya registraron su salida', dot: 'is-out' },
  { id: 'NO_RECORD', label: 'Pendientes de marcar', hint: 'Con jornada programada', dot: 'is-none' },
  { id: 'JUSTIFIED', label: 'Justificadas', hint: 'Obra, permiso o descanso', dot: 'is-justified' },
  { id: 'OVERTIME', label: 'Horas extras', hint: 'Acumuladas hoy', dot: 'is-extra' },
]

/** Cuántas marcaciones muestra la columna lateral antes de cortar. */
const FEED_LIMIT = 60
const SOUND_PREFERENCE_KEY = 'tsm.attendance.sound'

function soundPreference(): boolean {
  try { return localStorage.getItem(SOUND_PREFERENCE_KEY) === 'on' }
  catch { return false }
}

/** El aviso audible pertenece al tablero fijo de planta, no a una consulta móvil. */
function supportsPlantSound(): boolean {
  return typeof window.matchMedia !== 'function'
    || window.matchMedia('(hover: hover) and (pointer: fine)').matches
}

function syncedLabel(from: Date | null, now: Date): string {
  if (!from) return 'Sin datos'
  const seconds = Math.max(0, Math.round((now.getTime() - from.getTime()) / 1000))
  if (seconds < 10) return 'Al día'
  if (seconds < 60) return `Hace ${seconds} s`
  return `Hace ${Math.round(seconds / 60)} min`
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
  const [view, setView] = useState<AttendanceView>(() => {
    const requested = new URLSearchParams(window.location.search).get('attendance')
    return ATTENDANCE_VIEWS.some(([id]) => id === requested) ? requested as AttendanceView : 'today'
  })
  const canSeeDevices = useCan(ATTENDANCE_DEVICES_PERMISSION)
  useEffect(() => {
    if (view === 'devices' && !canSeeDevices) setView('people')
  }, [view, canSeeDevices])
  // Desde Histórico o Incidencias, abre el Tareo en ese día.
  const openTimesheetDay = (date: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set('attendance_day', date)
    window.history.replaceState(window.history.state, '', url)
    setView('timesheet')
  }
  useEffect(() => {
    const url = new URL(window.location.href)
    if (view === 'today') url.searchParams.delete('attendance')
    else url.searchParams.set('attendance', view)
    window.history.replaceState(window.history.state, '', url)
  }, [view])
  const { snapshot, now, lastSyncAt, loading, error, staleError, refreshing, refresh } =
    useAttendanceToday()
  const { people, events, devices } = snapshot

  // El primer conjunto entra cuando llega, no mientras se consulta. El sondeo,
  // los filtros y las siguientes visitas a Hoy conservan la lectura estable.
  const [arrivalComplete, setArrivalComplete] = useState(false)
  const arrivalReady = !loading && !error
  useEffect(() => {
    if (!arrivalReady || arrivalComplete) return
    const timer = window.setTimeout(() => setArrivalComplete(true), 720)
    return () => window.clearTimeout(timer)
  }, [arrivalReady, arrivalComplete])

  const [group, setGroup] = useState<'' | AttendanceGroup>('')
  const [focus, setFocus] = useState<AttendanceFocus>('all')
  const [search, setSearch] = useState('')
  const [openPerson, setOpenPerson] = useState<{ id: number; trigger: HTMLElement | null } | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(soundPreference)
  const [soundUnavailable, setSoundUnavailable] = useState(false)

  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const devicesById = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices])
  const todayKey = snapshot.date || dayKey(now)
  const previousDay = usePreviousDayExits(todayKey, view === 'today' && !loading && !error && people.length > 0)
  const refreshToday = () => { refresh(); previousDay.refresh() }
  const movementNotices = useMovementNoticeQueue(snapshot.date, !loading && !error, view === 'today', events, peopleById)
  const lastNoticeId = useRef<string | null>(null)

  useEffect(() => {
    if (!soundEnabled) return
    const unlock = () => { void enableMovementSound() }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [soundEnabled])

  useEffect(() => {
    const notice = movementNotices.current
    if (!notice || notice.id === lastNoticeId.current) return
    lastNoticeId.current = notice.id
    if (soundEnabled && supportsPlantSound() && document.visibilityState === 'visible') playMovementSound(notice.type)
  }, [movementNotices.current, soundEnabled])

  const toggleSound = async () => {
    if (!supportsPlantSound()) return
    if (!soundEnabled && !(await enableMovementSound())) {
      setSoundUnavailable(true)
      return
    }
    const next = !soundEnabled
    setSoundEnabled(next)
    setSoundUnavailable(false)
    try { localStorage.setItem(SOUND_PREFERENCE_KEY, next ? 'on' : 'off') }
    catch { /* El sonido sigue activo durante esta sesión. */ }
  }

  // El estado del día depende de las marcaciones, no del reloj: se recalcula
  // cuando llega un evento o cambia la jornada, no una vez por segundo.
  const presence = useMemo(
    () => derivePresence(people, events, new Date(`${todayKey}T12:00:00`), snapshot.justifications),
    [people, events, todayKey, snapshot.justifications],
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
   * Jornal, horas extras y forma de la jornada de cada persona según el
   * horario de su grupo (ver `workday.ts`). Se calculan aquí una sola vez
   * porque los necesitan la tabla, los filtros y el resumen del día.
   */
  const hoursByPerson = useMemo(() => {
    const computed = new Map<number, WorkdayHours>()
    for (const row of presence) {
      const operational = workdayHours(
        eventsByPerson.get(row.person.id) || [], row.person.schedule ?? row.person.group, dayDate, minuteNow,
      )
      const canonical = row.person.calculated
      computed.set(row.person.id, canonical ? {
        ...operational,
        workedMinutes: canonical.rawMinutes,
        jornalMinutes: canonical.jornalMinutes,
        overtimeMinutes: canonical.overtimeMinutes,
        specialMinutes: canonical.specialMinutes,
        lateMinutes: canonical.lateMinutes,
      } : operational)
    }
    return computed
  }, [presence, eventsByPerson, dayDate, minuteNow])

  const shapesByPerson = useMemo(() => {
    const computed = new Map<number, ShiftShape>()
    for (const row of presence) {
      computed.set(row.person.id, shiftShape(
        eventsByPerson.get(row.person.id) || [], row.person.schedule ?? row.person.group, dayDate, minuteNow,
      ))
    }
    return computed
  }, [presence, eventsByPerson, dayDate, minuteNow])

  const overtimeTotal = useMemo(
    () => Array.from(hoursByPerson.values())
      .reduce((total, worked) => total + worked.overtimeMinutes, 0),
    [hoursByPerson],
  )
  const specialTotal = useMemo(
    () => Array.from(hoursByPerson.values()).reduce((total, worked) => total + (worked.specialMinutes || 0), 0),
    [hoursByPerson],
  )

  // Eje común de las barras y marca de «ahora», en minutos desde medianoche.
  const nowMinutes = minuteNow.getHours() * 60 + minuteNow.getMinutes()
  const axis = useMemo(
    () => shiftAxis(nowMinutes, Array.from(shapesByPerson.values())),
    [nowMinutes, shapesByPerson],
  )

  // Lo que el grupo y la búsqueda dejan a la vista. El estado no entra aquí:
  // es justamente lo que eligen los KPI, y sus números tienen que seguir
  // sumando el total de lo que se está mirando aunque haya uno seleccionado.
  const visible = useMemo(
    () => presence.filter((row) => matches(row.person.id)),
    [presence, matches],
  )

  const withOvertime = useCallback(
    (personId: number) => (hoursByPerson.get(personId)?.overtimeMinutes || 0) > 0,
    [hoursByPerson],
  )

  const counts = useMemo(() => ({
    IN_PLANT: visible.filter((row) => row.status === 'IN_PLANT').length,
    LEFT: visible.filter((row) => row.status === 'LEFT').length,
    NO_RECORD: visible.filter((row) => row.status === 'NO_RECORD' && hoursByPerson.get(row.person.id)?.scheduled).length,
    JUSTIFIED: visible.filter((row) => row.justification).length,
    OVERTIME: formatHours(visible
      .filter((row) => withOvertime(row.person.id))
      .reduce((total, row) => total + (hoursByPerson.get(row.person.id)?.overtimeMinutes || 0), 0)),
  }), [visible, withOvertime, hoursByPerson])

  // El total conserva el cálculo existente. Se distingue la parte que aún
  // puede crecer mientras la persona permanece en planta.
  const extraHours = useMemo(() => visible.reduce((total, row) => {
    const minutes = hoursByPerson.get(row.person.id)?.overtimeMinutes || 0
    total[row.status === 'IN_PLANT' ? 'open' : 'closed'] += minutes
    return total
  }, { open: 0, closed: 0 }), [visible, hoursByPerson])
  const extraMinutes = extraHours.open + extraHours.closed

  const applyFocus = useCallback(
    (next: Exclude<AttendanceFocus, 'all'>) =>
      setFocus((current) => (current === next ? 'all' : next)),
    [],
  )

  const rows = useMemo(() => visible
    .filter((row) => {
      if (focus === 'all') return true
      if (focus === 'OVERTIME') return withOvertime(row.person.id)
      // «Justificadas» cuenta a quien tiene motivo registrado, haya marcado o
      // no: alguien puede haber entrado y salido antes para irse a obra.
      if (focus === 'JUSTIFIED') return Boolean(row.justification)
      return row.status === focus && (focus !== 'NO_RECORD' || Boolean(hoursByPerson.get(row.person.id)?.scheduled))
    })
    .sort((left, right) => {
      const byStatus = STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status)
      if (byStatus !== 0) return byStatus
      return left.person.name.localeCompare(right.person.name, 'es')
    }), [visible, focus, withOvertime, hoursByPerson])

  const feed = useMemo(() => withoutRepeatedMarks(events)
    .filter((event) => matches(event.personId))
    .slice()
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, FEED_LIMIT),
  [events, matches])

  const openRow = openPerson ? presence.find((row) => row.person.id === openPerson.id) : undefined
  const onOpen = useCallback(
    (id: number, trigger: HTMLElement) => setOpenPerson({ id, trigger }),
    [],
  )

  const online = devices.filter((device) => device.status === 'ONLINE')
  const terminal = online[0] || devices[0] || null
  // Por qué no entrega: el hecho comprobable, desde cuándo, y qué revisar.
  const offlineDevices = devices.filter(device => device.status === 'OFFLINE')
  const expectedToday = visible.filter(row => hoursByPerson.get(row.person.id)?.scheduled).length
  const withoutShiftToday = visible.length - expectedToday
  const hasFilters = Boolean(group || search) || focus !== 'all'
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

  const todaySummary = (<section className="summary-strip attendance-summary" aria-label="Resumen de la jornada">
        {FOCUS_KPIS.map((kpi) => {
          const selected = focus === kpi.id
          return (
            <button
              key={kpi.id}
              type="button"
              className={`summary-cell summary-cell--filter ${kpi.tone ?? ''}${kpi.id === 'OVERTIME' ? ' attendance-metric--hours' : ''}${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              aria-label={`${kpi.label}: ${loading || error ? 'datos no disponibles' : kpi.id === 'OVERTIME' && extraMinutes === 0 ? '0 min' : counts[kpi.id]}`}
              onClick={() => applyFocus(kpi.id)}
            >
              <span className="attendance-metric__label"><i className={kpi.dot} aria-hidden="true" />{kpi.label}{kpi.id === 'OVERTIME' && <Icon name="clock" size={16} />}</span>
              <strong>{loading || error ? '—' : kpi.id === 'OVERTIME'
                ? <span className="attendance-duration"><span>{Math.floor(extraMinutes / 60)}<span className="attendance-duration__unit">h</span></span><span>{extraMinutes % 60}<span className="attendance-duration__unit">min</span></span></span>
                : counts[kpi.id]}</strong>
              <small>{error ? 'Datos no disponibles' : kpi.id === 'OVERTIME'
                ? <><span>Terminadas <b>{extraHours.closed ? formatHours(extraHours.closed) : '0 min'}</b></span><span>En curso <b>{extraHours.open ? formatHours(extraHours.open) : '0 min'}</b></span></>
                : kpi.hint}</small>
            </button>
          )
        })}
      </section>)

  return (
    <section className={`page attendance-page${view === 'today' && arrivalReady && !arrivalComplete ? ' attendance-page--arriving' : ''}`} aria-label="Control de asistencia">
      <header className="page-header">
        <div>
          <h1 className="page-title">Control de asistencia</h1>
          <p className="page-subtitle">
            {view === 'today' ? moduleDescription('/attendance') : 'Jornadas, personal y conexión de los equipos de asistencia'}
          </p>
        </div>
        <div className="page-header__actions attendance-header__actions">
          <p className="attendance-when">
            <span className="attendance-when__date">{longDate}</span>
            <time className="attendance-when__clock" dateTime={now.toISOString()}>{clock}</time>
          </p>
          {view === 'today' && canSeeDevices && terminal && (
            <button
              type="button"
              className={`attendance-device-chip ${terminal.status === 'ONLINE' ? 'is-online' : 'is-offline'}`}
              onClick={() => setView('devices')}
              title={`${deviceLabel(terminal)} · ${deviceWhere(terminal)} · ${terminal.status === 'ONLINE' ? 'Conectado' : 'Sin conexión'}`}
              aria-label={`${deviceLabel(terminal)}, ${terminal.status === 'ONLINE' ? 'conectado' : 'sin conexión'}. Ver terminales`}
            >
              <span className="attendance-device-chip__dot" aria-hidden="true" />
              <span>{devices.length > 1 ? `Terminales · ${online.length}/${devices.length}` : `Hikvision · ${terminal.status === 'ONLINE' ? 'En línea' : 'Sin conexión'}`}</span>
            </button>
          )}
          {view === 'today' && supportsPlantSound() && <button
            type="button"
            className="button button--secondary attendance-sound-toggle"
            aria-pressed={soundEnabled}
            aria-label={soundUnavailable ? 'Sonido no disponible' : soundEnabled ? 'Desactivar sonido' : 'Activar sonido'}
            title={soundUnavailable ? 'Este navegador no permite reproducir sonido' : soundEnabled ? 'Desactivar sonido de marcaciones' : 'Activar sonido de marcaciones'}
            onClick={() => { void toggleSound() }}
          ><Icon name={soundEnabled ? 'soundOn' : 'soundOff'} size={17} /></button>}
          {view === 'today' && <button
            type="button"
            className="button button--secondary"
            onClick={refreshToday}
            disabled={refreshing}
          >
            <Icon name="refresh" /> {refreshing ? 'Actualizando' : 'Actualizar'}
          </button>}
        </div>
      </header>

      <AttendanceNavigation view={view} onChange={setView} canSeeDevices={canSeeDevices} />
      {view === 'timesheet' && <AttendanceTimesheet />}
      {view === 'history' && <AttendanceReport key="history" onOpenTimesheet={openTimesheetDay} />}
      {view === 'calendar' && <AttendanceCalendar onOpenDay={date => { const url = new URL(window.location.href); url.searchParams.set('attendance_day', date); window.history.replaceState(window.history.state, '', url); setView('incidents') }} />}
      {view === 'exports' && <AttendanceExports />}
      {view === 'incidents' && <AttendanceReport key="incidents" incidents onOpenTimesheet={openTimesheetDay} />}
      {view === 'people' && <AttendancePeople />}
      {view === 'schedules' && <AttendanceSchedules />}
      {view === 'devices' && canSeeDevices && <AttendanceDevices />}
      {view === 'today' && <>

      {todaySummary}


      {staleError && (
        <ApiErrorNotice error={staleError} retry={refreshToday} />
      )}

      {/* Un terminal callado no es un error de la pantalla: es el equipo que
          dejó de entregar. Se dice desde cuándo y qué revisar, porque «sin
          conexión» a secas obliga a adivinar. */}
      {offlineDevices.map(device => (
        <div key={device.id} className="attendance-outage" role="status">
          <Icon name="alert" />
          <div>
            <strong>{deviceLabel(device)} sin conexión{deviceWhere(device) ? ` · ${deviceWhere(device)}` : ''}</strong>
            <p>{offlineCause(device, minuteNow).detail}</p>
          </div>
          <button
            type="button"
            className="button button--secondary"
            onClick={refreshToday}
            disabled={refreshing}
          >Reintentar</button>
        </div>
      ))}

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
                : <MovementFeed events={feed} people={peopleById} onOpen={onOpen} fresh={movementNotices.fresh} />}
            </div>
          </aside>
          <section className="workspace-panel attendance-today-panel" aria-label="Personal de la jornada">
            <header className="panel-header">
              <h2><Icon name="people" size={17} />Personal de la jornada</h2>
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
              <ContextFilterPanel context="Personal de la jornada" active={hasFilters}>
              <div className="attendance-toolbar__filters">
                <FilterMenu
                  label="Grupo"
                  ariaLabel="Filtrar asistencia por grupo"
                  value={group}
                  options={groupOptions}
                  onChange={(value) => setGroup(value as '' | AttendanceGroup)}
                />
                {hasFilters && (
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => { setGroup(''); setFocus('all'); setSearch('') }}
                  >Limpiar</button>
                )}
              </div>
              </ContextFilterPanel>
            </div>

            {loading && <SkeletonTable rows={8} />}
            {!loading && error && <ApiErrorState error={error} retry={refreshToday} />}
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
              <PresenceTable
                rows={rows}
                hours={hoursByPerson}
                shapes={shapesByPerson}
                axis={axis}
                nowMinutes={nowMinutes}
                onOpen={onOpen}
                previousDay={previousDay}
              />
            )}
          </section>
        </div>
      )}

      {openRow && (
        <PersonDrawer
          key={openRow.person.id}
          row={openRow}
          events={events}
          devices={devicesById}
          now={minuteNow}
          day={todayKey}
          onChanged={refreshToday}
          onClose={() => setOpenPerson(null)}
          returnFocus={openPerson?.trigger}
        />
      )}
      {/* Ya no hay aviso flotante: la marcación nueva se resalta en «Movimientos
          de hoy» y suena. El lector de pantalla la sigue oyendo por aquí. */}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {movementNotices.current
          ? `${movementNotices.current.name} ${movementNotices.current.type === 'OUT' ? 'salió' : 'ingresó'} a las ${movementNotices.current.time}`
          : ''}
      </p>
      {!loading && !error && <p className="attendance-register__note attendance-today__detail-note">Esperados hoy: {expectedToday} · Sin jornada programada: {withoutShiftToday} · Domingo/feriado: {formatHours(specialTotal)}. «Justificadas» es información adicional y puede coincidir con otros estados.</p>}
      </>}
    </section>
  )
}
