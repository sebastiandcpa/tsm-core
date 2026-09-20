import { deleteJson, getJson, postJson } from '../../shared/api/client'

/** Permiso que hace visible el módulo; registrar exige además `.manage`. */
export const LABOR_VIEW_PERMISSION = 'production.labor.view'
export const LABOR_MANAGE_PERMISSION = 'production.labor.manage'

export type HourType = 'JORNAL' | 'H.S.'

export interface LaborPerson {
  id: number
  nombre: string
  codigo_trabajador: string | null
  linea: string | null
  puesto_principal: { id: number; nombre: string } | null
  puestos_secundarios: { id: number; nombre: string }[]
}

export interface LaborProcess {
  id: number
  codigo: string
  nombre: string
}

export interface LaborOrder {
  id: number
  ot: string
  cliente: string | null
  descripcion: string | null
  en_proceso: boolean
}

export interface LaborRoster {
  personal: LaborPerson[]
  procesos: LaborProcess[]
  ots: LaborOrder[]
}

export interface LaborRecord {
  id: number
  ot_id: number | null
  proceso_id: number | null
  proceso_nombre: string | null
  personal: { id: number; nombre: string } | null
  fecha_trabajo: string
  horas_trabajadas: string
  tipo_hora: HourType
  nota: string | null
  pendiente_valorizar: boolean
}

export interface LaborDayTotal {
  personal_id: number
  nombre: string | null
  horas: string
  registros: number
}

export interface LaborDay {
  fecha: string
  registros: LaborRecord[]
  totales_por_persona: LaborDayTotal[]
}

/** Carga del cierre de turno: una sola cifra de horas, sin tipo.

El servidor la reparte entre jornal y horas extra con la jornada de 8 horas,
así que la pantalla no pregunta algo que se puede deducir. */
export interface NewLaborRecord {
  personal_id: number
  ot_id: number
  proceso_id: number
  fecha_trabajo: string
  horas_trabajadas: string
  nota?: string
}

/** Horas de jornada completa; lo que pasa de ahí en el día es H.S. */
export const JORNAL_HOURS_PER_DAY = 8

export function getLaborRoster(signal?: AbortSignal): Promise<LaborRoster> {
  return getJson<{ data: LaborRoster }>('/api/v1/production/labor/roster', signal)
    .then((response) => response.data)
}

export function getLaborDay(date: string, signal?: AbortSignal): Promise<LaborDay> {
  return getJson<{ data: LaborDay }>(
    `/api/v1/production/labor/daily?fecha=${encodeURIComponent(date)}`, signal,
  ).then((response) => response.data)
}

export function createLaborRecord(payload: NewLaborRecord): Promise<LaborRecord[]> {
  return postJson<{ data: { registros: LaborRecord[] } }>(
    '/api/v1/production/labor/daily', payload,
  ).then((response) => response.data.registros)
}

/** Anula el registro: la fila deja de contar, pero no se borra del historial. */
export function removeLaborRecord(id: number): Promise<void> {
  return deleteJson<{ data: LaborRecord }>(`/api/v1/production/labor/${id}`).then(() => undefined)
}
