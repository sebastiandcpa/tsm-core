import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { businessDayKey } from '../../shared/businessTime'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/PageState'
import {
  createLaborRecord, getLaborDay, getLaborDifferences, getLaborRoster, removeLaborRecord,
  JORNAL_HOURS_PER_DAY, LABOR_AUDIT_PERMISSION, LABOR_MANAGE_PERMISSION,
  type HourType, type LaborDay, type LaborDifferences, type LaborRoster,
} from './api'
import { suggestedProcessIds } from './processSuggestion'
import { SearchablePicker, type PickerOption } from './SearchablePicker'
import './labor.css'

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

function hoursLabel(value: string): string {
  const hours = Number(value)
  if (!Number.isFinite(hours)) return `${value} h`
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`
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

export function LaborPage() {
  const canManage = useCan(LABOR_MANAGE_PERMISSION)
  const canAudit = useCan(LABOR_AUDIT_PERMISSION)
  const today = businessDayKey(new Date()) || ''
  const [date, setDate] = useState(today)
  const [roster, setRoster] = useState<LaborRoster | null>(null)
  const [day, setDay] = useState<LaborDay | null>(null)
  const [differences, setDifferences] = useState<LaborDifferences | null>(null)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)

  const [personId, setPersonId] = useState('')
  const [orderId, setOrderId] = useState('')
  const [processId, setProcessId] = useState('')
  const [hours, setHours] = useState('')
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
    return getLaborDifferences(key, signal).then(setDifferences).catch(() => {})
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
    return records
      .filter((record) => record.personal?.id === Number(personId) && record.tipo_hora === 'JORNAL')
      .reduce((sum, record) => sum + Number(record.horas_trabajadas || 0), 0)
  }, [personId, records])

  /* Cómo se guardarán las horas escritas: jornada primero, extras después.
     Se muestra antes de guardar para que nadie tenga que marcarlo a mano. */
  const split = useMemo(() => {
    const typed = Number(hours)
    if (hourType || !personId || !Number.isFinite(typed) || typed <= 0) return null
    const regular = Math.max(0, Math.min(typed, JORNAL_HOURS_PER_DAY - shiftUsed))
    return { regular, overtime: typed - regular }
  }, [hourType, hours, personId, shiftUsed])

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

  /* La lista llega ya ordenada por línea; aquí sólo se corta en grupos para
     que el título se vea. Un grupo vacío no se dibuja. */
  const peopleByLine = useMemo(() => {
    const grating = people.filter((person) => person.linea === 'GRATING')
    // Quien no tiene línea cargada acompaña a producción: dejarlo fuera de
    // ambos grupos lo volvería imposible de elegir.
    const production = people.filter((person) => person.linea !== 'GRATING')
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
    const grouped = new Map<number, typeof records>()
    for (const record of records) {
      const key = record.personal?.id ?? 0
      grouped.set(key, [...(grouped.get(key) || []), record])
    }
    return grouped
  }, [records])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    setConfirmation(null)
    const toCostCentre = orderId.startsWith(COST_CENTRE_PREFIX)
    if (!personId || !orderId || (!toCostCentre && !processId) || !hours) {
      setFormError('Completa trabajador, OT, proceso y horas.')
      return
    }
    const numeric = Number(hours)
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > MAX_HOURS) {
      setFormError(`Las horas deben estar entre 0.5 y ${MAX_HOURS}.`)
      return
    }
    setSaving(true)
    try {
      await createLaborRecord({
        personal_id: Number(personId),
        ...(costCentre
          ? { centro_costo: costCentre }
          : { ot_id: Number(orderId), proceso_id: Number(processId) }),
        fecha_trabajo: date,
        horas_trabajadas: hours,
        ...(hourType ? { tipo_hora: hourType } : {}),
      })
      await loadDay(date)
      await loadDifferences(date)
      const person = people.find((item) => item.id === Number(personId))
      const detail = hourType === 'H.S.' ? ' como horas extra'
        : hourType === 'JORNAL' ? ' como jornal'
          : split && split.overtime > 0
            ? ` (${hoursLabel(String(split.regular))} de jornal y ${hoursLabel(String(split.overtime))} extra)`
            : ''
      setConfirmation(
        costCentre
          ? `Se guardaron ${hoursLabel(hours)} de ${person?.nombre || 'la persona'} en ${centreNames.get(costCentre) || costCentre}${detail}.`
          : `Se guardaron ${hoursLabel(hours)} de ${person?.nombre || 'la persona'} en la OT ${destinationName}${detail}.`,
      )
      // La persona sigue elegida: casi siempre tiene otra OT ese mismo día.
      setOrderId('')
      setProcessId('')
      setHours('')
      orderRef.current?.focus()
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
      await removeLaborRecord(id)
      await loadDay(date)
      await loadDifferences(date)
      setConfirmation('Se quitó el registro.')
      setPendingRemoval(null)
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

  return <div className="page-stack labor-page">
    <header className="labor-day">
      <button type="button" className="button button--secondary labor-day__step" onClick={() => setDate(shiftDay(date, -1))}>
        <Icon name="chevronLeft" /> Día anterior
      </button>
      <div className="labor-day__current">
        <strong>{readableDay(date)}</strong>
        <input
          type="date"
          value={date}
          max={today}
          aria-label="Día del tareo"
          onChange={(event) => setDate(event.target.value || today)}
        />
      </div>
      <button
        type="button"
        className="button button--secondary labor-day__step"
        onClick={() => setDate(shiftDay(date, 1))}
        disabled={date >= today}
      >
        Día siguiente <Icon name="forward" />
      </button>
    </header>

    {canManage && <form className="surface labor-form" onSubmit={submit} noValidate>
      <h2>Agregar horas</h2>

      {/* Producción arriba y Grating abajo: la línea de pisos apoya de vez en
          cuando, y mezclarla obligaba a leer cincuenta nombres para encontrar
          a los de todos los días. */}
      <SearchablePicker
        id="labor-person"
        label="1 · Trabajador"
        placeholder="Elige a la persona"
        searchLabel="Escribe el nombre o el código"
        emptyLabel="Nadie con ese nombre ni ese código."
        value={personId}
        onChange={setPersonId}
        options={peopleOptions}
      />

      <SearchablePicker
        ref={orderRef}
        id="labor-order"
        label="2 · Orden de trabajo"
        placeholder="Elige la OT"
        searchLabel="Escribe el número o el cliente"
        emptyLabel="Ninguna OT con ese número ni ese cliente."
        value={orderId}
        onChange={setOrderId}
        options={orderOptions}
      />

      {!costCentre && <label className="labor-field">
        <span>3 · Proceso</span>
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
      </label>}

      <div className="labor-field labor-hours">
        <span id="labor-hours-label">{costCentre ? '3' : '4'} · Horas</span>
        <div className="labor-hours__row">
          <button
            type="button"
            className="labor-hours__step"
            aria-label="Quitar una hora"
            onClick={() => setHours((value) => String(Math.max(0, (Number(value) || 0) - 1)))}
          >−</button>
          <input
            type="number"
            inputMode="decimal"
            min="0.5"
            max={MAX_HOURS}
            step="0.5"
            value={hours}
            aria-labelledby="labor-hours-label"
            onChange={(event) => setHours(event.target.value)}
          />
          <button
            type="button"
            className="labor-hours__step"
            aria-label="Agregar una hora"
            onClick={() => setHours((value) => String(Math.min(MAX_HOURS, (Number(value) || 0) + 1)))}
          >+</button>
        </div>
        {/* Normalmente el tipo se calcula y se anuncia. El botón de horas
            extra existe para la segunda vuelta del día, cuando las extra se
            completan y el reparto automático las tomaría por jornada. */}
        <div className="labor-type" role="group" aria-label="Tipo de hora">
          <button
            type="button"
            className={`labor-chip labor-chip--wide ${hourType === '' ? 'is-active' : ''}`}
            aria-pressed={hourType === ''}
            onClick={() => setHourType('')}
          >Jornada normal</button>
          <button
            type="button"
            className={`labor-chip labor-chip--wide ${hourType === 'H.S.' ? 'is-active' : ''}`}
            aria-pressed={hourType === 'H.S.'}
            onClick={() => setHourType('H.S.')}
          >Horas extra (H.S.)</button>
        </div>
        {hourType === 'H.S.' && <p className="labor-split" aria-live="polite">
          Se guardarán <strong>{hours ? hoursLabel(hours) : 'las horas'}</strong> como
          horas extra, sin tocar su jornada.
        </p>}
        {split && <p className="labor-split" aria-live="polite">
          {split.overtime > 0
            ? <>Se guardarán <strong>{hoursLabel(String(split.regular))}</strong> de jornal y <strong>{hoursLabel(String(split.overtime))}</strong> como horas extra.</>
            : <>Se guardarán <strong>{hoursLabel(String(split.regular))}</strong> de jornal. Quedan {hoursLabel(String(JORNAL_HOURS_PER_DAY - shiftUsed - split.regular))} de jornada.</>}
        </p>}
        <div className="labor-hours__quick">
          {QUICK_HOURS.map((value) => (
            <button
              key={value}
              type="button"
              className={`labor-chip ${hours === value ? 'is-active' : ''}`}
              onClick={() => setHours(value)}
            >{value} h</button>
          ))}
        </div>
      </div>

      {formError && <p className="labor-message is-error" role="alert">{formError}</p>}
      {confirmation && !formError && <p className="labor-message is-ok" role="status">{confirmation}</p>}

      <button type="submit" className="button button--primary labor-save" disabled={saving}>
        {saving ? 'Guardando…' : 'Guardar horas'}
      </button>
    </form>}

    <section className="surface labor-list">
      <header>
        <h2>Registrado este día</h2>
        <p>
          <strong>{hoursLabel(String(dayHours))}</strong> · {plural(totals.length, 'persona', 'personas')} · {plural(records.length, 'registro', 'registros')}
          {pending > 0 && <em> · {pending} sin valorizar</em>}
        </p>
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
                      disabled={removingId === record.id}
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
                        })
                      }}
                    >Quitar</button>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>}
    </section>

    {canAudit && differences && differences.total > 0 && <section className="surface labor-alerts">
      <header>
        <h2>Diferencias del día</h2>
        <p>Son avisos para revisar, no impiden registrar ni cerrar el día.</p>
      </header>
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
