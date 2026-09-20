// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FilterMenu } from './FilterMenu'

const options = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Activos' },
  { value: 'inactive', label: 'Inactivos' },
]

afterEach(cleanup)

describe('FilterMenu', () => {
  it('expone la selección y permite elegir otra opción', async () => {
    const actor = userEvent.setup()
    const onChange = vi.fn()
    render(<FilterMenu label="Estado" value="active" options={options} onChange={onChange} />)

    const trigger = screen.getByRole('combobox', { name: /Estado/ })
    expect(trigger.textContent).toContain('Activos')
    await actor.click(trigger)
    await actor.click(screen.getByRole('option', { name: 'Inactivos' }))

    expect(onChange).toHaveBeenCalledWith('inactive')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('recorre y confirma opciones con teclado', async () => {
    const actor = userEvent.setup()
    const onChange = vi.fn()
    render(<FilterMenu label="Estado" value="all" options={options} onChange={onChange} />)

    const trigger = screen.getByRole('combobox', { name: /Estado/ })
    await actor.click(trigger)
    await actor.keyboard('{ArrowDown}{Enter}')

    expect(onChange).toHaveBeenCalledWith('active')
  })

  it('cierra con Escape sin cambiar el valor', async () => {
    const actor = userEvent.setup()
    const onChange = vi.fn()
    render(<FilterMenu label="Estado" value="all" options={options} onChange={onChange} />)

    const trigger = screen.getByRole('combobox', { name: /Estado/ })
    await actor.click(trigger)
    await actor.keyboard('{Escape}')

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger)
  })
})
