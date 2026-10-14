// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LaborHistoryPage } from './LaborHistoryPage'
import * as api from './historyApi'
import type { HistoryFile, HistoryBatch } from './historyApi'

vi.mock('../../shared/session', () => ({ useCan: () => true }))
vi.mock('./historyApi', () => ({ listHistoryFiles: vi.fn(), getHistoryFile: vi.fn(), uploadHistory: vi.fn(), previewHistory: vi.fn(), getHistoryBatch: vi.fn(), confirmHistory: vi.fn(), historyOriginalUrl: () => '/original' }))

const file: HistoryFile = { id: 4, nombre: 'base.xlsm', tamano: 12000, lotes: [], hojas: [
  { nombre: 'Enero', filas: 3, columnas: 5, encabezado_sugerido: 1, muestra: [
    { fila: 1, celdas: ['Fecha', 'Código', 'OT', 'Horas', 'Costo H.H.'].map(valor => ({ valor })) },
    { fila: 2, celdas: ['05/01/2026', '007', 'OT-001', 8, 80].map(valor => ({ valor })) },
  ] },
  { nombre: 'Febrero', filas: 2, columnas: 4, encabezado_sugerido: 1, muestra: [{ fila: 1, celdas: ['Fecha', 'Código', 'OT', 'Horas'].map(valor => ({ valor })) }] },
] }
const batch: HistoryBatch = { id: 8, archivo_id: 4, hoja: 'Enero', estado: 'BORRADOR', version: 1,
  configuracion: { hoja: 'Enero', encabezado: 1, columnas: { fecha: 0, codigo: 1, ot: 2, horas: 3, costo: 4 }, modo_costo: 'IMPORTE', moneda: 'PEN' },
  resumen: { filas: 2, listas: 1, pendientes: 1, horas_origen: '12', horas_listas: '8', importe_listo: '80', sin_costo: 0, desde: '2026-01-05', hasta: '2026-01-06' },
  filas: [{ fila: 2, estado: 'LISTA', origen: { codigo: '007', ot: 'OT-001' }, fecha: '2026-01-05', horas: '8', importe: '80', pendientes: [], advertencias: [] },
    { fila: 3, estado: 'PENDIENTE', origen: { codigo: '999', ot: 'OT-001' }, fecha: '2026-01-06', horas: '4', importe: null, pendientes: ['Trabajador sin coincidencia única.'], advertencias: [] }], total: 2, offset: 0, next_offset: null }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listHistoryFiles).mockResolvedValue([])
  vi.mocked(api.uploadHistory).mockResolvedValue({ data: file, duplicado: false })
  vi.mocked(api.previewHistory).mockResolvedValue(batch)
  vi.mocked(api.confirmHistory).mockResolvedValue({ ...batch, estado: 'IMPORTADO', version: 2 })
  vi.mocked(api.getHistoryBatch).mockResolvedValue(batch)
})
afterEach(cleanup)

async function selectFile() {
  render(<LaborHistoryPage />)
  await screen.findByText('Tu histórico comienza aquí')
  fireEvent.change(screen.getByLabelText('Archivo Excel'), { target: { files: [new File(['xlsm'], 'base.xlsm')] } })
  await screen.findByText('Relaciona las columnas')
}

it('reviews real mapping and requires deliberate confirmation before import', async () => {
  const user = userEvent.setup()
  await selectFile()
  expect((screen.getByLabelText('Código del trabajador', { exact: false }) as HTMLSelectElement).value).toBe('1')
  await user.selectOptions(screen.getByLabelText('Significado del costo'), 'IMPORTE')
  await user.selectOptions(screen.getByLabelText('Moneda', { exact: true }), 'PEN')
  await user.click(screen.getByRole('button', { name: 'Revisar datos' }))
  await screen.findByText('Revisa antes de importar')
  expect(api.previewHistory).toHaveBeenCalledWith(4, batch.configuracion, undefined)
  const confirm = screen.getByRole('button', { name: 'Importar 1 fila' }) as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  expect(screen.getByText('Trabajador sin coincidencia única.')).toBeTruthy()
  await user.click(screen.getByRole('checkbox'))
  await user.click(confirm)
  await screen.findByRole('heading', { name: 'Hoja importada' })
  expect(api.confirmHistory).toHaveBeenCalledOnce()
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it('keeps the sheet selector usable when the first sheet was imported', async () => {
  const user = userEvent.setup()
  vi.mocked(api.uploadHistory).mockResolvedValue({ data: { ...file, lotes: [{ ...batch, estado: 'IMPORTADO' }] }, duplicado: true })
  await selectFile()
  expect(screen.getByLabelText('Horas trabajadas', { exact: false }).closest('fieldset')?.disabled).toBe(true)
  await user.selectOptions(screen.getByLabelText('Hoja del Excel'), 'Febrero')
  expect((screen.getByLabelText('Hoja del Excel') as HTMLSelectElement).value).toBe('Febrero')
  expect(screen.getByRole('button', { name: 'Revisar datos' })).toBeTruthy()
})

it('rejects unsupported files before uploading and supports retrying a failed request', async () => {
  render(<LaborHistoryPage />)
  await screen.findByText('Tu histórico comienza aquí')
  fireEvent.change(screen.getByLabelText('Archivo Excel'), { target: { files: [new File(['xls'], 'base.xls')] } })
  await screen.findByRole('alert')
  expect(api.uploadHistory).not.toHaveBeenCalled()
  vi.mocked(api.uploadHistory).mockRejectedValueOnce(new Error('El archivo está protegido.'))
  fireEvent.change(screen.getByLabelText('Archivo Excel'), { target: { files: [new File(['xlsm'], 'base.xlsm')] } })
  await screen.findByText('El archivo está protegido.')
  expect((screen.getByRole('button', { name: 'Seleccionar Excel' }) as HTMLButtonElement).disabled).toBe(false)
  fireEvent.change(screen.getByLabelText('Archivo Excel'), { target: { files: [new File(['xlsm'], 'base.xlsm')] } })
  await waitFor(() => expect(screen.getByText('Relaciona las columnas')).toBeTruthy())
})
