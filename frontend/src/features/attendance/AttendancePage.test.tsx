// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttendancePage } from './AttendancePage'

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

const today = new Date().toISOString().slice(0, 10)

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
})

describe('AttendancePage', () => {
  it('declara el módulo sin conectar en vez de dibujar un tablero vacío', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(snapshot())))
    render(<AttendancePage />)
    await waitFor(() => {
      expect(screen.getByText(/todavía no está conectado/i)).toBeTruthy()
    })
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('muestra el padrón y la marcación que entregó el terminal', async () => {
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

    render(<AttendancePage />)
    await waitFor(() => {
      // Aparece en la tabla del padrón y en el feed de movimientos.
      expect(screen.getAllByText('Persona Registrada').length).toBe(2)
    })
    expect(screen.getByText('Puerta principal')).toBeTruthy()
    expect(screen.getAllByText('En planta').length).toBeGreaterThan(0)
  })

  it('reparte el tiempo del turno entre jornal y horas suplementarias', async () => {
    // Producción: entra 07:00 y sale 18:00 en hora de planta (UTC−5). De 7 a
    // 16 hay 9 h de reloj menos el refrigerio de 12 a 13 → 8 h de jornal, y de
    // 16 a 18 → 2 h suplementarias.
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
