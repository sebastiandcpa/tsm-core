// Vista local del enlace de consulta de OT (personal invitado), con datos de ejemplo.
// Abre /shared-order-local-preview.html — no toca el servidor ni datos reales.
import '@fontsource/archivo/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import './styles/tsm-core/tokens.css'
import './styles/tsm-core/componentes.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/ui-preferences.css'
import './styles/select-picker.css'
import './styles/field-focus.css'
import './styles/kpis-como-produccion.css'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import SharedOrderProgressPage from './features/production/SharedOrderProgressPage'

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const photos = Array.from({ length: 10 }, (_, index) => ({
  id: index + 1, name: `${['09e9b280-c3b6-401d', '0e9673dc-26e8-4fec', '4df53f23-7af9-4d95', '4a82351b-1e3d-43e0', '40fe3f10-eadd-41bc'][index % 5]}-${index}.jpg`,
  date: '2026-12-01T18:48:00Z', url: null, uploaded_by: 'Sebastian', updated_at: '2026-12-01T18:48:00Z',
  capture_date: '2026-12-01T18:48:00Z', date_source: 'capture',
}))

const detail = {
  number: '2026-0163', description: 'Suministro de estructuras metálicas galvanizadas - Portico S.E. - CHIMBOTE', client: 'CONSORCIO ANCASH',
  status: 'En Proceso', start: null, end: '2026-12-01', progress: 0, lots: 1, completed: 0, total: 98,
  packing: { quantity: 0, weight: 0 }, cover: null, personnel: [], labor: { days: 3, hours: 54 },
  photos, documents: [
    { id: 201, name: 'Reporte diario OT 2026-0163 - 01-12-2026.pdf', category: 'reportes', previewable: true, uploaded_by: 'Sebastian', mime_type: 'application/pdf', updated_at: '2026-12-01T22:10:00Z' },
    { id: 202, name: 'Reporte diario OT 2026-0163 - 30-11-2026.pdf', category: 'reportes', previewable: true, uploaded_by: 'Sebastian', mime_type: 'application/pdf', updated_at: '2026-11-30T22:05:00Z' },
    { id: 203, name: 'Reporte diario OT 2026-0163 - 29-11-2026.pdf', category: 'reportes', previewable: true, uploaded_by: 'Sebastian', mime_type: 'application/pdf', updated_at: '2026-11-29T21:50:00Z' },
    { id: 204, name: 'Metrado general.xlsx', category: 'otros', previewable: false, uploaded_by: 'Sebastian', mime_type: 'application/vnd.ms-excel', updated_at: '2026-11-28T15:00:00Z' },
    { id: 205, name: 'Croquis de montaje.png', category: 'otros', previewable: true, uploaded_by: 'Sebastian', mime_type: 'image/png', updated_at: '2026-11-27T15:00:00Z' },
  ], incidents: [], history: [], messages: [],
  order: {
    description: 'Suministro de estructuras metálicas galvanizadas - Portico S.E. - CHIMBOTE', client: 'CONSORCIO ANCASH',
    site: 'TOP SOLUTION', nota: { texto: 'Material en top, en proceso de fabricación' },
    dates: { doc_start: null },
    fechas: { fecha_termino_documental: '2026-12-01', fecha_inicio_fabricacion_configurada: '2026-11-20', fecha_fin_fabricacion_configurada: '2026-12-10', fecha_despacho_planificada: '2026-12-12', fecha_despacho_real: null },
    origin: {
      ot_id: 163, fecha_creacion_ot: '2026-11-18', fecha_creacion_estimada: false, doc_tipo: 'Orden de compra', doc_numero: '0046-26',
      doc_fecha_emision: '2026-11-17', comp_termino_original: '2026-12-01', comp_termino_incierto: false, area_responsable: 'PRODUCCION',
      lugar_entrega: 'TOP SOLUTION', documento_id: null, cliente_documental: 'CONSORCIO ANCASH', ruc_cliente: '20614637740',
      doc_presupuesto: null, doc_orden_compra: '0046-26', cantidad: 1,
      suministro: 'Suministro de estructuras metálicas galvanizadas - Portico S.E. - CHIMBOTE',
      doc_fecha_inicio: null, doc_fecha_termino: '2026-12-01', peso_acero_kg: 3408, peso_perneria_kg: null,
      caracteristicas: { tratamiento: true, accesorios: null, perneria: null, plantilla: null, pintura: null, sistema: null, montaje: null, transporte: null },
      sub_ot: [{ id: 1, numero: '2026-0163-1', descripcion: 'Suministro de estructuras', cantidad: 1 }],
    },
  },
}

// Fotografías generadas en el navegador (nada sale a internet).
function picture(id: number, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d')!
  const hue = (id * 37) % 360
  const gradient = context.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, `hsl(${hue} 18% 58%)`); gradient.addColorStop(1, `hsl(${hue + 30} 22% 28%)`)
  context.fillStyle = gradient; context.fillRect(0, 0, width, height)
  context.strokeStyle = 'rgba(255,255,255,.35)'; context.lineWidth = width / 40
  for (let line = 0; line < 6; line++) { context.beginPath(); context.moveTo(width * (0.1 + line * 0.15), height); context.lineTo(width * (0.3 + line * 0.12), 0); context.stroke() }
  context.fillStyle = '#fff'; context.font = `${width / 10}px sans-serif`; context.fillText(`Foto ${id}`, width * 0.08, height * 0.12)
  return new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/jpeg', 0.85))
}

// Primera página de un reporte (simulada): hoja blanca con título y renglones.
function page(id: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 420; canvas.height = 594
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'; context.fillRect(0, 0, 420, 594)
  context.fillStyle = '#0b2a6f'; context.fillRect(0, 0, 420, 70)
  context.fillStyle = '#fff'; context.font = 'bold 20px sans-serif'; context.fillText('REPORTE DIARIO', 24, 44)
  context.fillStyle = '#1c262e'; context.font = '14px sans-serif'; context.fillText(`OT 2026-0163 · Reporte ${id - 200}`, 24, 104)
  context.fillStyle = '#cfd6dd'
  for (let row = 0; row < 16; row++) context.fillRect(24, 130 + row * 26, 372 - (row % 3) * 60, 10)
  return new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
}

// Un PDF mínimo de una página, escrito a mano (sin red).
function samplePdf(id: number) {
  const nl = String.fromCharCode(10)
  const text = `BT /F1 24 Tf 60 760 Td (Reporte diario ${id - 200}) Tj 0 -40 Td /F1 14 Tf (OT 2026-0163) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    ['<< /Length ' + text.length + ' >>', 'stream', text, 'endstream'].join(nl),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4' + nl
  const offsets: number[] = []
  objects.forEach((object, index) => { offsets.push(body.length); body += [`${index + 1} 0 obj`, object, 'endobj', ''].join(nl) })
  const xref = body.length
  body += ['xref', `0 ${objects.length + 1}`, '0000000000 65535 f '].join(nl) + nl
  body += offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n `).join(nl) + nl
  body += ['trailer', `<< /Size ${objects.length + 1} /Root 1 0 R >>`, 'startxref', String(xref), '%%EOF'].join(nl)
  return new Blob([body], { type: 'application/pdf' })
}

window.fetch = async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input)
  const contentMatch = url.match(/[/]documents[/](\d+)[/](content|download)/)
  if (contentMatch) {
    const id = Number(contentMatch[1])
    if (id === 205) return new Response(await page(id), { headers: { 'Content-Type': 'image/png' } })
    return new Response(samplePdf(id), { headers: { 'Content-Type': 'application/pdf' } })
  }
  const documentMatch = url.match(/\/documents\/(\d+)\/thumbnail/)
  if (documentMatch) {
    await new Promise(resolve => setTimeout(resolve, 200))
    return new Response(await page(Number(documentMatch[1])), { headers: { 'Content-Type': 'image/png' } })
  }
  const match = url.match(/\/photos\/(\d+)\/(thumbnail|image)/)
  if (match) {
    await new Promise(resolve => setTimeout(resolve, match[2] === 'image' ? 500 : 150))
    const id = Number(match[1])
    return new Response(await picture(id, match[2] === 'image' ? 900 : 300, match[2] === 'image' ? 1600 : 400), { headers: { 'Content-Type': 'image/jpeg' } })
  }
  if (url.endsWith('/session')) return json({ data: {} }, 201)
  if (url.includes('/detail')) return json({ data: detail })
  if (url.includes('/cover')) return new Response(null, { status: 404 })
  if (url.includes('/shared/order-progress')) return json({ data: { name: 'victor', order: '2026-0163', selected_id: null, packings: [], progress: null, reports: [] } })
  return json({ error: { code: 'NOT_FOUND', message: 'Vista local' } }, 404)
}

const section = new URLSearchParams(location.search).get('tab') ?? ''
try { sessionStorage.setItem('tsm:ot-guest-invitation', 'vista-local') } catch { /* ignore */ }
createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[`/o${section ? '' : ''}#vista-local`]}>
    <Routes><Route path="*" element={<SharedOrderProgressPage />} /></Routes>
  </MemoryRouter>,
)
