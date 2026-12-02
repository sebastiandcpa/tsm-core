import type { OrderSummary } from '../orders/types'
import { getJson, guestOrderJson, postJson, putJson, shareJson } from '../../shared/api/client'

export const stateLabels = { pending: 'Pendiente', enabled: 'Habilitado', process: 'En proceso', ready: 'Listo', galvanized: 'Galvanizado', complete: 'Completo' } as const
export type PieceState = keyof typeof stateLabels
export const columnStates: PieceState[] = ['enabled', 'process', 'pending', 'ready', 'galvanized', 'complete']
export type Counts = Record<PieceState, number>
export interface ProductionMove { id: string; from: PieceState; to: PieceState; quantity: number }
export const productionTransitions: Record<PieceState, readonly PieceState[]> = {
  pending: ['enabled', 'process'], enabled: ['process', 'ready'], process: ['ready'],
  ready: ['galvanized', 'complete'], galvanized: ['complete'], complete: [],
}

interface ProductionDayDraft { base_version: number; packing_version: number; moves: ProductionMove[] }
export interface ProductionDay {
  date: string; today: string; version: number; drafts: Record<string, ProductionDayDraft>
  closed_at: string | null; updated_at: string | null; open_dates: string[]
}
export interface ProgressRow {
  id: string; code: string; description: string; location: string; profile: string; material: string
  quantity: number; weight: string | null; unit_weight: string | null; included: boolean; perneria: boolean; counts: Counts
  section?: 'MASTILES' | 'EEMM_CERCO' | null
}
export interface ProgressMeasure { quantity: number; weight: number | null; quantity_percent: number; weight_percent: number | null }
export interface ProgressSummary {
  codes: number; quantity: number; weight: number | null; known_weight_codes: number; missing_weight_codes: number
  missing_weight_quantity?: number
  coverage_complete: boolean; states: Record<PieceState, ProgressMeasure>
  groups: Record<string, ProgressMeasure>; fabrication_finished_quantity: number
}
export interface ProgressSnapshot { rows: ProgressRow[]; client: string; packing_version: number }
/** Último guardado del lote: el avance publicado que se ve y, si hay, el borrador abierto de la jornada. */
/** El código que más piezas movió en ese guardado; ``codes`` cuenta todos los que cambiaron. */
export interface ProgressChange { code: string; from: PieceState; to: PieceState; quantity: number; codes: number }
export interface ProgressLastSaved {
  published: { at: string; date: string; kind: string; user?: string; change?: ProgressChange | null } | null
  draft: { at: string; date: string; change?: ProgressChange | null } | null
}
export interface PackingProgress extends ProgressSnapshot {
  version: number; initialized: boolean; exists_at_date: boolean; current_packing_version: number
  order: string; packing_name: string; site: string; as_of: string | null; summary: ProgressSummary
  structures?: number | null
  last_saved?: ProgressLastSaved
  reconciliation: Array<{ id: string; code: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }>
  history: Array<{ id: number; version: number; kind: string; date: string; registered_at: string; user: string; observation: string; before: ProgressSnapshot | null; after: ProgressSnapshot }>
}

export type ShareMode = 'plant' | 'view'
export interface PhotoReportLink { date: string; url: string }
export interface ProgressSharingSettings {
  links: Array<{ id: number; mode: ShareMode; label: string; active: boolean; created_at: string }>
  reports: PhotoReportLink[]
}
export type SharedProgressRow = Pick<ProgressRow, 'id' | 'code' | 'description' | 'location' | 'quantity' | 'weight' | 'counts'> &
  Partial<Pick<ProgressRow, 'profile' | 'material' | 'perneria' | 'section'>>
export interface SharedPackingProgress {
  order: string; packing_name: string; site: string; version: number; exists_at_date: boolean
  mode: ShareMode; start_date: string | null; updated_at: string | null; summary: ProgressSummary
  rows: SharedProgressRow[]; reports: PhotoReportLink[]
  days: Array<{ date: string; entries: number; changes: Array<{ id: string; code: string; location: string; delta: Counts }> }>
  label?: string; packing_version?: number; can_edit?: boolean
  client?: string; structures?: number | null
  last_saved?: ProgressLastSaved
}

export interface OrderProgressAccess {
  active: boolean; expired: boolean; expires_at: string | null; names: string[]; token: string | null
}
export interface OrderProgressLogin {
  id: number; name: string; ip: string | null; user_agent: string
  started_at: string; expires_at: string; ended_at: string | null
}
export interface SharedOrderProgress {
  name: string; order: string; selected_id: number | null; packings: Array<{ id: number; name: string }>
  progress: SharedPackingProgress | null; reports: PhotoReportLink[]
}

export interface SharedOrderEvent { id: number; text: string; date: string | null; author: string | null; important: boolean }
export interface SharedOrderDetail {
  number: string; description: string | null; client: string; status: string | null
  start: string | null; end: string | null
  progress: number; lots: number; completed: number; total: number
  packing: { quantity: number | null; weight: number | null } | null
  cover: { version: number; x: number; y: number; zoom: number } | null
  personnel: Array<{ name: string; processes: string }>
  labor: { days: number; hours: number } | null
  photos: Array<{ id: number; name: string; date: string | null
    uploaded_by?: string | null; updated_at?: string | null; capture_date?: string | null; date_source?: 'capture' | 'upload' }>
  /** El expediente de la OT (Suministro y entrega, Fechas, Documento de origen), como con sesión. */
  order?: Pick<OrderSummary, 'description' | 'client' | 'site' | 'origin' | 'fechas' | 'nota' | 'dates'>
  documents: Array<{ id: number; name: string; category: 'reportes' | 'otros' | 'origen'; previewable?: boolean
    mime_type?: string | null; updated_at?: string | null; uploaded_by?: string | null }>
  incidents: Array<{ id: number; description: string; state: string; reported_at: string | null; component_code: string | null }>
  history: SharedOrderEvent[]
  messages: SharedOrderEvent[]
}

export const progressPath = (orderId: number, plId: number) => `/api/v1/production/orders/${orderId}/packing-lists/${plId}`
export const sharingPath = (orderId: number, plId: number) => `${progressPath(orderId, plId)}/avance/sharing`
export const sharedPagePath = '/avance-compartido'
export const orderSharedPagePath = '/o'
export const orderAccessPath = (orderId: number) => `/api/v1/production/orders/${orderId}/avance/acceso`
const sharedApiPath = '/api/v1/shared/packing-progress'
const sharedOrderApiPath = '/api/v1/shared/order-progress'
export function startOrderProgressSession(invitation: string, name: string) {
  return guestOrderJson<{ data: Record<string, never> }>(`${sharedOrderApiPath}/session`, invitation, { name })
}
export function readSharedOrderProgress(invitation: string, packingId: number | null, asOf: string, signal: AbortSignal) {
  const query = new URLSearchParams()
  if (packingId !== null) query.set('packing_id', String(packingId))
  if (asOf) query.set('as_of', asOf)
  return guestOrderJson<{ data: SharedOrderProgress }>(`${sharedOrderApiPath}${query.size ? `?${query}` : ''}`, invitation, undefined, signal)
}
export function readSharedOrderDetail(invitation: string, signal: AbortSignal) {
  return guestOrderJson<{ data: SharedOrderDetail }>(`${sharedOrderApiPath}/detail`, invitation, undefined, signal)
}
export async function readSharedOrderDocument(invitation: string, id: number, kind: 'thumbnail' | 'content' | 'download', signal?: AbortSignal) {
  const response = await fetch(`${sharedOrderApiPath}/documents/${id}/${kind}`, {
    headers: { 'X-OT-Invitation': invitation }, credentials: 'same-origin', signal,
  })
  return response.ok ? response.blob() : null
}
export async function readSharedOrderPhoto(invitation: string, id: number, kind: 'thumbnail' | 'image', signal: AbortSignal) {
  const response = await fetch(`${sharedOrderApiPath}/photos/${id}/${kind}`, {
    headers: { 'X-OT-Invitation': invitation }, credentials: 'same-origin', signal,
  })
  return response.ok ? response.blob() : null
}
export async function readSharedOrderCover(invitation: string, signal: AbortSignal) {
  const response = await fetch(`${sharedOrderApiPath}/cover`, {
    headers: { 'X-OT-Invitation': invitation }, credentials: 'same-origin', cache: 'no-store', signal,
  })
  return response.ok ? response.blob() : null
}
export function getSharedPackingProgress(token: string, asOf: string, signal?: AbortSignal) {
  return shareJson<{ data: SharedPackingProgress }>(`${sharedApiPath}${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ''}`, token, undefined, signal)
}
export function saveSharedPackingProgress(token: string, payload: Record<string, unknown>) {
  return shareJson<{ data: SharedPackingProgress }>(sharedApiPath, token, payload)
}
export function getPackingProgress(orderId: number, plId: number, asOf = '', signal?: AbortSignal) {
  return getJson<{ data: PackingProgress }>(`${progressPath(orderId, plId)}/avance${asOf ? `?as_of=${asOf}` : ''}`, signal)
}
const productionDayPath = (orderId: number) => `/api/v1/production/orders/${orderId}/jornada`
/** Quién trabajó en un código ese día y en cuántas piezas (no es tareo ni mueve el avance). */
export interface ParticipationPerson { personnel_id: number; name: string; active: boolean; quantity: number }
export interface Participation { date: string; rows: Record<string, ParticipationPerson[]> }
const participationPath = (orderId: number, lotId: number) =>
  `/api/v1/production/orders/${orderId}/packing-lists/${lotId}/participaciones`
export function getParticipation(orderId: number, lotId: number, date: string, signal?: AbortSignal) {
  return getJson<{ data: Participation }>(`${participationPath(orderId, lotId)}?date=${encodeURIComponent(date)}`, signal)
}
export function saveParticipation(orderId: number, lotId: number, date: string, rowId: string,
  people: Array<{ personnel_id: number; quantity: number }>) {
  return putJson<{ data: { date: string; row_id: string; people: ParticipationPerson[] } }>(
    participationPath(orderId, lotId), { date, row_id: rowId, people })
}
export function searchProductionPersonnel(search: string, signal?: AbortSignal) {
  return getJson<{ data: Array<{ id: number; name: string }> }>(
    `/api/v1/production/personnel?search=${encodeURIComponent(search)}`, signal)
}

export function getProductionDay(orderId: number, date: string, signal?: AbortSignal) {
  return getJson<{ data: ProductionDay }>(`${productionDayPath(orderId)}?date=${encodeURIComponent(date)}`, signal)
}
export function changeProductionDay(orderId: number, day: ProductionDay, command:
  { action: 'close' } | { action: 'discard'; packing_id: number } | (ProductionDayDraft & { action: 'save'; packing_id: number })) {
  return postJson<{ data: ProductionDay }>(productionDayPath(orderId), { ...command, date: day.date, expected_version: day.version })
}

// Orden del flujo de fabricación: las piezas sólo avanzan.
const flowOrder: PieceState[] = ['pending', 'enabled', 'process', 'ready', 'galvanized', 'complete']

function transitionPath(from: PieceState, to: PieceState): PieceState[] | null {
  const queue: PieceState[][] = [[from]]
  const seen = new Set<PieceState>([from])
  while (queue.length) {
    const path = queue.shift()!
    const last = path[path.length - 1]
    if (last === to) return path
    for (const next of productionTransitions[last]) {
      if (!seen.has(next)) { seen.add(next); queue.push([...path, next]) }
    }
  }
  return null
}

/**
 * Movimientos para que `state` llegue a `target` piezas escribiendo directo en la celda
 * (llenado de planta). Toma las piezas de los estados anteriores más cercanos y sigue
 * transiciones válidas. Devuelve un mensaje si no se puede: las piezas no retroceden.
 */
export function movesToReach(row: Pick<ProgressRow, 'id' | 'code' | 'counts'>, state: PieceState, target: number): ProductionMove[] | string {
  const current = row.counts[state]
  if (!Number.isSafeInteger(target) || target < 0) return 'Escribe un número entero.'
  if (target === current) return []
  if (state === 'pending') return 'Pendiente se ajusta solo al avanzar piezas.'
  if (target < current) return `${row.code}: las piezas no retroceden. Escribe el avance en la columna a la que pasan.`
  let remaining = target - current
  const earlier = flowOrder.slice(0, flowOrder.indexOf(state)).reverse()
  const available = earlier.reduce((total, source) => total + row.counts[source], 0)
  if (remaining > available) return `${row.code}: sólo hay ${available} ${available === 1 ? 'pieza' : 'piezas'} antes de este estado.`
  const moves: ProductionMove[] = []
  for (const source of earlier) {
    if (!remaining) break
    const take = Math.min(row.counts[source], remaining)
    if (!take) continue
    const path = transitionPath(source, state)
    if (!path) continue
    for (let index = 1; index < path.length; index++) {
      moves.push({ id: row.id, from: path[index - 1], to: path[index], quantity: take })
    }
    remaining -= take
  }
  return remaining ? `${row.code}: no hay un paso válido hacia ${stateLabels[state]}.` : moves
}

export function previewProductionMoves(rows: ProgressRow[], moves: ProductionMove[]) {
  const changes = new Map<string, ProgressRow>()
  const base = new Map(rows.map(row => [row.id, row]))
  for (const move of moves) {
    const row = changes.get(move.id) ?? base.get(move.id)
    if (!row?.included || !productionTransitions[move.from]?.includes(move.to)
      || !Number.isSafeInteger(move.quantity) || move.quantity <= 0 || move.quantity > row.counts[move.from]) {
      return null
    }
    const counts = { ...row.counts }
    counts[move.from] -= move.quantity
    counts[move.to] += move.quantity
    changes.set(row.id, { ...row, counts })
  }
  return rows.map(row => changes.get(row.id) ?? row)
}
export function savePackingProgress(orderId: number, plId: number, payload: Record<string, unknown>) {
  return postJson<{ data: PackingProgress }>(`${progressPath(orderId, plId)}/avance`, payload)
}
/** Administrador: cambia las piezas de un código del lote; el avance se conserva y sólo cambian las pendientes. */
export function changeLotCodeQuantity(orderId: number, plId: number, componentId: string,
  payload: { quantity: number; expected_quantity: number; observation?: string }) {
  return postJson<{ data: { code: string; before: number; quantity: number } }>(
    `${progressPath(orderId, plId)}/codes/${componentId}/quantity`, payload)
}
/** Informe general de avance (TSM-PR-FOR-01) en PDF, listo para descargar. */
export async function downloadProgressReport(orderId: number, plId: number, asOf: string) {
  const query = asOf ? `?as_of=${encodeURIComponent(asOf)}` : ''
  const response = await fetch(`${progressPath(orderId, plId)}/avance/informe.pdf${query}`, { credentials: 'include', cache: 'no-store' })
  if (!response.ok) {
    let message = 'No se pudo generar el informe.'
    try { message = (await response.json())?.error?.message || message } catch { /* respuesta sin JSON */ }
    throw new Error(message)
  }
  const disposition = response.headers.get('Content-Disposition') || ''
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] || 'Informe_Avance.pdf'
  return { blob: await response.blob(), name }
}
export function progressDocument(orderId: number, plId: number, manual: boolean, asOf: string) {
  return postJson<{ data: { html_report: string } }>(`${progressPath(orderId, plId)}/avance/document`, { manual, as_of: asOf || null })
}
export function distributionError(row: Pick<ProgressRow, 'code' | 'counts' | 'quantity'>): string | null {
  const values = Object.values(row.counts)
  return values.some(n => !Number.isInteger(n) || n < 0) || values.reduce((a, b) => a + b, 0) !== row.quantity
    ? `${row.code}: la distribución debe sumar ${row.quantity} piezas enteras, sin negativos.` : null
}
export function editDistribution<T extends Pick<ProgressRow, 'quantity' | 'counts'>>(row: T, state: PieceState, quantity: number): T {
  const counts = { ...row.counts, [state]: quantity }
  counts.pending = row.quantity - columnStates.filter(s => s !== 'pending').reduce((total, s) => total + counts[s], 0)
  return { ...row, counts }
}

export function summarizeDraft(rows: SharedProgressRow[]): ProgressSummary {
  const quantity = rows.reduce((total, row) => total + row.quantity, 0)
  const known = rows.filter(row => row.weight !== null)
  const weight = known.reduce((total, row) => total + Number(row.weight), 0)
  function measure(states: PieceState[]): ProgressMeasure {
    const count = rows.reduce((total, row) => total + states.reduce((n, state) => n + row.counts[state], 0), 0)
    const kg = known.reduce((total, row) => row.quantity > 0
      ? total + states.reduce((n, state) => n + row.counts[state], 0) * Number(row.weight) / row.quantity
      : total, 0)
    return { quantity: count, weight: known.length ? kg : null,
      quantity_percent: quantity ? (100 * count) / quantity : 0, weight_percent: weight ? (100 * kg) / weight : null }
  }
  const states = Object.fromEntries(columnStates.map(state => [state, measure([state])])) as Record<PieceState, ProgressMeasure>
  return { codes: rows.length, quantity, weight: known.length ? weight : null, known_weight_codes: known.length,
    missing_weight_codes: rows.length - known.length, coverage_complete: known.length === rows.length,
    missing_weight_quantity: quantity - known.reduce((total, row) => total + row.quantity, 0), states,
    groups: { pending: states.pending, fabrication: measure(['enabled', 'process']), ready: states.ready,
      galvanized: states.galvanized, complete: states.complete },
    fabrication_finished_quantity: states.ready.quantity + states.galvanized.quantity + states.complete.quantity }
}
export function plantDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
