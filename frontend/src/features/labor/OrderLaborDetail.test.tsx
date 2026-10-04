// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { OrderLaborDetail } from './OrderLaborDetail'
import type { LaborOrderBreakdown } from './api'

const data: LaborOrderBreakdown = {
  procesos: [
    { proceso_id: 1, proceso: 'Armado', personas: 1, horas_jornal: '8', horas_extra: '2', horas_total: '10', dias: 1, costo: '150.00' },
    { proceso_id: 2, proceso: 'Soldadura', personas: 1, horas_jornal: '4', horas_extra: '0', horas_total: '4', dias: 1, costo: '60.00' },
  ],
  personas: [],
  detalle: [
    { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 1, proceso: 'Armado', horas_jornal: '8', horas_extra: '2', horas_total: '10', dias: 1, costo: '150.00', horas_sin_valorizar: '0' },
    { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 2, proceso: 'Soldadura', horas_jornal: '4', horas_extra: '0', horas_total: '4', dias: 1, costo: '60.00', horas_sin_valorizar: '0' },
  ],
  detalle_diario: [
    { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 1, proceso: 'Armado', fecha: '2026-09-21', horas_jornal: '8', horas_extra: '2', horas_total: '10', dias: 1, costo: '150.00', costo_jornal: '120.00', costo_extra: '30.00', horas_sin_valorizar: '0', horas_sin_valorizar_jornal: '0', horas_sin_valorizar_extra: '0' },
    { personal_id: 12, nombre: 'Rosa Quispe', puesto: 'Armadora', proceso_id: 2, proceso: 'Soldadura', fecha: '2026-09-22', horas_jornal: '4', horas_extra: '0', horas_total: '4', dias: 1, costo: '60.00', costo_jornal: '60.00', costo_extra: '0.00', horas_sin_valorizar: '0', horas_sin_valorizar_jornal: '0', horas_sin_valorizar_extra: '0' },
  ],
  totales: { horas_jornal: '12', horas_extra: '2', horas_total: '14', dias: 2, personas: 1, procesos: 2, costo: '210.00' },
  incluye_costo: true, sin_valorizar: { horas: '0', registros: 0 }, horas_hombre_previstas: '28',
}

afterEach(cleanup)

it('mantiene el detalle y filtra día, proceso y extras con su costo', () => {
  render(<OrderLaborDetail data={data} />)
  expect(screen.getAllByRole('row', { name: /Rosa Quispe/ })).toHaveLength(2)
  fireEvent.change(screen.getByRole('combobox', { name: 'Día' }), { target: { value: '2026-09-21' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Proceso' }), { target: { value: '1' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de hora' }), { target: { value: 'extra' } })
  expect(screen.getAllByRole('row', { name: /Rosa Quispe/ })).toHaveLength(1)
  const total = screen.getByRole('row', { name: /Total filtrado/ })
  expect(within(total).getByText(/30[.,]00/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  expect(screen.getAllByRole('row', { name: /Rosa Quispe/ })).toHaveLength(2)
})

it('omite el costo cuando el servidor no lo incluye', () => {
  render(<OrderLaborDetail data={{ ...data, incluye_costo: false }} />)
  expect(screen.queryByRole('columnheader', { name: 'Costo registrado' })).toBeNull()
})

it('permite una combinación sin registros y restablece las opciones y totales', () => {
  render(<OrderLaborDetail data={data} />)
  fireEvent.change(screen.getByRole('combobox', { name: 'Día' }), { target: { value: '2026-09-22' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Proceso' }), { target: { value: '1' } })
  expect(screen.getByText('No hay horas que coincidan con estos filtros.')).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  expect((screen.getByRole('combobox', { name: 'Día' }) as HTMLSelectElement).value).toBe('')
  expect((screen.getByRole('combobox', { name: 'Proceso' }) as HTMLSelectElement).value).toBe('')
  expect(within(screen.getByRole('row', { name: /Total de la OT/ })).getByText(/210[.,]00/)).toBeTruthy()
})
