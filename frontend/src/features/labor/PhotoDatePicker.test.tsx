// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { businessDayKey } from '../../shared/businessTime'
import { PhotoDatePicker } from './PhotoDatePicker'
import { photoCalendar, photoDrive } from './photoApi'

vi.mock('./photoApi', () => ({ photoCalendar: vi.fn(), photoDrive: vi.fn() }))
const drive = { enabled: true, supports_sync: true, reason: null, root_url: '/drive', folders: [{ id: 'folder', name: '21/9/2026', fecha: '2026-09-21', url: '/folder' }, { id: 'pending', name: '22/9/2026', fecha: '2026-09-22', url: '/pending' }] }
function setup(overrides: Partial<React.ComponentProps<typeof PhotoDatePicker>> = {}) {
  const onChange = vi.fn()
  render(<PhotoDatePicker date="2026-09-21" days={[{ fecha: '2026-09-21', total: 21, listas: 5, publicadas: 4 }, { fecha: '2026-09-23', total: 2, listas: 0, publicadas: 2 }]} drive={drive} loading={false} disabled={false} onChange={onChange} {...overrides} />)
  return onChange
}
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('opens only on request and distinguishes real folders from stored photographs', () => {
  setup()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  expect(screen.getByRole('gridcell', { name: '21 de setiembre de 2026, carpeta disponible, 21 fotos' }).classList.contains('has-folder')).toBe(true)
  expect(screen.getByRole('gridcell', { name: '22 de setiembre de 2026, carpeta disponible, fotos por sincronizar' }).classList.contains('has-folder')).toBe(true)
  expect(screen.getByRole('gridcell', { name: '23 de setiembre de 2026, sin carpeta, 2 fotos' }).classList.contains('has-folder')).toBe(false)
  expect(photoCalendar).not.toHaveBeenCalled()
  expect(photoDrive).not.toHaveBeenCalled()
})

it('chooses a date, closes the calendar and restores the date control', () => {
  const change = setup()
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('gridcell', { name: /^22 de setiembre/ }))
  expect(change).toHaveBeenCalledWith('2026-09-22')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByLabelText('Día de la carpeta'))
})

it('moves between months without changing the gallery and loads that month’s folders and counts', async () => {
  vi.mocked(photoCalendar).mockResolvedValue([{ fecha: '2026-10-05', total: 14, listas: 0, publicadas: 4 }])
  vi.mocked(photoDrive).mockResolvedValue({ ...drive, folders: [{ id: 'october', name: '5/10/2026', fecha: '2026-10-05', url: '/october' }] })
  const change = setup()
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
  await screen.findByRole('gridcell', { name: '5 de octubre de 2026, carpeta disponible, 14 fotos' })
  expect(photoCalendar).toHaveBeenCalledWith('2026-10', expect.any(AbortSignal))
  expect(photoDrive).toHaveBeenCalledWith('2026-10', expect.any(AbortSignal))
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('gridcell', { name: /^5 de octubre/ }))
  expect(change).toHaveBeenCalledWith('2026-10-05')
})

it('uses arrow keys across month boundaries and Escape restores focus', async () => {
  vi.mocked(photoCalendar).mockResolvedValue([])
  vi.mocked(photoDrive).mockResolvedValue({ ...drive, folders: [] })
  setup({ date: '2026-09-30' })
  const user = userEvent.setup()
  screen.getByLabelText('Día de la carpeta').focus()
  await user.keyboard('{Enter}')
  expect(document.activeElement).toBe(screen.getByRole('gridcell', { name: /^30 de setiembre/ }))
  await user.keyboard('{ArrowRight}')
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('gridcell', { name: /^1 de octubre/ })))
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByLabelText('Día de la carpeta'))
})

it('can return directly to today using the Peru calendar date', () => {
  const change = setup()
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('button', { name: 'Ir a hoy' }))
  expect(change).toHaveBeenCalledWith(businessDayKey(new Date()))
})

it('does not present a missing folder as confirmed when Drive is unavailable', () => {
  setup({ drive: null })
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  expect(screen.getByRole('gridcell', { name: /21 de setiembre de 2026, carpeta sin verificar, 21 fotos/ }).classList.contains('has-folder')).toBe(false)
})

it('offers a retry after a failed month request without changing the date', async () => {
  vi.mocked(photoCalendar).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue([])
  vi.mocked(photoDrive).mockResolvedValue({ ...drive, folders: [] })
  const change = setup()
  fireEvent.click(screen.getByLabelText('Día de la carpeta'))
  fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
  await waitFor(() => expect(screen.queryByText(/No se pudo consultar/)).toBeNull())
  expect(photoCalendar).toHaveBeenCalledTimes(2)
  expect(change).not.toHaveBeenCalled()
})

it('blocks date navigation while changes or uploads are pending', () => {
  const change = setup({ disabled: true })
  expect(screen.getByLabelText('Día de la carpeta')).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Día siguiente' }))
  expect(change).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})
