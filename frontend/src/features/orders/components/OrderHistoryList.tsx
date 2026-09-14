import { useMemo, useState } from 'react'
import { Icon } from '../../../shared/ui/Icon'
import { EmptyState } from '../../../shared/ui/PageState'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import type { WorkspaceEvent } from '../types'

/** Historial de auditoría: conserva el origen y reduce el ruido repetitivo. */
type PhotoActivity = 'published' | 'removed'

interface TimelineEntry {
  id: string
  events: WorkspaceEvent[]
  photoActivity: PhotoActivity | null
}

const PHOTO_ACTIVITY: Array<[RegExp, PhotoActivity]> = [
  [/^publicó\s+\d+\s+fotografía\(s\)\s+en\s+seguimiento\.$/i, 'published'],
  [/^retiró\s+\d+\s+fotografía\(s\)\s+de\s+seguimiento\.$/i, 'removed'],
]

function photoActivity(event: WorkspaceEvent): PhotoActivity | null {
  return PHOTO_ACTIVITY.find(([pattern]) => pattern.test(event.mensaje))?.[1] ?? null
}

function activityDay(event: WorkspaceEvent) {
  const value = event.fecha || event.fecha_creacion || ''
  return value.includes('T') ? value.slice(0, 10) : value.split(' ')[0]
}

function compactTimeline(events: WorkspaceEvent[]): TimelineEntry[] {
  const ordered = [...events].sort((left, right) => right.id - left.id)
  return ordered.reduce<TimelineEntry[]>((entries, event) => {
    const action = photoActivity(event)
    const previous = entries.at(-1)
    const canJoin = Boolean(
      action
      && previous?.photoActivity === action
      && previous.events[0].usuario_nombre === event.usuario_nombre
      && activityDay(previous.events[0]) === activityDay(event),
    )
    if (canJoin && previous) {
      previous.events.push(event)
      return entries
    }
    entries.push({ id: String(event.id), events: [event], photoActivity: action })
    return entries
  }, [])
}

function timelineCopy(entry: TimelineEntry) {
  const newest = entry.events[0]
  if (!entry.photoActivity || entry.events.length === 1) return newest.mensaje
  const verb = entry.photoActivity === 'published' ? 'publicaciones' : 'retiros'
  return `Actualizó las fotografías de Seguimiento · ${entry.events.length} ${verb}.`
}

function timelineMeta(entry: TimelineEntry) {
  const newest = entry.events[0]
  const date = newest.fecha || formatBusinessDateTime(newest.fecha_creacion) || 'Fecha no informada'
  return `${newest.usuario_nombre || 'Sistema'} · ${date}`
}

export function OrderHistoryList({ events }: { events: WorkspaceEvent[] }) {
  const entries = useMemo(() => compactTimeline(events), [events])
  const [expanded, setExpanded] = useState(false)
  const essentialCount = 8
  const visible = expanded ? entries : entries.slice(0, essentialCount)
  const hiddenCount = Math.max(entries.length - essentialCount, 0)

  return (
    <div className="workspace-communication">
      <header className="workspace-communication__heading">
        <div>
          <h3>Historial de la OT</h3>
          <p>Actividad esencial, más reciente primero. Las publicaciones repetidas se agrupan.</p>
        </div>
      </header>
      {entries.length === 0 ? (
        <EmptyState icon="activity" title="Sin historial" message="Aún no hay movimientos de auditoría registrados para esta OT." />
      ) : (
        <>
          <ol className="workspace-timeline" aria-label="Historial de auditoría">
            {visible.map((entry) => (
              <li key={entry.id} className={`workspace-timeline__item ${entry.events.length > 1 ? 'is-grouped' : ''}`}>
                <span className="workspace-timeline__marker" aria-hidden="true"><Icon name="activity" /></span>
                <div>
                  <strong>{timelineCopy(entry)}</strong>
                  <small>{timelineMeta(entry)}</small>
                </div>
              </li>
            ))}
          </ol>
          {hiddenCount > 0 && <button type="button" className="workspace-timeline__more" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {expanded ? 'Mostrar solo actividad esencial' : `Ver ${hiddenCount} actualizaciones más`}
          </button>}
        </>
      )}
    </div>
  )
}
