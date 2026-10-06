import { Icon } from '../../shared/ui/Icon'

export interface PhotoPersonOption { id: number; nombre: string; codigo_trabajador: string | null }
interface Props {
  directory: PhotoPersonOption[]
  workers: PhotoPersonOption[]
  people: number[]
  search: string
  line: string
  disabled: boolean
  lastTeam: number[]
  onSearch: (value: string) => void
  onLine: (value: string) => void
  onPeople: (value: number[]) => void
  onReuse: () => void
}

export function PhotoPeoplePicker({ directory, workers, people, search, line, disabled, lastTeam, onSearch, onLine, onPeople, onReuse }: Props) {
  return <fieldset disabled={disabled} className="photo-inbox__picker">
    <legend className="sr-only">Personas en las fotografías</legend>
    <label htmlFor="photo-people-search">Buscar trabajador</label>
    <div className="photo-inbox__search-field"><Icon name="search" size={18} /><input id="photo-people-search" type="search" placeholder="Nombre, apellido o código" value={search} onChange={e => onSearch(e.target.value)} /></div>
    <div className="photo-inbox__line-filters" role="group" aria-label="Línea de producción">
      {['all', 'TELECOM', 'GRATING'].map(value => <button type="button" key={value} aria-label={value === 'all' ? 'Todos' : `Producción ${value === 'TELECOM' ? 'Telecom' : 'Grating'}`} aria-pressed={line === value} onClick={() => onLine(value)}>{value === 'all' ? 'Todos' : value === 'TELECOM' ? 'Telecom' : 'Grating'}</button>)}
    </div>
    {lastTeam.length > 0 && <button type="button" className="photo-inbox__reuse" onClick={onReuse}><Icon name="back" size={16} />Usar último equipo · {lastTeam.length}</button>}
    <div className="photo-inbox__people-heading"><strong>{people.length} {people.length === 1 ? 'persona seleccionada' : 'personas seleccionadas'} · Máximo 12</strong><span>{workers.length} resultados</span></div>
    {people.length > 0 && <div className="photo-inbox__chosen" aria-label="Personas seleccionadas">{directory.filter(p => people.includes(p.id)).map(p => <button type="button" key={p.id} aria-label={`Quitar a ${p.nombre}`} onClick={() => onPeople(people.filter(id => id !== p.id))}>{p.nombre}<Icon name="close" size={14} /></button>)}</div>}
    <div className="photo-inbox__people" role="group" aria-label="Personas en las fotos">
      {workers.map(p => <label key={p.id} className={people.includes(p.id) ? 'is-chosen' : ''}>
        <input type="checkbox" aria-label={`${p.nombre} · ${p.codigo_trabajador || 'Sin código'}`} checked={people.includes(p.id)} disabled={!people.includes(p.id) && people.length >= 12} onChange={e => onPeople(e.target.checked ? [...people, p.id] : people.filter(id => id !== p.id))} />
        <span>{p.nombre}</span><small>{p.codigo_trabajador || 'Sin código'}</small>
      </label>)}
      {!workers.length && <p>No hay coincidencias. Prueba otro apellido, código o la opción Todos.</p>}
    </div>
    <small>Las personas elegidas se asignarán a todas las fotos de la selección.</small>
  </fieldset>
}
