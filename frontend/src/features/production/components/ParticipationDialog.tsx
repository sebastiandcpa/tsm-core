import { useEffect, useState } from 'react'
import { Modal } from '../../../shared/ui/Modal'
import { Icon } from '../../../shared/ui/Icon'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { saveParticipation, searchProductionPersonnel, type ParticipationPerson } from '../packingProgress'

interface Row { id: string; code: string; description: string; quantity: number }
type Chosen = { personnel_id: number; name: string; active: boolean; quantity: string }

/** Personal de un código: se busca en Personal de producción y cada persona declara en cuántas piezas trabajó. */
export function ParticipationDialog({ orderId, lotId, date, dateLabel, row, people, returnFocus, onSaved, onClose }: {
  orderId: number
  lotId: number
  date: string
  dateLabel: string
  row: Row
  people: ParticipationPerson[]
  returnFocus?: HTMLElement | null
  onSaved: (people: ParticipationPerson[]) => void
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<Chosen[]>(() => people.map(person => ({ ...person, quantity: String(person.quantity) })))
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Array<{ id: number; name: string }>>([])
  const [searching, setSearching] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setSearching(true)
    const timer = window.setTimeout(() => {
      searchProductionPersonnel(search.trim(), controller.signal)
        .then(result => { if (!controller.signal.aborted) { setResults(result.data); setSearching(false) } })
        .catch((reason: Error) => { if (!controller.signal.aborted) { setError(reason); setSearching(false) } })
    }, 200)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [search])

  const taken = new Set(chosen.map(person => person.personnel_id))
  const options = results.filter(person => !taken.has(person.id))
  const invalid = chosen.some(person => {
    const value = Number(person.quantity)
    return !Number.isInteger(value) || value < 1 || value > row.quantity
  })

  function add(person: { id: number; name: string }) {
    // Por defecto, todas las piezas del código; se ajusta si trabajó en menos.
    setChosen(current => [...current, { personnel_id: person.id, name: person.name, active: true, quantity: String(row.quantity) }])
    setSearch('')
  }

  async function save() {
    if (invalid || busy) return
    setBusy(true); setError(null)
    try {
      const { data } = await saveParticipation(orderId, lotId, date, row.id,
        chosen.map(person => ({ personnel_id: person.personnel_id, quantity: Number(person.quantity) })))
      onSaved(data.people)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar el personal.'))
    } finally { setBusy(false) }
  }

  return <Modal label={`Personal · ${row.code}`} onClose={onClose} returnFocus={returnFocus ?? undefined} busy={busy}>
    <div className="production-day__dialog production-day__people">
      <h3>Personal · {row.code}</h3>
      <p>{row.description ? `${row.description} · ` : ''}{row.quantity} {row.quantity === 1 ? 'pieza' : 'piezas'} · {dateLabel}</p>

      {chosen.length > 0 ? <ul className="production-day__people-list" aria-label="Personal que trabajó en el código">
        {chosen.map((person, index) => <li key={person.personnel_id}>
          <span>{person.name}{!person.active && <small> · inactivo</small>}</span>
          <label><span className="sr-only">Piezas de {person.name}</span>
            <input type="number" inputMode="numeric" pattern="[0-9]*" min={1} max={row.quantity} step={1}
              aria-label={`Piezas de ${person.name}`} value={person.quantity}
              onChange={event => setChosen(current => current.map((item, at) => at === index ? { ...item, quantity: event.target.value } : item))} />
            <small>de {row.quantity}</small></label>
          <button type="button" className="button button--secondary production-day__icon-action" aria-label={`Quitar a ${person.name}`}
            title="Quitar" onClick={() => setChosen(current => current.filter((_, at) => at !== index))}><Icon name="close" /></button>
        </li>)}
      </ul> : <p className="production-day__people-empty">Todavía no hay personal en este código para este día.</p>}

      <label className="field production-day__people-search"><span>Buscar en Personal de producción</span>
        <input type="search" value={search} autoFocus placeholder="Nombre de la persona"
          onChange={event => setSearch(event.target.value)} /></label>
      <ul className="production-day__people-results" aria-label="Personal disponible" aria-busy={searching}>
        {options.slice(0, 8).map(person => <li key={person.id}>
          <button type="button" onClick={() => add(person)}><Icon name="add" />{person.name}</button>
        </li>)}
        {!searching && !options.length && <li className="production-day__people-none">{search.trim()
          ? 'Nadie coincide con la búsqueda.' : 'No hay más personal activo.'}</li>}
      </ul>

      {invalid && <p className="field__hint" role="alert">Cada persona trabaja entre 1 y {row.quantity} piezas.</p>}
      {error && <ApiErrorNotice error={error} />}
      <div><button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="button" className="button button--primary" disabled={busy || invalid} onClick={() => void save()}>
          {busy ? 'Guardando…' : 'Guardar personal'}</button></div>
    </div>
  </Modal>
}
