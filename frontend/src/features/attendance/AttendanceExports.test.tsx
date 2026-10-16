// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AttendanceExports } from './AttendanceExports'
import { downloadReport, tsmSacTimesheetXlsx } from './attendanceReportExport'

vi.mock('./attendanceReportExport', async importOriginal => ({
  ...await importOriginal<typeof import('./attendanceReportExport')>(),
  tsmSacTimesheetXlsx: vi.fn(async () => new ArrayBuffer(1)),
  downloadReport: vi.fn(),
}))

const response = (data: unknown) => ({ ok: true, status: 200,
  headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ data }) }) as Response

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.clearAllMocks() })

it('descarga la quincena de producción en borrador sin generar primero el reporte general', async () => {
  const draft = { from: '2026-02-01', to: '2026-02-15', generated_at: '2026-02-15T20:00:00Z',
    kind: 'timesheet', period_status: 'DRAFT', population_basis: 'CURRENT',
    filters: { group: 'PRODUCTION', search: '', include_inactive: false }, holidays: [], rows: [], marks: [] }
  const fetcher = vi.fn(async (input: RequestInfo | URL) => String(input).includes('/attendance/report/holidays')
    ? response([]) : response(draft))
  vi.stubGlobal('fetch', fetcher)
  render(<AttendanceExports />)

  fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '2026-02' } })
  await userEvent.click(screen.getByRole('combobox', { name: 'Quincena' }))
  await userEvent.click(screen.getByRole('option', { name: '1Q · días 1–15' }))
  await userEvent.click(screen.getByRole('button', { name: 'Descargar plantilla' }))

  await waitFor(() => expect(downloadReport).toHaveBeenCalledOnce())
  const url = String(fetcher.mock.calls.find(call => String(call[0]).includes('/attendance/report?'))?.[0])
  expect(url).toContain('from=2026-02-01')
  expect(url).toContain('to=2026-02-15')
  expect(url).toContain('group=PRODUCTION')
  expect(tsmSacTimesheetXlsx).toHaveBeenCalledWith(draft)
  expect(vi.mocked(downloadReport).mock.calls[0][2]).toContain('_AVANCE.xlsx')
})
