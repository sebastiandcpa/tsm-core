// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import type { WorkspacePerson, WorkspaceProcess } from '../types'
import { OrderPersonnelReader } from './OrderPersonnelReader'

afterEach(cleanup)
const processes: WorkspaceProcess[] = [
  { key: 'habilitado', name: 'Habilitado', progress: 0, status: 'Pendiente', active: true },
  { key: 'armado', name: 'Armado', progress: 50, status: 'En proceso', active: true },
  { key: 'soldadura', name: 'Soldadura', progress: 0, status: 'Pendiente', active: true },
]
const people: WorkspacePerson[] = [
  { id: 12, name: 'Rosa Quispe', processes: 'Habilitado, Armado', operational_state: 'EN_EJECUCION', principal_position: 'Armadora', component_count: 3, elements: [{ id: 1, code: 'NP-01', processes: 'Armado', lot: 'PL-01' }] },
  { id: 13, name: 'Luis Medina', processes: 'Prearmado', operational_state: 'ASIGNADO', principal_position: 'Soldador' },
  { id: 14, name: 'Mario Peña', processes: null, operational_state: 'SIN_REGISTRO' },
]

it('reúne las personas y filtra por el nombre exacto del proceso sin inferirlo del puesto', async () => {
  render(<OrderPersonnelReader people={people} processes={processes} />)
  const navigation = screen.getByRole('navigation', { name: 'Consultar personal de la OT' })
  expect(screen.getByRole('region', { name: 'Personal asignado' }).textContent).toContain('Mario Peña')
  await userEvent.click(within(navigation).getByRole('button', { name: /^Armado/ }))
  const armado = screen.getByRole('region', { name: 'Personal en Armado' })
  expect(within(armado).getByText('Rosa Quispe')).toBeTruthy()
  expect(within(armado).queryByText('Luis Medina')).toBeNull()
  expect(screen.queryByText('Mario Peña')).toBeNull()
  await userEvent.click(within(armado).getByText('Ver actividad'))
  expect(within(armado).getByText('NP-01')).toBeTruthy()
  expect(within(armado).getByText(/El estado y la actividad corresponden a toda la OT/)).toBeTruthy()
  await userEvent.click(within(navigation).getByRole('button', { name: /^Soldadura/ }))
  expect(screen.getByText('Sin personas vinculadas a este proceso')).toBeTruthy()
  expect(screen.queryByText('Luis Medina')).toBeNull()
  await userEvent.click(within(navigation).getByRole('button', { name: /^Sin proceso informado/ }))
  expect(screen.getByText('Mario Peña')).toBeTruthy()
  expect(screen.queryByText('Rosa Quispe')).toBeNull()
  await userEvent.click(within(navigation).getByRole('button', { name: /^Resumen general/ }))
  expect(screen.getByText('Rosa Quispe')).toBeTruthy()
  expect(screen.getByText('Luis Medina')).toBeTruthy()
})

it('mantiene el índice y el estado vacío sin fabricar asignaciones', async () => {
  render(<OrderPersonnelReader people={[]} processes={processes} />)
  expect(screen.getByText('Sin personal relacionado')).toBeTruthy()
  expect(screen.queryByLabelText('Resumen del personal')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /^Habilitado/ }))
  expect(screen.getByText('Sin personas vinculadas a este proceso')).toBeTruthy()
})
