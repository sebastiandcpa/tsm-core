import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'
import { createLaborBatch, getLaborDay, type LaborDay, type LaborRoster } from './api'
import { LaborScopePicker, matchingLots } from './LaborScopePicker'
import { suggestedProcessIds } from './processSuggestion'
import { SearchablePicker, type PickerOption } from './SearchablePicker'
import { ClockField, normalizeClock } from './ClockField'
import { workersByCode } from './workerOptions'

type Draft = { id: string; person: string; destination: string; process: string; hours: string; timed: boolean; start: string; end: string; overnight: boolean; lot: string; structures: number[]; hourType: '' | 'H.S.' }
const empty = (destination = ''): Draft => ({ id: crypto.randomUUID(), person: '', destination, process: '', hours: '', timed: true, start: '', end: '', overnight: false, lot: '', structures: [], hourType: '' })

function duration(row: Draft) {
  const start = normalizeClock(row.start)
  const end = normalizeClock(row.end)
  if (!start || !end) return null
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
  const elapsed = minutes(end) + (row.overnight ? 1440 : 0) - minutes(start)
  return elapsed > 0 && elapsed <= 16 * 60 ? (elapsed / 60).toFixed(3) : null
}
function hoursLabel(hours: number) {
  const minutes = Math.round(hours * 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}

export function LaborBulkEntry({ roster, date, initialOrder = '', requestedPerson, day, disabled = false, hidden = false, floating = false, guided = false, onClose, onBusyChange, onDirtyChange, onSaved }: {
  roster: LaborRoster; date: string; initialOrder?: string; requestedPerson?: { id: string; requestId: number }; day?: LaborDay | null; disabled?: boolean; hidden?: boolean; floating?: boolean; guided?: boolean; onClose?: () => void; onBusyChange?: (busy: boolean) => void; onDirtyChange?: (dirty: boolean) => void; onSaved: () => void
}) {
  const sectionId = useId()
  const [rows, setRows] = useState<Draft[]>(() => [empty(initialOrder)])
  const [opened, setOpened] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [step, setStep] = useState(0)
  const [activeRow, setActiveRow] = useState(0)
  const [openedPicker, setOpenedPicker] = useState<string | null>(null)
  const dirty = rows.length !== 1 || rows.some(row => Boolean(row.person || row.destination !== initialOrder
    || row.process || row.hours || !row.timed || row.start || row.end || row.overnight || row.lot || row.structures.length || row.hourType))
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  useEffect(() => () => { onDirtyChange?.(false) }, [onDirtyChange])
  function touchPicker(id: string) {
    return guided ? { persistent: true, closeOnSelect: !id.endsWith('-worker'), expanded: openedPicker === id, onExpandedChange: (open: boolean) => setOpenedPicker(current => open ? id : current === id ? null : current) } : {}
  }
  useEffect(() => { setOpenedPicker(null) }, [step, activeRow, guided, hidden])
  const guideTitle = useRef<HTMLHeadingElement>(null)
  const seenRequest = useRef<typeof requestedPerson>(undefined)
  const current = rows[Math.min(activeRow, rows.length - 1)]
  function missing(row: Draft, at: number) {
    if (at === 0 && !row.person) return 'Elige el trabajador para continuar.'
    if (at === 1 && !row.destination) return 'Elige una OT o una actividad sin OT.'
    if (at === 1 && !row.destination.startsWith('cc:') && !row.process) return 'Elige el proceso que realizó.'
    if (at === 2 && (row.timed ? !duration(row) : !(Number(row.hours) > 0 && Number(row.hours) <= 16))) return row.timed ? 'Completa Desde y Hasta. El tramo debe durar entre 1 minuto y 16 horas; si terminó al día siguiente, marca la casilla.' : 'Escribe una cantidad mayor a 0 y de hasta 16 horas.'
    return ''
  }
  function continueStep() {
    const problem = missing(current, step)
    setError(problem)
    if (!problem) setStep(step + 1)
  }
  function addRow() {
    const last = rows.at(-1)
    setRows([...rows, { ...empty(last?.destination || initialOrder), process: last?.process || '' }])
    setActiveRow(rows.length); setStep(0); setError('')
  }
  useEffect(() => {
    if (!guided) return
    guideTitle.current?.focus({ preventScroll: true })
    guideTitle.current?.closest('.labor-bulk')?.scrollTo?.({ top: 0 })
  }, [guided, step, activeRow])
  const pending = useRef<{ signature: string; key: string } | null>(null)
  const draftContext = useRef({ date, initialOrder })
  const workers = useMemo<PickerOption[]>(() => workersByCode(roster.personal).map((person) => ({
    value: String(person.id), label: `${person.codigo_trabajador ? `${person.codigo_trabajador} · ` : ''}${person.nombre}`,
    group: person.linea === 'GRATING' ? 'Grating' : 'Producción',
  })), [roster.personal])
  const destinations = useMemo<PickerOption[]>(() => [
    ...['En proceso', 'Otras OT'].flatMap((group) => roster.ots.filter((order) => order.en_proceso === (group === 'En proceso')).map((order) => ({
      value: String(order.id), label: `${order.ot}${order.cliente ? ` · ${order.cliente}` : ''}`, group,
    }))),
    ...roster.centros_costo.map((centre) => ({ value: `cc:${centre.codigo}`, label: centre.nombre, group: 'Sin OT' })),
  ], [roster.ots, roster.centros_costo])
  useEffect(() => {
    if (draftContext.current.date === date && draftContext.current.initialOrder === initialOrder) return
    draftContext.current = { date, initialOrder }
    setRows([empty(initialOrder)]); setOpened(new Set()); setError(''); setNotice(''); pending.current = null
    setActiveRow(0); setStep(0)
  }, [date, initialOrder])
  useEffect(() => {
    if (!requestedPerson) return
    setRows(current => {
      if (current.some(row => row.person === requestedPerson.id)) return current
      const available = current.findIndex(row => !row.person && !row.start && !row.end && !row.hours && !row.process && !row.lot && !row.structures.length)
      if (available >= 0) return current.map((row, index) => index === available ? { ...row, person: requestedPerson.id } : row)
      if (current.length >= 100) return current
      return [...current, { ...empty(initialOrder), person: requestedPerson.id }]
    })
  }, [requestedPerson, initialOrder])
  useEffect(() => {
    if (!guided || !requestedPerson || seenRequest.current === requestedPerson) return
    const index = rows.findIndex(row => row.person === requestedPerson.id)
    if (index < 0) return
    seenRequest.current = requestedPerson
    setActiveRow(index); setStep(0); setError('')
  }, [guided, requestedPerson, rows])
  function working(value: boolean) { setBusy(value); onBusyChange?.(value) }
  function update(index: number, patch: Partial<Draft>) {
    setRows((current) => current.map((row, i) => i === index ? { ...row, ...patch } : row))
    setNotice('')
  }
  function splitLabel(row: Draft, index: number) {
    const hours = Number(row.timed ? duration(row) : row.hours)
    if (!row.person || !hours || hours > 16) return ''
    if (row.hourType) return `${hoursLabel(hours)} extra`
    let regularUsed = (day?.registros || []).filter((record) => record.personal?.id === Number(row.person) && record.tipo_hora === 'JORNAL').reduce((sum, record) => sum + Number(record.horas_trabajadas), 0)
    for (const previous of rows.slice(0, index)) {
      if (previous.person === row.person && !previous.hourType) regularUsed += Math.min(Math.max(0, 8 - regularUsed), Math.max(0, Number(previous.timed ? duration(previous) : previous.hours)))
    }
    const regular = Math.min(Math.max(0, 8 - regularUsed), hours)
    return [regular > 0 ? `${hoursLabel(regular)} de jornal` : '', hours > regular ? `${hoursLabel(hours - regular)} extra` : ''].filter(Boolean).join(' · ')
  }
  async function previousCrew() {
    working(true); setError('')
    try {
      const [year, month, dayNumber] = date.split('-').map(Number)
      const previous = new Date(Date.UTC(year, month - 1, dayNumber - 1)).toISOString().slice(0, 10)
      const data = await getLaborDay(previous)
      const crew = new Map<string, Draft>()
      for (const record of data.registros) {
        if (!record.personal || !roster.personal.some((person) => person.id === record.personal?.id)) continue
        const destination = record.ot_id ? String(record.ot_id) : record.centro_costo ? `cc:${record.centro_costo}` : ''
        if (!destination || (record.ot_id && !roster.ots.some((order) => order.id === record.ot_id))) continue
        const key = `${record.personal.id}:${destination}:${record.proceso_id}`
        crew.set(key, { ...empty(destination), person: String(record.personal.id), process: record.proceso_id ? String(record.proceso_id) : '' })
      }
      if (!crew.size) { setNotice('No hay un equipo disponible del día anterior.'); return }
      setRows([...crew.values()].slice(0, 100)); setOpened(new Set())
      setActiveRow(0); if (guided) setStep(3)
      setNotice('Se copiaron personas y destinos. Completa las horas reales de este día antes de guardar.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo recuperar el equipo.') }
    finally { working(false) }
  }
  async function save() {
    if (busy || disabled) return
    setError(''); setNotice('')
    if (guided) {
      for (let index = 0; index < rows.length; index++) {
        for (let at = 0; at < 3; at++) {
          const problem = missing(rows[index], at)
          if (problem) { setActiveRow(index); setStep(at); setError(problem); return }
        }
      }
    }
    if (rows.some((row) => !row.person || !row.destination || (!row.destination.startsWith('cc:') && !row.process)
      || (row.timed ? !duration(row) : !(Number(row.hours) > 0 && Number(row.hours) <= 16)))) {
      setError('Completa trabajador, destino, proceso y horas u horario en cada fila. Revisa que cada registro tenga como máximo 16 horas.'); return
    }
    const payload = rows.map((row) => ({
      personal_id: Number(row.person),
      ...(row.destination.startsWith('cc:') ? { centro_costo: row.destination.slice(3) } : { ot_id: Number(row.destination), proceso_id: Number(row.process) }),
      ...(row.hourType ? { tipo_hora: row.hourType } : {}),
      ...(row.timed ? { hora_inicio: normalizeClock(row.start)!, hora_fin: normalizeClock(row.end)!, fin_dia_siguiente: row.overnight,
        ...(roster.supports_labor_scope ? { estructura_ids: row.structures } : {}),
        ...(row.lot ? { packing_list_id: Number(row.lot) } : {}) } : { horas_trabajadas: row.hours }),
    }))
    const signature = JSON.stringify([date, payload])
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() }
    working(true)
    try {
      await createLaborBatch(date, payload, pending.current.key)
      setRows([empty(initialOrder)]); setOpened(new Set()); pending.current = null
      setActiveRow(0); setStep(0)
      setNotice('Tareo guardado. Las horas se contabilizaron una sola vez.')
      onSaved()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el tareo.') }
    finally { working(false) }
  }
  return <section className={`surface labor-bulk${floating ? ' labor-bulk--floating' : ''}${guided ? ' labor-bulk--guided' : ''}`} aria-label={floating ? 'Datos del registro de horas' : undefined} aria-labelledby={floating ? undefined : `${sectionId}-title`} hidden={hidden}>
    <header className="labor-bulk__head" hidden={floating}>
      <div><h2 id={`${sectionId}-title`}>Registrar tareo</h2><p>Elige trabajador, destino y proceso. Indica de qué hora a qué hora trabajó. Registra cada tramo por separado, sin incluir descansos.</p></div>
    </header>
    <form onSubmit={(event) => { event.preventDefault(); if (guided && step < 3) continueStep(); else void save() }}>
    <fieldset disabled={busy || disabled}>
      {guided && <div className="labor-guide">
        <progress className="labor-guide__progress" aria-label="Avance del registro" value={step + 1} max={4} />
        <h3 ref={guideTitle} tabIndex={-1}>{['¿Quién trabajó?', '¿Qué trabajo realizó?', '¿De qué hora a qué hora?', 'Revisa antes de guardar'][step]}</h3>
        <p>{step === 0 ? 'Busca por nombre o código y elige una persona.' : step === 1 ? 'Elige la orden y el proceso. Para otro trabajo, busca una actividad sin OT.' : step === 2 ? 'Escribe la hora en números: 0700 significa 7 de la mañana. Separa los descansos en otro registro.' : 'Comprueba las personas, el trabajo y las horas. Todavía no se ha guardado.'}</p>
        {step > 0 && step < 3 && <strong className="labor-guide__person">{workers.find(person => person.value === current.person)?.label}</strong>}
      </div>}
      {error && <p className="labor-message is-error" role="alert">{error}</p>}{notice && <p className="labor-message is-ok" role="status">{notice}</p>}
      <div className="labor-bulk__actions" hidden={guided && step !== 0 && step !== 3}><button type="button" className="button button--secondary" hidden={guided && step !== 0} onClick={previousCrew}>Usar equipo del día anterior</button><button type="button" className="button button--secondary" hidden={guided && step !== 3} disabled={rows.length >= 100} onClick={addRow}><Icon name="add" />{guided ? 'Agregar otro registro' : 'Agregar fila'}</button></div>
      {guided && step === 3 && <ul className="labor-review">{rows.map((row, index) => <li key={row.id}>
        <strong>{workers.find(person => person.value === row.person)?.label || 'Falta elegir trabajador'}</strong>
        <span>{destinations.find(destination => destination.value === row.destination)?.label || 'Falta elegir trabajo'}{row.process && ` · ${roster.procesos.find(process => String(process.id) === row.process)?.nombre || 'Sin proceso'}`}</span>
        <span>{row.timed ? `${normalizeClock(row.start) || '—'}–${normalizeClock(row.end) || '—'}${row.overnight ? ' · al día siguiente' : ''}` : 'Cantidad de horas'} · <strong>{row.timed ? duration(row) ? hoursLabel(Number(duration(row))) : 'Falta completar horario' : `${row.hours || '—'} h`}</strong></span>
        <small>{splitLabel(row, index)}</small>
        <div><button type="button" className="button button--secondary" onClick={() => { setActiveRow(index); setStep(0); setError('') }}>Editar registro {index + 1}</button>{rows.length > 1 && <button type="button" className="button button--secondary" onClick={() => { setRows(rows.filter((_, at) => at !== index)); setActiveRow(0) }}>Quitar registro {index + 1}</button>}</div>
      </li>)}</ul>}
      <table className="labor-bulk__table"><thead><tr><th scope="col">Trabajador</th><th scope="col">OT / centro de costo</th><th scope="col">Proceso</th><th scope="col">Horas</th><th scope="col"><span className="sr-only">Detalles opcionales</span></th><th scope="col"><span className="sr-only">Quitar fila</span></th></tr></thead><tbody>{rows.map((row, index) => {
        const isOpen = opened.has(row.id)
        const isCentre = row.destination.startsWith('cc:')
        const suggested = new Set(suggestedProcessIds(roster.personal.find((person) => person.id === Number(row.person)) || null, roster.procesos))
        return <Fragment key={row.id}><tr className="labor-bulk__row" hidden={guided && (step === 3 || index !== Math.min(activeRow, rows.length - 1))} data-guide-step={guided ? step : undefined}>
          <td data-label="Trabajador" hidden={guided && step !== 0}><SearchablePicker compact {...touchPicker(`${row.id}-worker`)} id={`${sectionId}-${row.id}-worker`} label="Trabajador" ariaLabel={`Trabajador fila ${index + 1}`} placeholder="Elegir trabajador" searchLabel="Buscar nombre o código" emptyLabel="No hay trabajadores con esa búsqueda." value={row.person} options={workers} onChange={(person) => update(index, { person })} /></td>
          <td data-label="OT / centro de costo" hidden={guided && step !== 1}><SearchablePicker compact {...touchPicker(`${row.id}-destination`)} id={`${sectionId}-${row.id}-destination`} label="OT / centro de costo" ariaLabel={`Destino fila ${index + 1}`} placeholder="Elegir destino" searchLabel="Buscar OT o cliente" emptyLabel="No hay destinos con esa búsqueda." value={row.destination} options={destinations} onChange={(destination) => update(index, { destination, lot: '', structures: [], ...(destination.startsWith('cc:') ? { process: '' } : {}) })} /></td>
          <td data-label="Proceso" hidden={guided && (step !== 1 || isCentre)}><SearchablePicker compact {...touchPicker(`${row.id}-process`)} id={`${sectionId}-${row.id}-process`} label="Proceso" ariaLabel={`Proceso fila ${index + 1}`} disabled={isCentre} placeholder={isCentre ? 'No corresponde' : 'Elegir proceso'} searchLabel="Buscar proceso" emptyLabel="No hay procesos con esa búsqueda." value={row.process} options={[...roster.procesos.filter((process) => suggested.has(process.id)), ...roster.procesos.filter((process) => !suggested.has(process.id))].map((process) => ({ value: String(process.id), label: process.nombre, group: suggested.size ? suggested.has(process.id) ? 'Por su puesto' : 'Otros procesos' : 'Procesos' }))} onChange={(process) => update(index, { process })} /></td>
          <td data-label={row.timed ? 'Horario de trabajo' : 'Cantidad de horas'} className="labor-bulk__hours" hidden={guided && step !== 2}>{row.timed ? <>
            <div className="labor-interval__clocks"><ClockField label="Desde" ariaLabel={`Desde fila ${index + 1}`} value={row.start} onChange={(start) => update(index, { start })} /><ClockField label="Hasta" ariaLabel={`Hasta fila ${index + 1}`} placeholder="16:00" value={row.end} onChange={(end) => update(index, { end })} /></div>
            <output className="labor-bulk__duration" aria-live="polite">{duration(row) ? `Total: ${hoursLabel(Number(duration(row)))}` : row.start && row.end ? 'Revisa el horario; máximo 16 horas' : 'Las horas se calculan automáticamente'}</output>
            <label className="labor-interval__overnight"><input type="checkbox" checked={row.overnight} onChange={(event) => update(index, { overnight: event.target.checked })} />Termina al día siguiente</label>
          </> : <input aria-label={`Horas fila ${index + 1}`} type="number" inputMode="decimal" min="0" max="16" step="any" placeholder="0" value={row.hours} onChange={(event) => update(index, { hours: event.target.value })} />}<small className="labor-bulk__split">{splitLabel(row, index)}</small></td>
          <td className="labor-bulk__row-actions" hidden={guided && step !== 2}><button type="button" className="button button--secondary" aria-label={`Detalles fila ${index + 1}`} aria-expanded={isOpen} aria-controls={`${sectionId}-${row.id}`} onClick={() => setOpened((current) => { const next = new Set(current); if (isOpen) next.delete(row.id); else next.add(row.id); return next })}>{isOpen ? 'Ocultar' : 'Detalles'}<Icon name={isOpen ? 'chevronUp' : 'chevronDown'} /></button></td>
          <td className="labor-bulk__remove" hidden={guided}><button type="button" className="icon-button" aria-label={`Quitar fila ${index + 1}`} title="Quitar fila" disabled={rows.length === 1} onClick={() => { setRows(rows.filter((_, i) => i !== index)); setOpened((current) => { const next = new Set(current); next.delete(row.id); return next }) }}><Icon name="close" /></button></td>
        </tr>{isOpen && (!guided || (step === 2 && index === Math.min(activeRow, rows.length - 1))) && <tr className="labor-bulk__detail-row"><td colSpan={6}><div id={`${sectionId}-${row.id}`} className="labor-bulk__details">
          <div className="labor-bulk__time">
            <h3>Forma de registrar y tipo de hora</h3>
            <div className="labor-segmented" role="group" aria-label={`Forma de registrar fila ${index + 1}`}><button type="button" aria-pressed={!row.timed} className={!row.timed ? 'is-active' : undefined} onClick={() => update(index, { timed: false, start: '', end: '', overnight: false, structures: [], lot: '' })}>Cantidad de horas</button><button type="button" aria-pressed={row.timed} className={row.timed ? 'is-active' : undefined} onClick={() => update(index, { timed: true })}>Desde y hasta</button></div>
            <label className="labor-bulk__field">Tipo de hora<select aria-label={`Tipo de hora fila ${index + 1}`} value={row.hourType} onChange={(event) => update(index, { hourType: event.target.value as Draft['hourType'] })}><option value="">Automático: jornal y horas extra</option><option value="H.S.">Horas extra (H.S.)</option></select></label>
          </div>
          <div className="labor-bulk__scope">
            <h3>Alcance y Packing List opcionales</h3>
            {!row.timed ? <p>Las horas por OT y proceso bastan para guardar. Si necesitas identificar la estructura o relacionar fotos, elige «Desde y hasta».</p> : isCentre ? <p>Este trabajo va a un centro de costo y no requiere una estructura ni un PL.</p> : <>
            {!row.destination ? <p>Elige la OT para ver sus estructuras.</p> : roster.supports_labor_scope && <LaborScopePicker roster={roster} order={row.destination} selected={row.structures} label={`Alcance fila ${index + 1} (opcional)`} onChange={(structures) => update(index, { structures, lot: '' })} />}
            {roster.supports_labor_lots && <label className="labor-bulk__field">Packing List<select aria-label={`Lote fila ${index + 1}`} disabled={!row.destination || !row.start || !row.end} value={row.lot} onChange={(event) => update(index, { lot: event.target.value })}><option value="">Sin vincular; definir después</option>{matchingLots(roster, row.destination, row.structures).map((lot) => <option key={lot.id} value={lot.id}>{lot.nombre}{lot.site ? ` · ${lot.site}` : ''}</option>)}</select></label>}
            </>}
          </div>
        </div></td></tr>}</Fragment>
      })}</tbody></table>
      <footer className="labor-bulk__foot">
        <span>{guided ? step === 3 ? `${rows.length} ${rows.length === 1 ? 'registro listo' : 'registros por revisar'}` : 'Tus datos se conservan al volver atrás.' : `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'} por guardar · Alcance y PL opcionales`}</span>
        <div className="labor-bulk__save-actions">
          {guided ? <>
            <button type="button" className="button button--secondary" onClick={() => { if (step > 0) { setStep(step - 1); setError('') } else onClose?.() }}>{step > 0 ? 'Atrás' : 'Cerrar'}</button>
            {step < 3 ? <button type="button" className="button button--primary" onClick={continueStep}>{step === 2 ? 'Revisar registro' : 'Continuar'}</button> : <button type="button" className="button button--primary" onClick={() => void save()}>{busy ? 'Guardando…' : `Guardar ${rows.length === 1 ? 'tareo' : `${rows.length} registros`}`}</button>}
          </> : <>{floating && <button type="button" className="button button--secondary" onClick={onClose}>Cerrar</button>}<button type="submit" className="button button--primary">{busy ? 'Guardando…' : `Guardar ${rows.length === 1 ? 'tareo' : `${rows.length} registros`}`}</button></>}
        </div>
      </footer>
    </fieldset>
    </form>
  </section>
}
