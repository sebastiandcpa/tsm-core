// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlanningPage } from './PlanningPage'


function response(data: unknown) {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({ data }),
  } as Response
}


afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


describe('Planeamiento', () => {
  it('separa el tablero de OT de la carga semanal por proceso', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('/planning/load')) {
        return response({
          from: '2026-09-14', to: '2026-09-20', bucket: 'week',
          processes: [{ id: 7, code: 'sol', name: 'Soldadura', order: 30 }],
          periods: [{
            start: '2026-09-14', end: '2026-09-20',
            by_process: { 7: 350 }, total_kg: 350,
          }],
          total_kg: 350,
          method: 'Kg distribuidos uniformemente entre los días calendario del plan.',
        })
      }
      return response({
        items: [{
          id: 12, number: '2026-0124', client: 'EQUANS', description: 'Mallas',
          status: 'En Proceso', progress: 32.5, version: null,
          plan_inicio_fabricacion: '2026-09-14',
          plan_termino_fabricacion: '2026-09-25', plan_despacho: '2026-09-28',
          comp_termino_original: '2026-09-30', comp_termino_vigente: null,
          fecha_inicio_real: '2026-09-15', fecha_fin_real: null,
          prioridad: { nivel: 20, etiqueta: 'Alta', tono: 'high' },
          standby: false, risk: 'EN_RIESGO',
        }],
        meta: { page: 1, page_size: 25, total: 1, total_pages: 1 },
        priorities: [{ nivel: 20, etiqueta: 'Alta', tono: 'high' }],
        summary: { total: 1, without_plan: 0, at_risk: 1, standby: 0, planned_kg: null },
      })
    }))

    render(<MemoryRouter><PlanningPage /></MemoryRouter>)

    expect(await screen.findByText('2026-0124')).toBeTruthy()
    expect(screen.getAllByText('En riesgo')).toHaveLength(2)
    expect(await screen.findByText('Soldadura')).toBeTruthy()
    expect(screen.getAllByText('350 kg').length).toBeGreaterThan(0)
    expect(screen.getByText(/no representa capacidad disponible/i)).toBeTruthy()
  })
})
