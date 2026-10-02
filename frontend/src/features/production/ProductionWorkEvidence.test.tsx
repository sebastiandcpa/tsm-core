// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProductionWorkEvidence } from './components/ProductionWorkEvidence'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const props = { progressId: 3, canEdit: true, canSuggest: true, busy: false, save: vi.fn(async () => undefined), choose: vi.fn() }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

describe('Manufacturing days and OT evidence stay separate', () => {
  it('saves a previous date without hours, quantity or start-session command', async () => {
    const save = vi.fn(async () => undefined)
    render(<ProductionWorkEvidence {...props} save={save} />)
    fireEvent.input(screen.getByLabelText('Inicio real'), { target: { value: '2026-09-28' } })
    await userEvent.click(screen.getByRole('button', { name: 'Guardar fechas' }))
    expect(save).toHaveBeenCalledWith('dates', { real_start: '2026-09-28', real_end: null, reason: '' })
  })
  it('allows correcting declared dates without a mandatory reason', () => {
    render(<ProductionWorkEvidence {...props} realStart="2026-09-29" />)
    fireEvent.change(screen.getByLabelText('Inicio real'), { target: { value: '2026-09-28' } })
    expect((screen.getByRole('button', { name: 'Guardar fechas' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(screen.getByLabelText('Motivo de la corrección (opcional)'), { target: { value: 'Parte de planta' } })
    expect((screen.getByRole('button', { name: 'Guardar fechas' }) as HTMLButtonElement).disabled).toBe(false)
  })
  it('shows suggested people and photos but only chooses a person on confirmation', async () => {
    const choose = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: { people: [{ id: 8, name: 'Ana Ejemplo', hours_in_order: '4', first_day: '2026-09-28', last_day: '2026-09-28', outside_manufacturing_dates: true, photos: [{ id: 1, name: 'Armado', capture: '2026-09-28T08:30:00', thumbnail_url: '/example' }] }], truncated: false } })))
    render(<ProductionWorkEvidence {...props} choose={choose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Consultar personas' }))
    await screen.findByRole('button', { name: 'Elegir Ana Ejemplo' })
    expect(choose).not.toHaveBeenCalled()
    expect(screen.getByText('Pendiente confirmar este packing list.')).toBeTruthy()
    expect(screen.getByAltText('Armado')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Elegir Ana Ejemplo' }))
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ id: 8 }))
    fireEvent.input(screen.getByLabelText('Desde'), { target: { value: '2026-09-27' } })
    await waitFor(() => expect(screen.queryByText('Ana Ejemplo')).toBeNull())
  })
  it('keeps read-only and unauthorized recommendation controls hidden', () => {
    render(<ProductionWorkEvidence {...props} canEdit={false} canSuggest={false} realStart="2026-09-28" />)
    expect(screen.queryByRole('button', { name: 'Guardar fechas' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Consultar personas' })).toBeNull()
  })
})
