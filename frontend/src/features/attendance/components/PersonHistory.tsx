import { useEffect, useState } from 'react'
import { getPersonHistory } from '../api'
import { formatTime } from '../presence'
import type { AttendanceDayRecord } from '../types'

function historyAxis(record: AttendanceDayRecord) {
  const midnight = Date.parse(`${record.date}T00:00:00-05:00`)
  const minute = (stamp: string | null) => stamp ? (Date.parse(stamp) - midnight) / 60_000 : null
  const first = minute(record.firstIn)
  const last = minute(record.lastOut)
  const night = first !== null && first >= 16 * 60
  const early = first !== null && first < 6 * 60
  const extended = !night && last !== null && last > 22 * 60
  const from = night ? 16 * 60 : early ? 4 * 60 : 6 * 60
  const to = night ? 30 * 60 : extended ? 24 * 60 : 22 * 60
  const ticks = night ? [16, 20, 24, 30] : early ? [4, 8, 12, 16, 20, 22] : extended ? [6, 12, 18, 24] : [6, 10, 14, 18, 22]
  const place = (value: number | null) => Math.max(0, Math.min(100, ((value ?? from) - from) / (to - from) * 100))
  return { ticks, place, start: place(first), end: place(last) }
}

function spanLabel(record: AttendanceDayRecord, day: { weekday: string; date: string }) {
  day = { ...day, weekday: day.weekday.charAt(0).toLocaleUpperCase('es') + day.weekday.slice(1) }
  if (!record.firstIn) return `${day.weekday} ${day.date}: sin registro`
  if (!record.lastOut) return `${day.weekday} ${day.date}: ingreso ${formatTime(record.firstIn)}, sin salida registrada`
  const minutes = Math.max(0, Math.round((Date.parse(record.lastOut) - Date.parse(record.firstIn)) / 60_000))
  const hours = Math.floor(minutes / 60)
  return `${day.weekday} ${day.date}: ${formatTime(record.firstIn)} → ${formatTime(record.lastOut)} · ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''} en planta`
}

function formatDay(key: string): { weekday: string; date: string } {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return {
    weekday: date.toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', ''),
    date: date.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }),
  }
}

export function PersonHistory({ personId, days = 5 }: { personId: number; days?: number }) {
  const [history, setHistory] = useState<AttendanceDayRecord[] | null>(null)
  const [historyError, setHistoryError] = useState(false)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setHistory(null)
    setHistoryError(false)
    getPersonHistory(personId, days, controller.signal)
      .then((rows) => { if (active) setHistory(rows) })
      .catch((reason) => {
        if (!active || (reason instanceof DOMException && reason.name === 'AbortError')) return
        setHistoryError(true)
      })
    return () => { active = false; controller.abort() }
  }, [personId, days])

  if (historyError) return <p className="panel-note">No se pudo consultar el historial.</p>
  if (history === null) return <p className="panel-note">Consultando historial…</p>
  if (history.length === 0) return <p className="panel-note">Todavía no hay jornadas anteriores registradas.</p>
  return (
    <ul className="attendance-history">
      {history.map((record) => {
        const day = formatDay(record.date)
        const axis = historyAxis(record)
        return (
          <li key={record.date} title={spanLabel(record, day)}>
            <span className="attendance-history__day">
              <small>{day.weekday}</small>{day.date}
            </span>
            {record.firstIn
              ? <>
                  <span className="attendance-history__time">
                    <small>Ingreso</small>{formatTime(record.firstIn)}
                  </span>
                  <div className="attendance-history__journey" aria-label={`Primera marcación ${formatTime(record.firstIn)}${record.lastOut ? `, última ${formatTime(record.lastOut)}` : ', sin salida registrada'}`}>
                    <div className="attendance-history__axis" aria-hidden="true">{axis.ticks.map(tick => <span key={tick} style={{ left: `${axis.place(tick * 60)}%` }}>{String(tick % 24).padStart(2, '0')}:00</span>)}</div>
                    <div className="attendance-history__track" aria-hidden="true">
                      {record.lastOut && <span className="attendance-history__range" style={{ left: `${axis.start}%`, width: `${Math.max(axis.end - axis.start, 0)}%` }} />}
                      <span className="attendance-history__marker" style={{ left: `${axis.start}%` }} />
                      {record.lastOut && <span className="attendance-history__marker is-out" style={{ left: `${axis.end}%` }} />}
                    </div>
                  </div>
                  <span className="attendance-history__time">
                    <small>Salida</small>
                    {record.lastOut ? formatTime(record.lastOut) : '—'}
                  </span>
                </>
              : <span className="attendance-history__none">Sin registro</span>}
          </li>
        )
      })}
    </ul>
  )
}
