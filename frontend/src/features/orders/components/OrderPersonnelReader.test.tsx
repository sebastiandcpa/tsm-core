// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import type { WorkspacePerson } from '../types'
import { OrderPersonnelReader } from './OrderPersonnelReader'

afterEach(cleanup)
const people: WorkspacePerson[] = [
  { id: 12, name: 'Rosa Quispe', processes: 'Habilitado, Armado', operational_state: 'EN_EJECUCION', principal_position: 'Armadora', component_count: 3, elements: [{ id: 1, code: 'NP-01', processes: 'Armado', lot: 'PL-01' }] },
  { id: 13, name: 'Luis Medina', processes: 'Prearmado', operational_state: 'ASIGNADO', principal_position: 'Soldador' },
  { id: 14, name: 'Mario Peña', processes: null, operational_state: 'SIN_REGISTRO' },
]

it('muestra un resumen general y conserva el detalle de actividad de cada persona', async () => {
  render(<OrderPersonnelReader people={people} />)
  const summary = within(screen.getByRole('region', { name: 'Personal asignado' }))
  expect(summary.queryByRole('navigation')).toBeNull()
  expect(summary.getByLabelText('Resumen del personal').textContent).toContain('Personas relacionadas3')
  for (const person of people) expect(summary.getByText(person.name)).toBeTruthy()
  expect(summary.queryByText('Habilitado, Armado')).toBeNull()
  await userEvent.click(summary.getByText('Ver actividad'))
  expect(summary.getByText('NP-01')).toBeTruthy()
  expect(summary.getByText('PL-01')).toBeTruthy()
  expect(summary.queryByText('Armado')).toBeNull()
})

it('muestra el estado vacío sin fabricar asignaciones', () => {
  render(<OrderPersonnelReader people={[]} />)
  expect(screen.getByText('Sin personal relacionado')).toBeTruthy()
  expect(screen.queryByLabelText('Resumen del personal')).toBeNull()
  expect(screen.queryByRole('navigation')).toBeNull()
})
