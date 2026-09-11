// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { PersonActivityRow } from './components/PersonActivityRow'
import type { WorkspacePerson } from './types'

/**
 * La fila resume lo que producción registra. La regla que se protege aquí es
 * la que no se ve: nada de lo mostrado puede ser una deducción, y las unidades
 * sólo se atribuyen cuando el registro las vincula a una sesión de la persona.
 */

function person(overrides: Partial<WorkspacePerson> = {}): WorkspacePerson {
  return {
    id: 1,
    name: 'JUAN JOSE',
    principal_position: { id: 3, nombre: 'Habilitado' },
    processes: 'Habilitado, Arenado',
    component_count: 3,
    lot_count: 1,
    roles: [],
    operational_state: 'SIN_REGISTRO',
    active_assignments: 0,
    session_count: 0,
    current_session: null,
    last_session_end: null,
    recorded_units: 0,
    recorded_units_attributable: false,
    execution_data_available: true,
    ...overrides,
  }
}

afterEach(cleanup)


describe('Resumen operativo de una persona', () => {
  it('muestra la sesión en curso con su hora de inicio, elemento y proceso', () => {
    const started = new Date()
    started.setMinutes(started.getMinutes() - 90)
    render(<PersonActivityRow person={person({
      operational_state: 'EN_EJECUCION',
      roles: ['APOYO'],
      session_count: 2,
      current_session: {
        state: 'ABIERTA',
        started_at: started.toISOString(),
        component_code: 'M-9',
        process_name: 'Habilitado',
      },
    })} />)

    expect(screen.getByText('JUAN JOSE')).toBeTruthy()
    expect(screen.getByText('Habilitado')).toBeTruthy()
    expect(screen.getByText('En ejecución')).toBeTruthy()
    expect(screen.getByText('APOYO')).toBeTruthy()
    expect(screen.getByText('M-9 · Habilitado')).toBeTruthy()
    // La duración sale de los timestamps existentes, no de un contador nuevo.
    expect(screen.getByText(/Desde .*1 h 30 min/)).toBeTruthy()
    expect(screen.getByText(/3 elementos · 1 lotes · 2 sesiones/)).toBeTruthy()
  })

  it('distingue pausado de en ejecución', () => {
    render(<PersonActivityRow person={person({
      operational_state: 'PAUSADO',
      current_session: { state: 'PAUSADA', started_at: '2026-09-11T13:51:00+00:00' },
    })} />)

    expect(screen.getByText('Pausado')).toBeTruthy()
    expect(screen.getByText(/Pausada desde/)).toBeTruthy()
  })

  it('quien sólo está asignado no aparece trabajando', () => {
    render(<PersonActivityRow person={person({
      name: 'Miguel Muñoz',
      operational_state: 'ASIGNADO',
      roles: ['RESPONSABLE'],
      active_assignments: 1,
    })} />)

    expect(screen.getByText('Asignado')).toBeTruthy()
    expect(screen.getByText('RESPONSABLE')).toBeTruthy()
    expect(screen.queryByText(/Desde/)).toBeNull()
  })

  it('no atribuye unidades sin evidencia de registro', () => {
    render(<PersonActivityRow person={person({
      operational_state: 'ASIGNADO',
      recorded_units: 0,
      recorded_units_attributable: false,
    })} />)

    expect(screen.queryByText(/unidades registradas/)).toBeNull()
  })

  it('sí muestra las unidades que los registros vinculan a sus sesiones', () => {
    render(<PersonActivityRow person={person({
      operational_state: 'EN_EJECUCION',
      current_session: { state: 'ABIERTA', started_at: new Date().toISOString() },
      recorded_units: 3,
      recorded_units_attributable: true,
    })} />)

    expect(screen.getByText('3 unidades registradas en sus sesiones')).toBeTruthy()
  })

  it('despliega los elementos en los que participa sin saturar la fila', async () => {
    const actor = userEvent.setup()
    render(<PersonActivityRow person={person({
      elements: [
        { id: 9, code: 'M-9', processes: 'Habilitado', lot: 'TAT 48M' },
        { id: 13, code: 'M-13', processes: 'Arenado', lot: 'TAT 48M' },
      ],
    })} />)

    const detail = screen.getByText('Ver actividad')
    expect(screen.queryByText('M-13')).toBeTruthy() // existe en el DOM…
    expect((detail.closest('details') as HTMLDetailsElement).open).toBe(false) // …pero plegado

    await actor.click(detail)
    const list = within(detail.closest('details') as HTMLElement)
    expect(list.getByText('M-9')).toBeTruthy()
    expect(list.getByText('Arenado')).toBeTruthy()
  })

  it('sin datos de ejecución no inventa estado ni sesión', () => {
    render(<PersonActivityRow person={person({
      operational_state: 'SIN_REGISTRO',
      execution_data_available: false,
    })} />)

    expect(screen.getByText('Sin registro')).toBeTruthy()
    expect(screen.queryByText(/unidades registradas/)).toBeNull()
    expect(screen.queryByText(/Desde/)).toBeNull()
  })
})
