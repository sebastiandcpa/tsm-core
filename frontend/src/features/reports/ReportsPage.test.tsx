// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REPORT_ROWS_STEP, ReportsPage } from './ReportsPage'
import { getReportsOrders } from './api'

vi.mock('../../shared/session', () => ({ useCan: () => true }))
vi.mock('./api', () => ({ getReportsOrders: vi.fn() }))

const orders = Array.from({ length: 120 }, (_, index) => ({
  id: index + 1,
  number: `OT-${String(index + 1).padStart(3, '0')}`,
  client: index === 110 ? 'Cliente Lejano' : 'Cliente',
  description: 'Estructura',
  status: 'ABIERTA',
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function bodyRows() {
  const table = screen.getByRole('table')
  return within(table).getAllByRole('row').slice(1)
}

describe('ReportsPage (TSM-FE-004)', () => {
  it('dibuja las OT por tramos y la búsqueda alcanza a todas', async () => {
    vi.mocked(getReportsOrders).mockResolvedValue({ data: orders })
    const user = userEvent.setup()
    render(<MemoryRouter><ReportsPage /></MemoryRouter>)

    expect(await screen.findByText('120 órdenes')).toBeTruthy()
    expect(bodyRows()).toHaveLength(REPORT_ROWS_STEP)
    expect(screen.getByText(`Mostrando ${REPORT_ROWS_STEP} de 120`)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Mostrar 50 más' }))
    expect(bodyRows()).toHaveLength(100)
    await user.click(screen.getByRole('button', { name: 'Mostrar 20 más' }))
    expect(bodyRows()).toHaveLength(120)
    expect(screen.queryByRole('button', { name: /Mostrar \d+ más/ })).toBeNull()

    await user.type(screen.getByRole('searchbox', { name: 'Buscar órdenes' }), 'lejano')
    expect(bodyRows()).toHaveLength(1)
    expect(screen.getByText('OT-111')).toBeTruthy()
  })
})
