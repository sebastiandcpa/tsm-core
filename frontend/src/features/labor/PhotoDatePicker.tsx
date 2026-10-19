import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { businessDayKey } from '../../shared/businessTime'
import { Icon } from '../../shared/ui/Icon'
import { photoCalendar, photoDrive, type PhotoDay, type PhotoDriveStatus } from './photoApi'

const longDate = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
const shortDate = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const monthLabel = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const weekdays = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const weekdayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const parseDate = (value: string) => new Date(`${value}T12:00:00Z`)
const dateKey = (date: Date) => date.toISOString().slice(0, 10)
function addDays(value: string, amount: number) {
  const result = parseDate(value); result.setUTCDate(result.getUTCDate() + amount); return dateKey(result)
}
function addMonths(value: string, amount: number) {
  const result = parseDate(value), day = result.getUTCDate()
  result.setUTCDate(1); result.setUTCMonth(result.getUTCMonth() + amount)
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(day, last)); return dateKey(result)
}

interface Props {
  date: string
  days: PhotoDay[]
  drive: PhotoDriveStatus | null
  loading: boolean
  disabled: boolean
  onChange: (date: string) => void
  folderAction?: ReactNode
}

export function PhotoDatePicker({ date, days, drive, loading, disabled, onChange, folderAction }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const today = businessDayKey(new Date())!
  function close(restoreFocus = false) {
    setOpen(false)
    if (restoreFocus) trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  return <div ref={root} className="photo-date-picker" onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close() }} onKeyDown={event => {
    if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) }
  }}>
    <span className="photo-date-picker__label">Día de la carpeta</span>
    <div className="photo-date-picker__control">
      <button type="button" className="photo-date-picker__step" aria-label="Día anterior" disabled={disabled} onClick={() => { close(); onChange(addDays(date, -1)) }}><Icon name="chevronLeft" size={18} /></button>
      <button ref={trigger} type="button" className="photo-date-picker__trigger" aria-label="Día de la carpeta" aria-describedby={`${id}-selected`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} value={date} onClick={() => setOpen(value => !value)}>
        <span id={`${id}-selected`}>{shortDate.format(parseDate(date))}{date === today && <span className="sr-only"> · Hoy</span>}</span>
      </button>
      <button type="button" className="photo-date-picker__step" aria-label="Día siguiente" disabled={disabled} onClick={() => { close(); onChange(addDays(date, 1)) }}><Icon name="chevron" size={18} /></button>
    </div>
    {open && <PhotoCalendarPanel id={id} date={date} days={days} drive={drive} loading={loading} today={today} folderAction={folderAction} onChoose={value => { onChange(value); close(true) }} />}
  </div>
}

function PhotoCalendarPanel({ id, date, days, drive, loading, today, onChoose, folderAction }: Omit<Props, 'disabled' | 'onChange'> & { id: string; today: string; onChoose: (date: string) => void }) {
  const [focusDate, setFocusDate] = useState(date)
  const month = focusDate.slice(0, 7)
  const baseMonth = date.slice(0, 7)
  const [remote, setRemote] = useState<{ month: string; days: PhotoDay[]; drive: PhotoDriveStatus } | null>(null)
  const [errorMonth, setErrorMonth] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const focusRequested = useRef(true)
  useEffect(() => {
    if (month === baseMonth) return
    const controller = new AbortController()
    setErrorMonth(null)
    Promise.all([photoCalendar(month, controller.signal), photoDrive(month, controller.signal)])
      .then(([result, status]) => { if (!controller.signal.aborted) setRemote({ month, days: result, drive: status }) })
      .catch(() => { if (!controller.signal.aborted) setErrorMonth(month) })
    return () => controller.abort()
  }, [month, baseMonth, retry])
  useEffect(() => {
    if (focusRequested.current) { grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focusDate}"]`)?.focus(); focusRequested.current = false }
  }, [focusDate])
  const current = month === baseMonth
  const monthDays = current ? days : remote?.month === month ? remote.days : []
  const monthDrive = current ? drive : remote?.month === month ? remote.drive : null
  const pending = current ? loading : remote?.month !== month && errorMonth !== month
  const folders = new Set((monthDrive?.folders || []).map(folder => folder.fecha))
  const counts = new Map(monthDays.map(day => [day.fecha, day.total]))
  const start = parseDate(`${month}-01`)
  const leading = (start.getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
  const weeks = Array.from({ length: Math.ceil((leading + length) / 7) }, (_, week) => Array.from({ length: 7 }, (_, day) => {
    const number = week * 7 + day - leading + 1
    return number > 0 && number <= length ? `${month}-${String(number).padStart(2, '0')}` : null
  }))
  function navigate(value: string, focus = false) {
    if (value < '2000-01-01' || value > '2100-12-31') return
    focusRequested.current = focus; setFocusDate(value)
  }
  function onKeyDown(event: KeyboardEvent) {
    const weekday = (parseDate(focusDate).getUTCDay() + 6) % 7
    const target = event.key === 'ArrowLeft' ? addDays(focusDate, -1) : event.key === 'ArrowRight' ? addDays(focusDate, 1)
      : event.key === 'ArrowUp' ? addDays(focusDate, -7) : event.key === 'ArrowDown' ? addDays(focusDate, 7)
        : event.key === 'Home' ? addDays(focusDate, -weekday) : event.key === 'End' ? addDays(focusDate, 6 - weekday)
          : event.key === 'PageUp' ? addMonths(focusDate, event.shiftKey ? -12 : -1) : event.key === 'PageDown' ? addMonths(focusDate, event.shiftKey ? 12 : 1) : null
    if (target) { event.preventDefault(); navigate(target, true) }
  }
  return <div className="photo-calendar" role="dialog" id={id} aria-label="Elegir día de fotografías">
    <header className="photo-calendar__header">
      <button type="button" aria-label="Mes anterior" disabled={month === '2000-01'} onClick={() => navigate(addMonths(focusDate, -1))}><Icon name="chevronLeft" size={18} /></button>
      <strong id={`${id}-month`} aria-live="polite">{monthLabel.format(start)}</strong>
      <button type="button" aria-label="Mes siguiente" disabled={month === '2100-12'} onClick={() => navigate(addMonths(focusDate, 1))}><Icon name="chevron" size={18} /></button>
    </header>
    <div ref={grid} className="photo-calendar__grid" role="grid" aria-labelledby={`${id}-month`} aria-busy={pending} onKeyDown={onKeyDown}>
      <div role="row" className="photo-calendar__weekdays">{weekdays.map((label, index) => <span role="columnheader" aria-label={weekdayNames[index]} key={index}>{label}</span>)}</div>
      {weeks.map((week, index) => <div role="row" className="photo-calendar__week" key={index}>{week.map((value, column) => {
        if (!value) return <span role="gridcell" aria-disabled="true" key={column} />
        const folder = folders.has(value), count = counts.get(value)
        const status = folder ? 'carpeta disponible' : monthDrive?.enabled ? 'sin carpeta' : 'carpeta sin verificar'
        return <button type="button" role="gridcell" key={value} data-date={value} className={`photo-calendar__day${folder ? ' has-folder' : ''}`} aria-label={`${longDate.format(parseDate(value))}, ${status}${count !== undefined ? `, ${count} ${count === 1 ? 'foto' : 'fotos'}` : folder ? ', fotos por sincronizar' : ''}`} aria-selected={date === value} aria-current={today === value ? 'date' : undefined} tabIndex={focusDate === value ? 0 : -1} onFocus={() => setFocusDate(value)} onClick={() => onChoose(value)}>
          <span>{Number(value.slice(-2))}</span><span className="photo-calendar__day-info" aria-hidden="true">{(folder || count !== undefined) && <><Icon name={folder ? 'folder' : 'image'} size={12} />{count !== undefined && <small>{count}</small>}</>}</span>
        </button>
      })}</div>)}
    </div>
    {pending && <p className="photo-calendar__message" role="status">Consultando carpetas y fotos…</p>}
    {errorMonth === month && <p className="photo-calendar__message" role="status">No se pudo consultar este mes. <button type="button" onClick={() => setRetry(value => value + 1)}>Reintentar</button></p>}
    {current && folderAction && <div className="photo-calendar__folder-action">{folderAction}</div>}
    <footer><span><Icon name="folder" size={14} />Con carpeta</span><button type="button" onClick={() => onChoose(today)}>Ir a hoy</button></footer>
  </div>
}
