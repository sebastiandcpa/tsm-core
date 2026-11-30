import { SectionHeading } from '../../../shared/ui/SectionHeading'
import { EmptyState } from '../../../shared/ui/PageState'
import type { WorkspacePerson } from '../types'
import { PersonActivityRow } from './PersonActivityRow'

export function OrderPersonnelReader({ people }: { people: WorkspacePerson[] }) {
  return <section className="ot-personnel-chapter" aria-labelledby="ot-personnel-general">
    <SectionHeading variant="inset" icon="people" id="ot-personnel-general" title="Personal asignado" />
    {people.length ? <>
      <dl className="ot-personnel-overview" aria-label="Resumen del personal">
        <div><dt>Personas relacionadas</dt><dd>{people.length}</dd></div>
        <div><dt>En ejecución</dt><dd>{people.filter(person => person.operational_state === 'EN_EJECUCION').length}</dd></div>
        <div><dt>Pausadas</dt><dd>{people.filter(person => person.operational_state === 'PAUSADO').length}</dd></div>
        <div><dt>Asignadas</dt><dd>{people.filter(person => person.operational_state === 'ASIGNADO').length}</dd></div>
      </dl>
      <div className="workspace-list ot-personnel-list">{people.map((person, index) => (
        <PersonActivityRow key={person.id ?? `${person.name}-${index}`} person={person} animated showProcesses={false} />
      ))}</div>
    </> : <EmptyState icon={null} title="Sin personal relacionado"
      message="Las personas aparecen cuando se registra una asignación de producción para esta OT." />}
  </section>
}
