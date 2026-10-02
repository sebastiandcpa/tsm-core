import { deleteJson, getJson, patchJson, postJson } from '../../shared/api/client'

/** Permiso que hace visible el módulo; registrar exige además `.manage`. */
export const LABOR_VIEW_PERMISSION = 'production.labor.view'
export const LABOR_MANAGE_PERMISSION = 'production.labor.manage'
/** Revisión de diferencias: gestión, no planta. */
export const LABOR_AUDIT_PERMISSION = 'production.labor.audit'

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

/** Destino de las horas que no pertenecen a ninguna OT. */
export interface LaborCostCentre {
  codigo: string
  nombre: string
}

export interface LaborRoster {
  supports_labor_scope?: boolean
  estructuras?: LaborStructure[]
  supports_labor_lots?: boolean
  packing_lists?: { id: number; ot_id: number; nombre: string; site: string | null; estructura_ids?: number[] }[]
  supports_photo_inbox?: boolean
  supports_intervals?: boolean
  personal: LaborPerson[]
  procesos: LaborProcess[]
  ots: LaborOrder[]
  centros_costo: LaborCostCentre[]
}

export interface LaborStructure {
  id: number
  ot_id: number
  codigo: string
  alcance_id: number
  sub_ot_id: number | null
  sub_ot: string | null
  descripcion: string | null
  tipo_id: number | null
  tipo: string | null
  tipo_nombre: string | null
  site_id: number | null
  site: string | null
}

export interface LaborRecord {
  id: number
  ot_id: number | null
  centro_costo: string | null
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
  tramos?: LaborInterval[]
}

export interface LaborInterval {
  estructura_ids?: number[]
  estructuras?: LaborStructure[]
  packing_list_id?: number | null
  packing_list_nombre?: string | null
  id: number
  personal_id: number
  fecha_trabajo: string
  inicio: string
  fin: string
  hora_inicio: string
  hora_fin: string
  fin_dia_siguiente: boolean
  ot_id: number | null
  proceso_id: number | null
  centro_costo: string | null
  horas: string
  tipo_hora: HourType | null
  nota: string | null
  activo: boolean
  version: number
  imputaciones: { registro_id: number; horas: string }[]
}

/** Carga del cierre de turno: una sola cifra de horas, sin tipo.

El servidor la reparte entre jornal y horas extra con la jornada de 8 horas,
así que la pantalla no pregunta algo que se puede deducir. */
export interface NewLaborRecord {
  idempotency_key?: string
  personal_id: number
  /** La OT, o el centro de costo cuando el trabajo no pertenece a ninguna. */
  ot_id?: number
  centro_costo?: string
  proceso_id?: number
  fecha_trabajo: string
  horas_trabajadas: string
  /**
   * Ausente deja que el servidor reparta la jornada. Presente manda: las horas
   * extra se completan más tarde, cuando el reparto automático todavía las
   * contaría como jornada.
   */
  tipo_hora?: HourType
  nota?: string
}

export interface NewLaborInterval extends NewLaborRecord {
  estructura_ids?: number[]
  packing_list_id?: number | null
  idempotency_key: string
  hora_inicio: string
  hora_fin: string
  fin_dia_siguiente: boolean
}

export function createLaborBatch(date: string, rows: Array<Record<string, unknown>>, key: string) {
  return postJson<{ data: { registros: LaborRecord[] } }>('/api/v1/production/labor/batch', {
    fecha_trabajo: date, filas: rows, idempotency_key: key,
  }).then((result) => result.data)
}

export function createLaborInterval(payload: NewLaborInterval) {
  return postJson<{ data: LaborInterval }>('/api/v1/production/labor/intervals', payload).then((result) => result.data)
}

export function updateLaborInterval(id: number, payload: NewLaborInterval & { version: number }) {
  return patchJson<{ data: LaborInterval }>(`/api/v1/production/labor/intervals/${id}`, payload).then((result) => result.data)
}

export function removeLaborInterval(id: number, version: number, operationKey: string) {
  return postJson<{ data: LaborInterval }>(`/api/v1/production/labor/intervals/${id}/void`, {
    version, idempotency_key: operationKey,
  }).then((result) => result.data)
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

export interface LaborDifference {
  nombre?: string | null
  ot?: string | null
  horas?: string
  horas_abierta?: number | null
  sesiones?: number
  motivo: string
}

export interface LaborDifferences {
  fecha: string
  trabajo_sin_tareo: LaborDifference[]
  horas_sin_asignacion: LaborDifference[]
  sesiones_abiertas: LaborDifference[]
  horas_en_ot_cerrada: LaborDifference[]
  total: number
}

export function getLaborDifferences(date: string, signal?: AbortSignal): Promise<LaborDifferences> {
  return getJson<{ data: LaborDifferences }>(
    `/api/v1/production/labor/differences?fecha=${encodeURIComponent(date)}`, signal,
  ).then((response) => response.data)
}

/**
 * Una fila del desglose de una OT. El costo sólo llega cuando quien pregunta
 * puede verlo: en planta se registran horas y no se conocen jornales.
 */
export interface LaborBreakdownRow {
  horas_jornal: string
  horas_extra: string
  horas_total: string
  dias: number
  costo?: string | null
}

export interface LaborProcessRow extends LaborBreakdownRow {
  proceso_id: number | null
  proceso: string
  personas: number
}

export interface LaborPersonRow extends LaborBreakdownRow {
  personal_id: number
  nombre: string
  puesto: string | null
  procesos: number
}

export interface LaborPersonProcessRow extends LaborBreakdownRow {
  personal_id: number
  nombre: string
  puesto: string | null
  proceso_id: number | null
  proceso: string
  horas_sin_valorizar: string
}

export interface LaborDailyPersonProcessRow extends LaborPersonProcessRow {
  fecha: string
  horas_sin_valorizar_jornal: string
  horas_sin_valorizar_extra: string
  costo_jornal?: string
  costo_extra?: string
}

export interface LaborOrderBreakdown {
  procesos: LaborProcessRow[]
  personas: LaborPersonRow[]
  detalle?: LaborPersonProcessRow[]
  detalle_diario?: LaborDailyPersonProcessRow[]
  totales: LaborBreakdownRow & { personas: number; procesos: number }
  incluye_costo: boolean
  sin_valorizar: { horas: string; registros: number }
  horas_hombre_previstas: string | null
}

export function getOrderLaborBreakdown(
  orderId: number, signal?: AbortSignal,
): Promise<LaborOrderBreakdown> {
  return getJson<{ data: LaborOrderBreakdown }>(
    `/api/v1/production/labor/orders/${orderId}/breakdown`, signal,
  ).then((response) => response.data)
}

/** Anula el registro: la fila deja de contar, pero no se borra del historial. */
export function removeLaborRecord(id: number): Promise<void> {
  return deleteJson<{ data: LaborRecord }>(`/api/v1/production/labor/${id}`).then(() => undefined)
}

export function removeUnallocatedLabor(id: number, total: string, balance: string, operationKey: string) {
  return postJson(`/api/v1/production/labor/${id}/unallocated/void`, {
    horas_totales: total, horas_sin_tramo: balance, idempotency_key: operationKey,
  })
}
