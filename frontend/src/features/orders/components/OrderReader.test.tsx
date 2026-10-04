// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderLotReader } from './OrderLotReader'
import { OrderReader } from './OrderReader'
import { OrderIncidentList } from './OrderIncidentList'
import type { OrderIncident, WorkspaceLot } from '../types'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('al cambiar a una lectura corta conserva espacio para el viewport, incluido el zoom de interfaz', async () => {
  const items = [{ id: 'supply', label: 'Suministro', content: <h3>Información completa</h3> }, { id: 'dates', label: 'Fechas', content: <h3>Fechas de la OT</h3> }]
  const view = render(<OrderReader label="Consultar OT" items={items} />)
  const reader = view.container.querySelector('.ot-reader') as HTMLDivElement
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(180)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(720)
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(920)
  vi.spyOn(reader, 'offsetHeight', 'get').mockReturnValue(675)
  vi.spyOn(reader, 'getBoundingClientRect').mockReturnValue({ top: 160, bottom: 700, height: 540 } as DOMRect)
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})

  await userEvent.click(screen.getByRole('button', { name: 'Fechas' }))
  expect(screen.getByRole('heading', { name: 'Fechas de la OT' })).toBeTruthy()
  expect(reader.style.minHeight).toBe('651px')
  expect(scroll).not.toHaveBeenCalled()

  // Al volver estando arriba, no se conserva el espacio de la lectura anterior.
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0)
  await userEvent.click(screen.getByRole('button', { name: 'Suministro' }))
  expect(reader.style.minHeight).toBe('')
  expect(scroll).not.toHaveBeenCalled()
})

it('no conserva toda la altura de una lectura larga cuando hay contenido después del lector', async () => {
  const view = render(<OrderReader label="Consultar OT" items={[
    { id: 1, label: 'Estructuras', content: <h3>Estructura principal</h3> },
    { id: 2, label: 'Cantidades', content: <h3>Cantidades confirmadas</h3> },
  ]} keepMounted />)
  const reader = view.container.querySelector('.ot-reader') as HTMLDivElement
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(100)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(720)
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2000)
  vi.spyOn(reader, 'offsetHeight', 'get').mockReturnValue(1000)
  vi.spyOn(reader, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 1100, height: 1000 } as DOMRect)

  await userEvent.click(screen.getByRole('button', { name: 'Cantidades' }))
  expect(reader.style.minHeight).toBe('0px')
  expect(screen.queryByRole('heading', { name: 'Estructura principal' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Cantidades confirmadas' })).toBeTruthy()
})

it('cambia el lote sin mezclar sus cifras con el avance general', async () => {
  const lots: WorkspaceLot[] = [
    { id: 1, name: 'PL Norte', site: 'Chilca', progress: 75, status: 'En proceso', component_count: 8, unit_count: 24, completed_count: 6, in_progress_count: 1, pending_count: 1, processes: [{ key: 'armado', name: 'Armado', progress: 90, status: 'En proceso' }] },
    { id: 2, name: 'PL Sur', site: null, progress: 0, status: 'Pendiente', component_count: 5, unit_count: 10, completed_count: 0, in_progress_count: 0, pending_count: 5 },
  ]
  render(<OrderLotReader lots={lots} />)
  expect(screen.getByRole('progressbar', { name: 'Avance PL Norte' }).getAttribute('aria-valuenow')).toBe('75')
  await userEvent.click(screen.getByRole('button', { name: /PL Sur/ }))
  expect(screen.queryByRole('progressbar', { name: 'Avance PL Norte' })).toBeNull()
  expect(screen.getByRole('progressbar', { name: 'Avance PL Sur' }).getAttribute('aria-valuenow')).toBe('0')
  expect(screen.getByText('Elementos').nextElementSibling?.textContent).toBe('5')
  expect(screen.getByText('Este lote no tiene un desglose por proceso disponible.')).toBeTruthy()
})

it('regresa al primer registro disponible cuando el seleccionado ya no existe', async () => {
  const items = [{ id: 1, label: 'Primero', content: <h3>Detalle uno</h3> }, { id: 2, label: 'Segundo', content: <h3>Detalle dos</h3> }]
  const view = render(<OrderReader label="Índice de prueba" items={items} />)
  await userEvent.click(screen.getByRole('button', { name: 'Segundo' }))
  expect(screen.getByRole('heading', { name: 'Detalle dos' })).toBeTruthy()
  view.rerender(<OrderReader label="Índice de prueba" items={[items[0]]} />)
  expect(screen.getByRole('heading', { name: 'Detalle uno' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Primero' }).getAttribute('aria-pressed')).toBe('true')
})

it('abre un caso resuelto con su resolución y contexto registrado', async () => {
  const base: OrderIncident = { id: 1, order_id: 7, lot_id: null, lot_name: null, component_id: null, component_code: null, process_name: null, type: 'Material', severity: 'MEDIA', state: 'ABIERTA', description: 'Placas pendientes.', reporter: 'Ana', reported_at: null, resolution: null }
  render(<OrderIncidentList presentation="cases" incidents={[base, { ...base, id: 2, type: 'Calidad', description: 'Medida fuera de tolerancia.', state: 'RESUELTA', resolution: 'Medida verificada.', component_code: 'T04' }]} />)
  const index = screen.getByRole('navigation', { name: 'Seleccionar incidencia' })
  await userEvent.click(within(index).getByRole('button', { name: /Calidad/ }))
  const selected = screen.getByRole('article', { name: 'Calidad' })
  expect(within(selected).getByText(/Medida verificada/)).toBeTruthy()
  expect(within(selected).getByText('T04')).toBeTruthy()
  expect(selected.getAttribute('data-state')).toBe('RESUELTA')
  expect(within(selected).getByText('Severidad MEDIA')).toBeTruthy()
  expect(screen.queryByText('Placas pendientes.')).toBeNull()
})
