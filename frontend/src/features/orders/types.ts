/**
 * Orders (Catálogo OT) API contracts — mirrors utils/order_read_model.
 */

import type { OrderDates } from '../../shared/types'

export interface OrderProgress {
  production: number
  warehouse: number
}

export interface OrderListItem {
  id: number
  number: string
  client: string | null
  description: string | null
  status: string | null
  dates: OrderDates
  progress: OrderProgress
}

export interface OrderSummary extends OrderListItem {
  version?: number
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
}

export interface WorkspacePhoto {
  id: number | string
  drive_file_id?: string
  name: string
  image_url: string
  description?: string | null
  context?: string | null
  process?: string | null
  updated_at?: string | null
  uploaded_by?: string | null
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
  mensaje: string
  fecha?: string
  fecha_creacion?: string
}

export interface WorkspaceSectionError {
  code?: string
  message: string
  status?: number
}

export interface OrderWorkspace {
  order: OrderSummary
  tracking: {
    overall_progress: number
    component_count: number
    completed_count: number
    lot_count: number
    personnel: WorkspacePerson[]
    photos: WorkspacePhoto[]
    processes: WorkspaceProcess[]
    lots: WorkspaceLot[]
    manual_messages: WorkspaceEvent[]
    audit_events: WorkspaceEvent[]
    section_errors?: Record<string, WorkspaceSectionError | string | null>
  }
  documents: {
    planos: WorkspaceDocument[] | WorkspaceDocument | null
    otros: WorkspaceDocument[] | WorkspaceDocument | null
  }
  section_errors?: Record<string, WorkspaceSectionError | string | null>
  capabilities: {
    edit_ot: boolean
    open_production: boolean
    manage_tracking?: boolean
    generate_photo_report?: boolean
  }
}
