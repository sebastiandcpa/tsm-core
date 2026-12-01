import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ATTENDANCE_AREAS, ATTENDANCE_VIEWS, type AttendanceView } from './AttendanceViews'
import { AttendanceGlyph, type AttendanceGlyphName } from './AttendanceGlyph'
import { OrderMotionIcon } from '../orders/components/OrderMotionIcon'
import type { MotionIconName } from '../orders/components/OrderMotionIcon'

const GLYPHS: Record<AttendanceView, AttendanceGlyphName> = {
  today: 'jornada', calendar: 'calendario', timesheet: 'tareo', exports: 'reportes',
  history: 'historico', incidents: 'incidencia', people: 'personal', schedules: 'horario', devices: 'terminal',
}

// Íconos animados (line-md, los mismos de Detalle OT): se dibujan sólo al entrar y luego quedan quietos.
const AREA_ICONS: Record<(typeof ATTENDANCE_AREAS)[number]['id'], MotionIconName> = {
  day: 'clock', payroll: 'clipboard-list', history: 'backup-restore', incidents: 'alert', setup: 'cog',
}
const VIEW_ICONS: Partial<Record<AttendanceView, MotionIconName>> = {
  today: 'clock', calendar: 'calendar', timesheet: 'clipboard-list', exports: 'download',
  history: 'backup-restore', incidents: 'alert', people: 'account', schedules: 'calendar',
}

export function AttendanceNavigation({ view, onChange, canSeeDevices }: {
  view: AttendanceView; onChange: (view: AttendanceView) => void; canSeeDevices: boolean
}) {
  const area = ATTENDANCE_AREAS.find(item => item.views.includes(view))!
  const tray = useRef<HTMLDivElement>(null)
  const pointerChange = useRef(false)
  const [ink, setInk] = useState<CSSProperties>({})
  const [moving, setMoving] = useState(false)
  const measure = useCallback(() => {
      const selected = tray.current?.querySelector<HTMLButtonElement>('[aria-current]')
      if (!selected) return
      setInk({ width: selected.offsetWidth, height: selected.offsetHeight,
        transform: `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)` })
    }, [])
  useLayoutEffect(() => {
    setMoving(pointerChange.current)
    pointerChange.current = false
    measure()
  }, [area.id, measure])
  useLayoutEffect(() => {
    if (typeof ResizeObserver !== 'function' || !tray.current) return
    const observer = new ResizeObserver(() => { setMoving(false); measure() })
    observer.observe(tray.current)
    return () => observer.disconnect()
  }, [measure])
  const views = area.views.filter(id => id !== 'devices' || canSeeDevices)
  return <nav className="attendance-navigation" data-area={area.id} aria-label="Control de asistencia">
    <div className={`attendance-areas${moving ? ' is-moving' : ''}`} ref={tray} role="group" aria-label="Áreas de asistencia">
      <span className="attendance-areas__ink" style={ink} aria-hidden="true" />
      {ATTENDANCE_AREAS.map(item => <button key={item.id} type="button"
        aria-current={area.id === item.id ? 'true' : undefined}
        onPointerDown={() => { pointerChange.current = true }}
        onKeyDown={() => { pointerChange.current = false }}
        onClick={() => { if (area.id !== item.id) onChange(item.views[0]) }}><OrderMotionIcon name={AREA_ICONS[item.id]} once />{item.label}</button>)}
    </div>
    {views.length > 1 && <div className="attendance-subviews" role="group" aria-label={`Vistas de ${area.label}`}>
      {views.map(id => <button key={id} type="button" aria-current={view === id ? 'page' : undefined}
        onClick={() => onChange(id)}>{VIEW_ICONS[id] ? <OrderMotionIcon name={VIEW_ICONS[id]!} once /> : <AttendanceGlyph name={GLYPHS[id]} />}{ATTENDANCE_VIEWS.find(([key]) => key === id)![1]}</button>)}
    </div>}
  </nav>
}
