import { SectionHeading } from '../../../shared/ui/SectionHeading'
import { EmptyState } from '../../../shared/ui/PageState'
import type { WorkspacePerson, WorkspaceProcess } from '../types'
import { PersonActivityRow } from './PersonActivityRow'
import { OrderReader } from './OrderReader'

function processNames(person: WorkspacePerson): string[] {
  // El servidor publica los nombres del catálogo separados por comas.
  // No se infiere un proceso a partir del puesto ni del estado operativo.
  return [...new Set((person.processes || person.current_session?.process_name || '').split(',').map(name => name.trim()).filter(Boolean))]
}

function key(name: string) { return name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim() }

export function OrderPersonnelReader({ people, processes }: { people: WorkspacePerson[]; processes: WorkspaceProcess[] }) {
  const groups = new Map<string, string>()
  for (const process of processes) groups.set(key(process.name), process.name)
  for (const person of people) for (const name of processNames(person)) if (!groups.has(key(name))) groups.set(key(name), name)
  const unassigned = people.filter(person => processNames(person).length === 0)

  function list(rows: WorkspacePerson[], empty: string) {
    return rows.length ? <div className="workspace-list ot-personnel-list">{rows.map((person, index) => <PersonActivityRow key={person.id ?? `${person.name}-${index}`} person={person} animated />)}</div>
      : <EmptyState icon={null} title={empty} message="Las personas aparecen cuando se registra una asignación de producción para esta OT." />
  }

  function chapter(id: string, title: string, description: string, rows: WorkspacePerson[], general = false) {
    return <section className="ot-personnel-chapter" aria-labelledby={id}>
      <SectionHeading icon="people" id={id} title={title} description={description} />
      {general && people.length > 0 && <dl className="ot-personnel-overview" aria-label="Resumen del personal">
        <div><dt>Personas relacionadas</dt><dd>{people.length}</dd></div>
        <div><dt>En ejecución</dt><dd>{people.filter(person => person.operational_state === 'EN_EJECUCION').length}</dd></div>
        <div><dt>Pausadas</dt><dd>{people.filter(person => person.operational_state === 'PAUSADO').length}</dd></div>
        <div><dt>Asignadas</dt><dd>{people.filter(person => person.operational_state === 'ASIGNADO').length}</dd></div>
      </dl>}
      {list(rows, general ? 'Sin personal relacionado' : 'Sin personas vinculadas a este proceso')}
    </section>
  }

  return <OrderReader label="Consultar personal de la OT" className="ot-personnel-reader" items={[
    { id: 'general', label: 'Resumen general', meta: `${people.length} ${people.length === 1 ? 'persona relacionada' : 'personas relacionadas'}`, icon: 'people', content: chapter('ot-personnel-general', 'Personal asignado', 'Todas las personas relacionadas con esta OT, su estado y actividad.', people, true) },
    ...[...groups].map(([processKey, name], index) => {
      const rows = people.filter(person => processNames(person).some(process => key(process) === processKey))
      return { id: `process-${processKey}`, label: name, meta: `${rows.length} ${rows.length === 1 ? 'persona vinculada' : 'personas vinculadas'}`, icon: 'activity' as const, content: chapter(`ot-personnel-process-${index}`, `Personal en ${name}`, 'Personas vinculadas a este proceso. El estado y la actividad corresponden a toda la OT.', rows) }
    }),
    ...(unassigned.length ? [{ id: 'unassigned', label: 'Sin proceso informado', meta: `${unassigned.length} personas`, icon: 'info' as const, content: chapter('ot-personnel-unassigned', 'Sin proceso informado', 'El registro no informa un proceso; no se deduce a partir del puesto.', unassigned) }] : []),
  ]} />
}
