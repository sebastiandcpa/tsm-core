import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-500.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-700.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/shell.css'
import './styles/data.css'
import './features/orders/orders.css'
import './features/production/production.css'
import './features/production/production-order.css'
import './features/labor/labor.css'
import './styles/approved-design.css'
import { SessionProvider } from './shared/session'
import { OrderWorkspacePage } from './features/orders/OrderWorkspacePage'
import type { OrderWorkspace, OrderIncident } from './features/orders/types'
import type { OrderScope } from './features/orders/scope/types'

// Vista aislada para revisar el diseño. Ninguna petición llega al servidor.
const orderId = 7
const orderNumber = '2026-0138'
const workspace: OrderWorkspace = {
  order: {
    id: orderId, number: orderNumber, client: 'HMF SMART SOLUTIONS GMBH SUCURSAL DEL PERU',
    description: 'Suministro de 20 TAC 21 mts para proyecto GALVANIZADO Y PINTADO',
    status: 'En Proceso', site: null,
    dates: { start: '2026-09-23', end: '2026-10-27', doc_start: '2026-09-23', doc_commitment: '2026-10-27' },
    fechas: {
      fecha_creacion: null, fecha_creacion_estimada: false,
      fecha_inicio_fabricacion_real: null, fecha_fin_fabricacion_real: null,
      fecha_inicio_fabricacion_configurada: null, fecha_fin_fabricacion_configurada: null,
      fecha_termino_documental: '2026-10-27', fecha_termino_documental_incierta: false,
      fecha_despacho_planificada: null, fecha_despacho_real: null,
    },
    progress: { production: 62.5, warehouse: 40 },
    summary: { packing_lists: 2, fabrication_items: 8, supply_items: 3, total_weight_kg: 8400, advanced_weight_kg: 5250 },
    legacy_routes: { orders: '/orders', production: '/production/orders/7' },
    origin: {
      ot_id: orderId, fecha_creacion_ot: null, fecha_creacion_estimada: false,
      doc_tipo: 'Orden de trabajo', doc_numero: '2026-0138', doc_fecha_emision: '2026-09-23',
      doc_presupuesto: '00349-A-2026', doc_orden_compra: null, ruc_cliente: null, cantidad: 20,
      doc_fecha_inicio: '2026-09-23', doc_fecha_termino: '2026-10-27',
      comp_termino_original: '2026-10-27', comp_termino_incierto: false,
      area_responsable: 'PRODUCCION', lugar_entrega: 'TOP SOLUTION', documento_id: null,
      cliente_documental: 'HMF SMART SOLUTIONS GMBH SUCURSAL DEL PERU',
      suministro: 'Suministro de 20 TAC 21 mts para proyecto GALVANIZADO Y PINTADO. Entrega de 5 torres para el 14/10, 5 torres el 19/10, 5 torres el 23/10 y 5 torres el 27/10.',
      peso_acero_kg: null, peso_perneria_kg: null,
      sub_ot: [{ numero: '2026-0138-1', descripcion: 'Suministro de 20 TAC 21 mts para proyecto GALVANIZADO Y PINTADO', cantidad: 40 }],
      caracteristicas: { tratamiento: true, accesorios: true, perneria: true, plantilla: true, pintura: true, sistema: true, montaje: false, transporte: false },
    },
  },
  tracking: {
    overall_progress: 62.5, component_count: 8, completed_count: 5, lot_count: 2,
    lots: [
      { id: 41, name: 'PL Nave Principal', site: 'Taller 1', progress: 75, status: 'En proceso', component_count: 4, unit_count: 8, completed_count: 3, in_progress_count: 1, pending_count: 0 },
      { id: 42, name: 'PL Cobertura', site: 'Taller 2', progress: 50, status: 'En proceso', component_count: 4, unit_count: 8, completed_count: 2, in_progress_count: 1, pending_count: 1 },
    ],
    processes: [
      { key: 'corte', name: 'Corte', progress: 100, status: 'Terminado', active: true },
      { key: 'armado', name: 'Armado', progress: 75, status: 'En proceso', active: true },
      { key: 'soldadura', name: 'Soldadura', progress: 50, status: 'En proceso', active: true },
      { key: 'pintura', name: 'Pintura', progress: 25, status: 'En proceso', active: true },
    ],
    personnel: [
      { id: 12, name: 'Rosa Quispe', principal_position: { id: 3, nombre: 'Armadora' }, processes: 'Armado', component_count: 3, lot_count: 1, operational_state: 'EN_EJECUCION', roles: ['RESPONSABLE'], active_assignments: 1, session_count: 1 },
      { id: 13, name: 'Luis Medina', principal_position: { id: 4, nombre: 'Soldador' }, processes: 'Soldadura', component_count: 2, lot_count: 1, operational_state: 'ASIGNADO', roles: ['APOYO'], active_assignments: 1, session_count: 0 },
    ],
    photos: [], manual_messages: [],
    audit_events: [
      { id: 501, mensaje: 'Se inició la producción de la OT.', fecha: '24/09/2026 08:00' },
      { id: 502, mensaje: 'Se actualizó el avance del lote PL Nave Principal.', fecha: '26/09/2026 16:30' },
    ],
  },
  documents: { planos: [], otros: [] },
  capabilities: { edit_ot: false, open_production: false, manage_tracking: false, generate_photo_report: false, view_messages: true, view_photos: true, view_documents: true },
}

const scope: OrderScope = {
  tipos: [{ id: 1, codigo: 'A', nombre: 'Estructura principal', pl_id: 41, version: 1, estructuras_activas: 2, plantilla: null, desfase: false }],
  packing_lists: [{ id: 41, nombre: 'PL Nave Principal' }, { id: 42, nombre: 'PL Cobertura' }],
  orden: { id: orderId, numero: orderNumber, cliente: 'HMF SMART SOLUTIONS GMBH SUCURSAL DEL PERU', estado_operacional: 'EN_EJECUCION', archivada: false },
  documental: { cantidad: 20, texto: 'Suministro de 20 TAC 21 mts' },
  sub_ots: [{ id: 3, orden: 1, numero: '2026-0138-1', descripcion: 'Suministro de 20 TAC 21 mts', cantidad: 40, estado: 'VIGENTE' }],
  alcances: [{
    id: 11, ot_id: orderId, sub_ot_id: 3, granularidad: 'ESTRUCTURAS', descripcion: 'Estructuras de nave principal',
    unidad: 'ESTRUCTURA', cantidad_confirmada: 4, estado: 'CONFIRMADO', version: 1,
    creado_por: 'Oficina', fecha_creacion: '2026-08-01T09:00:00Z', confirmado_por: 'Oficina',
    fecha_confirmacion: '2026-08-02T10:00:00Z', motivo_retiro: null, fecha_retiro: null,
    sub_ot: { id: 3, numero: '2026-0138-1', estado: 'VIGENTE' },
    documental: { cantidad: 4, texto: 'Nave principal' },
    estructuras: { activas: 2, retiradas: 0, sin_site: 1 }, alertas: [], aclaraciones: [],
  }],
  estructuras: [
    { id: 21, alcance_id: 11, codigo: 'NP-01', codigo_cliente: null, tipo_diseno: 'A', site: null, estado: 'ACTIVA', motivo_retiro: null, fecha_retiro: null, version: 1, tipo_id: 1 },
    { id: 22, alcance_id: 11, codigo: 'NP-02', codigo_cliente: null, tipo_diseno: 'A', site: null, estado: 'ACTIVA', motivo_retiro: null, fecha_retiro: null, version: 1, tipo_id: 1 },
  ],
  sites_heredados: [{ packing_list_id: 41, packing_list: 'PL Nave Principal', site: 'Taller Lima' }], alertas: [],
  permisos: { editar: false, ampliar: false, aclarar: false, confirmar: false },
}
const incidents: OrderIncident[] = [{
  id: 1, order_id: orderId, lot_id: 41, lot_name: 'PL Nave Principal', component_id: 101,
  component_code: 'NP-01', process_name: 'Armado', type: 'CALIDAD', severity: 'MEDIA', state: 'ABIERTA',
  description: 'Se requiere verificar una medida antes del siguiente proceso.', reporter: 'Oficina Producción',
  reported_at: '2026-09-26T10:20:00-05:00', resolution: null,
}]

const reply = (data: unknown): Response => ({
  ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }),
}) as Response
const deny = (): Response => ({
  ok: false, status: 403, headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => ({ error: 'Vista de ejemplo: los cambios están desactivados.' }),
}) as Response

// Reparte las cifras ficticias entre días para poder probar filtros combinados.
const mockDailyLabor = [
  { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 1, proceso: 'Armado', normal: 80, extra: 4, days: 10, start: 0, rate: 12 },
  { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 3, proceso: 'Habilitado', normal: 48, extra: 0, days: 6, start: 10, rate: 12 },
  { personal_id: 13, nombre: 'Luis Medina', puesto: 'Soldador', proceso_id: 1, proceso: 'Armado', normal: 32, extra: 2, days: 5, start: 13, rate: 16 },
  { personal_id: 13, nombre: 'Luis Medina', puesto: 'Soldador', proceso_id: 2, proceso: 'Soldadura', normal: 96, extra: 10, days: 12, start: 0, rate: 16 },
  { personal_id: 14, nombre: 'Mario Flores', puesto: 'Pintor', proceso_id: 4, proceso: 'Pintura', normal: 44, extra: 4, days: 7, start: 0, rate: 11 },
].flatMap((person) => Array.from({ length: person.days }, (_, index) => {
  const normal = Math.floor(person.normal / person.days) + Number(index < person.normal % person.days)
  const extra = Math.floor(person.extra / person.days) + Number(index < person.extra % person.days)
  return {
    fecha: new Date(Date.UTC(2026, 8, 23 + person.start + index)).toISOString().slice(0, 10),
    personal_id: person.personal_id, nombre: person.nombre, puesto: person.puesto,
    proceso_id: person.proceso_id, proceso: person.proceso,
    horas_jornal: String(normal), horas_extra: String(extra), horas_total: String(normal + extra),
    dias: 1, costo: ((normal + extra) * person.rate).toFixed(2),
    costo_jornal: (normal * person.rate).toFixed(2), costo_extra: (extra * person.rate).toFixed(2),
    horas_sin_valorizar: '0', horas_sin_valorizar_jornal: '0', horas_sin_valorizar_extra: '0',
  }
}))

window.fetch = async (input, init) => {
  if (init?.method && init.method !== 'GET') return deny()
  const path = new URL(String(input), location.origin).pathname
  if (path.endsWith(`/orders/${orderId}/identity`) || path.endsWith(`/orders/${orderNumber}/identity`)) return reply({ id: orderId, number: orderNumber })
  if (path.endsWith(`/orders/${orderId}/workspace`)) return reply(workspace)
  if (path.endsWith(`/orders/${orderId}/scope`)) return reply(scope)
  if (path.endsWith(`/orders/${orderId}/incidents`)) return reply(incidents)
  if (path.endsWith('/labor/metrics')) return reply({ man_hours: '320', effective_days: 18, worker_days: 40, unpriced_records: 0 })
  if (path.endsWith(`/production/orders/${orderId}/plan-dates`)) return reply({ horas_hombre_previstas: '480' })
  if (path.endsWith(`/labor/orders/${orderId}/breakdown`)) return reply({
    procesos: [
      { proceso_id: 1, proceso: 'Armado', personas: 2, horas_jornal: '112', horas_extra: '6', horas_total: '118', dias: 12, costo: '1552.00' },
      { proceso_id: 2, proceso: 'Soldadura', personas: 1, horas_jornal: '96', horas_extra: '10', horas_total: '106', dias: 12, costo: '1696.00' },
      { proceso_id: 3, proceso: 'Habilitado', personas: 1, horas_jornal: '48', horas_extra: '0', horas_total: '48', dias: 6, costo: '576.00' },
      { proceso_id: 4, proceso: 'Pintura', personas: 1, horas_jornal: '44', horas_extra: '4', horas_total: '48', dias: 6, costo: '528.00' },
    ],
    personas: [
      { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', procesos: 2, horas_jornal: '128', horas_extra: '4', horas_total: '132', dias: 15, costo: '1584.00' },
      { personal_id: 13, nombre: 'Luis Medina', puesto: 'Soldador', procesos: 2, horas_jornal: '128', horas_extra: '12', horas_total: '140', dias: 14, costo: '2240.00' },
      { personal_id: 14, nombre: 'Mario Flores', puesto: 'Pintor', procesos: 1, horas_jornal: '44', horas_extra: '4', horas_total: '48', dias: 7, costo: '528.00' },
    ],
    detalle: [
      { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 1, proceso: 'Armado', horas_jornal: '80', horas_extra: '4', horas_total: '84', dias: 10, costo: '1008.00', horas_sin_valorizar: '0' },
      { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 3, proceso: 'Habilitado', horas_jornal: '48', horas_extra: '0', horas_total: '48', dias: 6, costo: '576.00', horas_sin_valorizar: '0' },
      { personal_id: 13, nombre: 'Luis Medina', puesto: 'Soldador', proceso_id: 1, proceso: 'Armado', horas_jornal: '32', horas_extra: '2', horas_total: '34', dias: 5, costo: '544.00', horas_sin_valorizar: '0' },
      { personal_id: 13, nombre: 'Luis Medina', puesto: 'Soldador', proceso_id: 2, proceso: 'Soldadura', horas_jornal: '96', horas_extra: '10', horas_total: '106', dias: 12, costo: '1696.00', horas_sin_valorizar: '0' },
      { personal_id: 14, nombre: 'Mario Flores', puesto: 'Pintor', proceso_id: 4, proceso: 'Pintura', horas_jornal: '44', horas_extra: '4', horas_total: '48', dias: 7, costo: '528.00', horas_sin_valorizar: '0' },
    ],
    detalle_diario: mockDailyLabor,
    totales: { horas_jornal: '300', horas_extra: '20', horas_total: '320', dias: 18, personas: 3, procesos: 4, costo: '4352.00' },
    incluye_costo: true, sin_valorizar: { horas: '0', registros: 0 }, horas_hombre_previstas: '480',
  })
  return deny()
}

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[`/orders/${orderId}`]}>
    <SessionProvider user={{ id: 1, display_name: 'Vista ficticia', roles: [], permissions: ['ot.view', 'messages.view', 'production.labor.view', 'production.labor_cost.view'] }}>
      <main style={{ minHeight: '100vh', padding: '16px 24px', background: 'var(--tsm-bg-canvas)' }}>
        <p style={{ margin: '0 0 14px', color: 'var(--tsm-fg-subtle)', fontSize: 12, fontWeight: 700 }}>VISTA LOCAL · DOCUMENTO DE REFERENCIA OT 2026-0138 · OPERACIÓN FICTICIA · CAMBIOS DESACTIVADOS</p>
        <Routes><Route path="/orders/:orderId" element={<OrderWorkspacePage />} /></Routes>
      </main>
    </SessionProvider>
  </MemoryRouter>,
)
