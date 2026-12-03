// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

  it('agrupa las OT por prioridad y abre el plan en pestañas', async () => {
    const row = (id: number, number: string, nivel: number, etiqueta: string, tono: string, risk: string) => ({
      id, number, client: 'Cliente', description: 'Estructura', status: 'En Proceso', progress: 10, version: null,
      plan_inicio_fabricacion: '2026-09-14', plan_termino_fabricacion: '2026-10-09', plan_despacho: null,
      comp_termino_original: '2099-10-10', comp_termino_vigente: null, fecha_inicio_real: '2026-09-15', fecha_fin_real: null,
      prioridad: { nivel, etiqueta, tono }, standby: false, risk,
    })
    const priorities = [
      { nivel: 10, etiqueta: 'Crítica', tono: 'critical' },
      { nivel: 40, etiqueta: 'Normal', tono: 'normal' },
    ]
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('/planning/load')) {
        return response({ from: '2026-09-28', to: '2026-10-04', bucket: 'week', processes: [], periods: [], total_kg: 0, method: 'Kg distribuidos.' })
      }
      if (url.includes('/planning/orders/31')) {
        return response({
          order: { id: 31, number: '2026-0131', client: 'Cliente', description: 'Estructura', origin: { comp_termino_original: '2099-10-10' } },
          version: 1,
          plan: { plan_inicio_fabricacion: '2026-09-14', plan_termino_fabricacion: '2026-10-09', plan_despacho: null, comp_termino_vigente: null, prioridad_nivel: 10 },
          priorities,
          process_plan: { order_id: 31, complete: true, items: [
            { process_id: 7, code: 'sol', name: 'Soldadura', order: 30, plan_inicio: '2026-09-20', plan_fin: '2026-10-01', kg: 350, kg_origen: 'ALCANCE', planned: true },
          ] },
        })
      }
      return response({
        items: [row(31, '2026-0131', 10, 'Crítica', 'critical', 'EN_PLAN'), row(32, '2026-0132', 40, 'Normal', 'normal', 'SIN_PLAN')],
        meta: { page: 1, page_size: 25, total: 2, total_pages: 1 },
        priorities,
        summary: { total: 2, without_plan: 1, at_risk: 0, standby: 0, planned_kg: null },
      })
    }))

    render(<MemoryRouter><PlanningPage /></MemoryRouter>)

    expect(await screen.findByRole('region', { name: 'Prioridad Crítica' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Prioridad Normal' })).toBeTruthy()

    // Señales arriba, como en Órdenes: tocar «Sin plan» deja solo esas OT de la página.
    const signals = screen.getByRole('region', { name: 'Señales de planeamiento' })
    expect(within(signals).getByRole('button', { name: 'OT en tablero, 2' })).toBeTruthy()
    fireEvent.click(within(signals).getByRole('button', { name: 'Sin plan, 1' }))
    expect(screen.queryByRole('button', { name: 'Planificar OT 2026-0131' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Planificar OT 2026-0132' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver todas' }))

    fireEvent.click(screen.getByRole('button', { name: 'Planificar OT 2026-0131' }))
    expect(await screen.findByRole('tab', { name: 'Plan general', selected: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Procesos' }))
    expect(screen.getByRole('img', { name: 'Cronograma por proceso de la OT 2026-0131' })).toBeTruthy()
    expect(screen.getByText('350 kg de alcance')).toBeTruthy()
  })
})
