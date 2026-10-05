// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { LaborBulkEntry } from './LaborBulkEntry'
import { createLaborBatch, getLaborDay, type LaborRoster } from './api'

vi.mock('./api', () => ({ createLaborBatch: vi.fn(), getLaborDay: vi.fn() }))

it('protege las listas móviles de toques externos y cierra OT y proceso al elegir', async () => {
  const actor = userEvent.setup()
  render(<LaborBulkEntry roster={roster} date="2026-10-05" floating guided onSaved={() => undefined} />)
  await actor.click(screen.getByLabelText('Trabajador fila 1'))
  await actor.click(screen.getByRole('option', { name: 'Trabajador de prueba' }))
  expect(screen.getByLabelText('Trabajador fila 1').getAttribute('aria-expanded')).toBe('true')
  fireEvent.pointerDown(document.body, { pointerType: 'touch' })
  expect(screen.getByRole('listbox')).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  await actor.click(screen.getByLabelText('Destino fila 1'))
  await actor.click(screen.getByRole('heading', { name: '¿Qué trabajo realizó?' }))
  expect(screen.getByRole('listbox')).toBeTruthy()
  await actor.click(screen.getByRole('option', { name: '2026-0130' }))
  expect(screen.getByLabelText('Destino fila 1').getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByLabelText('Destino fila 1').getAttribute('value')).toBe('101')
  await actor.click(screen.getByLabelText('Proceso fila 1'))
  expect(screen.getByLabelText('Destino fila 1').getAttribute('aria-expanded')).toBe('false')
  await actor.click(screen.getByRole('heading', { name: '¿Qué trabajo realizó?' }))
  expect(screen.getByRole('listbox')).toBeTruthy()
  await actor.click(screen.getByRole('option', { name: 'Armado' }))
  expect(screen.getByLabelText('Proceso fila 1').getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByLabelText('Proceso fila 1').getAttribute('value')).toBe('3')
  await actor.click(screen.getByLabelText('Proceso fila 1'))
  await actor.keyboard('{Escape}')
  expect(screen.queryByRole('listbox')).toBeNull()
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  expect(screen.getByRole('heading', { name: '¿De qué hora a qué hora?' })).toBeTruthy()
  expect(createLaborBatch).not.toHaveBeenCalled()
})
const roster: LaborRoster = {
  personal: [{ id: 11, nombre: 'Trabajador de prueba', codigo_trabajador: null, linea: null, puesto_principal: null, puestos_secundarios: [] }],
  procesos: [{ id: 3, nombre: 'Armado', codigo: 'arm' }],
  ots: [{ id: 101, ot: '2026-0130', cliente: null, descripcion: null, en_proceso: false }], centros_costo: [],
  supports_labor_lots: true, packing_lists: [{ id: 41, ot_id: 101, nombre: 'Mástil M01', site: 'Norte' }],
}
afterEach(() => { cleanup(); vi.clearAllMocks() })

async function choose(actor: ReturnType<typeof userEvent.setup>, control: HTMLElement, value: string) {
  await actor.click(control)
  const option = screen.getAllByRole('option').find((item) => (item as HTMLButtonElement).value === value)
  if (!option) throw new Error(`Missing picker option ${value}`)
  await actor.click(option)
}

async function open() {
  const actor = userEvent.setup()
  await screen.findByLabelText('Trabajador fila 1')
  return actor
}
async function schedule(actor: ReturnType<typeof userEvent.setup>, index = 1) {
  await actor.click(screen.getByRole('button', { name: `Detalles fila ${index}` }))
  const controls = screen.getByRole('group', { name: `Forma de registrar fila ${index}` })
  await actor.click(within(controls).getByRole('button', { name: 'Desde y hasta' }))
}
async function quantity(actor: ReturnType<typeof userEvent.setup>, index = 1) {
  await actor.click(screen.getByRole('button', { name: `Detalles fila ${index}` }))
  await actor.click(within(screen.getByRole('group', { name: `Forma de registrar fila ${index}` })).getByRole('button', { name: 'Cantidad de horas' }))
}
it('reuses yesterday crew and destinations while requiring new factual hours', async () => {
  const record = { id: 1, personal: { id: 11, nombre: 'Trabajador de prueba' }, ot_id: 101, centro_costo: null, proceso_id: 3, proceso_nombre: 'Armado', fecha_trabajo: '2026-09-20', horas_trabajadas: '8', tipo_hora: 'JORNAL' as const, nota: null, pendiente_valorizar: false }
  vi.mocked(getLaborDay).mockResolvedValue({ fecha: '2026-09-20', registros: [record, { ...record, id: 2, tipo_hora: 'H.S.' }], totales_por_persona: [] })
  render(<LaborBulkEntry roster={roster} date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  await actor.click(screen.getByRole('button', { name: 'Usar equipo del día anterior' }))
  await waitFor(() => expect((screen.getByLabelText('Trabajador fila 1') as HTMLSelectElement).value).toBe('11'))
  expect(getLaborDay).toHaveBeenCalledWith('2026-09-20')
  expect(screen.queryByLabelText('Trabajador fila 2')).toBeNull()
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('Hasta fila 1') as HTMLInputElement).value).toBe('')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  expect(createLaborBatch).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('horas u horario')
})
it('sends an explicit interval and lot and keeps the retry key after a lost reply', async () => {
  vi.mocked(createLaborBatch).mockRejectedValueOnce(new Error('Respuesta perdida')).mockResolvedValueOnce({ registros: [] })
  const onSaved = vi.fn()
  render(<LaborBulkEntry roster={roster} date="2026-09-21" onSaved={onSaved} />)
  const actor = await open()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Destino fila 1'), '101')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await schedule(actor)
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '08:00' } })
  fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: '10:00' } })
  await actor.selectOptions(screen.getByLabelText('Lote fila 1'), '41')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await screen.findByRole('alert')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  const calls = vi.mocked(createLaborBatch).mock.calls
  expect(calls[0][2]).toBe(calls[1][2])
  expect(calls[0][1]).toEqual([{ personal_id: 11, ot_id: 101, proceso_id: 3, hora_inicio: '08:00', hora_fin: '10:00', fin_dia_siguiente: false, packing_list_id: 41 }])
})

it('clears the draft when changing the work day so old hours are not copied', async () => {
  const { rerender } = render(<LaborBulkEntry roster={roster} date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await quantity(actor)
  await actor.type(screen.getByLabelText('Horas fila 1'), '8')
  rerender(<LaborBulkEntry roster={roster} date="2026-09-22" onSaved={() => undefined} />)
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('Trabajador fila 1') as HTMLSelectElement).value).toBe('')
})

it('keeps quantity-only entry optional, saves multiple workers without PL and previews overtime once', async () => {
  vi.mocked(createLaborBatch).mockResolvedValue({ registros: [] })
  render(<LaborBulkEntry roster={roster} initialOrder="101" date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  expect(screen.getByLabelText('Desde fila 1')).toBeTruthy()
  expect(screen.queryByLabelText('Lote fila 1')).toBeNull()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await quantity(actor)
  await actor.type(screen.getByLabelText('Horas fila 1'), '6')
  await actor.click(screen.getByRole('button', { name: 'Agregar fila' }))
  expect((screen.getByLabelText('Destino fila 2') as HTMLSelectElement).value).toBe('101')
  await quantity(actor, 2)
  expect((screen.getByLabelText('Horas fila 2') as HTMLInputElement).value).toBe('')
  await choose(actor, screen.getByLabelText('Trabajador fila 2'), '11')
  await actor.type(screen.getByLabelText('Horas fila 2'), '3')
  expect(screen.getByText('2 h de jornal · 1 h extra')).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Guardar 2 registros' }))
  await waitFor(() => expect(createLaborBatch).toHaveBeenCalledOnce())
  expect(vi.mocked(createLaborBatch).mock.calls[0][1]).toEqual([
    { personal_id: 11, ot_id: 101, proceso_id: 3, horas_trabajadas: '6' },
    { personal_id: 11, ot_id: 101, proceso_id: 3, horas_trabajadas: '3' },
  ])
})

it('orders numeric worker codes within Producción, then Grating, with uncoded workers last', async () => {
  const person = roster.personal[0]
  const personal = [
    { ...person, id: 1, nombre: 'Zeta', codigo_trabajador: '010', linea: 'TELECOM' },
    { ...person, id: 2, nombre: 'Alfa', codigo_trabajador: '002', linea: null },
    { ...person, id: 3, nombre: 'Sin código', codigo_trabajador: null, linea: null },
    { ...person, id: 4, nombre: 'Grating diez', codigo_trabajador: '10', linea: 'GRATING' },
    { ...person, id: 5, nombre: 'Grating uno', codigo_trabajador: '001', linea: 'GRATING' },
  ]
  render(<LaborBulkEntry roster={{ ...roster, personal }} date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  await actor.click(screen.getByLabelText('Trabajador fila 1'))
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['002 · Alfa', '010 · Zeta', 'Sin código', '001 · Grating uno', '10 · Grating diez'])
  await actor.type(screen.getByRole('searchbox', { name: 'Buscar nombre o código' }), '002')
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['002 · Alfa'])
  await actor.keyboard('{Enter}')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByLabelText('Trabajador fila 1').textContent).toContain('002 · Alfa')
  expect(personal.map((worker) => worker.id)).toEqual([1, 2, 3, 4, 5])
})

it('accepts numeric phone clocks, explains the afternoon, and sends two separate work periods', async () => {
  vi.mocked(createLaborBatch).mockResolvedValue({ registros: [] })
  render(<LaborBulkEntry roster={roster} initialOrder="101" date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  for (const [index, start, end] of [[1, '700', '1100'], [2, '1200', '1600']] as const) {
    if (index === 2) await actor.click(screen.getByRole('button', { name: 'Agregar fila' }))
    await choose(actor, screen.getByLabelText(`Trabajador fila ${index}`), '11')
    await choose(actor, screen.getByLabelText(`Proceso fila ${index}`), '3')
    await actor.type(screen.getByLabelText(`Desde fila ${index}`), start)
    await actor.type(screen.getByLabelText(`Hasta fila ${index}`), end)
  }
  expect(screen.getByText('4 de la tarde')).toBeTruthy()
  expect(screen.getAllByText('Total: 4 h')).toHaveLength(2)
  await actor.click(screen.getByRole('button', { name: 'Guardar 2 registros' }))
  await waitFor(() => expect(createLaborBatch).toHaveBeenCalledOnce())
  expect(vi.mocked(createLaborBatch).mock.calls[0][1]).toEqual([
    { personal_id: 11, ot_id: 101, proceso_id: 3, hora_inicio: '07:00', hora_fin: '11:00', fin_dia_siguiente: false },
    { personal_id: 11, ot_id: 101, proceso_id: 3, hora_inicio: '12:00', hora_fin: '16:00', fin_dia_siguiente: false },
  ])
})

it('rejects impossible clocks before saving and supports closing a picker with Escape', async () => {
  render(<LaborBulkEntry roster={roster} initialOrder="101" date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await actor.type(screen.getByLabelText('Desde fila 1'), '07:75')
  await actor.type(screen.getByLabelText('Hasta fila 1'), '16:00')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  expect(createLaborBatch).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Desde fila 1').getAttribute('aria-invalid')).toBe('true')
  await actor.click(screen.getByLabelText('Destino fila 1'))
  await actor.keyboard('{ArrowDown}{Escape}')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(document.activeElement).toBe(screen.getByLabelText('Destino fila 1'))
})

it('supports overnight clocks and explicit extra hours in the same registration', async () => {
  vi.mocked(createLaborBatch).mockResolvedValue({ registros: [] })
  render(<LaborBulkEntry roster={roster} initialOrder="101" date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await schedule(actor)
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '22:00' } })
  fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: '01:00' } })
  await actor.click(screen.getByRole('checkbox', { name: 'Termina al día siguiente' }))
  await actor.selectOptions(screen.getByLabelText('Tipo de hora fila 1'), 'H.S.')
  expect(screen.getByText('3 h extra')).toBeTruthy()
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await waitFor(() => expect(createLaborBatch).toHaveBeenCalledOnce())
  expect(vi.mocked(createLaborBatch).mock.calls[0][1][0]).toMatchObject({ hora_inicio: '22:00', hora_fin: '01:00', fin_dia_siguiente: true, tipo_hora: 'H.S.' })
})

const scoped: LaborRoster = { ...roster, supports_labor_scope: true, estructuras: [1, 2].map((id) => ({
  id, ot_id: 101, codigo: `M0${id}`, alcance_id: 7, sub_ot_id: 8, sub_ot: '2026-0130-1', descripcion: 'Dos mástiles',
  tipo_id: 9, tipo: 'A', tipo_nombre: 'Mástil 1.8 m', site_id: id, site: id === 1 ? 'Norte' : 'Sur',
})), packing_lists: [] }

it('records two scope destinations before PL exists and keeps one five-hour table', async () => {
  vi.mocked(createLaborBatch).mockResolvedValue({ registros: [] })
  render(<LaborBulkEntry roster={scoped} date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  for (const [index, start, end] of [[1, '08:00', '10:00'], [2, '10:00', '13:00']] as const) {
    if (index === 2) await actor.click(screen.getByRole('button', { name: 'Agregar fila' }))
    await choose(actor, screen.getByLabelText(`Trabajador fila ${index}`), '11')
    await choose(actor, screen.getByLabelText(`Destino fila ${index}`), '101')
    await choose(actor, screen.getByLabelText(`Proceso fila ${index}`), '3')
    await schedule(actor, index)
    fireEvent.change(screen.getByLabelText(`Desde fila ${index}`), { target: { value: start } })
    fireEvent.change(screen.getByLabelText(`Hasta fila ${index}`), { target: { value: end } })
    await actor.click(screen.getByText(`Alcance fila ${index} (opcional)`))
    const scope = screen.getByRole('group', { name: `Alcance fila ${index} (opcional)` })
    await actor.click(within(scope).getByRole('checkbox', { name: new RegExp(`M0${index}`) }))
    expect(scope.textContent).toContain('2026-0130-1')
    expect(scope.textContent).toContain('Tipo: A')
  }
  await actor.click(screen.getByRole('button', { name: 'Guardar 2 registros' }))
  await waitFor(() => expect(createLaborBatch).toHaveBeenCalledOnce())
  expect(vi.mocked(createLaborBatch).mock.calls[0][1]).toEqual([
    { personal_id: 11, ot_id: 101, proceso_id: 3, hora_inicio: '08:00', hora_fin: '10:00', fin_dia_siguiente: false, estructura_ids: [1] },
    { personal_id: 11, ot_id: 101, proceso_id: 3, hora_inicio: '10:00', hora_fin: '13:00', fin_dia_siguiente: false, estructura_ids: [2] },
  ])
})

it('joint structure selection sends one interval and requires explicit compatible PL choice', async () => {
  vi.mocked(createLaborBatch).mockResolvedValue({ registros: [] })
  const lots = [{ id: 41, ot_id: 101, nombre: 'Conjunto', site: null, estructura_ids: [1, 2] }, { id: 42, ot_id: 101, nombre: 'Solo M01', site: null, estructura_ids: [1] }]
  render(<LaborBulkEntry roster={{ ...scoped, packing_lists: lots }} date="2026-09-21" onSaved={() => undefined} />)
  const actor = await open()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await choose(actor, screen.getByLabelText('Destino fila 1'), '101')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await schedule(actor)
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '08:00' } })
  fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: '11:00' } })
  await actor.click(screen.getByText('Alcance fila 1 (opcional)'))
  const group = screen.getByRole('group', { name: 'Alcance fila 1 (opcional)' })
  await actor.click(within(group).getByRole('checkbox', { name: /M01/ }))
  await actor.click(within(group).getByRole('checkbox', { name: /M02/ }))
  expect(screen.getByText(/Trabajo conjunto: las horas se cuentan una sola vez/)).toBeTruthy()
  expect(within(screen.getByLabelText('Lote fila 1')).queryByRole('option', { name: 'Solo M01' })).toBeNull()
  expect((screen.getByLabelText('Lote fila 1') as HTMLSelectElement).value).toBe('')
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await waitFor(() => expect(createLaborBatch).toHaveBeenCalledOnce())
  expect(vi.mocked(createLaborBatch).mock.calls[0][1]).toHaveLength(1)
  expect(vi.mocked(createLaborBatch).mock.calls[0][1][0]).toMatchObject({ estructura_ids: [1, 2], hora_inicio: '08:00', hora_fin: '11:00' })
})


it('guides touch entry, validates the current fields and never saves on Review', async () => {
  vi.mocked(createLaborBatch).mockResolvedValue({ registros: [] })
  const saved = vi.fn()
  render(<LaborBulkEntry roster={roster} date="2026-10-04" floating guided onSaved={saved} />)
  const actor = userEvent.setup()
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  expect(screen.getByRole('alert').textContent).toContain('Elige el trabajador')
  expect(createLaborBatch).not.toHaveBeenCalled()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  expect(screen.getByLabelText('Trabajador fila 1').closest('td')?.hidden).toBe(true)
  await choose(actor, screen.getByLabelText('Destino fila 1'), '101')
  await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '0700' } })
  fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: '1500' } })
  await actor.click(screen.getByRole('button', { name: 'Revisar registro' }))
  expect(screen.getByRole('heading', { name: 'Revisa antes de guardar' })).toBeTruthy()
  expect(screen.getByText(/07:00–15:00/)).toBeTruthy()
  expect(createLaborBatch).not.toHaveBeenCalled()
  await actor.click(screen.getByRole('button', { name: 'Editar registro 1' }))
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('07:00')
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  await actor.click(screen.getByRole('button', { name: 'Revisar registro' }))
  await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
  await waitFor(() => expect(saved).toHaveBeenCalledOnce())
  expect(createLaborBatch).toHaveBeenCalledTimes(1)
  expect(vi.mocked(createLaborBatch).mock.calls[0][1]).toEqual([{personal_id: 11, ot_id: 101, proceso_id: 3, hora_inicio: '07:00', hora_fin: '15:00', fin_dia_siguiente: false}])
})

it('guides general work and overnight hours, then adds a record without losing the draft', async () => {
  const general = { ...roster, centros_costo: [{ codigo: 'CC-01', nombre: 'Trabajo general' }] }
  render(<LaborBulkEntry roster={general} date="2026-10-04" floating guided onSaved={() => undefined} />)
  const actor = userEvent.setup()
  await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  await choose(actor, screen.getByLabelText('Destino fila 1'), 'cc:CC-01')
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))
  fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '2200' } })
  fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: '0600' } })
  await actor.click(screen.getByRole('button', { name: 'Revisar registro' }))
  expect(screen.getByRole('alert').textContent).toContain('al día siguiente')
  await actor.click(screen.getByLabelText('Termina al día siguiente'))
  await actor.click(screen.getByRole('button', { name: 'Revisar registro' }))
  await actor.click(screen.getByRole('button', { name: 'Agregar otro registro' }))
  expect(screen.getByRole('heading', { name: '¿Quién trabajó?' })).toBeTruthy()
  expect((screen.getByLabelText('Desde fila 1') as HTMLInputElement).value).toBe('22:00')
  expect(screen.getByLabelText('Destino fila 2').getAttribute('value')).toBe('cc:CC-01')
  expect(createLaborBatch).not.toHaveBeenCalled()
})
