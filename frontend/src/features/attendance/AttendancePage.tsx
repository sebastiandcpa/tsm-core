import { useCallback, useEffect, useMemo, useState } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { Icon } from '../../shared/ui/Icon'
import { useCan } from '../../shared/session'
import { FilterMenu, type FilterMenuOption } from '../../shared/ui/FilterMenu'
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
import './attendance.css'
import './attendance-approved.css'
import './attendance-brand.css'
import { OrderMotionIcon } from '../orders/components/OrderMotionIcon'
import type { MotionIconName } from '../orders/components/OrderMotionIcon'
import { AttendanceNavigation } from './AttendanceNavigation'
import { ATTENDANCE_VIEWS, AttendanceDevices, AttendancePeople, AttendanceReport, type AttendanceView } from './AttendanceViews'
import { AttendanceSchedules } from './AttendanceSchedules'
import { AttendanceTimesheet } from './AttendanceTimesheet'
import { AttendanceExports } from './AttendanceExports'
import { AttendanceCalendar } from './AttendanceCalendar'
const STATUS_ORDER: PresenceStatus[] = ['IN_PLANT', 'LEFT', 'NO_RECORD', 'JUSTIFIED']

type AttendanceFocus = 'all' | PresenceStatus | 'OVERTIME'

const FOCUS_KPIS: {
  id: Exclude<AttendanceFocus, 'all'>
  label: string
  hint: string
  dot: string
  icon: MotionIconName
  tone?: string
}[] = [
  { id: 'IN_PLANT', label: 'En planta', hint: 'Con ingreso vigente', dot: 'is-in', icon: 'account' },
  { id: 'LEFT', label: 'Fuera de planta', hint: 'Ya registraron su salida', dot: 'is-out', icon: 'logout' },
  { id: 'NO_RECORD', label: 'Pendientes de marcar', hint: 'Con jornada programada', dot: 'is-none', icon: 'alert' },
  { id: 'JUSTIFIED', label: 'Justificadas', hint: 'Obra, permiso o descanso', dot: 'is-justified', icon: 'check-list-3' },
  { id: 'OVERTIME', label: 'Horas extras', hint: 'Acumuladas hoy', dot: 'is-extra', icon: 'clock' },
]

const FEED_LIMIT = 60
function syncedLabel(from: Date | null, now: Date): string {
  if (!from) return 'Sin datos'
  const seconds = Math.max(0, Math.round((now.getTime() - from.getTime()) / 1000))
  if (seconds < 10) return 'Al día'
  if (seconds < 60) return `Hace ${seconds} s`
  return `Hace ${Math.round(seconds / 60)} min`
}

export function AttendancePage() {
  const [view, setView] = useState<AttendanceView>(() => {
    const requested = new URLSearchParams(window.location.search).get('attendance')
    return ATTENDANCE_VIEWS.some(([id]) => id === requested) ? requested as AttendanceView : 'today'
  })
  const canSeeDevices = useCan(ATTENDANCE_DEVICES_PERMISSION)
  useEffect(() => {
    if (view === 'devices' && !canSeeDevices) setView('people')
  }, [view, canSeeDevices])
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

  const [arrivalComplete, setArrivalComplete] = useState(false)
  const arrivalReady = !loading && !error
  useEffect(() => {
    if (!arrivalReady || arrivalComplete) return
    const timer = window.setTimeout(() => setArrivalComplete(true), 720)
    return () => window.clearTimeout(timer)
  }, [arrivalReady, arrivalComplete])

  const [summaryLayout, setSummaryLayout] = useState<'list' | 'ring'>(() => {
    try { return localStorage.getItem('tsm.attendance.summaryLayout') === 'ring' ? 'ring' : 'list' } catch { return 'list' }
  })
  useEffect(() => {
    try { localStorage.setItem('tsm.attendance.summaryLayout', summaryLayout) } catch { /* sin almacenamiento */ }
  }, [summaryLayout])
  const [group, setGroup] = useState<'' | AttendanceGroup>('')
  const [focus, setFocus] = useState<AttendanceFocus>('all')
  const [search, setSearch] = useState('')
  const [openPerson, setOpenPerson] = useState<{ id: number; trigger: HTMLElement | null } | null>(null)

  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const devicesById = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices])
  const todayKey = snapshot.date || dayKey(now)
  const previousDay = usePreviousDayExits(todayKey, view === 'today' && !loading && !error && people.length > 0)
  const refreshToday = () => { refresh(); previousDay.refresh() }
  const movementNotices = useMovementNoticeQueue(snapshot.date, !loading && !error, view === 'today', events, peopleById)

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

  const minuteMark = Math.floor(now.getTime() / 60_000)
  const minuteNow = useMemo(() => new Date(minuteMark * 60_000), [minuteMark])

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

  const nowMinutes = minuteNow.getHours() * 60 + minuteNow.getMinutes()
  const axis = useMemo(
    () => shiftAxis(nowMinutes, Array.from(shapesByPerson.values())),
    [nowMinutes, shapesByPerson],
  )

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

  const total = visible.length
  const ready = !loading && !error
  const share = (value: number) => (ready && total ? (100 * value) / total : 0)
  // «Cómo va el día»: asistencia de los programados, puntualidad y llegadas por hora.
  const day = useMemo(() => {
    const scheduled = visible.filter(row => hoursByPerson.get(row.person.id)?.scheduled && !row.justification)
    const arrived = scheduled.filter(row => row.firstIn)
    const lateRows = arrived.filter(row => (hoursByPerson.get(row.person.id)?.lateMinutes || 0) > 0)
    const lateTotal = lateRows.reduce((sum, row) => sum + (hoursByPerson.get(row.person.id)?.lateMinutes || 0), 0)
    const byHour = new Map<number, number>()
    for (const row of visible) {
      if (!row.firstIn) continue
      const hour = new Date(row.firstIn).getHours()
      byHour.set(hour, (byHour.get(hour) || 0) + 1)
    }
    const hoursSeen = [...byHour.keys()].sort((x, y) => x - y)
    const first = hoursSeen.length ? hoursSeen[0] : 6
    const last = hoursSeen.length ? Math.max(hoursSeen[hoursSeen.length - 1], first + 4) : 10
    const buckets = Array.from({ length: Math.min(last - first + 1, 14) }, (_, index) => ({ hour: first + index, count: byHour.get(first + index) || 0 }))
    return {
      scheduled: scheduled.length,
      arrived: arrived.length,
      late: lateRows.length,
      onTime: arrived.length - lateRows.length,
      lateAverage: lateRows.length ? Math.round(lateTotal / lateRows.length) : 0,
      buckets,
      peak: Math.max(1, ...buckets.map(bucket => bucket.count)),
    }
  }, [visible, hoursByPerson])
  const attendanceRate = ready && day.scheduled ? Math.round((100 * day.arrived) / day.scheduled) : 0
  const ringSegments = [
    { id: 'onTime', tone: 'is-in', size: ready && day.scheduled ? (100 * day.onTime) / day.scheduled : 0 },
    { id: 'late', tone: 'is-none', size: ready && day.scheduled ? (100 * day.late) / day.scheduled : 0 },
  ].map((segment, index, list) => ({ ...segment, offset: list.slice(0, index).reduce((sum, item) => sum + item.size, 0) }))
  const kpiButtons = FOCUS_KPIS.map((kpi) => {
    const selected = focus === kpi.id
    return (
      <button
        key={kpi.id}
        type="button"
        className={`summary-cell summary-cell--filter${kpi.id === 'OVERTIME' ? ' attendance-metric--hours' : ''}${selected ? ' is-selected' : ''}`}
        aria-pressed={selected}
        aria-label={`${kpi.label}: ${loading || error ? 'datos no disponibles' : kpi.id === 'OVERTIME' && extraMinutes === 0 ? '0 min' : counts[kpi.id]}`}
        title={error ? 'Datos no disponibles' : kpi.id === 'OVERTIME' ? undefined : kpi.hint}
        onClick={() => applyFocus(kpi.id)}
      >
        <span className="attendance-metric__icon" aria-hidden="true"><OrderMotionIcon name={kpi.icon} once /></span>
        <strong>{loading || error ? '—' : kpi.id === 'OVERTIME'
          ? <span className="attendance-duration"><span>{Math.floor(extraMinutes / 60)}<span className="attendance-duration__unit">h</span></span><span>{extraMinutes % 60}<span className="attendance-duration__unit">min</span></span></span>
          : counts[kpi.id]}</strong>
        <span className="attendance-metric__label"><i className={kpi.dot} aria-hidden="true" />{kpi.label}</span>
        <small>{error ? 'Datos no disponibles' : kpi.id === 'OVERTIME'
          ? <><span>Terminadas <b>{extraHours.closed ? formatHours(extraHours.closed) : '0 min'}</b></span><span>En curso <b>{extraHours.open ? formatHours(extraHours.open) : '0 min'}</b></span></>
          : kpi.hint}</small>
      </button>
    )
  })
  const layoutSwitch = <div className="attendance-layout-switch" role="group" aria-label="Forma del resumen">
    <button type="button" aria-pressed={summaryLayout === 'list'} onClick={() => setSummaryLayout('list')}><Icon name="table" size={15} />Lista</button>
    <button type="button" aria-pressed={summaryLayout === 'ring'} onClick={() => setSummaryLayout('ring')}><Icon name="dashboard" size={15} />Anillo</button>
  </div>

  const todaySummary = summaryLayout === 'ring'
    ? <section className="summary-strip attendance-summary attendance-summary--ring" aria-label="Cómo va el día">
        <figure className="attendance-ring" aria-label={ready ? `${attendanceRate} % de asistencia: ${day.arrived} de ${day.scheduled} personas programadas marcaron` : 'Datos no disponibles'}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="attendance-ring__track" cx="60" cy="60" r="50" pathLength={100} />
            {ringSegments.filter(segment => segment.size > 0).map(segment => <circle key={segment.id}
              className={`attendance-ring__arc ${segment.tone}`} cx="60" cy="60" r="50" pathLength={100}
              strokeDasharray={`${Math.max(segment.size - 1.6, 0.6)} 100`} strokeDashoffset={-(segment.offset + 0.8)} />)}
          </svg>
          <figcaption>
            <strong>{ready ? `${attendanceRate}%` : '—'}</strong>
            <span>asistencia</span>
          </figcaption>
        </figure>
        <div className="attendance-ring__body attendance-day">
          <h2 className="sr-only">Cómo va el día</h2>
          <button type="button" className={`attendance-day__block${focus === 'NO_RECORD' ? ' is-selected' : ''}`} aria-pressed={focus === 'NO_RECORD'}
            onClick={() => applyFocus('NO_RECORD')}>
            <span className="attendance-day__label">Marcaron</span>
            <strong>{ready ? day.arrived : '—'}<small> de {ready ? day.scheduled : '—'}</small></strong>
            <span className="attendance-day__hint">{ready ? `${day.scheduled - day.arrived} faltan marcar` : 'Datos no disponibles'}</span>
          </button>
          <div className="attendance-day__block">
            <span className="attendance-day__label">Puntualidad</span>
            <strong>{ready ? day.onTime : '—'}<small> a tiempo</small></strong>
            <span className="attendance-day__hint">{!ready ? 'Datos no disponibles' : day.late
              ? <><b className="is-late">{day.late} tarde</b> · {formatHours(day.lateAverage)} en promedio</> : 'Nadie llegó tarde'}</span>
          </div>
          <div className="attendance-day__block attendance-day__arrivals">
            <span className="attendance-day__label">Llegadas por hora</span>
            <span className="attendance-day__bars" role="img" aria-label={day.buckets.map(bucket => `${bucket.hour}:00, ${bucket.count}`).join('; ')}>
              {day.buckets.map(bucket => <span key={bucket.hour} className="attendance-day__bar" title={`${String(bucket.hour).padStart(2, '0')}:00 · ${bucket.count} ${bucket.count === 1 ? 'persona' : 'personas'}`}>
                <i style={{ height: `${ready ? Math.max(bucket.count ? 10 : 3, (100 * bucket.count) / day.peak) : 3}%` }} />
                <small>{bucket.hour}</small>
              </span>)}
            </span>
          </div>
          <button type="button" className={`attendance-day__block${focus === 'OVERTIME' ? ' is-selected' : ''}`} aria-pressed={focus === 'OVERTIME'}
            onClick={() => applyFocus('OVERTIME')}>
            <span className="attendance-day__label">Horas extras</span>
            <strong>{ready ? (extraMinutes ? formatHours(extraMinutes) : '0 min') : '—'}</strong>
            <span className="attendance-day__hint">{ready ? `Terminadas ${extraHours.closed ? formatHours(extraHours.closed) : '0 min'} · En curso ${extraHours.open ? formatHours(extraHours.open) : '0 min'}` : 'Datos no disponibles'}</span>
          </button>
        </div>
        {layoutSwitch}
      </section>
    : <section className="summary-strip attendance-summary attendance-summary--list" aria-label="Resumen de la jornada">
        <div className="attendance-summary__buttons">{kpiButtons}</div>
        {layoutSwitch}
      </section>

  return (
    <section className={`page attendance-page${view === 'today' && arrivalReady && !arrivalComplete ? ' attendance-page--arriving' : ''}`} aria-label="Control de asistencia">
      <div className="attendance-masthead">
      <header className="page-header">
        <div className="attendance-masthead__title">
          <p className="attendance-masthead__crumb">Personal<span aria-hidden="true">›</span>Asistencia</p>
          <h1 className="page-title">Jornada y marcaciones</h1>
          <p className="page-subtitle">
            {view === 'today' ? moduleDescription('/attendance') : 'Jornadas, personal y conexión de los equipos de asistencia'}
          </p>
        </div>
        <div className="page-header__actions attendance-header__actions">
          {view === 'today' && canSeeDevices && terminal && (
            <button
              type="button"
              className={`attendance-device-chip ${terminal.status === 'ONLINE' ? 'is-online' : 'is-offline'}`}
              onClick={() => setView('devices')}
              title={`${deviceLabel(terminal)} · ${deviceWhere(terminal)} · ${terminal.status === 'ONLINE' ? 'Conectado' : 'Sin conexión'}${devices.length > 1 ? ` · ${online.length}/${devices.length} en línea` : ''}`}
              aria-label={`${deviceLabel(terminal)}, ${terminal.status === 'ONLINE' ? 'conectado' : 'sin conexión'}. Ver terminales`}
            >
              <span className="attendance-device-chip__dot" aria-hidden="true" />
              <span>{terminal.status === 'ONLINE' ? 'En línea' : 'Desconectado'}</span>
            </button>
          )}
          <p className="attendance-when">
            <svg className="attendance-when__dial" viewBox="0 0 40 40" aria-hidden="true">
              <circle className="attendance-when__face" cx="20" cy="20" r="18" />
              {[0, 90, 180, 270].map(angle => <line key={angle} className="attendance-when__tick" x1="20" y1="4.5" x2="20" y2="7" transform={`rotate(${angle} 20 20)`} />)}
              <line className="attendance-when__hour" x1="20" y1="20" x2="20" y2="11" style={{ transform: `rotate(${((now.getHours() % 12) + now.getMinutes() / 60) * 30}deg)` }} />
              <line className="attendance-when__minute" x1="20" y1="20" x2="20" y2="7.5" style={{ transform: `rotate(${now.getMinutes() * 6}deg)` }} />
              <circle className="attendance-when__pin" cx="20" cy="20" r="1.8" />
            </svg>
            <span className="attendance-when__text">
              <time className="attendance-when__clock" dateTime={now.toISOString()}>{clock}</time>
              <span className="attendance-when__date">{longDate}</span>
            </span>
          </p>
        </div>
      </header>

      <AttendanceNavigation view={view} onChange={setView} canSeeDevices={canSeeDevices} />
      </div>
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

      {

}
      {offlineDevices.map(device => (
        <div key={device.id} className="attendance-outage" role="status">
          <Icon name="alert" />
          <div>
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
            action={<button type="button" className="button button--secondary" onClick={refreshToday} disabled={refreshing}>
              {refreshing ? 'Actualizando' : 'Actualizar'}
            </button>}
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
            <header className="panel-header attendance-side__head">
              <div className="attendance-side__title">
                <h2>Movimientos de hoy</h2>
                <span className={`attendance-sync${refreshing ? ' is-busy' : ''}`}>
                  <i aria-hidden="true" />{refreshing ? 'Actualizando…' : syncedLabel(lastSyncAt, now)}
                </span>
              </div>
              <span className="attendance-side__sync">
                <button
                  type="button"
                  className="attendance-refresh-icon"
                  onClick={refreshToday}
                  disabled={refreshing}
                  aria-label={refreshing ? 'Actualizando' : 'Actualizar'}
                  aria-busy={refreshing}
                  title={refreshing ? 'Actualizando asistencia' : 'Actualizar asistencia'}
                >
                  <Icon name="refresh" size={15} />
                </button>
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
              <h2><OrderMotionIcon name="account" once />Personal de la jornada</h2>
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
              <div className="attendance-toolbar__filters" role="group" aria-label="Filtros de Personal de la jornada">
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
      {
}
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
