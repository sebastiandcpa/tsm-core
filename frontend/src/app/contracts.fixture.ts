/**
 * COMPILE-TIME API CONTRACT FIXTURE — not shipped code, not data.
 *
 * Why this file exists: during the NIGHT-MASTER audit the Warehouse and Settings
 * pages were reading field names the API had never returned (Spanish keys vs the
 * real English payload, `roles: string[]` vs `[{clave, nombre}]`, `stats.activos`
 * vs `stats.active`). Those bugs were invisible because nothing compared the
 * TypeScript types against a real response shape.
 *
 * Each constant below is the *shape* of an actual backend payload, annotated with
 * the serializer it mirrors. Values are neutral placeholders — never real OT data.
 * If a backend serializer renames or drops a field and the corresponding type is
 * updated, `npm run typecheck` fails here until both sides agree again.
 *
 * Nothing imports this module, so it is never bundled. Keep it in sync whenever an
 * endpoint contract changes, and delete an entry only when its endpoint is retired.
 */

import type { OrderListItem, OrderSummary } from '../features/orders/types'
import type {
  ProductionOrderListItem,
  ProductionOrderWorkspace,
  ProductionTrackingData,
} from '../features/production/types'
import type { DashboardData } from '../features/dashboard/api'
import type { ReportOrder } from '../features/reports/api'
import type { RoleOption, SettingsStats, UserData } from '../features/users/api'
import type { SupplyItem, WarehouseKPIs, WarehouseOrder } from '../features/warehouse/api'

/** utils/order_read_model._order_dto */
export const ORDER_LIST_ITEM: OrderListItem = {
  id: 0,
  number: 'OT-0000',
  client: null,
  description: null,
  status: null,
  dates: { start: null, end: null, doc_start: null, doc_commitment: null },
  fechas: {
    fecha_creacion: null,
    fecha_creacion_estimada: false,
    fecha_inicio_fabricacion_real: null,
    fecha_fin_fabricacion_real: null,
    fecha_inicio_fabricacion_configurada: null,
    fecha_fin_fabricacion_configurada: null,
    fecha_termino_documental: null,
    fecha_termino_documental_incierta: false,
    fecha_despacho_planificada: null,
    fecha_despacho_real: null,
  },
  nota: null,
  // Sólo fabricación: el abastecimiento salió del listado.
  progress: { production: 0 },
}

/** utils/order_read_model.get_order_summary */
export const ORDER_SUMMARY: OrderSummary = {
  ...ORDER_LIST_ITEM,
  // El recurso individual conserva el abastecimiento: lo lee la vista de Almacén.
  progress: { production: 0, warehouse: 0 },
  site: null,
  summary: {
    packing_lists: 0,
    fabrication_items: 0,
    supply_items: 0,
    total_weight_kg: 0,
    advanced_weight_kg: 0,
  },
  legacy_routes: {
    orders: '/catalogo-ot',
    production: '/produccion/0',
    tracking: '/seguimiento/ot/OT-0000',
    warehouse: '/mes/almacen?ot=0',
  },
}

/** utils/production_order_read_model.get_production_order_workspace + controllers/api_v1_controller capabilities */
export const PRODUCTION_ORDER_WORKSPACE: ProductionOrderWorkspace = {
  order: {
    id: 0,
    number: 'OT-0000',
    client: null,
    description: null,
    status: null,
    dates: { start: null, end: null },
    site: null,
  },
  summary: {
    progress: 0,
    total_weight_kg: 0,
    advanced_weight_kg: 0,
    unweighted_components: 0,
    integrity_issues: 0,
    packing_lists: 0,
    fabrication_items: 0,
    supply_items: 0,
  },
  packing_lists: [{ id: 0, name: '', site: null, order: 0, version: 1, component_count: 0 }],
  selected_packing_list: {
    id: 0,
    name: '',
    site: null,
    progress: 0,
    total_weight_kg: 0,
    advanced_weight_kg: 0,
  },
  routes: [{ id: 0, code: '', name: '', processes: [{ process_id: 1, code: 'hab', name: 'Habilitado', order: 0, weight: 100 }] }],
  route_configuration: {
    mode: 'MANUAL',
    schema_ready: true,
    state: 'ACTIVE',
    route_id: 0,
    code: 'OTM-0',
    name: 'Ruta OT',
    steps: [{ id: 1, process_id: 1, code: 'hab', name: 'Habilitado', order: 0, weight: 100 }],
    total_weight: 100,
    active_version: {
      id: 1,
      number: 1,
      state: 'PUBLICADA',
      total_weight: 100,
      steps: [{ id: 1, process_id: 1, code: 'hab', name: 'Habilitado', order: 0, weight: 100 }],
    },
    draft_version: null,
    active_route_code: 'OTM-0',
    executable: true,
    locked: false,
    lock_reason: null,
    catalog: [{ id: 1, code: 'hab', name: 'Habilitado' }],
  },
  process_columns: [{ code: 'hab', name: 'Habilitado' }],
  components: [{
    id: 0,
    code: '',
    description: null,
    quantity: 0,
    unit: 'UND',
    profile: null,
    material: null,
    length_mm: null,
    unit_weight_kg: null,
    total_weight_kg: null,
    route: null,
    dates: { start: null, end: null },
    progress: 0,
    processes: [{
      code: 'hab',
      process_id: 1,
      name: 'Habilitado',
      order: 0,
      weight: 100,
      state: 'PENDIENTE',
      completed_quantity: null,
      progress: null,
      dates: { start: null, end: null },
    }],
  }],
  progress_issues: [],
  legacy_routes: { workspace: '/produccion/0', tracking: '/seguimiento/ot/OT-0000' },
  capabilities: { view: true, edit: false, execute: false, configure_route: false, view_tracking: false, view_reports: false },
}

/** utils/production_read_model._order_dto */
export const PRODUCTION_ORDER_LIST_ITEM: ProductionOrderListItem = {
  id: 0,
  number: 'OT-0000',
  client: null,
  description: null,
  status: null,
  dates: { start: null, end: null },
  progress: { physical: 0, total_weight_kg: 0, advanced_weight_kg: 0 },
  preparation: { packing_lists: 0, fabrication_items: 0, supply_items: 0, sites: [] },
  route: {
    names: [],
    processes: [{ code: 'hab', name: 'Habilitado', progress: 0 }],
    completed_processes: 0,
    total_processes: 1,
  },
  attention_codes: [],
  legacy_routes: { workspace: '/produccion/0' },
}

/** utils/production_read_model.get_production_tracking */
export const PRODUCTION_TRACKING: ProductionTrackingData = {
  summary: {
    active_orders: 0,
    physical_progress: 0,
    delayed_orders: 0,
    prepared_orders: 0,
    total_weight_kg: 0,
    advanced_weight_kg: 0,
  },
  orders: [PRODUCTION_ORDER_LIST_ITEM],
  processes: [{
    code: 'hab',
    name: 'Habilitado',
    progress: 0,
    total_weight_kg: 0,
    advanced_weight_kg: 0,
  }],
  alerts: [{ level: 'low', title: '', detail: '' }],
  meta: { total_active: 0, filtered: 0, attention: 'all' },
}

/** controllers/mes_controller._warehouse_orders (+ utils/warehouse_progress.warehouse_progress_summary) */
export const WAREHOUSE_ORDER: WarehouseOrder = {
  ot_id: 0,
  ot: 'OT-0000',
  cliente: null,
  description: '-',
  start: null,
  end: null,
  ot_state: null,
  requirements: 0,
  pending: 0,
  in_purchase: 0,
  purchased: 0,
  not_purchased: 0,
  available: 0,
  dispatched: 0,
  in_progress: 0,
  eligible_quantity: 0,
  advanced_quantity: 0,
  progress: 0,
  packing_lists: 0,
  production_progress: 0,
  warehouse_state: '',
}

/** controllers/mes_controller._warehouse_supply_payload */
export const WAREHOUSE_SUPPLY: SupplyItem = {
  id: 0,
  ot_id: 0,
  ot: 'OT-0000',
  cliente: null,
  pl_id: 0,
  pl: '',
  site: 'Sin site',
  code: null,
  category: 'PERNERIA',
  subcategory: 'Perneria',
  description: '-',
  quantity: 0,
  unit: 'UND',
  weight_kg: 0,
  state: 'Pendiente',
  pl_version: 1,
}

/** utils/warehouse_progress.warehouse_progress_summary */
export const WAREHOUSE_KPIS: WarehouseKPIs = {
  requirements: 0,
  pending: 0,
  in_purchase: 0,
  purchased: 0,
  not_purchased: 0,
  available: 0,
  dispatched: 0,
  in_progress: 0,
  eligible_quantity: 0,
  advanced_quantity: 0,
  progress: 0,
}

/** controllers/api_v1_controller.users_collection */
export const SETTINGS_USER: UserData = { id: 0, nombre: '', username: '', roles: [], activo: true, ultimo_acceso: null }
export const SETTINGS_ROLE: RoleOption = { clave: 'produccion_oficina', nombre: 'Producción Oficina' }
export const SETTINGS_STATS: SettingsStats = { total: 0, active: 0, admins: 0, office: 0, plant: 0 }

/** controllers/api_v1_controller.reports_orders */
export const REPORT_ORDER: ReportOrder = {
  id: 0,
  number: 'OT-0000',
  client: '',
  description: '-',
  status: '',
}

/** read_models/dashboard_read_model.build_dashboard */
export const DASHBOARD: DashboardData = {
  period: { from: '2000-01-01', to: '2000-01-14' },
  kpis: {
    orders_in_fabrication: 0,
    man_hours: '0.000',
    participating_workers: 0,
    delayed_orders: 0,
  },
  charts: {
    man_hours_by_process: [{ process_id: 0, code: 'hab', name: 'Habilitado', man_hours: '0.000' }],
    man_hours_by_order: [{ ot_id: 0, ot: 'OT-0000', client: null, man_hours: '0.000' }],
    man_hours_by_order_process: [],
  },
  labor_quality: {
    overtime_hours: '0.000',
    unpriced_hours: '0.000',
    unpriced_records: 0,
    cost_center_hours: [{ code: 'CCO-002', name: 'Actividades generales de planta', man_hours: '0.000' }],
  },
  current: {
    kpis: { active_orders: 0, average_progress: 0, in_production: 0, production_completed: 0, pending_close: 0, with_tracking: 0, without_fabrication_start: 0 },
    process_status: [],
    progress_distribution: { not_started: 0, between_1_49: 0, between_50_99: 0, completed: 0, total: 0 },
    lowest_progress: [],
    clients: [],
    tracking: { photos_total: 0, documents_total: 0, orders_with_tracking: 0, by_process: [], process_breakdown_available: false, process_breakdown_note: '' },
    orders: [],
    filters: { clients: [], sites: [] },
    truncated: false,
  },
  temporal: { recent_activity: { available: false, events: [], truncated: false, note: null } },
  orders: [{
    ot_id: 0,
    ot: 'OT-0000',
    client: null,
    description: null,
    status: null,
    fabrication_start: null,
    production_end: null,
    calendar_days: null,
    effective_days: 0,
    worker_days: 0,
    man_hours: '0.000',
    participating_workers: 0,
    physical_progress: null,
    related_kg: null,
    delayed: false,
  }],
  alerts: [{ code: 'DELAYED_ORDER', severity: 'alta', ot_id: 0, ot: 'OT-0000', message: '' }],
  data_quality: {
    tareo_available: true,
    production_metadata_available: true,
    required_revision: null,
    orders_without_fabrication_dates: 0,
    orders_without_production_end: 0,
    notes: [],
  },
  confidential: {
    labor_cost_total: '0.00',
    labor_cost_by_order: [{ ot_id: 0, ot: 'OT-0000', labor_cost: '0.00' }],
    labor_cost_by_day: [{ date: '2026-09-05', ot_id: 0, labor_cost: '0.00' }],
  },
}
