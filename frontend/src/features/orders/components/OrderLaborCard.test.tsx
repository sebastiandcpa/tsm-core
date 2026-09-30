// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderLaborCard } from './OrderLaborCard'

const breakdown = {
  procesos: [], personas: [], detalle: [],
  totales: { horas_jornal: '300', horas_extra: '20', horas_total: '320', dias: 18, personas: 3, procesos: 4, costo: '4352.00' },
  incluye_costo: true, sin_valorizar: { horas: '0', registros: 0 }, horas_hombre_previstas: '480',
}

function mockApi(data: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({ data }),
  })))
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('deja solo las cuatro cifras del resumen y ningún control de detalle', async () => {
  mockApi(breakdown)
  render(<OrderLaborCard orderId={42} />)
  expect(await screen.findByText('320 HH')).toBeTruthy()
  expect(screen.getByText('300 normales · 20 extras')).toBeTruthy()
  expect(screen.getByText('En 4 procesos · 18 días')).toBeTruthy()
  expect(screen.getByText('67% consumido')).toBeTruthy()
  expect(screen.getByText(/4,352\.00/)).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.queryByRole('button', { name: /Horas hombre/ })).toBeNull()
})

it('oculta importes cuando el servidor responde sin permiso de costos', async () => {
  mockApi({ ...breakdown, incluye_costo: false, totales: { ...breakdown.totales, costo: undefined } })
  render(<OrderLaborCard orderId={42} />)
  await screen.findByText('320 HH')
  expect(screen.queryByText('Costo registrado de mano de obra')).toBeNull()
})
