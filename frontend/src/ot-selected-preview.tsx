import { useState } from 'react'
import { HeaderConcept, HeaderProposalSelector, readHeaderProposal } from './preview/ot-header/HeaderProposals'
import { useHeaderCover } from './preview/ot-header/EditorialHeader'
import { createRoot } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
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

const previewParams = new URLSearchParams(location.search)
const previewRole = previewParams.get('role') || 'office'
const previewEmpty = previewParams.get('scenario') === 'empty'
const previewApp = previewParams.get('mode') === 'app'
const previewDark = previewParams.get('theme') === 'dark'
document.documentElement.dataset.theme = previewDark ? 'dark' : 'light'
workspace.capabilities.edit_ot = false
workspace.capabilities.open_production = false
scope.permisos = { editar: true, ampliar: true, aclarar: true, confirmar: true }
workspace.tracking.lots.forEach((lot) => { lot.processes = workspace.tracking.processes.map((p) => ({ ...p })) })
workspace.tracking.personnel[0].elements = [{ id: 101, code: 'NP-01', processes: 'Armado', lot: 'PL Nave Principal' }, { id: 102, code: 'NP-02', processes: 'Armado', lot: 'PL Nave Principal' }]
workspace.tracking.photos = [
  { id: 91, name: 'Armado de estructura · imagen ilustrativa', image_url: '/assets/hero-acero-chispas-ai-600.webp', thumbnail_url: '/assets/hero-acero-chispas-ai-600.webp', uploaded_by: 'Cuenta de ejemplo', process: 'Armado', effective_date: '2026-10-02T14:00:00-05:00', date_source: 'capture', capture_date: '2026-10-02T14:00:00-05:00' },
  { id: 92, name: 'Revisión de fabricación · imagen ilustrativa', image_url: '/assets/hero-acero-chispas-ai-600.webp', thumbnail_url: '/assets/hero-acero-chispas-ai-600.webp', uploaded_by: 'Cuenta de ejemplo', process: 'Soldadura', effective_date: '2026-10-01T10:00:00-05:00', date_source: 'capture', capture_date: '2026-10-01T10:00:00-05:00' },
]
workspace.documents = {
  planos: [{ id: 71, name: 'Plano general.pdf', mime_type: 'application/pdf', preview_url: '/ot-selected-documento-preview.html', download_url: '/ot-selected-ejemplo.pdf', uploaded_by: 'Cuenta de ejemplo', updated_at: '2026-10-02T10:00:00-05:00' }, { id: 72, name: 'Detalle de placa base.dwg', mime_type: 'application/acad', uploaded_by: 'Cuenta de ejemplo', updated_at: '2026-10-01T08:00:00-05:00' }],
  otros: [{ id: 73, name: 'Especificación de galvanizado.pdf', mime_type: 'application/pdf', preview_url: '/ot-selected-documento-preview.html', download_url: '/ot-selected-ejemplo.pdf', uploaded_by: 'Cuenta de ejemplo', updated_at: '2026-10-02T11:00:00-05:00' }, { id: 74, name: 'Lista de pernería.xlsx', mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', uploaded_by: 'Cuenta de ejemplo', updated_at: '2026-10-01T09:00:00-05:00' }],
}
incidents.push({ ...incidents[0], id: 2, type: 'MATERIAL', severity: 'BAJA', state: 'RESUELTA', description: 'Revisión de suministro para la estructura NP-02.', component_code: 'NP-02', resolution: 'Suministro revisado en este ejemplo.' })
scope.estructuras[1].site = { id: 3, nombre: 'Chilca', codigo: 'CH-01', cliente: 'Cliente de ejemplo', referencia: null, activo: true }
const previewPermissions = ['photos.view', 'ot.view', 'ot.scope.edit', 'messages.view', 'messages.write', 'production.labor.view', 'production.labor_cost.view']
if (previewRole === 'plant') {
  workspace.documents = null; workspace.tracking.photos = null; workspace.tracking.manual_messages = null
  workspace.capabilities.view_messages = false; workspace.capabilities.view_photos = false; workspace.capabilities.view_documents = false
  previewPermissions.splice(0, previewPermissions.length, 'ot.view', 'production.labor.view')
}
if (previewEmpty) {
  workspace.tracking.lots = []; workspace.tracking.personnel = []; workspace.tracking.processes = []; workspace.tracking.audit_events = []
  workspace.tracking.component_count = 0; workspace.tracking.completed_count = 0; workspace.tracking.lot_count = 0; workspace.tracking.overall_progress = 0
  if (workspace.tracking.photos !== null) workspace.tracking.photos = []
  if (workspace.documents) workspace.documents = { planos: [], otros: [] }
  scope.estructuras = []; scope.alcances = []; scope.sub_ots = []; scope.tipos = []; incidents.splice(0)
}

// The app path uses the production header and API contract against isolated fixtures.
const coverKey = `tsm-app-preview-cover:${orderNumber}`
const referencePhotos = (workspace.tracking.photos || []).map(photo => ({
  id: `reference-${photo.id}`, name: `${photo.name}.webp`, mime_type: 'image/webp',
  thumbnail_url: photo.thumbnail_url || photo.image_url, folder_id: 'demo-ot-folder',
}))
if (previewApp) {
  try { workspace.header_cover = JSON.parse(localStorage.getItem(coverKey) || 'null') } catch { workspace.header_cover = null }
  if (previewRole === 'plant') workspace.header_cover = null
  workspace.capabilities.edit_header_photo = previewRole === 'admin'
  workspace.capabilities.header_photo_available = true
}

window.fetch = async (input, init) => {
  const path = new URL(String(input), location.origin).pathname
  if (previewApp && path.endsWith(`/orders/${orderId}/header-photo`) && init?.method === 'POST' && previewRole === 'admin') {
    const body = JSON.parse(String(init.body))
    if (previewParams.get('save') === 'error') return new Response(JSON.stringify({ error: { code: 'COVER_SAVE_FAILED', message: 'No se pudo guardar la foto. Vuelve a intentar.' } }), { status: 500, headers: { 'content-type': 'application/json' } })
    if (body.expected_version !== (workspace.header_cover?.version ?? 0)) return new Response(JSON.stringify({ error: { code: 'COVER_VERSION_CONFLICT', message: 'Otro administrador cambió esta foto. Actualiza la página antes de guardar.' } }), { status: 409, headers: { 'content-type': 'application/json' } })
    const reference = referencePhotos.find(photo => photo.id === body.drive_file_id)
    workspace.header_cover = { kind: body.kind, image_url: body.kind === 'photo' ? reference?.thumbnail_url || body.image_data || workspace.header_cover?.image_url || null : null, drive_file_id: reference?.id || null, name: reference?.name || body.name, x: body.x, y: body.y, zoom: body.zoom, version: body.expected_version + 1, updated_at: new Date().toISOString(), updated_by: 'Administrador de ejemplo' }
    localStorage.setItem(coverKey, JSON.stringify(workspace.header_cover))
    workspace.tracking.audit_events.unshift({ id: Date.now(), tipo: 'audit', usuario_nombre: 'Administrador de ejemplo', mensaje: 'Actualizó la cabecera de la OT en la demostración.', fecha_creacion: new Date().toISOString() })
    return reply(workspace.header_cover)
  }
  if (init?.method && init.method !== 'GET') return deny()
  if (previewApp && path.endsWith(`/orders/${orderId}/header-photo/drive-candidates`)) {
    if (previewParams.get('drive') === 'error') return new Response(JSON.stringify({ error: { code: 'DRIVE_UNAVAILABLE', message: 'No se pudo consultar Drive en este ejemplo. Vuelve a intentarlo.' } }), { status: 503, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({ category: 'fotos', label: 'Foto de referencia', presentation: 'gallery', expected_folders: ['FOTOGRAFIAS'], folder_found: true, ot_folder_found: true, category_folder_found: true, folder_id: 'demo-ot-folder', folder_name: `${orderNumber} · Carpeta de ejemplo`, source_folders: [], files: referencePhotos }), { headers: { 'content-type': 'application/json' } })
  }
  if (path.endsWith('/notifications/subscriptions')) return reply([{ category: 'order_changes', label: 'Cambios de la orden', kind: 'event', scope: 'order', mandatory: true, default_enabled: true, global_enabled: true, global_override: null, orders: [] }])
  if (path.endsWith(`/orders/${orderId}/due-reminder`)) return new Response(JSON.stringify({ data: { order_id: orderId, fin_doc: previewEmpty ? null : '2026-10-27', fin_doc_uncertain: false, enabled: !previewEmpty, days: 3, effective_days: 3, default_days: 3, source: 'example', updated_at: null, updated_by: null }, capabilities: { edit: false } }), { headers: { 'content-type': 'application/json' } })
  if (path.endsWith(`/orders/${orderId}/identity`) || path.endsWith(`/orders/${orderNumber}/identity`)) return reply({ id: orderId, number: orderNumber })
  if (path.endsWith(`/orders/${orderId}/workspace`)) return reply(workspace)
  if (path.endsWith(`/orders/${orderId}/scope`)) return reply(scope)
  if (path.endsWith(`/orders/${orderId}/incidents`)) return reply(incidents)
  if (path.endsWith('/labor/metrics')) return reply({ man_hours: previewEmpty ? '0' : '320', effective_days: previewEmpty ? 0 : 18, worker_days: previewEmpty ? 0 : 40, unpriced_records: 0 })
  if (previewEmpty && path.endsWith(`/labor/orders/${orderId}/breakdown`)) return reply({
    procesos: [], personas: [], detalle: [], detalle_diario: [],
    totales: { horas_jornal: '0', horas_extra: '0', horas_total: '0', dias: 0, personas: 0, procesos: 0, costo: '0' },
    incluye_costo: previewRole !== 'plant', sin_valorizar: { horas: '0', registros: 0 }, horas_hombre_previstas: '480',
  })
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
    incluye_costo: previewRole !== 'plant', sin_valorizar: { horas: '0', registros: 0 }, horas_hombre_previstas: '480',
  })
  return deny()
}

function changePreview(key: string, value: string) { const url = new URL(location.href); url.searchParams.set(key, value); location.href = url.href }
function Preview() {
  const [theme, setTheme] = useState(previewDark ? 'dark' : 'light')
  const [header, setHeader] = useState(() => readHeaderProposal(previewParams.get('header')))
  const [headerReplay, setHeaderReplay] = useState(0)
  const cover = useHeaderCover(orderNumber)
  return <MemoryRouter initialEntries={[`/orders/${orderId}`]}><SessionProvider user={{ id: 1, display_name: 'Vista de ejemplo', roles: previewRole === 'admin' ? ['administrador_sistema'] : [], permissions: previewPermissions }}>
    <main style={{ minHeight: '100vh', padding: '16px', background: 'var(--tsm-bg-canvas)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 16, fontSize: 12 }}>
        <strong>Vista de la app · Datos de ejemplo · Cambios operativos desactivados</strong>
        <label>Tema <select aria-label="Tema de prueba" value={theme} onChange={(e) => { setTheme(e.target.value); document.documentElement.dataset.theme = e.target.value; const url = new URL(location.href); url.searchParams.set('theme', e.target.value); history.replaceState(null, '', url) }}><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
        <label>Escenario <select aria-label="Escenario de prueba" value={previewEmpty ? 'empty' : 'full'} onChange={(e) => changePreview('scenario', e.target.value)}><option value="full">Con registros</option><option value="empty">Sin registros</option></select></label>
        <label>Rol <select aria-label="Rol de prueba" value={previewRole} onChange={(e) => changePreview('role', e.target.value)}><option value="admin">Administrador (demo)</option><option value="office">Consulta completa</option><option value="plant">Producción Planta</option></select></label>
      </div>
      {!previewApp && <HeaderProposalSelector value={header} onReplay={() => setHeaderReplay(value => value + 1)} onChange={value => {
        setHeader(value); setHeaderReplay(value => value + 1)
        const url = new URL(location.href); url.searchParams.set('header', value); history.replaceState(null, '', url)
      }} />}
      <Routes>
        <Route path="/orders/:orderId" element={<OrderWorkspacePage renderHeader={previewApp ? undefined : data => <HeaderConcept key={`${header}-${headerReplay}`} data={data} variant={header} cover={cover} canEditPhoto={previewRole === 'admin'} />} />} />
        <Route path="/orders" element={<section className="surface"><h1>Órdenes de trabajo</h1><p>Catálogo de ejemplo para probar el regreso al detalle.</p><h2>{workspace.order.number}</h2><p>{workspace.order.client}</p><Link className="button button--primary" to={`/orders/${orderId}`}>Abrir detalle de la OT</Link></section>} />
      </Routes>
    </main>
  </SessionProvider></MemoryRouter>
}
createRoot(document.getElementById('root')!).render(<Preview />)
