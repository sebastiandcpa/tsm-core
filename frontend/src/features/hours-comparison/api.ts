import { getJson, putJson } from '../../shared/api/client'

/** Ver la comparación. Por ahora sólo lo tiene el administrador del sistema. */
export const HOURS_COMPARISON_PERMISSION = 'attendance.labor.compare'
/** Vincular fichas cambia el padrón del marcador: además hace falta administrarlo. */
export const HOURS_LINK_PERMISSION = 'attendance.manage'

/**
 * Qué no cuadra en un día, como lo resuelve
 * `services/attendance_labor_comparison.py`:
 * - UNALLOCATED: el marcador tiene más horas que las cargadas a OT.
 * - OVER_ALLOCATED: se cargaron a OT más horas que las del marcador.
 * - NO_MARKS: hay horas en OT y ninguna en el marcador.
 * - NO_LABOR: hay horas en el marcador y ninguna en OT.
 */
export type ComparisonFlag = 'UNALLOCATED' | 'OVER_ALLOCATED' | 'NO_MARKS' | 'NO_LABOR'

export interface ProductionRef {
  id: number
  nombre: string
  codigo_trabajador: string | null
}

export interface ComparisonDay {
  attendance_minutes: number
  attendance_jornal_minutes: number
  attendance_overtime_minutes: number
  attendance_state: string
  /** Nulo mientras la persona no está vinculada: no hay con qué comparar. */
  labor_minutes: number | null
  labor_jornal_minutes: number | null
  labor_overtime_minutes: number | null
  difference_minutes: number | null
  flag: ComparisonFlag | null
}

export interface ComparisonPerson {
  person_id: number
  code: string
  name: string
  production: ProductionRef | null
  suggestion: (ProductionRef & { basis: 'DNI' | 'NOMBRE' }) | null
  days: Record<string, ComparisonDay>
  totals: {
    attendance_minutes: number
    labor_minutes: number | null
    difference_minutes: number | null
    flagged_days: number
  }
}

export interface HoursComparison {
  from: string
  to: string
  days: { date: string; weekday: number; sunday: boolean; holiday: boolean }[]
  people: ComparisonPerson[]
  unlinked_labor: (ProductionRef & { labor_minutes: number })[]
  production_options: (ProductionRef & { linked: boolean })[]
  summary: {
    people: number
    linked: number
    attendance_minutes: number
    labor_minutes: number
    difference_minutes: number
    flagged_days: number
  }
  uncategorized: number
  tolerance_minutes: number
}

export function getHoursComparison(from: string, to: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ from, to })
  return getJson<{ data: HoursComparison }>(`/api/v1/attendance/labor-comparison?${params}`, signal)
    .then((response) => response.data)
}

export function saveProductionLink(personId: number, productionPersonId: number | null) {
  return putJson<{ data: { person_id: number; production: ProductionRef | null } }>(
    `/api/v1/attendance/people/${personId}/production-link`,
    { production_person_id: productionPersonId },
  ).then((response) => response.data)
}
