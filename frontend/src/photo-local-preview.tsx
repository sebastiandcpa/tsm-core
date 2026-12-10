import { createRoot } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/archivo/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import './styles/tsm-core/tokens.css'
import './styles/tsm-core/componentes.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/kpis-como-produccion.css'
import './styles/approved-design-base.css'
import './styles/shell.css'
import './styles/notifications.css'
import './styles/data.css'
import './features/labor/labor.css'
import './features/orders/orders.css'
import './styles/approved-design.css'
import './styles/mobile-nav.css'
import { AppShell } from './app/layouts/AppShell'
import { SessionProvider } from './shared/session'
import { businessDayKey } from './shared/businessTime'
import { OrderWorkspacePage } from './features/orders/OrderWorkspacePage'
import type { OrderWorkspace } from './features/orders/types'
import { PhotoInboxPage } from './features/labor/PhotoInboxPage'
import type { InboxPhoto } from './features/labor/photoApi'
import type { LaborInterval, LaborRoster } from './features/labor/api'

const day = businessDayKey(new Date())!
const contextIntervals: LaborInterval[] = new URLSearchParams(location.search).get('horarios') === '1'
  ? [['08:00', '12:00'], ['13:00', '17:00']].map(([start, end], index) => ({
    id: 71 + index, personal_id: 1, ot_id: 101, centro_costo: null, proceso_id: 1,
    fecha_trabajo: day, inicio: `${day}T${start}:00-05:00`, fin: `${day}T${end}:00-05:00`,
    hora_inicio: start, hora_fin: end, fin_dia_siguiente: false, horas: '4', tipo_hora: 'JORNAL',
    nota: null, activo: true, version: 1, imputaciones: [],
  })) : []
document.documentElement.setAttribute('data-theme', 'claro')
const names = ['Pérez Torres, Juan', 'Rojas Díaz, Lucía', 'Torres Vega, Andrés', 'Castro Pérez, Elena', 'Mendoza Ruiz, Diego', 'Soto Ramos, Valeria', 'Paredes León, Bruno', 'Salazar Silva, Camila', 'Herrera Luna, Nicolás', 'Navarro Cruz, Sofía', 'Medina Paz, Gabriel', 'Quispe Ríos, Daniela']
const roster: LaborRoster = {
  supports_intervals: true, supports_photo_inbox: true,
  personal: names.map((nombre, i) => ({ id: i + 1, nombre, codigo_trabajador: String(i + 1).padStart(3, '0'), linea: i < 9 ? 'TELECOM' : 'GRATING', puesto_principal: null, puestos_secundarios: [] })),
  procesos: [{ id: 1, codigo: 'ARM', nombre: 'Armado' }, { id: 2, codigo: 'SOL', nombre: 'Soldadura' }],
  ots: [{ id: 101, ot: '2026-0110', cliente: 'Cliente de ejemplo A', descripcion: 'Torres', en_proceso: true }, { id: 103, ot: '2026-0113', cliente: 'Cliente de ejemplo B', descripcion: 'Plataformas', en_proceso: true }, { id: 102, ot: '2026-0112', cliente: 'Cliente de ejemplo A', descripcion: 'Módulos', en_proceso: true }], centros_costo: [],
}
const assets = ['/src/features/landing/media/plancha-cuerpo-proceso-ai-640.webp', '/src/features/landing/media/componentes-torre-ruta-ai.webp', '/src/features/landing/media/torre-ventada-ai-480.webp']
let photos: InboxPhoto[] = ['IDENTIFICAR', 'LISTA', 'PENDIENTE', 'REVISAR', 'PUBLICADA', 'REINTENTAR', 'IDENTIFICAR'].map((estado, i) => ({
  supports_material: true, es_material: false, ot_material_id: null, id: i + 1, nombre: `${day.replaceAll('-', '')}_${String([100000, 93000, 121500, 113000, 114500, 140000, 143000][i]).padStart(6, '0')}.jpg`, captura: i === 6 ? null : `${day}T${['10:00', '09:30', '12:15', '11:30', '11:45', '14:00'][i]}:00-05:00`, origen_captura: 'exif', dia_carpeta: day,
  envio_autorizado: estado === 'PUBLICADA' || estado === 'REINTENTAR', almacenada: true, revisar_pendiente: false, estado,
  motivo: estado === 'PENDIENTE' ? 'Falta un tramo de tareo a la hora de captura.' : estado === 'REVISAR' ? 'Las personas trabajan en OT distintas a esta hora.' : estado === 'REINTENTAR' ? 'Envío autorizado. Reintentaremos cuando Drive responda.' : null,
  tipo_envio: 'movimiento', supports_movement: true, original_url: `/photo-local-preview.html?original=${i + 1}`, carpeta_url: `/photo-local-preview.html?folder=${day}`, version: 1, personal: estado === 'IDENTIFICAR' ? [] : i === 3 ? [{ id: 1, nombre: names[0] }, { id: 10, nombre: names[9] }] : [{ id: 1, nombre: names[0] }], ot_id: ['LISTA', 'PUBLICADA', 'REINTENTAR'].includes(estado) ? i === 5 ? 102 : 101 : null, ot: ['LISTA', 'PUBLICADA', 'REINTENTAR'].includes(estado) ? i === 5 ? '2026-0112' : '2026-0110' : null, proceso: ['LISTA', 'PUBLICADA', 'REINTENTAR'].includes(estado) ? i === 5 ? 'Soldadura' : 'Armado' : null,
  tramos_detalle: ['LISTA', 'PUBLICADA', 'REINTENTAR'].includes(estado) ? [{ personal_id: 1, inicio: `${day}T${i === 5 ? '13' : '08'}:00:00-05:00`, fin: `${day}T${i === 5 ? '17' : '12'}:00:00-05:00`, horas: '4' }] : [], foto_publicada_id: estado === 'PUBLICADA' ? i + 1 : null, miniatura_url: assets[i % assets.length], tramos: ['LISTA', 'PUBLICADA', 'REINTENTAR'].includes(estado) ? [{ tramo_id: i === 5 ? 171 : 71, version: 1, personal_id: 1 }] : [],
}))
photos.push({ ...photos[6], id: 8, nombre: 'materiales-planchas.jpg', miniatura_url: assets[0], captura: `${day}T10:00:00-05:00` })
const folders = [{ id: 'demo-day', name: day.split('-').reverse().map(Number).join('/'), fecha: day, url: `/photo-local-preview.html?folder=${day}` }]
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
function identify(photo: InboxPhoto, ids: number[]) {
  photo.personal = roster.personal.filter(p => ids.includes(p.id)).map(({ id, nombre }) => ({ id, nombre }))
  const hour = photo.captura ? Number(new Intl.DateTimeFormat('en', { timeZone: 'America/Lima', hour: '2-digit', hour12: false }).format(new Date(photo.captura))) : null
  const matches = ids.map(id => ({ id, ot: id >= 10 ? 103 : hour !== null && hour >= 13 ? 102 : 101, start: hour !== null && hour >= 13 ? 13 : 8, end: hour !== null && hour >= 13 ? 17 : 12 }))
  const valid = hour !== null && matches.every(row => hour >= row.start && hour < row.end) && new Set(matches.map(row => row.ot)).size === 1
  photo.estado = !photo.captura ? 'REVISAR' : valid ? 'LISTA' : 'PENDIENTE'
  photo.ot_id = valid ? matches[0].ot : null
  photo.ot = photo.ot_id ? roster.ots.find(p => p.id === photo.ot_id)!.ot : null
  photo.proceso = photo.ot_id ? matches[0].start === 13 ? 'Soldadura' : 'Armado' : null
  photo.tramos = valid ? matches.map(row => ({ tramo_id: 70 + row.id + (row.start === 13 ? 100 : 0), version: 1, personal_id: row.id })) : []
  photo.tramos_detalle = valid ? matches.map(row => ({ personal_id: row.id, inicio: `${day}T${String(row.start).padStart(2, '0')}:00:00-05:00`, fin: `${day}T${row.end}:00:00-05:00`, horas: String(row.end - row.start) })) : []
  photo.motivo = !photo.captura ? 'Confirma la hora real de captura.' : valid ? null : 'No hay un destino único en el tareo a la hora de captura.'
  photo.version++; photo.envio_autorizado = false
}
window.fetch = async (input, init) => {
  const request = input instanceof Request ? input : null
  const url = new URL(request?.url || String(input), location.origin)
  const method = (init?.method || request?.method || 'GET').toUpperCase()
  const orderRequest = url.pathname.match(/^\/api\/v1\/orders\/([^/]+)\/(identity|workspace)$/)
  if (orderRequest) {
    const reference = decodeURIComponent(orderRequest[1])
    const order = roster.ots.find(row => row.ot === reference || String(row.id) === reference)
    if (!order) return response({ error: { message: 'OT fuera de esta simulación.' } }, 404)
    if (orderRequest[2] === 'identity') return response({ data: { id: order.id, number: order.ot } })
    const published = photos.filter(photo => photo.ot_id === order.id && photo.foto_publicada_id && photo.estado === 'PUBLICADA')
    const workspace: OrderWorkspace = {
      order: { id: order.id, number: order.ot, client: order.cliente, description: order.descripcion, status: 'En Proceso', site: null,
        dates: { start: day, end: day, doc_start: day, doc_commitment: day }, progress: { production: 0, warehouse: 0 },
        summary: { packing_lists: 0, fabrication_items: 0, supply_items: 0, total_weight_kg: 0, advanced_weight_kg: 0 }, legacy_routes: { orders: '/orders' } },
      tracking: { overall_progress: 0, component_count: 0, completed_count: 0, lot_count: 0, lots: [], personnel: [], processes: [], manual_messages: null, audit_events: [],
        photos: published.map(photo => ({ id: photo.foto_publicada_id!, name: photo.nombre, image_url: photo.miniatura_url!, thumbnail_url: photo.miniatura_url!,
          drive_file_id: `simulated-original-${photo.id}`, process: photo.proceso, uploaded_by: 'Administrador de ejemplo', updated_at: photo.captura!,
          capture_date: photo.captura, effective_date: photo.captura, date_source: 'capture' })) },
      documents: null, capabilities: { edit_ot: false, open_production: false, view_photos: true, view_messages: false, manage_tracking: false, view_scope: false },
    }
    return response({ data: workspace })
  }
  if (url.pathname.endsWith('/labor/roster')) return response({ data: roster })
  if (url.pathname.endsWith('/labor/daily')) return response({ data: { registros: [{ id: 1, personal: { id: 1, nombre: names[0] }, ot_id: 101, proceso_nombre: 'Armado' }], tramos: contextIntervals, totales_por_persona: [] } })
  if (url.pathname.endsWith('/photo-inbox/calendar')) return response({ data: { dias: [{ fecha: day, total: photos.length, listas: photos.filter(p => p.estado === 'LISTA').length, publicadas: photos.filter(p => p.estado === 'PUBLICADA').length }] } })
  if (url.pathname.endsWith('/capture-details')) {
    const photo = photos.find(p => p.id === Number(url.pathname.split('/').at(-2)))
    if (!photo) return response({ error: { message: 'Foto fuera de esta simulación.' } }, 404)
    return response({ data: { foto_id: photo.id, version: photo.version, captura: photo.origen_captura.startsWith('exif') ? photo.captura : null, origen_captura: photo.origen_captura.startsWith('exif') ? photo.origen_captura : 'unknown' } })
  }
  if (!url.pathname.includes('/photo-inbox')) return response({ error: { message: 'Esta demo solo incluye Fotografías de planta.' } }, 404)
  if (url.pathname.endsWith('/photo-inbox/drive')) return response({ data: { enabled: true, supports_sync: true, reason: null, root_url: '/photo-local-preview.html?drive=simulado', folders: folders.filter(f => f.fecha.startsWith(url.searchParams.get('mes') || '')) } })
  if (url.pathname.endsWith('/drive/sync')) return response({ data: { imported: 0, existing: photos.length, has_more: false, errors: [], folder_count: 1 } })
  if (url.pathname.endsWith('/drive/day')) {
    const date = JSON.parse(String(init?.body || '{}')).fecha as string
    let folder = folders.find(f => f.fecha === date)
    if (!folder) { folder = { id: `demo-${date}`, name: date.split('-').reverse().map(Number).join('/'), fecha: date, url: `/photo-local-preview.html?folder=${date}` }; folders.push(folder) }
    return response({ data: folder })
  }
  if (method === 'GET') {
    const items = photos.filter(p => p.dia_carpeta === url.searchParams.get('fecha'))
    return response({ data: { fotos: items, total: items.length, next_offset: null, hay_mas: false } })
  }
  if (init?.body instanceof FormData) {
    const file = init.body.get('file') as File
    const item = { ...photos[0], id: photos.length + 1, nombre: file.name, dia_carpeta: String(init.body.get('dia_carpeta')), captura: null, estado: 'IDENTIFICAR', personal: [], ot_id: null, ot: null, proceso: null, foto_publicada_id: null, miniatura_url: URL.createObjectURL(file), version: 1, motivo: null, envio_autorizado: false, tramos: [], tramos_detalle: [] }
    photos = [...photos, item]; return response({ data: item })
  }
  const body = JSON.parse(String(init?.body || '{}'))
  const selected = photos.filter(p => body.fotos?.some((row: { id: number }) => row.id === p.id))
  if (url.pathname.endsWith('/identify')) selected.forEach(p => identify(p, body.personal_ids))
  if (url.pathname.endsWith('/send')) selected.forEach(p => { p.estado = 'PUBLICADA'; p.envio_autorizado = true; p.foto_publicada_id = p.id; p.version++ })
  if (method === 'PATCH') {
    const p = photos.find(p => p.id === Number(url.pathname.split('/').at(-1)))!
    if (body.version !== p.version) return response({ error: { message: 'La foto cambió. Actualiza la galería.' } }, 409)
    if (body.captura) { p.captura = `${body.captura}-05:00`; p.origen_captura = 'manual' }
    p.es_material = body.es_material ?? p.es_material
    if (p.es_material) {
      const order = roster.ots.find(o => o.id === body.ot_material_id)
      if (!order) return response({ error: { message: 'Selecciona una OT válida.' } }, 400)
      p.ot_material_id = order.id; p.ot_id = order.id; p.ot = order.ot; p.proceso = null; p.personal = []; p.tramos = []; p.tramos_detalle = []
      p.estado = 'LISTA'; p.motivo = 'Destino listo para revisar y enviar.'; p.envio_autorizado = false; p.foto_publicada_id = null; p.version++
    } else { p.ot_material_id = null; p.foto_publicada_id = null; identify(p, body.personal_ids) }
    return response({ data: p })
  }
  if (url.pathname.endsWith('/retry')) return response({ data: photos.find(p => p.id === Number(url.pathname.split('/').at(-2))) })
  return response({ data: { fotos: selected } })
}
const user = { id: 1, display_name: 'Usuario de ejemplo', roles: ['administrador_sistema'], permissions: ['production.labor.view', 'production.labor.manage', 'photos.view', 'ot.view'] }
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={['/labor/photos']}><SessionProvider user={user}><AppShell user={user}><p style={{ fontSize: 12, color: 'var(--tsm-fg-subtle)' }}>Simulación local · Datos e imágenes ficticios · Drive simulado</p><Routes><Route path="/orders/:orderId" element={<><Link className="button button--secondary" to="/labor/photos">Volver a Fotografías de planta</Link><OrderWorkspacePage /></>} /><Route path="*" element={<PhotoInboxPage />} /></Routes></AppShell></SessionProvider></MemoryRouter>)
