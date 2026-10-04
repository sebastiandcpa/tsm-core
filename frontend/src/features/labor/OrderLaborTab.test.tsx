// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderLaborTab } from './OrderLaborTab'

const breakdown = {
  procesos: [
    {
      proceso_id: 3, proceso: 'Armado', personas: 2,
      horas_jornal: '16.000', horas_extra: '2.000', horas_total: '18.000',
      dias: 2, costo: '180.00',
    },
    {
      proceso_id: 4, proceso: 'Soldadura', personas: 1,
      horas_jornal: '8.000', horas_extra: '0.000', horas_total: '8.000',
      dias: 1, costo: '80.00',
    },
  ],
  personas: [
    {
      personal_id: 11, nombre: 'Genaro Capcha', puesto: 'Armador', procesos: 2,
      horas_jornal: '16.000', horas_extra: '2.000', horas_total: '18.000',
      dias: 2, costo: '180.00',
    },
  ],
  totales: {
    horas_jornal: '24.000', horas_extra: '2.000', horas_total: '26.000',
    dias: 2, costo: '260.00', personas: 2, procesos: 2,
  },
  incluye_costo: true,
  sin_valorizar: { horas: '0.000', registros: 0 },
  horas_hombre_previstas: '52.00',
}

function json(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function mockApi(data: unknown = breakdown) {
  const fetchMock = vi.fn(async () => json({ data }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('presenta la distribución por proceso con las cifras del tareo y respeta el costo omitido', async () => {
  mockApi({ ...breakdown, incluye_costo: false, procesos: breakdown.procesos.map((row) => ({ ...row, costo: null })), totales: { ...breakdown.totales, costo: null } })
  render(<OrderLaborTab orderId={101} presentation="processes" />)
  const distribution = (await screen.findByRole('heading', { name: 'Horas por proceso' })).closest('section')!
  expect(within(distribution).getByRole('progressbar', { name: 'Proporción de horas · Armado' }).getAttribute('aria-valuenow')).toBe('69.2')
  expect(within(distribution).getByRole('progressbar', { name: 'Proporción de horas · Soldadura' }).getAttribute('aria-valuenow')).toBe('30.8')
  expect(within(distribution).queryByText('Costo')).toBeNull()
  expect(distribution.textContent).toContain('18 HH')
  expect(screen.getByRole('heading', { name: 'Por persona' })).toBeTruthy()
})

it('abre las horas por proceso y por persona', async () => {
  mockApi()
  render(<OrderLaborTab orderId={101} />)

  const porProceso = (await screen.findByRole('heading', { name: 'Por proceso' }))
    .closest('section') as HTMLElement
  const armado = within(porProceso).getByRole('row', { name: /Armado/ })
  // Jornal y extra van separados porque se pagan distinto: ver sólo el total
  // esconde justamente lo que encarece una OT.
  expect(
    Array.from(armado.children)
      // El formato de moneda separa con espacio duro; aquí sólo importa el texto.
      .map((cell) => (cell.textContent || '').replace(/\s+/g, ' ')),
  ).toEqual(['Armado', '2', '16', '2', '18', '2', 'S/ 180.00'])

  const porPersona = screen.getByRole('heading', { name: 'Por persona' })
    .closest('section') as HTMLElement
  expect(within(porPersona).getByRole('row', { name: /Genaro Capcha/ })).toBeTruthy()
})

it('suma el total de todos los procesos al pie', async () => {
  mockApi()
  render(<OrderLaborTab orderId={101} />)

  await screen.findByRole('heading', { name: 'Por proceso' })
  const total = screen.getByRole('row', { name: /^Total/ })
  expect(within(total).getByText('26')).toBeTruthy()
})

it('no muestra dinero cuando el servidor no lo envía', async () => {
  const sinCosto = {
    ...breakdown,
    incluye_costo: false,
    procesos: breakdown.procesos.map(({ costo: _costo, ...row }) => row),
    personas: breakdown.personas.map(({ costo: _costo, ...row }) => row),
    totales: (({ costo: _costo, ...row }) => row)(breakdown.totales),
  }
  mockApi(sinCosto)
  render(<OrderLaborTab orderId={101} />)

  await screen.findByRole('heading', { name: 'Por proceso' })
  expect(screen.queryByRole('columnheader', { name: 'Costo' })).toBeNull()
  expect(screen.queryByText(/Costo de mano de obra/)).toBeNull()
  // Las horas sí: quien registra en planta necesita verlas.
  expect(screen.getByText('Horas totales')).toBeTruthy()
})

it('avisa cuando hay horas que todavía no valen nada', async () => {
  mockApi({
    ...breakdown,
    sin_valorizar: { horas: '6.000', registros: 2 },
  })
  render(<OrderLaborTab orderId={101} />)

  expect(await screen.findByText(/6 h en 2 registros/)).toBeTruthy()
  expect(screen.getByText(/le falta el jornal/)).toBeTruthy()
})

it('compara contra las horas previstas cuando alguien las cargó', async () => {
  mockApi()
  render(<OrderLaborTab orderId={101} />)

  expect(await screen.findByText('50% consumido')).toBeTruthy()
})

it('sin horas previstas no inventa una comparación', async () => {
  mockApi({ ...breakdown, horas_hombre_previstas: null })
  render(<OrderLaborTab orderId={101} />)

  expect(await screen.findByText('Sin HH previstas cargadas')).toBeTruthy()
})

it('una OT sin tareo lo dice en vez de mostrar una tabla vacía', async () => {
  mockApi({
    procesos: [], personas: [],
    totales: {
      horas_jornal: '0.000', horas_extra: '0.000', horas_total: '0.000',
      dias: 0, personas: 0, procesos: 0,
    },
    incluye_costo: true,
    sin_valorizar: { horas: '0.000', registros: 0 },
    horas_hombre_previstas: null,
  })
  render(<OrderLaborTab orderId={101} />)

  expect(await screen.findByText('Todavía no hay horas en esta OT')).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
})
