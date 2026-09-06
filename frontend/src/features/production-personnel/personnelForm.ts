import type { PersonnelPayload, ProductionPerson, ProductionPosition } from './api'

export interface PersonnelFormValue {
  nombre: string
  activo: boolean
  puestoPrincipalId: string
  puestosSecundariosIds: number[]
  jornal: string
  horasBase: string
}

export const emptyPersonnelForm: PersonnelFormValue = {
  nombre: '', activo: true, puestoPrincipalId: '', puestosSecundariosIds: [], jornal: '', horasBase: '',
}

export function personnelFormFrom(
  person: ProductionPerson | undefined,
  positions: ProductionPosition[],
): { value: PersonnelFormValue; inactiveAssignments: string[] } {
  if (!person) return { value: { ...emptyPersonnelForm }, inactiveAssignments: [] }
  const activeIds = new Set(positions.filter((position) => position.activo).map((position) => position.id))
  const inactiveAssignments = [...new Set([person.puesto_principal, ...person.puestos_secundarios]
    .filter((position): position is ProductionPosition => Boolean(position && !activeIds.has(position.id)))
    .map((position) => position.nombre))]
  const principalId = person.puesto_principal && activeIds.has(person.puesto_principal.id)
    ? person.puesto_principal.id
    : null
  return {
    value: {
      nombre: person.nombre,
      activo: person.activo,
      puestoPrincipalId: principalId ? String(principalId) : '',
      puestosSecundariosIds: person.puestos_secundarios
        .map((position) => position.id)
        .filter((id) => activeIds.has(id) && id !== principalId),
      jornal: person.jornal_actual || '',
      horasBase: person.horas_base_jornal || '',
    },
    inactiveAssignments,
  }
}

export function selectPrincipal(form: PersonnelFormValue, id: string): PersonnelFormValue {
  const numericId = id ? Number(id) : null
  return {
    ...form,
    puestoPrincipalId: id,
    puestosSecundariosIds: numericId === null
      ? form.puestosSecundariosIds
      : form.puestosSecundariosIds.filter((secondaryId) => secondaryId !== numericId),
  }
}

export function selectSecondary(
  form: PersonnelFormValue,
  id: number,
  selected: boolean,
): PersonnelFormValue {
  if (String(id) === form.puestoPrincipalId) return form
  const next = selected
    ? [...new Set([...form.puestosSecundariosIds, id])]
    : form.puestosSecundariosIds.filter((secondaryId) => secondaryId !== id)
  return { ...form, puestosSecundariosIds: next }
}

export function buildPersonnelPayload(
  form: PersonnelFormValue,
  canManageRates: boolean,
): PersonnelPayload {
  const payload: PersonnelPayload = {
    nombre: form.nombre.trim(),
    activo: form.activo,
    puesto_principal_id: form.puestoPrincipalId ? Number(form.puestoPrincipalId) : null,
    puestos_secundarios_ids: [...form.puestosSecundariosIds],
  }
  if (canManageRates && form.jornal.trim() && form.horasBase.trim()) {
    payload.jornal_actual = form.jornal.trim()
    payload.horas_base_jornal = form.horasBase.trim()
  }
  return payload
}
