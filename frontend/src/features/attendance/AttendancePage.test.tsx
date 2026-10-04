// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttendancePage } from './AttendancePage'
import { SessionProvider } from '../../shared/session'

/**
 * Lo que estas pruebas protegen es que la pantalla no invente nada.
 *
 * El módulo nació como prototipo con personas y marcaciones de demostración.
 * Al conectarlo al terminal se eliminaron: si algún día vuelve un dato
 * fabricado, aquí se nota, porque una respuesta vacía tiene que verse vacía.
 */

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      date: today,
      server_time: `${today}T12:00:00+00:00`,
      people: [],
      events: [],
      devices: [],
      ...overrides,
    },
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.removeItem('tsm.attendance.sound')
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
})

describe('AttendancePage', () => {
  it('inicia la entrada con la primera respuesta y no la repite al actualizar ni filtrar', async () => {
    let complete!: (response: Response) => void
    let requests = 0
    vi.stubGlobal('fetch', vi.fn(() => ++requests === 1
      ? new Promise<Response>(resolve => { complete = resolve })
      : Promise.resolve(json(snapshot()))))
    render(<AttendancePage />)
    const page = screen.getByRole('region', { name: 'Control de asistencia' })
    expect(page.classList.contains('attendance-page--arriving')).toBe(false)
    complete(json(snapshot()))
    await waitFor(() => expect(page.classList.contains('attendance-page--arriving')).toBe(true))
    expect(screen.getByText('El control de asistencia todavía no está conectado')).toBeTruthy()
    await waitFor(() => expect(page.classList.contains('attendance-page--arriving')).toBe(false))
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(requests).toBe(2))
    expect(page.classList.contains('attendance-page--arriving')).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: /En planta/ }))
    expect(page.classList.contains('attendance-page--arriving')).toBe(false)
  })

  it('consulta todas las páginas de ayer y conserva el orden de las seis columnas', async () => {
    const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10)
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => {
      requests.push(String(path))
      if (String(path).includes('/history?')) {
        const params = new URL(String(path), 'http://localhost').searchParams
        expect(params.get('from')).toBe(yesterday)
        expect(params.get('to')).toBe(yesterday)
        return json({ data: { total: 101, rows: params.get('page') === '1'
          ? [{ person_id: 1, date: yesterday, last_out: new Date(`${yesterday}T16:22:00`).toISOString() }]
          : [{ person_id: 101, date: yesterday, last_out: new Date(`${today}T04:10:00`).toISOString() }] } })
      }
      return json(snapshot({ people: [1, 101].map(id => ({ id, hikvision_person_id: String(id), name: `Persona ${id}`, document: String(id), group: 'PRODUCTION', active: true })) }))
    }))
    render(<AttendancePage />)
    expect(await screen.findByText('16:22')).toBeTruthy()
    expect(await screen.findByText('04:10')).toBeTruthy()
    const table = screen.getByRole('region', { name: 'Tabla de personal de la jornada' })
    const headings = within(table).getAllByRole('columnheader').map(header => header.textContent)
    expect(headings).toEqual(['Personal', 'Ingreso', 'Salida', expect.stringMatching(/^Jornada/), expect.stringMatching(/^Salida de ayer/), 'Estado'])
    expect(requests.filter(path => path.includes('/history?'))).toHaveLength(2)
    expect(within(table).queryByText('Sin salida')).toBeNull()
  })

  it('distingue un fallo del histórico de una jornada sin salida registrada', async () => {
    vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => String(path).includes('/history?')
      ? json({ error: { message: 'Servicio no disponible' } }, 503)
      : json(snapshot({ people: [{ id: 1, hikvision_person_id: '1', name: 'Persona Uno', document: '1', group: 'PRODUCTION', active: true }] }))))
    render(<AttendancePage />)
    expect(await screen.findByText('No disponible')).toBeTruthy()
    expect(screen.queryByText('Sin salida')).toBeNull()
    expect(screen.getByRole('button', { name: 'Persona Uno. Ver detalle de asistencia' })).toBeTruthy()
  })

  it('conserva los minutos del servidor y separa las extras en curso al filtrar personal', async () => {
    const mark = (personId: number, eventType: string, time: string, id: string) => ({
      id, person_id: personId, device_id: 1, hikvision_event_id: Number(id),
      occurred_at: `${today}T${time}:00-05:00`, event_type: eventType,
      received_at: `${today}T${time}:00-05:00`, source: 'DEVICE',
    })
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({
      people: [{ id: 1, hikvision_person_id: '1001', name: 'Persona En Curso', document: '1', group: 'PRODUCTION', active: true,
        calculated: { raw_minutes: 555, jornal_minutes: 480, overtime_minutes: 75, special_minutes: 0, late_minutes: 0 } },
      { id: 2, hikvision_person_id: '1002', name: 'Persona Terminada', document: '2', group: 'PRODUCTION', active: true,
        calculated: { raw_minutes: 525, jornal_minutes: 480, overtime_minutes: 45, special_minutes: 0, late_minutes: 0 } }],
      events: [mark(1, 'IN', '07:00', '1'), mark(2, 'IN', '07:00', '2'), mark(2, 'OUT', '17:00', '3')],
    }))))
    render(<AttendancePage />)
    const extras = await screen.findByRole('button', { name: 'Horas extras: 2 h' })
    expect(within(extras).getByText(/Terminadas/).textContent).toContain('45 min')
    expect(within(extras).getByText(/En curso/).textContent).toContain('1 h 15 min')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar por nombre, DNI o número de empleado' }), 'En Curso')
    const filtered = screen.getByRole('button', { name: 'Horas extras: 1 h 15 min' })
    expect(within(filtered).getByText(/Terminadas/).textContent).toContain('0 min')
    expect(within(filtered).getByText(/En curso/).textContent).toContain('1 h 15 min')
  })

  it('organiza las nueve vistas en cinco áreas independientes y respeta sus enlaces directos', async () => {
    window.history.replaceState({}, '', '/?attendance=history')
    vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => {
      if (String(path).includes('/today')) return json(snapshot())
      if (String(path).includes('/history')) return json({ data: { rows: [], total: 0, page: 1, page_size: 50 } })
      if (String(path).includes('/timesheet?')) return json({ data: { people: [], summary: {}, days: [] } })
      return json({ data: [] })
    }))
    render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: [], permissions: ['attendance.view', 'attendance.devices.manage'] }}><AttendancePage /></SessionProvider>)
    const areas = screen.getByRole('group', { name: 'Áreas de asistencia' })
    expect(within(areas).getAllByRole('button')).toHaveLength(5)
    expect(within(areas).getAllByRole('button').map(button => button.textContent)).toEqual(['Jornada', 'Planilla', 'Histórico', 'Incidencias', 'Configuración'])
    expect(screen.getByRole('button', { name: 'Histórico' }).getAttribute('aria-current')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Revisión' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Vistas de Histórico' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Incidencias' }))
    expect(window.location.search).toContain('attendance=incidents')
    expect(screen.getByRole('button', { name: 'Incidencias' }).getAttribute('aria-current')).toBe('true')
    expect(screen.queryByRole('group', { name: 'Vistas de Incidencias' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Planilla' }))
    expect(screen.getByRole('button', { name: 'Tareo' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('button', { name: 'Reportes' })).toBeTruthy()
    expect(window.location.search).toContain('attendance=timesheet')
    await userEvent.click(screen.getByRole('button', { name: 'Configuración' }))
    expect(screen.getByRole('button', { name: 'Terminales' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Horarios' })).toBeTruthy()
  })

  it('deja el sonido apagado hasta que la persona lo active', async () => {
    localStorage.removeItem('tsm.attendance.sound')
    vi.stubGlobal('AudioContext', class {
      state = 'running'
      resume = async () => {}
    })
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot())))
    render(<AttendancePage />)
    const toggle = screen.getByRole('button', { name: 'Activar sonido' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    await userEvent.click(toggle)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Desactivar sonido' }).getAttribute('aria-pressed')).toBe('true'))
    expect(localStorage.getItem('tsm.attendance.sound')).toBe('on')
  })

  it('no ofrece sonido en un navegador táctil', () => {
    localStorage.setItem('tsm.attendance.sound', 'on')
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })))
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot())))
    render(<AttendancePage />)
    expect(screen.queryByRole('button', { name: 'Desactivar sonido' })).toBeNull()
  })

  it('oculta los terminales a quien solo consulta asistencia', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({ devices: [{
      id: 1, name: 'Puerta principal', model: 'DS-K1T342', location: 'Ingreso',
      status: 'ONLINE', active: true, paired: true, last_seen_at: null, last_event_at: null,
    }] }))))
    render(<SessionProvider user={{ id: 2, display_name: 'Gerencia', roles: ['gerencia'], permissions: ['attendance.view'] }}><AttendancePage /></SessionProvider>)
    await waitFor(() => expect(screen.getByText(/todavía no hay personal registrado/i)).toBeTruthy())
    expect(screen.queryByRole('button', { name: 'Terminales' })).toBeNull()
    expect(screen.queryByText('Hikvision DS-K1T342')).toBeNull()
  })

  it('deja a RR. HH. el módulo entero menos los terminales', async () => {
    // Es el reparto que pidió el dueño del sistema: RR. HH. lleva el padrón,
    // el calendario y las justificaciones, pero un token del agente mal
    // rotado deja marcaciones sin entregar, y eso es soporte.
    vi.stubGlobal('fetch', vi.fn(async (path: RequestInfo | URL) => String(path).includes('/today') ? json(snapshot()) : json({ data: [] })))
    render(<SessionProvider user={{ id: 3, display_name: 'Recursos Humanos', roles: ['recursos_humanos'], permissions: ['attendance.view', 'attendance.manage', 'attendance.justify'] }}><AttendancePage /></SessionProvider>)
    expect(screen.getByRole('button', { name: 'Calendario' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Configuración' }))
    expect(screen.getByRole('button', { name: 'Personal' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Terminales' })).toBeNull()
  })

  it('declara el módulo sin conectar en vez de dibujar un tablero vacío', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot())))
    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getByText(/todavía no está conectado/i)).toBeTruthy()
    })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Terminales' })).toBeNull()
  })

  it('muestra el personal y la marcación que entregó el terminal', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({
      people: [{
        id: 1,
        hikvision_person_id: '1001',
        name: 'Persona Registrada',
        document: '12345678',
        group: 'PRODUCTION',
        position: 'Operario soldador',
        active: true,
      }],
      events: [{
        id: '1',
        person_id: 1,
        device_id: 1,
        hikvision_event_id: 5231,
        occurred_at: `${today}T12:12:00+00:00`,
        event_type: 'IN',
        received_at: `${today}T12:12:02+00:00`,
        source: 'DEVICE',
      }],
      devices: [{
        id: 1,
        name: 'Puerta principal',
        model: 'DS-K1T342',
        location: 'Ingreso principal',
        serial_number: 'DS-K1T342-001',
        status: 'ONLINE',
        active: true,
        paired: true,
        last_seen_at: `${today}T12:13:00+00:00`,
        last_event_at: `${today}T12:12:00+00:00`,
      }],
    }))))

    render(<SessionProvider user={{ id: 1, display_name: 'Admin', roles: ['administrador_sistema'], permissions: ['attendance.view', 'attendance.manage', 'attendance.devices.manage'] }}><AttendancePage /></SessionProvider>)
    await waitFor(() => {
      // Aparece en la tabla del personal y en el feed de movimientos.
      expect(screen.getAllByText('Persona Registrada').length).toBe(2)
    })
    // La cabecera queda compacta; el nombre completo y la ubicación siguen
    // disponibles para lectores de pantalla y al pasar el cursor.
    const deviceButton = screen.getByRole('button', { name: /Hikvision DS-K1T342, conectado/ })
    expect(deviceButton.textContent).toBe('Hikvision · En línea')
    expect(deviceButton.getAttribute('title')).toContain('Puerta principal · Ingreso principal')
    expect(screen.getAllByText('En planta').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Configuración' })).toBeTruthy()
  })

  it('reparte el tiempo del turno entre jornal y horas extras', async () => {
    // Producción: entra 07:00 y sale 18:00 en hora de planta (UTC−5). De 7 a
    // 16 hay 9 h de reloj menos el refrigerio de 12 a 13 → 8 h de jornal, y de
    // 16 a 18 → 2 h extras.
    const day = new Date()
    const marcar = (hour: number, minute: number) => {
      const at = new Date(day)
      at.setHours(hour, minute, 0, 0)
      return at.toISOString()
    }
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({
      people: [{
        id: 1, hikvision_person_id: '1001', name: 'Operario Turno',
        document: '12345678', group: 'PRODUCTION', position: 'Soldador',
        active: true,
      }],
      events: [
        { id: '1', person_id: 1, device_id: 1, hikvision_event_id: 1,
          occurred_at: marcar(7, 0), event_type: 'IN',
          received_at: marcar(7, 0), source: 'DEVICE' },
        { id: '2', person_id: 1, device_id: 1, hikvision_event_id: 2,
          occurred_at: marcar(18, 0), event_type: 'OUT',
          received_at: marcar(18, 0), source: 'DEVICE' },
      ],
      devices: [{
        id: 1, name: 'Puerta principal', model: 'DS-K1T342', location: '',
        serial_number: null, status: 'ONLINE', active: true, paired: true,
        last_seen_at: marcar(18, 1), last_event_at: marcar(18, 0),
      }],
    }))))

    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getAllByText('Operario Turno').length).toBeGreaterThan(0)
    })
    // El domingo no tiene jornal programado, así que la prueba sólo comprueba
    // el reparto cuando el día corriente es laborable en planta.
    if (day.getDay() !== 0) {
      expect(screen.getAllByText('8 h').length).toBeGreaterThan(0)
      expect(screen.getAllByText('2 h').length).toBeGreaterThan(0)
    }
  })

  it('dice desde cuándo el terminal dejó de entregar, no sólo que está caído', async () => {
    const silentSince = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({
      people: [{
        id: 1, hikvision_person_id: '1001', name: 'Persona Registrada',
        document: '12345678', group: 'PRODUCTION', position: '', active: true,
      }],
      devices: [{
        id: 1, name: 'Puerta principal', model: 'DS-K1T342EX-PE',
        location: 'Ingreso principal', serial_number: null, status: 'OFFLINE',
        active: true, paired: true,
        last_seen_at: silentSince, last_event_at: silentSince,
      }],
    }))))

    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getAllByText(/sin conexión/i).length).toBeGreaterThan(0)
    })
    // El hecho comprobable —desde cuándo— y qué pasa con lo que no llegó.
    expect(screen.getByText(/Último contacto a las/i)).toBeTruthy()
    expect(screen.getByText(/Las marcaciones no se pierden/i)).toBeTruthy()
  })

  it('filtra la tabla al pulsar un KPI y la suelta al volver a pulsarlo', async () => {
    const at = (hour: number) => {
      const when = new Date()
      when.setHours(hour, 0, 0, 0)
      return when.toISOString()
    }
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({
      people: [
        { id: 1, hikvision_person_id: '1001', name: 'Dentro Planta',
          document: '1', group: 'PRODUCTION', position: '', active: true },
        { id: 2, hikvision_person_id: '1002', name: 'Nunca Marco',
          document: '2', group: 'PRODUCTION', position: '', active: true },
      ],
      events: [{
        id: '1', person_id: 1, device_id: 1, hikvision_event_id: 1,
        occurred_at: at(7), event_type: 'IN', received_at: at(7), source: 'DEVICE',
      }],
      devices: [{
        id: 1, name: 'Puerta principal', model: 'DS-K1T342', location: '',
        serial_number: null, status: 'ONLINE', active: true, paired: true,
        last_seen_at: at(7), last_event_at: at(7),
      }],
    }))))

    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getAllByText('Dentro Planta').length).toBeGreaterThan(0)
    })
    expect(screen.getByText('Nunca Marco')).toBeTruthy()

    const kpi = screen.getByRole('button', { name: /En planta/ })
    await userEvent.click(kpi)
    expect(kpi.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('Nunca Marco')).toBeNull()

    await userEvent.click(kpi)
    expect(kpi.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('Nunca Marco')).toBeTruthy()
  })

  it('muestra el motivo en vez de acusar de falta a quien se fue a obra', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot({
      people: [{
        id: 7, hikvision_person_id: '1007', name: 'Persona En Obra',
        document: '12345678', group: 'PRODUCTION', position: 'Armador', active: true,
      }],
      justifications: [{
        person_id: 7, day: today, reason: 'OBRA', note: 'Montaje en planta del cliente',
        jornal_minutes: 480, overtime_minutes: 0, manual: true,
        registered_by: 'Administración', updated_at: `${today}T12:00:00+00:00`,
      }],
    }))))

    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getAllByText('Persona En Obra').length).toBeGreaterThan(0)
    })
    // La fila lleva el motivo, no «sin registro».
    expect(screen.getByText('En obra')).toBeTruthy()
    expect(screen.queryByText('Sin registro hoy', { selector: '.attendance-state' })).toBeNull()
    // Y la cifra de justificadas la cuenta.
    const kpi = screen.getByRole('button', { name: /Justificadas/ })
    expect(kpi.textContent).toContain('1')
  })

  it('no deja el tablero en blanco cuando la API falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(
      { error: { code: 'SCHEMA_REQUIRED', message: 'Falta la migración.' } }, 409,
    )))
    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getByText(/Actualización de base de datos requerida/i)).toBeTruthy()
    })
  })
})
