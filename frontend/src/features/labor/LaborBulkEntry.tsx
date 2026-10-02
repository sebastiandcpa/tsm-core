import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'
import { createLaborBatch, getLaborDay, type LaborDay, type LaborRoster } from './api'
import { LaborScopePicker, matchingLots } from './LaborScopePicker'
import { suggestedProcessIds } from './processSuggestion'

type Draft = { id: string; person: string; destination: string; process: string; hours: string; timed: boolean; start: string; end: string; overnight: boolean; lot: string; structures: number[]; hourType: '' | 'H.S.' }
const empty = (destination = ''): Draft => ({ id: crypto.randomUUID(), person: '', destination, process: '', hours: '', timed: false, start: '', end: '', overnight: false, lot: '', structures: [], hourType: '' })

function duration(row: Draft) {
  if (!row.start || !row.end) return null
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
  const elapsed = minutes(row.end) + (row.overnight ? 1440 : 0) - minutes(row.start)
  return elapsed > 0 && elapsed <= 16 * 60 ? (elapsed / 60).toFixed(3) : null
}
function hoursLabel(hours: number) {
  const minutes = Math.round(hours * 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}

export function LaborBulkEntry({ roster, date, initialOrder = '', day, disabled = false, hidden = false, onBusyChange, onSaved }: {
  roster: LaborRoster; date: string; initialOrder?: string; day?: LaborDay | null; disabled?: boolean; hidden?: boolean; onBusyChange?: (busy: boolean) => void; onSaved: () => void
}) {
  const sectionId = useId()
  const [rows, setRows] = useState<Draft[]>(() => [empty(initialOrder)])
  const [opened, setOpened] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef<{ signature: string; key: string } | null>(null)
  const draftContext = useRef({ date, initialOrder })
  useEffect(() => {
    if (draftContext.current.date === date && draftContext.current.initialOrder === initialOrder) return
    draftContext.current = { date, initialOrder }
    setRows([empty(initialOrder)]); setOpened(new Set()); setError(''); setNotice(''); pending.current = null
  }, [date, initialOrder])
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
      setNotice('Se copiaron personas y destinos. Completa las horas reales de este día antes de guardar.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo recuperar el equipo.') }
    finally { working(false) }
  }
  async function save() {
    if (busy || disabled) return
    setError(''); setNotice('')
    if (rows.some((row) => !row.person || !row.destination || (!row.destination.startsWith('cc:') && !row.process)
      || (row.timed ? !duration(row) : !(Number(row.hours) > 0 && Number(row.hours) <= 16)))) {
      setError('Completa trabajador, destino, proceso y horas u horario en cada fila. Revisa que cada registro tenga como máximo 16 horas.'); return
    }
    const payload = rows.map((row) => ({
      personal_id: Number(row.person),
      ...(row.destination.startsWith('cc:') ? { centro_costo: row.destination.slice(3) } : { ot_id: Number(row.destination), proceso_id: Number(row.process) }),
      ...(row.hourType ? { tipo_hora: row.hourType } : {}),
      ...(row.timed ? { hora_inicio: row.start, hora_fin: row.end, fin_dia_siguiente: row.overnight,
        ...(roster.supports_labor_scope ? { estructura_ids: row.structures } : {}),
        ...(row.lot ? { packing_list_id: Number(row.lot) } : {}) } : { horas_trabajadas: row.hours }),
    }))
    const signature = JSON.stringify([date, payload])
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() }
    working(true)
    try {
      await createLaborBatch(date, payload, pending.current.key)
      setRows([empty(initialOrder)]); setOpened(new Set()); pending.current = null
      setNotice('Tareo guardado. Las horas se contabilizaron una sola vez.')
      onSaved()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el tareo.') }
    finally { working(false) }
  }
  return <section className="surface labor-bulk" aria-labelledby={`${sectionId}-title`} hidden={hidden}>
    <header className="labor-bulk__head">
      <div><h2 id={`${sectionId}-title`}>Registrar tareo</h2><p>Pregunta en qué trabajó cada persona y registra sus horas. Puedes repetirla si cambió de OT o proceso.</p></div>
    </header>
    <form onSubmit={(event) => { event.preventDefault(); void save() }}>
    <fieldset disabled={busy || disabled}>
      <div className="labor-bulk__actions"><button type="button" className="button button--secondary" onClick={previousCrew}>Usar equipo del día anterior</button><button type="button" className="button button--secondary" disabled={rows.length >= 100} onClick={() => setRows([...rows, { ...empty(rows.at(-1)?.destination || initialOrder), process: rows.at(-1)?.process || '' }])}><Icon name="add" />Agregar fila</button></div>
      <table className="labor-bulk__table"><thead><tr><th scope="col">Trabajador</th><th scope="col">OT / centro de costo</th><th scope="col">Proceso</th><th scope="col">Horas</th><th scope="col"><span className="sr-only">Detalles opcionales</span></th><th scope="col"><span className="sr-only">Quitar fila</span></th></tr></thead><tbody>{rows.map((row, index) => {
        const isOpen = opened.has(row.id)
        const isCentre = row.destination.startsWith('cc:')
        const suggested = new Set(suggestedProcessIds(roster.personal.find((person) => person.id === Number(row.person)) || null, roster.procesos))
        return <Fragment key={row.id}><tr className="labor-bulk__row">
          <td data-label="Trabajador"><select aria-label={`Trabajador fila ${index + 1}`} value={row.person} onChange={(event) => update(index, { person: event.target.value })}><option value="">Elegir trabajador</option>{['Producción', 'Grating'].map((line) => <optgroup label={line} key={line}>{roster.personal.filter((person) => (person.linea === 'GRATING') === (line === 'Grating')).map((person) => <option key={person.id} value={person.id}>{person.codigo_trabajador ? `${person.codigo_trabajador} · ` : ''}{person.nombre}</option>)}</optgroup>)}</select></td>
          <td data-label="OT / centro de costo"><select aria-label={`Destino fila ${index + 1}`} value={row.destination} onChange={(event) => update(index, { destination: event.target.value, lot: '', structures: [], ...(event.target.value.startsWith('cc:') ? { process: '' } : {}) })}><option value="">Elegir destino</option>{['En proceso', 'Otras OT'].map((group) => <optgroup label={group} key={group}>{roster.ots.filter((order) => order.en_proceso === (group === 'En proceso')).map((order) => <option key={order.id} value={order.id}>{order.ot}{order.cliente ? ` · ${order.cliente}` : ''}</option>)}</optgroup>)}<optgroup label="Sin OT">{roster.centros_costo.map((centre) => <option key={centre.codigo} value={`cc:${centre.codigo}`}>{centre.nombre}</option>)}</optgroup></select></td>
          <td data-label="Proceso"><select aria-label={`Proceso fila ${index + 1}`} value={row.process} disabled={isCentre} onChange={(event) => update(index, { process: event.target.value })}><option value="">{isCentre ? 'No corresponde' : 'Elegir proceso'}</option>{suggested.size ? <><optgroup label="Por su puesto">{roster.procesos.filter((process) => suggested.has(process.id)).map((process) => <option key={process.id} value={process.id}>{process.nombre}</option>)}</optgroup><optgroup label="Otros procesos">{roster.procesos.filter((process) => !suggested.has(process.id)).map((process) => <option key={process.id} value={process.id}>{process.nombre}</option>)}</optgroup></> : roster.procesos.map((process) => <option key={process.id} value={process.id}>{process.nombre}</option>)}</select></td>
          <td data-label="Horas" className="labor-bulk__hours">{row.timed ? <output className="labor-bulk__duration" aria-live="polite">{duration(row) ? hoursLabel(Number(duration(row))) : 'Completa horario'}</output> : <input aria-label={`Horas fila ${index + 1}`} type="number" inputMode="decimal" min="0" max="16" step="any" placeholder="0" value={row.hours} onChange={(event) => update(index, { hours: event.target.value })} />}<small className="labor-bulk__split">{splitLabel(row, index)}</small></td>
          <td className="labor-bulk__row-actions"><button type="button" className="button button--secondary" aria-label={`Detalles fila ${index + 1}`} aria-expanded={isOpen} aria-controls={`${sectionId}-${row.id}`} onClick={() => setOpened((current) => { const next = new Set(current); if (isOpen) next.delete(row.id); else next.add(row.id); return next })}>{isOpen ? 'Ocultar' : 'Detalles'}<Icon name={isOpen ? 'chevronUp' : 'chevronDown'} /></button></td>
          <td className="labor-bulk__remove"><button type="button" className="icon-button" aria-label={`Quitar fila ${index + 1}`} title="Quitar fila" disabled={rows.length === 1} onClick={() => { setRows(rows.filter((_, i) => i !== index)); setOpened((current) => { const next = new Set(current); next.delete(row.id); return next }) }}><Icon name="close" /></button></td>
        </tr>{isOpen && <tr className="labor-bulk__detail-row"><td colSpan={6}><div id={`${sectionId}-${row.id}`} className="labor-bulk__details">
          <div className="labor-bulk__time">
            <h3>Horario y tipo de hora</h3>
            <div className="labor-segmented" role="group" aria-label={`Forma de registrar fila ${index + 1}`}><button type="button" aria-pressed={!row.timed} className={!row.timed ? 'is-active' : undefined} onClick={() => update(index, { timed: false, start: '', end: '', overnight: false, structures: [], lot: '' })}>Cantidad de horas</button><button type="button" aria-pressed={row.timed} className={row.timed ? 'is-active' : undefined} onClick={() => update(index, { timed: true })}>Desde y hasta</button></div>
            {row.timed && <><div className="labor-interval__clocks"><label>Desde<input aria-label={`Desde fila ${index + 1}`} type="time" value={row.start} onInput={(event) => update(index, { start: event.currentTarget.value })} onChange={(event) => update(index, { start: event.target.value })} /></label><label>Hasta<input aria-label={`Hasta fila ${index + 1}`} type="time" value={row.end} onInput={(event) => update(index, { end: event.currentTarget.value })} onChange={(event) => update(index, { end: event.target.value })} /></label></div><label className="labor-interval__overnight"><input type="checkbox" checked={row.overnight} onChange={(event) => update(index, { overnight: event.target.checked })} />Termina al día siguiente</label></>}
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
      <footer className="labor-bulk__foot"><span>{rows.length} {rows.length === 1 ? 'registro' : 'registros'} por guardar · Alcance y PL opcionales</span><button type="submit" className="button button--primary">{busy ? 'Guardando…' : `Guardar ${rows.length === 1 ? 'tareo' : `${rows.length} registros`}`}</button></footer>
    </fieldset>
    {error && <p className="labor-message is-error" role="alert">{error}</p>}{notice && <p className="labor-message is-ok" role="status">{notice}</p>}
    </form>
  </section>
}
