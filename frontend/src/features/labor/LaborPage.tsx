import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { ApiClientError } from '../../shared/api/client'
import { businessDayKey } from '../../shared/businessTime'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/PageState'
import {
  createLaborRecord, getLaborDay, getLaborDifferences, getLaborRoster, removeLaborRecord,
  createLaborInterval, updateLaborInterval, removeLaborInterval, removeUnallocatedLabor,
  JORNAL_HOURS_PER_DAY, LABOR_AUDIT_PERMISSION, LABOR_MANAGE_PERMISSION,
  type HourType, type LaborDay, type LaborDifferences, type LaborRoster, type LaborInterval,
  type LaborRecord,
} from './api'
import { suggestedProcessIds } from './processSuggestion'
import { SearchablePicker, type PickerOption } from './SearchablePicker'
import './labor.css'
import { LaborBulkEntry } from './LaborBulkEntry'
import { LaborScopePicker, matchingLots, scopeLabel } from './LaborScopePicker'
import { ClockField, normalizeClock } from './ClockField'
import { workersByCode } from './workerOptions'
import { LaborDesktopNavigation, LaborDesktopRecords, type LaborDesktopSection } from './LaborDesktop'
import { laborHoursLabel } from './desktopLabor'
import { LaborEntryPanel } from './LaborEntryPanel'

/**
 * Nombre corto para la lista: "Lamper Torres, Jose Ali" se lee "Lamper, Jose".
 *
 * El Excel escribe apellidos y nombres completos, y en un teléfono eso ocupa
 * dos líneas y hace lenta la lectura. Se recorta sólo cuando la coma separa
 * apellidos de nombres; sin coma no hay forma de saber dónde termina uno y
 * empieza el otro, así que se deja entero antes que equivocarse de persona.
 */
function shortName(full: string): string {
  const [surnames, given] = full.split(',')
  if (!given) return full.trim()
  const surname = surnames.trim().split(/\s+/)[0]
  const name = given.trim().split(/\s+/)[0]
  return surname && name ? `${surname}, ${name}` : full.trim()
}

interface PendingRemoval {
  id: number
  horas: string
  persona: string
  destino: string
  proceso: string | null
  returnFocus: HTMLButtonElement
  interval?: LaborInterval
  operationKey?: string
  totalHours?: string
  balanceHours?: string
}

/** Atajos de la jornada de planta; escribir el número sigue siendo posible. */
const QUICK_HOURS = ['2', '4', '6', '8']
const MAX_HOURS = 16

const dayFormatter = new Intl.DateTimeFormat('es-PE', {
  weekday: 'long', day: 'numeric', month: 'long',
})

/** Una fecha YYYY-MM-DD se lee como día de planta, sin corrimiento horario. */
function readableDay(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return dayFormatter.format(new Date(year, month - 1, day))
}

function shiftDay(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const moved = new Date(year, month - 1, day + days)
  return [
    moved.getFullYear(),
    String(moved.getMonth() + 1).padStart(2, '0'),
    String(moved.getDate()).padStart(2, '0'),
  ].join('-')
}

/** «1 persona», «2 personas»: el resumen se lee en voz alta al cerrar. */
function plural(count: number, singular: string, plural_: string): string {
  return `${count} ${count === 1 ? singular : plural_}`
}

/**
 * «4 · Horas» para el lector de pantalla y las pruebas; a la vista, el número
 * es una insignia y el separador no se ve.
 */
function StepLabel({ n, id, children }: { n: string; id?: string; children: string }) {
  return <span className="labor-step-label" id={id}>
    <b className="labor-step">{n}</b><span className="sr-only"> · </span>{children}
  </span>
}

function hoursLabel(value: string): string {
  const hours = Number(value)
  if (!Number.isFinite(hours)) return `${value} h`
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`
}

function intervalHoursLabel(value: string): string {
  const minutes = Math.max(0, Math.round(Number(value) * 60))
  const wholeHours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return [wholeHours ? `${wholeHours} h` : '', remainder ? `${remainder} min` : ''].filter(Boolean).join(' ') || '0 h'
}

/**
 * Tareo diario de planta.
 *
 * Se llena al cierre del turno, de pie y preguntando a cada trabajador: por
 * eso es una sola columna, con controles grandes, y sólo cuatro datos —quién,
 * qué OT, qué proceso y cuántas horas—. Tras guardar, la persona queda
 * elegida: lo normal es que la misma haya estado en dos o tres OT el día.
 */
/** Prefijo que distingue un centro de costo de una OT en el mismo selector. */
const COST_CENTRE_PREFIX = 'cc:'

const DESKTOP_LABOR_QUERY = '(min-width: 1100px) and (hover: hover) and (pointer: fine)'

function useDesktopLabor() {
  const [desktop, setDesktop] = useState(() => window.matchMedia?.(DESKTOP_LABOR_QUERY).matches ?? false)
  useEffect(() => {
    const media = window.matchMedia?.(DESKTOP_LABOR_QUERY)
    if (!media) return
    const update = () => setDesktop(media.matches)
    media.addEventListener('change', update)
    update()
    return () => media.removeEventListener('change', update)
  }, [])
  return desktop
}

export function LaborPage() {
  const isDesktop = useDesktopLabor()
  const canViewPhotos = useCan('photos.view')
  const canManage = useCan(LABOR_MANAGE_PERMISSION)
  const canAudit = useCan(LABOR_AUDIT_PERMISSION)
  const today = businessDayKey(new Date()) || ''
  const [date, setDate] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('date') || ''
    const parsed = new Date(`${requested}T12:00:00Z`)
    return /^\d{4}-\d{2}-\d{2}$/.test(requested) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === requested ? requested : today
  })
  const [roster, setRoster] = useState<LaborRoster | null>(null)
  const dailyMode = isDesktop || Boolean(roster?.supports_intervals)
  const [day, setDay] = useState<LaborDay | null>(null)
  const [differences, setDifferences] = useState<LaborDifferences | null>(null)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)

  const [personId, setPersonId] = useState('')
  const [initialOrderId] = useState(() => new URLSearchParams(window.location.search).get('ot') || '')
  const [desktopSection, setDesktopSection] = useState<LaborDesktopSection>('hours')
  const [desktopEntryOpen, setDesktopEntryOpen] = useState(false)
  const [desktopEntryTrigger, setDesktopEntryTrigger] = useState<HTMLElement | null>(null)
  const [desktopPersonRequest, setDesktopPersonRequest] = useState<{ id: string; requestId: number }>()
  const [orderId, setOrderId] = useState(initialOrderId)
  const [processId, setProcessId] = useState('')
  const [hours, setHours] = useState('')
  const [intervalMode, setIntervalMode] = useState(false)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [overnight, setOvernight] = useState(false)
  const [lotId, setLotId] = useState('')
  const [structureIds, setStructureIds] = useState<number[]>([])
  const [editingInterval, setEditingInterval] = useState<LaborInterval | null>(null)
  const pendingOperation = useRef<{ signature: string; key: string } | null>(null)
  const startTimeRef = useRef<HTMLInputElement>(null)
  /* Vacío deja que el servidor reparta la jornada, que es lo normal al cierre
     del turno. Se elige a mano cuando se vuelve más tarde a completar las
     horas extra: para entonces la persona aún no llegó a ocho y el reparto
     automático las guardaría como jornada. */
  const [hourType, setHourType] = useState<'' | HourType>('')
  /* Quitar horas es irreversible y se hace de pie, con prisa. El aviso del
     navegador no decía de quién eran ni en qué OT, y se confunde con las
     alertas del propio navegador; éste las nombra antes de borrarlas. */
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null)
  const [removalError, setRemovalError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<number | null>(null)
  const orderRef = useRef<HTMLButtonElement>(null)

  const [reloadKey, setReloadKey] = useState(0)
  const reload = useCallback(() => setReloadKey((value) => value + 1), [])

  const loadDay = useCallback((key: string, signal?: AbortSignal) => {
    return getLaborDay(key, signal).then(setDay)
  }, [])

  /* Las alertas se releen tras cada cambio: registrar las horas que faltaban
     es justamente lo que las resuelve, y dejarlas viejas haría dudar de si el
     registro sirvió. Si fallan, la pantalla sigue funcionando sin ellas. */
  const loadDifferences = useCallback((key: string, signal?: AbortSignal) => {
    if (!canAudit) return Promise.resolve()
    return getLaborDifferences(key, signal).then(setDifferences).catch(() => { if (!signal?.aborted) setDifferences(null) })
  }, [canAudit])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)
    Promise.all([
      getLaborRoster(controller.signal).then(setRoster),
      loadDay(date, controller.signal),
      // Las diferencias son de gestión: quien llena las horas no las ve.
      loadDifferences(date, controller.signal),
    ])
      .then(() => setLoading(false))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setLoadError(reason instanceof Error ? reason : new Error('No se pudo cargar el tareo.'))
        setLoading(false)
      })
    return () => controller.abort()
  }, [date, loadDay, loadDifferences, reloadKey])

  const people = roster?.personal ?? []
  const processes = roster?.procesos ?? []
  const orders = roster?.ots ?? []
  const intervals = day?.tramos ?? []
  const duration = (() => {
    const start = normalizeClock(startTime)
    const end = normalizeClock(endTime)
    if (!start || !end) return null
    const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
    const elapsed = minutes(end) + (overnight ? 1440 : 0) - minutes(start)
    return elapsed > 0 && elapsed <= MAX_HOURS * 60 ? (elapsed / 60).toFixed(3) : null
  })()
  const entryHours = intervalMode ? duration || '' : hours
  const entryHoursLabel = intervalMode ? intervalHoursLabel : hoursLabel
  const costCentres = roster?.centros_costo ?? []
  const activeOrders = useMemo(() => orders.filter((order) => order.en_proceso), [orders])
  const otherOrders = useMemo(() => orders.filter((order) => !order.en_proceso), [orders])

  const records = day?.registros ?? []
  const totals = day?.totales_por_persona ?? []
  const dayHours = useMemo(
    () => records.reduce((sum, record) => sum + Number(record.horas_trabajadas || 0), 0),
    [records],
  )
  const orderNames = useMemo(
    () => new Map(orders.map((order) => [order.id, order.ot])),
    [orders],
  )
  const centreNames = useMemo(
    () => new Map(costCentres.map((centre) => [centre.codigo, centre.nombre])),
    [costCentres],
  )
  const costCentre = orderId.startsWith(COST_CENTRE_PREFIX)
    ? orderId.slice(COST_CENTRE_PREFIX.length)
    : null
  const destinationName = costCentre
    ? costCentre
    : orderNames.get(Number(orderId)) || ''
  /** Quién falta por registrar hoy: personal activo menos el ya cargado. */
  const pendingPeople = Math.max(0, people.length - totals.length)
  const pending = records.filter((record) => record.pendiente_valorizar).length

  /* El puesto de la persona sugiere su proceso —un armador hace armado— y
     esos procesos suben al principio de la lista. El resto sigue disponible:
     es una ayuda para no buscar, no una restricción. */
  const selectedPerson = useMemo(
    () => people.find((person) => person.id === Number(personId)) || null,
    [people, personId],
  )
  const suggestedIds = useMemo(
    () => new Set(suggestedProcessIds(selectedPerson, processes)),
    [selectedPerson, processes],
  )
  const suggestedProcesses = processes.filter((process) => suggestedIds.has(process.id))
  const otherProcesses = processes.filter((process) => !suggestedIds.has(process.id))

  /** Jornal ya registrado hoy por la persona elegida: define el reparto. */
  const shiftUsed = useMemo(() => {
    if (!personId) return 0
    const regular = records
      .filter((record) => record.personal?.id === Number(personId) && record.tipo_hora === 'JORNAL')
      .reduce((sum, record) => sum + Number(record.horas_trabajadas || 0), 0)
    const replacing = (editingInterval?.imputaciones || []).reduce((sum, share) => (
      records.find((record) => record.id === share.registro_id)?.tipo_hora === 'JORNAL'
        ? sum + Number(share.horas) : sum
    ), 0)
    return Math.max(0, regular - replacing)
  }, [personId, records, editingInterval])

  /* Cómo se guardarán las horas escritas: jornada primero, extras después.
     Se muestra antes de guardar para que nadie tenga que marcarlo a mano. */
  const split = useMemo(() => {
    const typed = Number(entryHours)
    if (hourType || !personId || !Number.isFinite(typed) || typed <= 0) return null
    const regular = Math.max(0, Math.min(typed, JORNAL_HOURS_PER_DAY - shiftUsed))
    return { regular, overtime: typed - regular }
  }, [hourType, entryHours, personId, shiftUsed])

  const orderOptions = useMemo<PickerOption[]>(() => [
    ...activeOrders.map((order) => ({
      value: String(order.id), label: order.ot, hint: order.cliente,
      group: 'En proceso',
    })),
    ...otherOrders.map((order) => ({
      value: String(order.id), label: order.ot, hint: order.cliente,
      group: 'Otras OT',
    })),
    // Trabajo que no pertenece a ninguna OT: limpieza, orden, apoyo.
    ...costCentres.map((centre) => ({
      value: `${COST_CENTRE_PREFIX}${centre.codigo}`,
      label: centre.nombre, hint: centre.codigo, group: 'Sin OT',
    })),
  ], [activeOrders, costCentres, otherOrders])

  /* Código ascendente dentro de cada línea; las personas sin código van al final. */
  const peopleByLine = useMemo(() => {
    const ordered = workersByCode(people)
    const grating = ordered.filter((person) => person.linea === 'GRATING')
    // Quien no tiene línea cargada acompaña a producción: dejarlo fuera de
    // ambos grupos lo volvería imposible de elegir.
    const production = ordered.filter((person) => person.linea !== 'GRATING')
    return [
      { label: 'Producción', members: production },
      { label: 'Grating', members: grating },
    ].filter((group) => group.members.length > 0)
  }, [people])

  const peopleOptions = useMemo<PickerOption[]>(
    () => peopleByLine.flatMap(({ label, members }) => members.map((person) => ({
      value: String(person.id),
      label: shortName(person.nombre),
      hint: person.codigo_trabajador || null,
      // El nombre completo sigue siendo buscable aunque se muestre corto.
      search: person.nombre,
      group: label,
    }))),
    [peopleByLine],
  )

  /** Lo registrado hoy por cada persona, para leerlo junto a su nombre. */
  const recordsByPerson = useMemo(() => {
    const portions = new Map<number, number>()
    for (const interval of day?.tramos || []) {
      for (const share of interval.imputaciones) {
        portions.set(share.registro_id, (portions.get(share.registro_id) || 0) + Number(share.horas))
      }
    }
    const grouped = new Map<number, typeof records>()
    for (const record of records) {
      const remaining = Math.max(0, Number(record.horas_trabajadas) - (portions.get(record.id) || 0))
      if (remaining < 0.0005) continue
      const key = record.personal?.id ?? 0
      grouped.set(key, [...(grouped.get(key) || []), { ...record, horas_trabajadas: remaining.toFixed(3) }])
    }
    return grouped
  }, [records, day?.tramos])

  function resetIntervalEdit() {
    setEditingInterval(null)
    setLotId('')
    setStructureIds([])
    setStartTime('')
    setEndTime('')
    setOvernight(false)
    pendingOperation.current = null
  }

  function changeDate(nextDate: string) {
    resetIntervalEdit()
    setPendingRemoval(null)
    setFormError(null)
    setConfirmation(null)
    setDesktopPersonRequest(undefined)
    setDesktopEntryOpen(false)
    setDate(nextDate)
  }

  useEffect(() => {
    if (editingInterval && !loading) startTimeRef.current?.focus()
  }, [editingInterval, loading])

  function editInterval(interval: LaborInterval) {
    if (dailyMode) openDesktopEntry()
    setIntervalMode(true)
    setEditingInterval(interval)
    setPersonId(String(interval.personal_id))
    setOrderId(interval.centro_costo ? `${COST_CENTRE_PREFIX}${interval.centro_costo}` : String(interval.ot_id))
    setProcessId(interval.proceso_id ? String(interval.proceso_id) : '')
    setStartTime(interval.hora_inicio)
    setEndTime(interval.hora_fin)
    setOvernight(interval.fin_dia_siguiente)
    setHourType(interval.tipo_hora || '')
    setLotId(interval.packing_list_id ? String(interval.packing_list_id) : '')
    setStructureIds(interval.estructura_ids || [])
    setFormError(null)
    setConfirmation(null)
  }

  function openDesktopEntry(trigger?: HTMLElement) {
    setDesktopEntryTrigger(trigger || (document.activeElement instanceof HTMLElement ? document.activeElement : null))
    setDesktopEntryOpen(true)
  }

  function closeDesktopEntry() {
    if (saving) return
    setDesktopEntryOpen(false)
    if (editingInterval) resetIntervalEdit()
  }

  function removeDesktopInterval(interval: LaborInterval, button: HTMLButtonElement) {
    setRemovalError(null)
    setPendingRemoval({
      id: interval.id, horas: laborHoursLabel(Number(interval.horas)),
      persona: people.find(person => person.id === interval.personal_id)?.nombre || records.find(record => record.personal?.id === interval.personal_id)?.personal?.nombre || 'esta persona',
      destino: interval.centro_costo ? centreNames.get(interval.centro_costo) || interval.centro_costo : interval.ot_id === null ? 'el destino sin asignar' : `la OT ${orderNames.get(interval.ot_id) || interval.ot_id}`,
      proceso: processes.find(process => process.id === interval.proceso_id)?.nombre || records.find(record => record.proceso_id === interval.proceso_id)?.proceso_nombre || null,
      returnFocus: button, interval, operationKey: crypto.randomUUID(),
    })
  }

  function removeDesktopRecord(record: LaborRecord, button: HTMLButtonElement) {
    setRemovalError(null)
    setPendingRemoval({
      id: record.id, horas: laborHoursLabel(Number(record.horas_trabajadas)),
      persona: record.personal?.nombre || 'esta persona',
      destino: record.centro_costo ? centreNames.get(record.centro_costo) || record.centro_costo : record.ot_id === null ? 'el destino sin asignar' : `la OT ${orderNames.get(record.ot_id) || record.ot_id}`,
      proceso: record.proceso_nombre, returnFocus: button,
      ...(roster?.supports_intervals ? { operationKey: crypto.randomUUID(),
        totalHours: records.find(row => row.id === record.id)!.horas_trabajadas,
        balanceHours: record.horas_trabajadas } : {}),
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving || removingId !== null) return
    setFormError(null)
    setConfirmation(null)
    const toCostCentre = orderId.startsWith(COST_CENTRE_PREFIX)
    if (intervalMode && (!startTime || !endTime || !duration)) {
      setFormError('Completa desde y hasta. El tramo debe durar más de cero y como máximo 16 horas.')
      return
    }
    if (editingInterval && Number(personId) !== editingInterval.personal_id) {
      setFormError('La corrección conserva al trabajador. Cancela para registrar un tramo de otra persona.')
      return
    }
    if (!personId || !orderId || (!toCostCentre && !processId) || !entryHours) {
      setFormError('Completa trabajador, OT, proceso y horas.')
      return
    }
    const numeric = Number(entryHours)
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > MAX_HOURS) {
      setFormError(`Las horas deben estar entre 0.5 y ${MAX_HOURS}.`)
      return
    }
    setSaving(true)
    try {
      const base = {
        personal_id: Number(personId),
        ...(costCentre
          ? { centro_costo: costCentre }
          : { ot_id: Number(orderId), proceso_id: Number(processId) }),
        fecha_trabajo: date,
        horas_trabajadas: entryHours,
        ...(hourType ? { tipo_hora: hourType } : {}),
        ...(editingInterval?.nota ? { nota: editingInterval.nota } : {}),
      }
      const signature = JSON.stringify([base, intervalMode, normalizeClock(startTime), normalizeClock(endTime), overnight, lotId, structureIds, editingInterval?.id, editingInterval?.version])
      if (pendingOperation.current?.signature !== signature) {
        pendingOperation.current = { signature, key: crypto.randomUUID() }
      }
      const key = pendingOperation.current.key
      if (intervalMode) {
        const payload = { ...base, idempotency_key: key, hora_inicio: normalizeClock(startTime)!, hora_fin: normalizeClock(endTime)!, fin_dia_siguiente: overnight,
          ...(roster?.supports_labor_scope ? { estructura_ids: costCentre ? [] : structureIds } : {}),
          ...(roster?.supports_labor_lots ? { packing_list_id: !costCentre && lotId ? Number(lotId) : null } : {}) }
        if (editingInterval) await updateLaborInterval(editingInterval.id, { ...payload, version: editingInterval.version })
        else await createLaborInterval(payload)
      } else {
        await createLaborRecord({ ...base, ...(roster?.supports_intervals ? { idempotency_key: key } : {}) })
      }
      const person = people.find((item) => item.id === Number(personId))
      const detail = hourType === 'H.S.' ? ' como horas extra'
        : hourType === 'JORNAL' ? ' como jornal'
          : split && split.overtime > 0
            ? ` (${entryHoursLabel(String(split.regular))} de jornal y ${entryHoursLabel(String(split.overtime))} extra)`
            : ''
      setConfirmation(
        costCentre
          ? `Se guardaron ${entryHoursLabel(entryHours)} de ${person?.nombre || 'la persona'} en ${centreNames.get(costCentre) || costCentre}${detail}.`
          : `Se guardaron ${entryHoursLabel(entryHours)} de ${person?.nombre || 'la persona'} en la OT ${destinationName}${detail}.`,
      )
      // La persona sigue elegida: casi siempre tiene otra OT ese mismo día.
      setOrderId('')
      setProcessId('')
      setHours('')
      setLotId('')
      resetIntervalEdit()
      if (dailyMode) setDesktopEntryOpen(false)
      orderRef.current?.focus()
      // A confirmed write is never retried merely because reloading failed.
      try {
        await loadDay(date)
        await loadDifferences(date)
      } catch {
        setFormError('Las horas se guardaron, pero no se pudo actualizar la lista. Recarga el día para revisarlas.')
      }
    } catch (reason) {
      setFormError(
        reason instanceof ApiClientError
          ? reason.message
          : 'No se pudo guardar. Inténtalo nuevamente.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: number) {
    setRemovingId(id)
    setRemovalError(null)
    try {
      if (pendingRemoval?.interval) {
        await removeLaborInterval(id, pendingRemoval.interval.version, pendingRemoval.operationKey!)
      } else if (pendingRemoval?.totalHours && pendingRemoval.balanceHours) {
        await removeUnallocatedLabor(id, pendingRemoval.totalHours, pendingRemoval.balanceHours, pendingRemoval.operationKey!)
      } else {
        await removeLaborRecord(id)
      }
      setConfirmation('Se quitó el registro.')
      setPendingRemoval(null)
      if (editingInterval?.id === pendingRemoval?.interval?.id) resetIntervalEdit()
      try {
        await loadDay(date)
        await loadDifferences(date)
      } catch {
        setFormError('Se quitó el registro, pero no se pudo actualizar la lista. Recarga el día para revisarlo.')
      }
    } catch (reason) {
      setRemovalError(
        reason instanceof ApiClientError ? reason.message : 'No se pudo quitar el registro.',
      )
    } finally {
      setRemovingId(null)
    }
  }

  if (loading) return <LoadingState label="Cargando el tareo del día" />
  if (loadError) return <ErrorState message={loadError.message} retry={reload} />

  const isToday = date === today

  return <div className={`page-stack labor-page${isDesktop ? ' labor-page--desktop' : dailyMode ? ' labor-page--compact' : ''}`}>
    <header className="labor-header">
      <div className="labor-header__title">
        <h1 className="page-title">Tareo de producción</h1>
        <p className="page-subtitle">{dailyMode ? 'Registra y revisa la jornada de cada trabajador.' : moduleDescription('/labor')}</p>
        {roster?.supports_photo_inbox && canViewPhotos && <a href="/labor/photos" className="button button--secondary photo-inbox-link">Fotografías de planta</a>}
      </div>
      <div className="labor-header__actions">
      <div className="labor-day" role="group" aria-label="Día del tareo">
        {!dailyMode && <><button type="button" className="labor-day__step" aria-label="Día anterior" title="Día anterior" disabled={saving || removingId !== null} onClick={() => changeDate(shiftDay(date, -1))}>
          <Icon name="chevronLeft" />
        </button>
        <span className="labor-day__label">{readableDay(date)}</span></>}
          <input className="labor-day__current"
            type="date"
            value={date}
            max={today}
            aria-label="Día del tareo"
            disabled={saving || removingId !== null}
            onInput={(event) => changeDate(event.currentTarget.value || today)}
            onChange={(event) => changeDate(event.target.value || today)}
          />
        {!dailyMode && <button
          type="button"
          className="labor-day__step"
          aria-label="Día siguiente"
          title="Día siguiente"
          onClick={() => changeDate(shiftDay(date, 1))}
          disabled={date >= today || saving || removingId !== null}
        >
          <Icon name="chevron" />
        </button>}
        {!isToday && <button type="button" className="button button--secondary labor-day__today" disabled={saving || removingId !== null} onClick={() => changeDate(today)}>Hoy</button>}
      </div>
      {dailyMode && canManage && <button type="button" className="button button--primary" disabled={saving || removingId !== null} onClick={event => openDesktopEntry(event.currentTarget)}><Icon name="add" size={16} />Registrar tareo</button>}
      </div>
    </header>

    <div className={`labor-workspace${isDesktop ? ' labor-desktop-workspace' : ''}`} data-section={dailyMode ? desktopSection : undefined}>
    {dailyMode && roster && <LaborDesktopNavigation section={desktopSection} differences={canAudit && differences ? differences.total : null} disabled={saving || removingId !== null}
      onHours={() => setDesktopSection('hours')} onDifferences={() => setDesktopSection('differences')} />}
    <div className={`labor-workspace-content${isDesktop ? ' labor-desktop-content' : ''}`}>
    {canManage && roster?.supports_intervals && <LaborEntryPanel desktop={dailyMode} open={desktopEntryOpen && !editingInterval} busy={saving} title="Registrar horas" date={date} returnFocus={desktopEntryTrigger} onClose={closeDesktopEntry}>
    <LaborBulkEntry key={date} roster={roster} date={date} initialOrder={initialOrderId} requestedPerson={desktopPersonRequest} day={day} floating={dailyMode} guided={!isDesktop} onClose={closeDesktopEntry} hidden={Boolean(editingInterval)} disabled={removingId !== null} onBusyChange={setSaving} onSaved={() => {
      setConfirmation(null)
      setDesktopPersonRequest(undefined)
      if (dailyMode) setDesktopEntryOpen(false)
      reload()
    }} /></LaborEntryPanel>}
    {confirmation && roster?.supports_intervals && !editingInterval && <p className="labor-message is-ok" role="status">{confirmation}</p>}
    <div className={`labor-layout${canManage && (!roster?.supports_intervals || editingInterval) ? '' : ' is-single'}`}>
    {canManage && (!roster?.supports_intervals || editingInterval) && <LaborEntryPanel desktop={dailyMode} open={desktopEntryOpen} busy={saving} title={editingInterval ? 'Corregir tramo' : 'Registrar horas'} date={date} returnFocus={desktopEntryTrigger} onClose={closeDesktopEntry}><form className="surface labor-form" onSubmit={submit} noValidate>
      <header className="labor-form__head" hidden={dailyMode}>
        <h2>{editingInterval ? 'Corregir tramo' : 'Agregar horas'}</h2>
        <p>Quién, en qué OT, en qué proceso y cuántas horas.</p>
      </header>

      <fieldset className="labor-form__body" disabled={saving || removingId !== null} style={{ border: 0, margin: 0, minWidth: 0 }}>
      {/* Producción arriba y Grating abajo: la línea de pisos apoya de vez en
          cuando, y mezclarla obligaba a leer cincuenta nombres para encontrar
          a los de todos los días. */}
      {editingInterval ? <div className="labor-field">
        <StepLabel n="1">Trabajador</StepLabel>
        <strong>{selectedPerson?.nombre || `Trabajador ${editingInterval.personal_id}`}</strong>
      </div> : <SearchablePicker
        id="labor-person"
        step="1"
        label="Trabajador"
        placeholder="Elige a la persona"
        searchLabel="Escribe el nombre o el código"
        emptyLabel="Nadie con ese nombre ni ese código."
        value={personId}
        onChange={setPersonId}
        options={peopleOptions}
      />}

      <SearchablePicker
        ref={orderRef}
        id="labor-order"
        step="2"
        label="Orden de trabajo"
        placeholder="Elige la OT"
        searchLabel="Escribe el número o el cliente"
        emptyLabel="Ninguna OT con ese número ni ese cliente."
        value={orderId}
        onChange={(value) => { setOrderId(value); setLotId(''); setStructureIds([]) }}
        options={orderOptions}
      />

      {!costCentre && <label className="labor-field">
        <StepLabel n="3">Proceso</StepLabel>
        <span className="labor-select">
        <select value={processId} onChange={(event) => setProcessId(event.target.value)}>
          <option value="">Elige el proceso</option>
          {suggestedProcesses.length > 0 && <optgroup label={`Por su puesto (${selectedPerson?.puesto_principal?.nombre || 'puesto'})`}>
            {suggestedProcesses.map((process) => (
              <option key={process.id} value={process.id}>{process.nombre}</option>
            ))}
          </optgroup>}
          {suggestedProcesses.length > 0
            ? <optgroup label="Otros procesos">
              {otherProcesses.map((process) => (
                <option key={process.id} value={process.id}>{process.nombre}</option>
              ))}
            </optgroup>
            : processes.map((process) => (
              <option key={process.id} value={process.id}>{process.nombre}</option>
            ))}
        </select>
        <Icon name="chevronDown" />
        </span>
      </label>}

      {roster?.supports_intervals && <div className="labor-segmented" role="group" aria-label="Forma de registrar el trabajo">
        <button type="button" aria-pressed={!intervalMode} className={!intervalMode ? 'is-active' : undefined}
          disabled={Boolean(editingInterval)} onClick={() => setIntervalMode(false)}>Cantidad de horas</button>
        <button type="button" aria-pressed={intervalMode} className={intervalMode ? 'is-active' : undefined}
          onClick={() => setIntervalMode(true)}>Desde y hasta</button>
      </div>}

      {intervalMode && <fieldset className="labor-interval">
        <legend>Horario de planta</legend>
        <div className="labor-interval__clocks">
          <ClockField ref={startTimeRef} label="Desde" value={startTime} onChange={setStartTime} />
          <ClockField label="Hasta" placeholder="16:00" value={endTime} onChange={setEndTime} />
        </div>
        <label className="labor-interval__overnight"><input type="checkbox" checked={overnight} onChange={(event) => setOvernight(event.target.checked)} /> Termina al día siguiente</label>
        <p>Separa los descansos y cada cambio de OT o proceso en tramos distintos. Las horas se suman al tareo del día.</p>
        {!costCentre && roster?.supports_labor_scope && orderId && <LaborScopePicker roster={roster} order={orderId} selected={structureIds} historical={editingInterval?.estructuras} onChange={(ids) => { setStructureIds(ids); setLotId('') }} />}
        {!costCentre && roster?.supports_labor_lots && <label className="labor-field">Lote / Packing List (opcional)<select value={lotId} onChange={(event) => setLotId(event.target.value)}><option value="">Sin vincular; definir después</option>{matchingLots(roster, orderId, structureIds).map((lot) => <option key={lot.id} value={lot.id}>{lot.nombre}{lot.site ? ` · ${lot.site}` : ''}</option>)}</select><span>{structureIds.length ? 'Se muestran los lotes que cubren las estructuras elegidas. Puedes guardar solo el vínculo con Alcance.' : 'Si conoces el lote, selecciónalo. También puedes guardar por OT y proceso o identificar la estructura de Alcance.'}</span></label>}
      </fieldset>}

      <div className="labor-field labor-hours">
        <StepLabel id="labor-hours-label" n={costCentre ? '3' : '4'}>Horas</StepLabel>
        {intervalMode ? <p className="labor-interval__duration" aria-live="polite">
          {duration ? <strong>{intervalHoursLabel(duration)}</strong> : 'Completa el horario para calcular las horas.'}
        </p> : <><div className="labor-hours__row">
          <button
            type="button"
            className="labor-hours__step"
            aria-label="Quitar una hora"
            onClick={() => setHours((value) => String(Math.max(0, (Number(value) || 0) - 1)))}
          ><span aria-hidden="true">−</span></button>
          <div className="labor-hours__input">
            <input
              type="number"
              inputMode="decimal"
              min="0.5"
              max={MAX_HOURS}
              step="0.5"
              value={hours}
              placeholder="0"
              aria-labelledby="labor-hours-label"
              onChange={(event) => setHours(event.target.value)}
            />
            <span aria-hidden="true">h</span>
          </div>
          <button
            type="button"
            className="labor-hours__step"
            aria-label="Agregar una hora"
            onClick={() => setHours((value) => String(Math.min(MAX_HOURS, (Number(value) || 0) + 1)))}
          ><span aria-hidden="true">+</span></button>
        </div>
        <div className="labor-segmented labor-hours__quick" role="group" aria-label="Atajos de horas">
          {QUICK_HOURS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={hours === value}
              className={hours === value ? 'is-active' : undefined}
              onClick={() => setHours(value)}
            >{value} h</button>
          ))}
        </div>
        </>}
        {/* Normalmente el tipo se calcula y se anuncia. El botón de horas
            extra existe para la segunda vuelta del día, cuando las extra se
            completan y el reparto automático las tomaría por jornada. */}
        <div className="labor-type">
          <span className="labor-type__label" id="labor-type-label">Tipo de hora</span>
          <div className="labor-segmented" role="group" aria-labelledby="labor-type-label">
            <button
              type="button"
              className={hourType === '' ? 'is-active' : undefined}
              aria-pressed={hourType === ''}
              onClick={() => setHourType('')}
            >Jornada normal</button>
            <button
              type="button"
              className={hourType === 'H.S.' ? 'is-active' : undefined}
              aria-pressed={hourType === 'H.S.'}
              onClick={() => setHourType('H.S.')}
            >Horas extra (H.S.)</button>
          </div>
        </div>
        {hourType === 'H.S.' && <p className="labor-split" aria-live="polite">
          Se guardarán <strong>{entryHours ? entryHoursLabel(entryHours) : 'las horas'}</strong> como
          horas extra, sin tocar su jornada.
        </p>}
        {split && <p className="labor-split" aria-live="polite">
          {split.overtime > 0
            ? <>Se guardarán <strong>{entryHoursLabel(String(split.regular))}</strong> de jornal y <strong>{entryHoursLabel(String(split.overtime))}</strong> como horas extra.</>
            : <>Se guardarán <strong>{entryHoursLabel(String(split.regular))}</strong> de jornal. Quedan {entryHoursLabel(String(JORNAL_HOURS_PER_DAY - shiftUsed - split.regular))} de jornada.</>}
        </p>}
      </div>
      </fieldset>

      <footer className="labor-form__foot">
        {formError && <p className="labor-message is-error" role="alert">{formError}</p>}
        {confirmation && !formError && <p className="labor-message is-ok" role="status">{confirmation}</p>}
        <button type="submit" className="button button--primary labor-save" disabled={saving || removingId !== null}>
          {saving ? 'Guardando…' : editingInterval ? 'Guardar corrección' : 'Guardar horas'}
        </button>
        {editingInterval && <button type="button" className="button button--secondary" disabled={saving} onClick={dailyMode ? closeDesktopEntry : resetIntervalEdit}>Cancelar corrección</button>}
        {dailyMode && !editingInterval && <button type="button" className="button button--secondary" disabled={saving} onClick={closeDesktopEntry}>Cerrar</button>}
      </footer>
    </form></LaborEntryPanel>}

    <div className="labor-side">
    {dailyMode ? desktopSection === 'hours' && roster && day && <LaborDesktopRecords key={date} roster={roster} day={day} lineFilters={!isDesktop} residualRecords={[...recordsByPerson.values()].flat()}
      canManage={canManage} disabled={saving || removingId !== null} onRegister={id => {
        resetIntervalEdit()
        if (roster.supports_intervals) setDesktopPersonRequest(current => ({ id: String(id), requestId: (current?.requestId || 0) + 1 }))
        else setPersonId(String(id))
        openDesktopEntry()
      }} onEdit={editInterval} onRemoveInterval={removeDesktopInterval} onRemoveRecord={removeDesktopRecord} /> : <section className="surface labor-list">
      <header className="labor-list__head">
        <div>
          <h2>Registrado este día</h2>
          <p>
            <strong>{hoursLabel(String(dayHours))}</strong> · {plural(totals.length, 'persona', 'personas')} · {plural(records.length, 'registro', 'registros')}
            {pending > 0 && <em> · {pending} sin valorizar</em>}
          </p>
        </div>
        {/* Lo que falta es tan importante como lo cargado: es la señal de que
            el recorrido de las 4 p.m. quedó a medias. */}
        {canManage && pendingPeople > 0 && <p className="labor-pending">
          {pendingPeople === 1 ? 'Falta' : 'Faltan'} {plural(pendingPeople, 'persona', 'personas')} por registrar.
        </p>}
      </header>

      {records.length === 0
        ? <EmptyState icon={null} title="Todavía no hay horas registradas" message="Agrega las horas de cada trabajador al cerrar el turno." />
        : <ul className="labor-people">
          {totals.map((total) => (
            <li key={total.personal_id}>
              <div className="labor-person">
                <strong>{total.nombre}</strong>
                <span className="labor-person__total">{hoursLabel(total.horas)}</span>
              </div>
              <ul className="labor-entries">
                {intervals.filter((interval) => interval.personal_id === total.personal_id).map((interval) => (
                  <li key={`interval-${interval.id}`} className="labor-entry--interval">
                    <span className="labor-entry__ot">{interval.centro_costo || orderNames.get(interval.ot_id || 0) || 'OT'}</span>
                    <span className="labor-entry__process">
                      {processes.find((process) => process.id === interval.proceso_id)?.nombre || centreNames.get(interval.centro_costo || '') || 'Sin proceso'}
                      <small>{interval.hora_inicio}–{interval.hora_fin}{interval.fin_dia_siguiente ? ' · día siguiente' : ''}</small>
                      {interval.packing_list_nombre && <small>Lote: {interval.packing_list_nombre}</small>}
                      {interval.estructuras?.map((row) => <small key={row.id}>{scopeLabel(row)} · Sub-OT: {row.sub_ot || 'Sin Sub-OT'} · Tipo: {row.tipo || 'Pendiente'}</small>)}
                    </span>
                    <span className="labor-entry__hours">{intervalHoursLabel(interval.horas)}{interval.tipo_hora === 'H.S.' && <em> extra</em>}</span>
                    {canManage && <span className="labor-entry__actions">
                      <button type="button" className="labor-entry__remove labor-entry__edit" disabled={saving || removingId !== null}
                        aria-label={`Corregir tramo de ${interval.hora_inicio} a ${interval.hora_fin}`} onClick={() => editInterval(interval)}>Corregir</button>
                      <button type="button" className="labor-entry__remove" disabled={saving || removingId !== null}
                        aria-label={`Quitar tramo de ${interval.hora_inicio} a ${interval.hora_fin}`} onClick={(event) => {
                          setRemovalError(null)
                          setPendingRemoval({
                            id: interval.id, horas: intervalHoursLabel(interval.horas), persona: total.nombre || 'esta persona',
                            destino: interval.centro_costo ? centreNames.get(interval.centro_costo) || interval.centro_costo : `la OT ${orderNames.get(interval.ot_id || 0) || ''}`,
                            proceso: processes.find((process) => process.id === interval.proceso_id)?.nombre || null,
                            returnFocus: event.currentTarget, interval, operationKey: crypto.randomUUID(),
                          })
                        }}>Quitar</button>
                    </span>}
                  </li>
                ))}
                {(recordsByPerson.get(total.personal_id) || []).map((record) => (
                  <li key={record.id}>
                    <span className="labor-entry__ot">
                      {record.centro_costo || orderNames.get(record.ot_id || 0) || 'OT'}
                    </span>
                    <span className="labor-entry__process">
                      {record.centro_costo
                        ? centreNames.get(record.centro_costo) || 'Sin OT'
                        : record.proceso_nombre || 'Sin proceso'}
                    </span>
                    <span className="labor-entry__hours">
                      {hoursLabel(record.horas_trabajadas)}
                      {record.tipo_hora === 'H.S.' && <em> extra</em>}
                    </span>
                    {canManage && <button
                      type="button"
                      className="labor-entry__remove"
                      disabled={saving || removingId !== null}
                      onClick={(event) => {
                        setRemovalError(null)
                        setPendingRemoval({
                          id: record.id,
                          horas: hoursLabel(record.horas_trabajadas),
                          persona: total.nombre || 'esta persona',
                          destino: record.centro_costo
                            ? (centreNames.get(record.centro_costo) || record.centro_costo)
                            : `la OT ${orderNames.get(record.ot_id || 0) || ''}`,
                          proceso: record.proceso_nombre,
                          returnFocus: event.currentTarget,
                          ...(roster?.supports_intervals ? {
                            operationKey: crypto.randomUUID(),
                            totalHours: records.find((row) => row.id === record.id)!.horas_trabajadas,
                            balanceHours: record.horas_trabajadas,
                          } : {}),
                        })
                      }}
                    >Quitar</button>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>}
    </section>}

    {dailyMode && canAudit && desktopSection === 'differences' && !differences && <section className="surface labor-alerts"><EmptyState icon={null} title="No se pudieron consultar las diferencias" message="Puedes revisar las horas registradas y volver a intentar al recargar la página." /></section>}
    {canAudit && differences && (dailyMode ? desktopSection === 'differences' : differences.total > 0) && <section className="surface labor-alerts">
      <header>
        <h2>Diferencias del día</h2>
        <p>Son avisos para revisar, no impiden registrar ni cerrar el día.</p>
      </header>
      {differences.total === 0 && <EmptyState icon={null} title="Sin diferencias por revisar" message="No hay avisos para el día seleccionado." />}
      <ul>
        {differences.trabajo_sin_tareo.map((row) => (
          <li key={`sin-tareo-${row.nombre}`}>
            <strong>{row.nombre}</strong>
            <span>{row.motivo}</span>
          </li>
        ))}
        {differences.horas_sin_asignacion.map((row) => (
          <li key={`sin-asignacion-${row.nombre}-${row.ot}`}>
            <strong>{row.nombre} · OT {row.ot}</strong>
            <span>{row.motivo}</span>
          </li>
        ))}
        {differences.sesiones_abiertas.map((row, index) => (
          <li key={`sesion-${index}`}>
            <strong>{row.nombre} · OT {row.ot}</strong>
            <span>{row.motivo} Lleva {row.horas_abierta} h abierta.</span>
          </li>
        ))}
        {differences.horas_en_ot_cerrada.map((row) => (
          <li key={`cerrada-${row.ot}`}>
            <strong>OT {row.ot}</strong>
            <span>{row.motivo}</span>
          </li>
        ))}
      </ul>
    </section>}
    </div>
    </div>
    </div>
    </div>

    {pendingRemoval && <Modal
      onClose={() => setPendingRemoval(null)}
      returnFocus={pendingRemoval.returnFocus}
      busy={removingId === pendingRemoval.id}
      labelledBy="labor-remove-title"
      dialogClassName="labor-confirm"
    >
      <header className="workspace-modal__header">
        <h2 id="labor-remove-title">Quitar horas</h2>
        <button
          type="button"
          className="icon-button"
          onClick={() => setPendingRemoval(null)}
          aria-label="Cerrar"
        ><Icon name="close" /></button>
      </header>
      <div className="workspace-modal__body">
        <p>
          Se quitarán <strong>{pendingRemoval.horas}</strong> de{' '}
          <strong>{pendingRemoval.persona}</strong> en {pendingRemoval.destino}
          {pendingRemoval.proceso ? `, proceso ${pendingRemoval.proceso}` : ''}.
        </p>
        <p className="labor-confirm__consequence">
          Esas horas dejan de contar para la OT y para su costo. El registro no
          se borra del historial, pero volver a cargarlas es registrarlas de
          nuevo.
        </p>
        {removalError && <p className="labor-confirm__error" role="alert">
          {removalError}
        </p>}
      </div>
      <footer className="workspace-modal__footer">
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setPendingRemoval(null)}
          disabled={removingId === pendingRemoval.id}
        >Cancelar</button>
        <button
          type="button"
          className="button button--danger"
          onClick={() => remove(pendingRemoval.id)}
          disabled={removingId === pendingRemoval.id}
        >{removingId === pendingRemoval.id ? 'Quitando…' : 'Quitar horas'}</button>
      </footer>
    </Modal>}
  </div>
}
