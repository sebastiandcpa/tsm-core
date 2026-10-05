// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JustifyForm, parseHours } from './JustifyForm'

/**
 * Lo que se protege aquí es la regla que separa este módulo de una planilla
 * inventada: las horas se cargan a mano sólo cuando la persona trabajó fuera
 * de planta, y lo que se escribe viaja tal cual al servidor.
 */

const ok = (data: unknown) => ({
  ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => ({ data }),
}) as Response

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('parseHours', () => {
  it('acepta las dos formas en que alguien escribe una jornada', () => {
    expect(parseHours('7:30')).toBe(450)
    expect(parseHours('7,5')).toBe(450)
    expect(parseHours('8')).toBe(480)
    expect(parseHours('')).toBe(0)
  })

  it('rechaza lo que no es una cantidad de horas', () => {
    expect(parseHours('ocho')).toBeNull()
    expect(parseHours('7:99')).toBeNull()
  })
})

const saved = {
  person_id: 3, day: '2026-09-22', reason: 'OBRA', note: 'Montaje en obra',
  jornal_minutes: 480, overtime_minutes: 0, manual: true,
  registered_by: 'Administración', updated_at: null,
}

it('manda el motivo, la nota y las horas del día que se está justificando', async () => {
  const fetcher = vi.fn(async () => ok(saved))
  vi.stubGlobal('fetch', fetcher)
  const onDone = vi.fn()
  render(
    <JustifyForm personId={3} personName="Persona" day="2026-09-22" onDone={onDone} />,
  )
  await userEvent.clear(screen.getByLabelText('Jornal'))
  await userEvent.type(screen.getByLabelText('Jornal'), '8')
  await userEvent.type(screen.getByLabelText('Nota'), 'Montaje en obra')
  await userEvent.click(screen.getByRole('button', { name: 'Justificar jornada' }))

  await waitFor(() => expect(onDone).toHaveBeenCalled())
  const [path, options] = fetcher.mock.lastCall as unknown as [string, RequestInit]
  expect(path).toContain('/people/3/justifications/2026-09-22')
  expect(options.method).toBe('PUT')
  const body = JSON.parse(String(options.body))
  expect(body).toMatchObject({ reason: 'OBRA', note: 'Montaje en obra', jornal_minutes: 480 })
})

it('no ofrece horas cuando el motivo es una ausencia', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ok(saved)))
  render(<JustifyForm personId={3} personName="Persona" day="2026-09-22" onDone={vi.fn()} />)
  expect(screen.getByLabelText('Jornal')).toBeTruthy()

  await userEvent.click(screen.getByRole('combobox', { name: 'Motivo' }))
  await userEvent.click(screen.getByRole('option', { name: 'Vacaciones' }))
  expect(screen.queryByLabelText('Jornal')).toBeNull()
  expect(screen.queryByLabelText('Horas extras')).toBeNull()
})
