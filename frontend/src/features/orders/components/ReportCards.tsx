import { useState, type ReactNode } from 'react'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import { Icon } from '../../../shared/ui/Icon'
import './reportCards.css'

export interface ReportCardItem {
  id: number
  name: string
  /** Cuándo se publicó; da el día de la tarjeta. */
  date: string | null
  by?: string | null
  /** Primera página del reporte (miniatura de Drive); null mientras carga, false si no hay. */
  thumbnail: string | null | false
}

/** Formatos que Drive no sabe dibujar: la tarjeta muestra el formato y no pide miniatura. */
export const NO_THUMBNAIL = /\.(zip|rar|7z|txt|csv|json|xml|kmz|kml|skp|step|stp|ifc|dwg|dxf)$/i

export function fileExtension(name: string) {
  return name.includes('.') ? name.split('.').at(-1)!.toUpperCase().slice(0, 5) : 'ARCHIVO'
}

const weekday = new Intl.DateTimeFormat('es-PE', { weekday: 'long', timeZone: 'America/Lima' })
const dayFormat = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Lima' })

function dayLabel(value: string | null) {
  if (!value) return { day: 'Sin fecha', weekday: '' }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { day: 'Sin fecha', weekday: '' }
  const name = weekday.format(date)
  return { day: dayFormat.format(date), weekday: name.charAt(0).toUpperCase() + name.slice(1) }
}

/**
 * Reportes de la OT: uno por día, así que basta una tarjeta por reporte con el
 * día como título y la primera página como vista previa (sin agrupar en capítulos).
 */
export function ReportCards({ reports, onOpen, actions, label = 'Reportes por día' }: {
  reports: ReportCardItem[]
  label?: string
  onOpen: (report: ReportCardItem, trigger: HTMLButtonElement) => void
  actions?: (report: ReportCardItem) => ReactNode
}) {
  const [broken, setBroken] = useState<number[]>([])
  const ordered = [...reports].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))
  return <ul className="report-cards" aria-label={label}>
    {ordered.map(report => {
      const label = dayLabel(report.date)
      const failed = broken.includes(report.id) || !report.thumbnail
      const loading = report.thumbnail === null && !broken.includes(report.id)
      const moment = formatBusinessDateTime(report.date)
      return <li key={report.id} className="report-card">
        <header className="report-card__day">
          <Icon name="calendar" size={14} />
          <strong>{label.day}</strong>
          {label.weekday && <span>{label.weekday}</span>}
        </header>
        <button type="button" className="report-card__open" aria-label={`Ver ${report.name}`}
          onClick={event => onOpen(report, event.currentTarget)}>
          {failed
            ? <span className={`report-card__placeholder${loading ? ' is-loading' : ''}`}>
                <Icon name="document" /><b>{fileExtension(report.name)}</b>
                {loading && <small>Cargando vista previa…</small>}
              </span>
            : <img src={report.thumbnail as string} alt="" loading="lazy" decoding="async"
                onError={() => setBroken(list => list.includes(report.id) ? list : [...list, report.id])} />}
        </button>
        <div className="report-card__body">
          <strong title={report.name}>{report.name}</strong>
          {(report.by || moment) && <small>{report.by || 'Usuario no informado'}{moment ? ` · ${moment}` : ''}</small>}
        </div>
        {actions && <div className="report-card__actions">{actions(report)}</div>}
      </li>
    })}
  </ul>
}
