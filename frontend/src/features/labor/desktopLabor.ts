import type { LaborRecord } from './api'

export type LaborScope = { ot_id: number | null; centro_costo: string | null; proceso_id: number | null }

export function laborDestination(row: Pick<LaborScope, 'ot_id' | 'centro_costo'>): string {
  return row.centro_costo ? `centre:${row.centro_costo}` : row.ot_id !== null ? `ot:${row.ot_id}` : 'unassigned'
}

export function laborRowKey(row: LaborScope, personId: number | null): string {
  return `${laborDestination(row)}:${row.proceso_id ?? 'none'}:${personId ?? 'none'}`
}

export function laborHoursSummary(records: LaborRecord[]) {
  let regular = 0
  let extra = 0
  const people = new Set<number>()
  for (const row of records) {
    const hours = Number(row.horas_trabajadas)
    if (row.tipo_hora === 'H.S.') extra += hours
    else regular += hours
    if (row.personal) people.add(row.personal.id)
  }
  return { regular, extra, total: regular + extra, people: people.size, records: records.length }
}

export function laborHoursLabel(hours: number): string {
  const minutes = Math.round(hours * 60)
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}
