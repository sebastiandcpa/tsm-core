// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiClientError, getJson, putJson } from '../../shared/api/client'
import { OrderDispatchForm } from './OrderDispatchForm'

vi.mock('../../shared/api/client', async (original) => ({ ...await original<typeof import('../../shared/api/client')>(), getJson: vi.fn(), putJson: vi.fn() }))
const state = { version: 4, dispatch: null, can_record: true, ready_to_dispatch: true, blocking_reason: null, packing_lists: 0 }
const receipt = { version: 5, dispatch: { fecha_despacho: '2026-01-12', registrado_por: 'Oficina' } }
beforeEach(() => { vi.mocked(getJson).mockResolvedValue({ data: state }); vi.mocked(putJson).mockResolvedValue({ data: receipt }) })
afterEach(() => { cleanup(); vi.resetAllMocks() })
async function open(onChanged = vi.fn()) {
  render(<OrderDispatchForm orderId={42} onChanged={onChanged} />)
  const input = await screen.findByLabelText('Fecha real de despacho')
  await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false))
  return input
}

describe('manual order dispatch', () => {
  it('records a historical dispatch without production and refreshes the order', async () => {
    const changed = vi.fn()
    const input = await open(changed)
    expect(screen.getByText(/Sin Packing List/)).toBeTruthy()
    fireEvent.change(input, { target: { value: '2026-01-12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar despacho' }))
    await screen.findByText('Fecha de despacho guardada.')
    expect(putJson).toHaveBeenCalledExactlyOnceWith('/api/v1/orders/42/dispatch', { expected_version: 4, fecha_despacho: '2026-01-12', motivo: '' })
    expect(changed).toHaveBeenCalledTimes(1)
  })
  it('blocks an incomplete Packing List and explains why', async () => {
    vi.mocked(getJson).mockResolvedValue({ data: { ...state, packing_lists: 1, ready_to_dispatch: false, blocking_reason: 'Fabricación pendiente.' } })
    render(<OrderDispatchForm orderId={42} onChanged={vi.fn()} />)
    await screen.findByText('Fabricación pendiente.')
    expect((screen.getByLabelText('Fecha real de despacho') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Guardar despacho' }) as HTMLButtonElement).disabled).toBe(true)
    expect(putJson).not.toHaveBeenCalled()
  })
  it('requires an explanation when correcting an existing date', async () => {
    vi.mocked(getJson).mockResolvedValue({ data: { ...state, dispatch: receipt.dispatch } })
    const input = await open()
    fireEvent.change(input, { target: { value: '2026-01-13' } })
    const reason = screen.getByLabelText('Motivo de la corrección')
    fireEvent.submit(screen.getByRole('button', { name: 'Corregir fecha de despacho' }).closest('form')!)
    await screen.findByRole('alert')
    expect(putJson).not.toHaveBeenCalled()
    fireEvent.change(reason, { target: { value: 'Corrección del registro de salida' } })
    fireEvent.click(screen.getByRole('button', { name: 'Corregir fecha de despacho' }))
    await waitFor(() => expect(putJson).toHaveBeenCalledTimes(1))
    expect(vi.mocked(putJson).mock.calls[0]![1]).toMatchObject({ motivo: 'Corrección del registro de salida' })
  })
  it('preserves the draft and refreshes the version after a conflict without repeating the write', async () => {
    vi.mocked(getJson).mockResolvedValueOnce({ data: state }).mockResolvedValue({ data: { ...state, version: 7 } })
    vi.mocked(putJson).mockRejectedValueOnce(new ApiClientError('VERSION_CONFLICT', 'La OT cambió.', 409))
    const input = await open()
    fireEvent.change(input, { target: { value: '2026-01-12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar despacho' }))
    await screen.findByText('La OT cambió.')
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false))
    expect((input as HTMLInputElement).value).toBe('2026-01-12')
    expect(putJson).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar despacho' }))
    await screen.findByText('Fecha de despacho guardada.')
    expect(vi.mocked(putJson).mock.calls[1]![1]).toMatchObject({ expected_version: 7 })
  })
  it('blocks editing when the server denies permission', async () => {
    vi.mocked(getJson).mockResolvedValue({ data: { ...state, can_record: false } })
    render(<OrderDispatchForm orderId={42} onChanged={vi.fn()} />)
    await screen.findByText('No tienes permiso para registrar despachos.')
    expect((screen.getByLabelText('Fecha real de despacho') as HTMLInputElement).disabled).toBe(true)
  })
  it('prevents duplicate clicks while saving', async () => {
    let finish!: (value: unknown) => void
    vi.mocked(putJson).mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    const input = await open()
    fireEvent.change(input, { target: { value: '2026-01-12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar despacho' }))
    fireEvent.submit(input.closest('form')!)
    expect(putJson).toHaveBeenCalledTimes(1)
    finish({ data: receipt })
    await screen.findByText('Fecha de despacho guardada.')
  })
  it('keeps the draft and blocks writes if the state cannot be refreshed', async () => {
    vi.mocked(getJson).mockResolvedValueOnce({ data: state }).mockRejectedValue(new Error('offline'))
    vi.mocked(putJson).mockRejectedValue(new Error('offline'))
    const input = await open()
    fireEvent.change(input, { target: { value: '2026-01-12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar despacho' }))
    await screen.findByText(/No se pudo consultar el despacho/)
    expect(screen.queryByRole('button', { name: 'Guardar despacho' })).toBeNull()
    expect(putJson).toHaveBeenCalledTimes(1)
    vi.mocked(getJson).mockResolvedValue({ data: { ...state, version: 8 } })
    fireEvent.click(screen.getByRole('button', { name: 'Recargar estado' }))
    expect((await screen.findByLabelText('Fecha real de despacho') as HTMLInputElement).value).toBe('2026-01-12')
  })
})
