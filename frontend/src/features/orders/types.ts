/**
 * Orders (Catálogo OT) API contracts — mirrors utils/order_read_model.
 */

import type { OrderDocumentDates } from '../../shared/types'

export interface OrderProgress {
  production: number
  warehouse: number
}

/**
 * El ciclo real de la OT, cada fecha con su fuente de verdad
 * (read_models/order_read_model._lifecycle_extras). Ninguna se deduce de otra:
 * `null` significa «no consta», nunca «hoy» ni una aproximación.
 */
export interface OrderLifecycleDates {
  /** Inicio declarado en el documento; en registros antiguos, creación técnica no estimada. */
  fecha_creacion: string | null
  fecha_creacion_estimada: boolean
  /** Primer avance real en un proceso de fabricación. */
  fecha_inicio_fabricacion_real: string | null
  /** Día en que se declaró terminada la producción. */
  fecha_fin_fabricacion_real: string | null
  /** Inicio definido desde Editar OT. */
  fecha_inicio_fabricacion_configurada: string | null
  /** Término opcional definido desde Editar OT. */
  fecha_fin_fabricacion_configurada: string | null
  /** Término declarado en el documento de origen. Una reprogramación no lo mueve. */
  fecha_termino_documental: string | null
  /** La OT ya estaba reprogramada cuando se guardó el término original. */
  fecha_termino_documental_incierta: boolean
  fecha_despacho_planificada: string | null
  /** Sólo cuando todo lo despachable está despachado. */
  fecha_despacho_real: string | null
}

/** Contexto operativo corto. No cambia estado, fechas ni avance. */
export interface OrderNote {
  texto: string
  actualizada_por: string | null
  /** Instante UTC en ISO 8601. */
  actualizada_en: string | null
}

export interface OrderListItem {
  id: number
  number: string
  client: string | null
  description: string | null
  status: string | null
  dates: OrderDocumentDates
  fechas?: OrderLifecycleDates
  nota?: OrderNote | null
  /** Sólo fabricación: el abastecimiento salió del listado. */
  progress: Pick<OrderProgress, 'production'>
}

/**
 * Lo que declara el documento que originó la OT, más el compromiso original
 * inmutable. Sólo viaja en el recurso individual: el listado no lo necesita.
 */
/** Tres estados: `null` es «el documento no lo dice», que no es NO. */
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
  /**
   * Identidad de una Sub-OT ya guardada. Devolverla al confirmar hace que se
   * actualice en lugar de recrearse; las nuevas no la llevan.
   */
  id?: number | null
  numero: string | null
  descripcion: string | null
  /** Texto mientras se edita; el servidor lo valida como entero. */
  cantidad: number | string | null
}

/**
 * Los datos documentales tal como se revisan y se confirman. Vacío es `null`:
 * un peso sin informar no es cero y un indicador en blanco no es NO.
 */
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

/** Un PDF analizado y todavía sin confirmar. Nada de la OT cambió aún. */
export interface OriginDocumentAnalysis {
  id: string
  archivo: { nombre: string; tamano: number }
  estado: 'ANALIZADO' | 'SIN_TEXTO'
  aviso: string | null
  analizador_version: string | null
  paginas: number | null
  propuesta: OriginDocumentData
  /** Campos leídos con baja confianza, p. ej. por la errata «Cilente». */
  revisar: string[]
  order_id: number | null
  expira_en: string
  /** Sólo al cargar sobre una OT existente. */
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
  /** El PDF original en `documentos_seguimiento`, si se cargó uno. */
  documento?: OriginDocumentFile | null
  documento_cargado_por?: string | null
  documento_cargado_en?: string | null
  analizador_version?: string | null
  ot_id: number
  fecha_creacion_ot: string | null
  /** La fecha se dedujo de un rastro indirecto y es posterior a la real. */
  fecha_creacion_estimada: boolean
  doc_tipo: string | null
  doc_numero: string | null
  doc_fecha_emision: string | null
  comp_termino_original: string | null
  /** La OT se reprogramó antes de que se guardara el original, que se perdió. */
  comp_termino_incierto: boolean
  area_responsable: string | null
  lugar_entrega: string | null
  documento_id: number | null
}

export interface OrderSummary extends OrderListItem {
  /** El recurso individual conserva el abastecimiento: lo lee la vista de Almacén. */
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

/**
 * Estado operativo de una persona en la OT, derivado por el backend de lo que
 * producción tiene registrado. No es un estado nuevo del dominio: `ASIGNADO`
 * significa exactamente «tiene asignación activa y ninguna sesión abierta»,
 * que no es lo mismo que estar trabajando.
 */
export type PersonOperationalState =
  | 'EN_EJECUCION'
  | 'PAUSADO'
  | 'ASIGNADO'
  | 'SIN_SESION_ACTIVA'
  | 'SIN_REGISTRO'

/** Sesión de trabajo vigente, tal como está registrada. */
export interface PersonSession {
  state: 'ABIERTA' | 'PAUSADA'
  started_at: string | null
  component_code?: string | null
  process_name?: string | null
  process_key?: string | null
}

/** Elemento en el que participa la persona, con su proceso y fechas. */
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
  /** Roles de sus asignaciones activas: RESPONSABLE, APOYO. */
  roles?: string[]
  operational_state?: PersonOperationalState
  active_assignments?: number
  session_count?: number
  current_session?: PersonSession | null
  last_session_end?: string | null
  /**
   * Unidades que los eventos atribuyen explícitamente a sus sesiones. Lo que
   * se registró sin sesión no se reparte: no habría evidencia de quién lo hizo.
   */
  recorded_units?: number
  recorded_units_attributable?: boolean
  /** Falso mientras el esquema no tenga la ejecución V5 registrada. */
  execution_data_available?: boolean
}

export interface WorkspacePhoto {
  id: number | string
  drive_file_id?: string
  name: string
  /** The original photograph; fetched only when the operator opens it. */
  image_url: string
  /** Drive-rendered preview used by every card. */
  thumbnail_url?: string | null
  description?: string | null
  context?: string | null
  process?: string | null
  /** EXIF capture date read from Drive when the photo was published. */
  capture_date?: string | null
  created_time?: string | null
  /**
   * The instant the gallery files this photograph under, UTC with an offset.
   * The server resolves it: the moment encoded in a Timestamp-app filename
   * when there is one, the TSM publication date otherwise.
   */
  effective_date?: string | null
  /** Which of the two `effective_date` turned out to be. */
  date_source?: 'capture' | 'upload'
  updated_at?: string | null
  uploaded_by?: string | null
}

/** The three OT file tabs, as understood by services/drive_picker. */
export type DrivePickerMode = 'photos' | 'drawings' | 'documents'

/** One file that already exists in the OT's Google Drive folder. */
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
  /** Already referenced by this OT's workspace. */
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
  /** Publication cap, sent by the photo tab only. */
  max_photos?: number
}

export interface WorkspaceDocument {
  id: number
  drive_file_id?: string
  category?: 'planos' | 'otros'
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
  /** Mensaje destacado como aviso importante (docs/NOTIFICATIONS_CONTRACT.md §2.8). */
  importante?: { etiqueta: ImportantMessageLabel; marcado_en: string | null } | null
  /** Cuándo el usuario en sesión vio este mensaje importante. */
  mi_lectura?: { leido_en: string } | null
  /** Sólo para el autor de un mensaje importante. */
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
    overall_progress: number
    component_count: number
    completed_count: number
    lot_count: number
    personnel: WorkspacePerson[]
    /** `null` = sin `photos.view` (no «sin fotografías»). */
    photos: WorkspacePhoto[] | null
    processes: WorkspaceProcess[]
    lots: WorkspaceLot[]
    /** `null` = sin `messages.view`. */
    manual_messages: WorkspaceEvent[] | null
    audit_events: WorkspaceEvent[]
    section_errors?: Record<string, WorkspaceSectionError | string | null>
  }
  /** `null` = sin `documents.view`. */
  documents: {
    planos: WorkspaceDocument[] | WorkspaceDocument | null
    otros: WorkspaceDocument[] | WorkspaceDocument | null
  } | null
  section_errors?: Record<string, WorkspaceSectionError | string | null>
  capabilities: {
    edit_ot: boolean
    open_production: boolean
    manage_tracking?: boolean
    generate_photo_report?: boolean
    /** 0030 applied: Planos/Otros use append-only multi-reference contracts. */
    tracking_documents_v2?: boolean
    /** Lectura del contenido publicado, cada una con su permiso. */
    view_messages?: boolean
    view_photos?: boolean
    edit_header_photo?: boolean
    header_photo_available?: boolean
    view_documents?: boolean
    /** Pestaña completa de preparación; no limita el contexto del tareo. */
    view_scope?: boolean
  }
}
