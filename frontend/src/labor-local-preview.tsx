import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, Navigate, Route, Routes } from 'react-router-dom'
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
import './styles/approved-design.css'
import './styles/mobile-nav.css'
import { AppShell } from './app/layouts/AppShell'
import { SessionProvider } from './shared/session'
import { businessDayKey } from './shared/businessTime'
import { LaborPage } from './features/labor/LaborPage'
import type { LaborDay, LaborRoster, LaborStructure } from './features/labor/api'

document.documentElement.setAttribute('data-theme', 'claro')

const names = [
  'Vargas Flores, Mateo', 'Rojas Díaz, Lucía', 'Torres Vega, Andrés',
  'Castro Pérez, Elena', 'Mendoza Ruiz, Diego', 'Soto Ramos, Valeria',
  'Paredes León, Bruno', 'Salazar Silva, Camila', 'Herrera Luna, Nicolás',
  'Navarro Cruz, Sofía', 'Medina Paz, Gabriel', 'Quispe Ríos, Daniela',
]
const processes = [
  { id: 1, codigo: 'COR', nombre: 'Corte' },
  { id: 2, codigo: 'ARM', nombre: 'Armado' },
  { id: 3, codigo: 'SOL', nombre: 'Soldadura' },
  { id: 4, codigo: 'LIM', nombre: 'Limpieza' },
  { id: 5, codigo: 'PIN', nombre: 'Pintura' },
]
const structures: LaborStructure[] = [1, 2, 3].map(id => ({
  id, ot_id: 101, codigo: `T0${id}`, alcance_id: 1, sub_ot_id: null, sub_ot: null,
  descripcion: `Torre de ejemplo ${id}`, tipo_id: 1, tipo: 'TORRE', tipo_nombre: 'Torre de celosía',
  site_id: 1, site: 'Taller de ejemplo',
}))
const roster: LaborRoster = {
  supports_intervals: true, supports_labor_scope: true, supports_labor_lots: true, supports_labor_sheets: true, supports_photo_inbox: true,
  personal: names.map((nombre, index) => ({
    id: index + 1, nombre, codigo_trabajador: String(index + 1).padStart(3, '0'),
    linea: index < 9 ? 'TELECOM' : 'GRATING',
    puesto_principal: { id: index % 3 + 1, nombre: ['Cortador', 'Armador', 'Soldador'][index % 3] },
    puestos_secundarios: [],
  })),
  procesos: processes,
  ots: [
    { id: 101, ot: '2026-9001', cliente: 'Cliente de ejemplo A', descripcion: 'Torres de celosía', en_proceso: true },
    { id: 102, ot: '2026-9002', cliente: 'Cliente de ejemplo B', descripcion: 'Monopolos plegados', en_proceso: true },
    { id: 103, ot: '2026-9003', cliente: 'Cliente de ejemplo C', descripcion: 'Plataformas metálicas', en_proceso: true },
    { id: 104, ot: '2026-9004', cliente: 'Cliente de ejemplo D', descripcion: 'Estructuras terminadas', en_proceso: false },
  ],
  centros_costo: [{ codigo: 'CC-001', nombre: 'Actividades generales de planta' }],
  estructuras: structures,
  packing_lists: [{ id: 41, ot_id: 101, nombre: 'PL Torres de ejemplo', site: 'Taller de ejemplo', estructura_ids: [1, 2, 3] }],
}

function dayFixture(date: string): LaborDay {
  const registros: LaborDay['registros'] = roster.personal.slice(0, 9).flatMap((person, index) => {
    const process = processes[index % processes.length]
    const regular = {
      id: 501 + index * 2, ot_id: index === 7 ? null : 101 + index % 3,
      centro_costo: index === 7 ? 'CC-001' : null,
      proceso_id: index === 7 ? null : process.id, proceso_nombre: index === 7 ? null : process.nombre,
      personal: { id: person.id, nombre: person.nombre }, fecha_trabajo: date,
      horas_trabajadas: index === 8 ? '6.000' : '8.000', tipo_hora: 'JORNAL' as const,
      nota: null, pendiente_valorizar: index === 4,
    }
    return index < 3 ? [regular, { ...regular, id: regular.id + 1, horas_trabajadas: '2.000', tipo_hora: 'H.S.' as const }] : [regular]
  })
  return {
    fecha: date, registros,
    totales_por_persona: roster.personal.slice(0, 9).map(person => {
      const own = registros.filter(record => record.personal?.id === person.id)
      return { personal_id: person.id, nombre: person.nombre,
        horas: own.reduce((sum, record) => sum + Number(record.horas_trabajadas), 0).toFixed(3), registros: own.length }
    }),
    tramos: registros.filter(record => record.tipo_hora === 'JORNAL' && record.ot_id === 101).map(record => ({
      id: record.id + 1000, personal_id: record.personal!.id, fecha_trabajo: date,
      inicio: `${date}T07:00:00-05:00`, fin: `${date}T15:00:00-05:00`,
      hora_inicio: '07:00', hora_fin: '15:00', fin_dia_siguiente: false,
      ot_id: record.ot_id, proceso_id: record.proceso_id, centro_costo: null,
      horas: record.horas_trabajadas, tipo_hora: record.tipo_hora, nota: null, activo: true, version: 1,
      estructura_ids: [1], estructuras: [structures[0]], packing_list_id: 41,
      packing_list_nombre: 'PL Torres de ejemplo',
      imputaciones: [{ registro_id: record.id, horas: record.horas_trabajadas }],
    })),
  }
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})
window.fetch = async (input, init) => {
  const request = input instanceof Request ? input : null
  const method = (init?.method || request?.method || 'GET').toUpperCase()
  const signal = init?.signal || request?.signal
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (method !== 'GET') return reply({ error: { code: 'LOCAL_PREVIEW', message: 'Vista con datos ficticios: el guardado está desactivado.' } }, 403)
  const url = new URL(request?.url || String(input), location.origin)
  const date = url.searchParams.get('fecha') || businessDayKey(new Date()) || '2026-10-04'
  if (url.pathname.endsWith('/labor/roster')) return reply({ data: roster })
  if (url.pathname.endsWith('/labor/daily')) return reply({ data: dayFixture(date) })
  if (url.pathname.endsWith('/labor/differences')) return reply({ data: {
    fecha: date, total: 2,
    trabajo_sin_tareo: [{ nombre: names[9], sesiones: 1, motivo: 'Tiene actividad de producción y falta registrar sus horas.' }],
    horas_sin_asignacion: [{ nombre: names[8], horas: '2.000', motivo: 'Horas pendientes de asignar a una OT o actividad.' }],
    sesiones_abiertas: [], horas_en_ot_cerrada: [],
  } })
  return reply({ error: { code: 'LOCAL_PREVIEW', message: 'Esta vista local solo incluye Tareo de producción.' } }, 404)
}

const user = { id: 1, display_name: 'Usuario de ejemplo', roles: ['administrador_sistema'],
  permissions: ['production.labor.view', 'production.labor.manage', 'production.labor.audit', 'photos.view', 'production.labor_cost.view'] }
const previewRouter = createMemoryRouter([{ path: '*', element: (
    <SessionProvider user={user}>
      <AppShell user={user}>
        <p style={{ margin: '0 0 16px', color: 'var(--tsm-fg-secondary)', fontSize: 12 }}>
          Vista local · Datos ficticios · Guardado desactivado
        </p>
        <Routes>
          <Route path="/labor" element={<LaborPage />} />
          <Route path="*" element={<Navigate to="/labor" replace />} />
        </Routes>
      </AppShell>
    </SessionProvider>
)}], { initialEntries: ['/labor'] })
createRoot(document.getElementById('root')!).render(<RouterProvider router={previewRouter} />)
