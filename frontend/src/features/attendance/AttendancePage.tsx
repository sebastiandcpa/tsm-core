import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'
import { tabStop, useTablistKeys } from '../../shared/ui/useTablistKeys'
import { AttendanceToasts, type AttendanceToast } from './components/AttendanceToasts'
import { MovementFeed } from './components/MovementFeed'
import { PersonDrawer } from './components/PersonDrawer'
import { PresenceLane } from './components/PresenceLane'
import { dayKey, derivePresence, normalizeText, sortLane } from './presence'
import { GROUP_LABELS, GROUP_ORDER, type AttendanceGroup, type PresenceStatus } from './types'
import { useAttendanceToday } from './useAttendanceToday'
import './attendance.css'

const STATUSES: PresenceStatus[] = ['IN_PLANT', 'LEFT', 'NO_RECORD']
const STATUS_FILTERS: Array<{ value: '' | PresenceStatus; label: string }> = [
  { value: '', label: 'Estado: todos' },
  { value: 'IN_PLANT', label: 'En planta' },
  { value: 'LEFT', label: 'Fuera de planta' },
  { value: 'NO_RECORD', label: 'Sin registro' },
]

/** Pestañas previstas del módulo; en esta fase sólo existe Hoy. */
const MODULE_TABS = ['Hoy', 'Historial', 'Movimientos', 'Reportes', 'Configuración']

/** Una marcación se resalta durante este tiempo tras llegar. */
const FRESH_WINDOW_MS = 25_000
const MAX_TOASTS = 4

function agoLabel(from: Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - from.getTime()) / 1000))
  if (seconds < 5) return 'Actualizado ahora'
  if (seconds < 60) return `Actualizado hace ${seconds} s`
  return `Actualizado hace ${Math.round(seconds / 60)} min`
}

/**
 * Control de asistencia · Hoy.
 *
 * Consola de presencia: el ojo debe encontrar de inmediato quién está, quién
 * se fue y quién no marcó. Independiente del MES: no lee ni escribe OT,
 * procesos ni asignaciones.
 */
export function AttendancePage() {
  const data = useAttendanceToday()
  const { people, events, now, device, seedCount } = data
  const tablistKeys = useTablistKeys()

  const [group, setGroup] = useState<'' | AttendanceGroup>('')
  const [status, setStatus] = useState<'' | PresenceStatus>('')
  const [search, setSearch] = useState('')
  const [openPerson, setOpenPerson] = useState<{ id: number; trigger: HTMLElement | null } | null>(null)
  const [toasts, setToasts] = useState<AttendanceToast[]>([])

  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const todayKey = dayKey(now)

  // Cada evento que llega después de la carga inicial genera un aviso.
  const announced = useRef(seedCount)
  useEffect(() => {
    if (events.length <= announced.current) return
    const fresh = events.slice(announced.current)
    announced.current = events.length
    setToasts((current) => [
      ...fresh.map((event) => ({
        id: event.id,
        name: peopleById.get(event.personId)?.name || 'Persona',
        type: event.eventType,
        occurredAt: event.occurredAt,
        deviceName: device.name,
      })).reverse(),
      ...current,
    ].slice(0, MAX_TOASTS))
  }, [events, peopleById, device.name])

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  // Se recalcula por evento o cambio de jornada, no en cada segundo del reloj.
  const presence = useMemo(
    () => derivePresence(people, events, new Date(`${todayKey}T12:00:00`)),
    [people, events, todayKey],
  )

  const groupCounts = useMemo(() => {
    const counts = new Map<AttendanceGroup, number>()
    for (const person of people) counts.set(person.group, (counts.get(person.group) || 0) + 1)
    return counts
  }, [people])

  const query = normalizeText(search.trim())
  const matches = useCallback((personId: number) => {
    const person = peopleById.get(personId)
    if (!person) return false
    if (group && person.group !== group) return false
    if (!query) return true
    return normalizeText(person.name).includes(query) || person.document.includes(query)
  }, [peopleById, group, query])

  const filtered = useMemo(() => presence.filter((row) => matches(row.person.id)), [presence, matches])
  const lanes = useMemo(() => STATUSES
    .filter((value) => !status || value === status)
    .map((value) => ({ status: value, rows: sortLane(filtered.filter((row) => row.status === value), value) })),
  [filtered, status])

  const feed = useMemo(() => events
    .filter((event) => dayKey(event.occurredAt) === todayKey && matches(event.personId))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 60),
  [events, todayKey, matches])

  const freshEventIds = useMemo(() => new Set(events
    .slice(seedCount)
    .filter((event) => now.getTime() - new Date(event.occurredAt).getTime() < FRESH_WINDOW_MS)
    .map((event) => event.id)), [events, seedCount, now])
  const freshPeople = useMemo(() => new Set(events
    .filter((event) => freshEventIds.has(event.id))
    .map((event) => event.personId)), [events, freshEventIds])

  const openRow = openPerson ? presence.find((row) => row.person.id === openPerson.id) : undefined
  const onOpen = useCallback((id: number, trigger: HTMLElement) => setOpenPerson({ id, trigger }), [])

  const weekday = now.toLocaleDateString('es-PE', { weekday: 'long' })
  const longDate = now.toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')
  const online = device.status === 'ONLINE'
  const hasFilters = Boolean(group || status || search)

  return (
    <div className="page attendance-page">
      <header className="att-head">
        <div className="att-head__title">
          <h1 className="page-title">Control de asistencia</h1>
          <p className="page-subtitle">Visualiza en tiempo real los ingresos y salidas del personal.</p>
        </div>

        <div className="att-now">
          <div className="att-now__date">
            <span>{weekday}</span>
            <span>{longDate}</span>
          </div>
          <time className="att-now__clock" dateTime={now.toISOString()} aria-label={`Hora actual ${hours}:${minutes}`}>
            {hours}<span className="att-now__colon">:</span>{minutes}<small>{seconds}</small>
          </time>
          <p className={`att-device ${online ? 'is-online' : 'is-offline'}`}>
            <span className="att-device__dot" aria-hidden="true" />
            <span>{device.name}</span>
            <span className="att-device__model">{device.model}</span>
            <span className="att-device__state">{online ? 'Conectado' : 'Sin conexión'}</span>
          </p>
        </div>
      </header>

      <nav className="att-tabs" aria-label="Secciones de asistencia">
        {MODULE_TABS.map((tab, index) => (
          index === 0
            ? <span key={tab} className="att-tabs__item is-active" aria-current="page">{tab}</span>
            : <span key={tab} className="att-tabs__item is-disabled" aria-disabled="true" title="Próximamente">{tab}</span>
        ))}
      </nav>

      <div className="att-toolbar">
        <div className="att-groups" role="tablist" aria-label="Filtrar por grupo" onKeyDown={tablistKeys}>
          {[{ id: '' as const, label: 'Todos', count: people.length },
            ...GROUP_ORDER.map((id) => ({ id, label: GROUP_LABELS[id], count: groupCounts.get(id) || 0 }))]
            .map((tab) => (
              <button
                key={tab.id || 'all'}
                type="button"
                role="tab"
                aria-selected={group === tab.id}
                tabIndex={tabStop(group === tab.id)}
                className={`att-groups__item${group === tab.id ? ' is-active' : ''}`}
                onClick={() => setGroup(tab.id)}
              >
                {tab.label}
                <span className="att-groups__count">{tab.count}</span>
              </button>
            ))}
        </div>

        <div className="att-toolbar__filters">
          <label className="toolbar-search att-search">
            <span className="sr-only">Buscar por nombre o DNI</span>
            <Icon name="search" />
            <input
              type="search"
              value={search}
              placeholder="Buscar por nombre o DNI"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="toolbar-select att-status">
            <span className="sr-only">Filtrar por estado</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as '' | PresenceStatus)}>
              {STATUS_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {hasFilters && (
            <button
              type="button"
              className="att-clear"
              onClick={() => { setGroup(''); setStatus(''); setSearch('') }}
            >Limpiar</button>
          )}
        </div>
      </div>

      <div className="att-board">
        <div className={`att-lanes${lanes.length === 1 ? ' is-single' : ''}`}>
          {lanes.map((lane) => (
            <PresenceLane
              key={lane.status}
              status={lane.status}
              rows={lane.rows}
              freshIds={freshPeople}
              onOpen={onOpen}
              single={lanes.length === 1}
              filtered={Boolean(group || query)}
            />
          ))}
        </div>
        <MovementFeed
          events={feed}
          people={peopleById}
          freshEventIds={freshEventIds}
          syncedAgo={agoLabel(data.lastSyncAt, now)}
          onOpen={onOpen}
        />
      </div>

      <footer className="att-foot">
        <span className="att-foot__note">
          Prototipo · datos de demostración y hora simulada. Las marcaciones reales llegarán desde el agente local del {device.model}.
        </span>
        <div className="att-foot__actions">
          <button type="button" className="att-foot__button" onClick={() => data.setRunning(!data.running)}>
            {data.running ? 'Pausar simulación' : 'Reanudar simulación'}
          </button>
          <button type="button" className="att-foot__button" onClick={data.simulateNext}>
            Simular marcación
          </button>
        </div>
      </footer>

      {openRow && (
        <PersonDrawer
          key={openRow.person.id}
          row={openRow}
          events={events}
          device={device}
          now={now}
          onClose={() => setOpenPerson(null)}
          returnFocus={openPerson?.trigger}
        />
      )}

      <AttendanceToasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
