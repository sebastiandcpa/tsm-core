
import type { OrderDocumentDates } from '../../shared/types'

export interface OrderProgress {
  production: number
  warehouse: number
}

export interface OrderLifecycleDates {
  fecha_creacion: string | null
  fecha_creacion_estimada: boolean
  fecha_inicio_fabricacion_real: string | null
  fecha_fin_fabricacion_real: string | null
  fecha_inicio_fabricacion_configurada: string | null
  fecha_fin_fabricacion_configurada: string | null
  fecha_termino_documental: string | null
  fecha_termino_documental_incierta: boolean
  fecha_despacho_planificada: string | null
  fecha_despacho_real: string | null
}

export interface OrderNote {
  texto: string
  actualizada_por: string | null
  actualizada_en: string | null
}

export interface OrderCatalogOperational {
  lots: number
  elements: number
  completed: number
  personnel: number
  pieces: Record<'pending' | 'fabrication' | 'ready' | 'galvanized' | 'complete', number> | null
}

export interface OrderListItem {
  production_mode?: 'SIMPLE' | 'DETAILED'
  simple_summary?: { total: number; done: number; started_on: string | null; finished_on: string | null } | null
  id: number
  number: string
  client: string | null
  description: string | null
  status: string | null
  dates: OrderDocumentDates
  fechas?: OrderLifecycleDates
  nota?: OrderNote | null
  operational?: OrderCatalogOperational
  progress: Pick<OrderProgress, 'production'>
}

export type TriState = boolean | null

export interface OriginFeatures {
  tratamiento: TriState
  accesorios: TriState
  perneria: TriState
  plantilla: TriState
  pintura: TriState
  sistema: TriState
  montaje: TriState
  transporte: TriState
}

export interface OriginSubOt {
  id?: number | null
  numero: string | null
  descripcion: string | null
  cantidad: number | string | null
}

export interface OriginDocumentData {
  doc_tipo: string | null
  doc_numero: string | null
  doc_fecha_emision: string | null
  cliente_documental: string | null
  ruc_cliente: string | null
  doc_presupuesto: string | null
  doc_orden_compra: string | null
  cantidad: number | string | null
  suministro: string | null
  lugar_entrega: string | null
  area_responsable: string | null
  doc_fecha_inicio: string | null
  doc_fecha_termino: string | null
  peso_acero_kg: number | string | null
  peso_perneria_kg: number | string | null
  caracteristicas: OriginFeatures
  sub_ot: OriginSubOt[]
}

export interface OriginComparisonRow {
  campo: string
  etiqueta: string
  actual: unknown
  detectado: unknown
  estado: 'IGUAL' | 'NUEVO' | 'DIFERENTE' | 'SIN_DATO' | 'NO_DETECTADO'
}

export interface OriginDocumentAnalysis {
  id: string
  archivo: { nombre: string; tamano: number }
  estado: 'ANALIZADO' | 'SIN_TEXTO'
  aviso: string | null
  analizador_version: string | null
  paginas: number | null
  propuesta: OriginDocumentData
  revisar: string[]
  order_id: number | null
  expira_en: string
  actual: OriginDocumentData | null
  comparacion: OriginComparisonRow[] | null
}

export interface OriginDocumentFile {
  id: number
  name: string
  mime_type: string
  size: number | null
  previewable: boolean
  preview_url: string | null
  download_url: string | null
}

export interface OrderOrigin extends Partial<Omit<OriginDocumentData, 'doc_tipo' | 'doc_numero' | 'doc_fecha_emision' | 'area_responsable' | 'lugar_entrega'>> {
  documento?: OriginDocumentFile | null
  documento_cargado_por?: string | null
  documento_cargado_en?: string | null
  analizador_version?: string | null
  ot_id: number
  fecha_creacion_ot: string | null
  fecha_creacion_estimada: boolean
  doc_tipo: string | null
  doc_numero: string | null
  doc_fecha_emision: string | null
  comp_termino_original: string | null
  comp_termino_incierto: boolean
  area_responsable: string | null
  lugar_entrega: string | null
  documento_id: number | null
}

export interface OrderSummary extends OrderListItem {
  progress: OrderProgress
  version?: number
  origin?: OrderOrigin | null
  site: string | null
  summary: {
    packing_lists: number
    fabrication_items: number
    supply_items: number
    total_weight_kg: number
    advanced_weight_kg: number
  }
  legacy_routes: {
    orders: string
    production?: string
    tracking?: string
    warehouse?: string
  }
}

export interface WorkspaceProcess {
  key: string
  name: string
  progress: number
  status: string
  active?: boolean
}

export interface WorkspaceLot {
  id: number
  name: string
  site?: string | null
  progress: number
  status: string
  component_count: number
  unit_count: number
  completed_count: number
  in_progress_count: number
  pending_count: number
  processes?: WorkspaceProcess[]
}

export type PersonOperationalState =
  | 'EN_EJECUCION'
  | 'PAUSADO'
  | 'ASIGNADO'
  | 'SIN_SESION_ACTIVA'
  | 'SIN_REGISTRO'

export interface PersonSession {
  state: 'ABIERTA' | 'PAUSADA'
  started_at: string | null
  component_code?: string | null
  process_name?: string | null
  process_key?: string | null
}

export interface PersonElement {
  id: number
  code: string
  brand?: string
  description?: string
  lot?: string
  processes?: string
  start_date?: string | null
  end_date?: string | null
}

export interface WorkspacePerson {
  id?: number
  name: string
  principal_position?: string | { id?: number; name?: string; nombre?: string } | null
  position?: string | null
  position_name?: string | null
  processes?: string | null
  assignment_context?: string | null
  component_count?: number
  lot_count?: number
  elements?: PersonElement[]
  roles?: string[]
  operational_state?: PersonOperationalState
  active_assignments?: number
  session_count?: number
  current_session?: PersonSession | null
  last_session_end?: string | null
  recorded_units?: number
  recorded_units_attributable?: boolean
  execution_data_available?: boolean
}

export interface WorkspacePhoto {
  id: number | string
  drive_file_id?: string
  name: string
  image_url: string
  thumbnail_url?: string | null
  description?: string | null
  context?: string | null
  process?: string | null
  capture_date?: string | null
  created_time?: string | null
  effective_date?: string | null
  date_source?: 'capture' | 'upload'
  updated_at?: string | null
  uploaded_by?: string | null
}

export type DrivePickerMode = 'photos' | 'reports' | 'documents'

export interface DriveCandidate {
  id: string
  name: string
  mime_type: string
  size?: number | null
  modified_time?: string | null
  capture_date?: string | null
  created_time?: string | null
  previewable?: boolean
  thumbnail_url?: string | null
  folder_id: string
  folder_name?: string | null
  location_label?: string | null
  published?: boolean
}

export interface DriveCandidateList {
  category: string
  label: string
  presentation: 'gallery' | 'documents'
  expected_folders: string[]
  folder_found: boolean
  ot_folder_found: boolean
  category_folder_found: boolean
  folder_id: string | null
  folder_name: string | null
  source_folders: { id: string; name: string; location_label: string }[]
  files: DriveCandidate[]
  max_photos?: number
}

export interface WorkspaceDocument {
  id: number
  drive_file_id?: string
  category?: 'reportes' | 'otros'
  thumbnail_url?: string | null
  nombre?: string
  name?: string
  mime_type: string
  size?: number | null
  folder_name?: string | null
  previewable?: boolean
  preview_url?: string | null
  download_url?: string | null
  fecha_actualizacion?: string | null
  updated_at?: string | null
  uploaded_by?: string | null
}

export interface WorkspaceEvent {
  id: number
  ot_id?: number
  usuario_id?: number | null
  usuario_nombre?: string | null
  tipo?: string | null
  mensaje: string
  fecha?: string
  fecha_creacion?: string
  importante?: { etiqueta: ImportantMessageLabel; marcado_en: string | null } | null
  mi_lectura?: { leido_en: string } | null
  lecturas?: { leidos: number; destinatarios: number } | null
}

export type ImportantMessageLabel = 'FALTA_MATERIAL' | 'CALIDAD' | 'SEGURIDAD' | 'GENERAL'

export interface OrderIncident {
  id: number
  order_id: number
  lot_id: number | null
  lot_name: string | null
  component_id: number | null
  component_code: string | null
  process_name: string | null
  type: string
  severity: string
  state: string
  description: string
  reporter: string
  reported_at: string | null
  resolution: string | null
}

export interface WorkspaceSectionError {
  code?: string
  message: string
  status?: number
}

export interface OrderHeaderCover {
  drive_file_id?: string | null
  kind: 'photo' | 'illustration' | 'none'
  image_url: string | null
  name: string
  x: number
  y: number
  zoom: number
  version: number
  updated_at: string
  updated_by: string | null
}

export interface OrderWorkspace {
  header_cover?: OrderHeaderCover | null
  order: OrderSummary
  tracking: {
    packing_metrics?: { quantity: number | null; weight: number | null } | null
    overall_progress: number
    component_count: number
    completed_count: number
    lot_count: number
    personnel: WorkspacePerson[]
    photos: WorkspacePhoto[] | null
    processes: WorkspaceProcess[]
    lots: WorkspaceLot[]
    manual_messages: WorkspaceEvent[] | null
    audit_events: WorkspaceEvent[]
    section_errors?: Record<string, WorkspaceSectionError | string | null>
  }
  documents: {
    reportes: WorkspaceDocument[] | WorkspaceDocument | null
    otros: WorkspaceDocument[] | WorkspaceDocument | null
  } | null
  section_errors?: Record<string, WorkspaceSectionError | string | null>
  capabilities: {
    edit_ot: boolean
    open_production: boolean
    manage_tracking?: boolean
    generate_photo_report?: boolean
    tracking_documents_v2?: boolean
    view_messages?: boolean
    view_photos?: boolean
    edit_header_photo?: boolean
    header_photo_available?: boolean
    view_documents?: boolean
    view_scope?: boolean
  }
}
