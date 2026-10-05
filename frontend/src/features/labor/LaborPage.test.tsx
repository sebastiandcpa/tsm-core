// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session'
import type { CurrentUser } from '../../shared/types'
import { LaborPage } from './LaborPage'

const coordinator: CurrentUser = {
  id: 7,
  display_name: 'Coordinador de planta',
  roles: ['produccion_planta'],
  permissions: ['ot.view', 'production.labor.view', 'production.labor.manage'],
}

const viewer: CurrentUser = {
  id: 8,
  display_name: 'Gerencia',
  roles: ['gerencia'],
  permissions: ['production.labor.view'],
}

const manager: CurrentUser = {
  id: 9,
  display_name: 'Gerencia',
  roles: ['gerencia'],
  permissions: ['production.labor.view', 'production.labor.audit'],
}

const roster = {
  personal: [
    {
      id: 11, nombre: 'Genaro Capcha', codigo_trabajador: '131', linea: 'TELECOM',
      puesto_principal: { id: 2, nombre: 'Armador' },
    },
    {
      id: 12, nombre: 'Ana Ruiz', codigo_trabajador: '064', linea: 'GRATING',
      puesto_principal: { id: 2, nombre: 'Armador' },
    },
  ],
  procesos: [
    { id: 3, codigo: 'ARM', nombre: 'Armado' },
    { id: 4, codigo: 'SOL', nombre: 'Soldado' },
  ],
  ots: [
    { id: 101, ot: '2026-0126', cliente: 'CORFAMET', descripcion: 'Monopolo', en_proceso: true },
    { id: 102, ot: '2025-0208', cliente: 'OTRO', descripcion: 'Torre', en_proceso: false },
  ],
  centros_costo: [{ codigo: 'CCO-002', nombre: 'Actividades generales de planta' }],
}

const differences = {
  fecha: '2026-09-21',
  trabajo_sin_tareo: [
    { nombre: 'Jose Lamper', sesiones: 1, motivo: 'Trabajó según producción y no tiene horas registradas.' },
  ],
  horas_sin_asignacion: [],
  sesiones_abiertas: [],
  horas_en_ot_cerrada: [],
  total: 1,
}

const emptyDay = { fecha: '2026-09-21', registros: [], totales_por_persona: [] }

const filledDay = {
  fecha: '2026-09-21',
  registros: [
    {
      id: 501, ot_id: 101, proceso_id: 3, proceso_nombre: 'Armado',
      personal: { id: 11, nombre: 'Genaro Capcha' }, fecha_trabajo: '2026-09-21',
      horas_trabajadas: '6.000', tipo_hora: 'JORNAL' as const, nota: null,
      pendiente_valorizar: false,
    },
    {
      id: 502, ot_id: 102, proceso_id: 4, proceso_nombre: 'Soldado',
      personal: { id: 11, nombre: 'Genaro Capcha' }, fecha_trabajo: '2026-09-21',
      horas_trabajadas: '3.000', tipo_hora: 'H.S.' as const, nota: null,
      pendiente_valorizar: true,
    },
  ],
  totales_por_persona: [
    { personal_id: 11, nombre: 'Genaro Capcha', horas: '9.000', registros: 2 },
  ],
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function mockApi(day: unknown = emptyDay, deleteFailure = false, intervalSupport = false, failIntervalOnce = false) {
  if (intervalSupport) vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  const created: unknown[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/labor/roster')) return json({ data: { ...roster, supports_intervals: intervalSupport, supports_photo_inbox: true } })
    if (url.includes('/labor/differences')) return json({ data: differences })
    if (url.includes('/labor/intervals') || url.includes('/unallocated/void') || url.includes('/labor/batch')) {
      created.push(JSON.parse(String(init?.body)))
      if (failIntervalOnce && created.length === 1) throw new TypeError('Respuesta perdida')
      return json({ data: { id: 900 } }, 201)
    }
    if (url.includes('/labor/daily') && init?.method === 'POST') {
      created.push(JSON.parse(String(init.body)))
      return json({ data: { registros: [{ id: 900 }] } }, 201)
    }
    if (url.includes('/labor/daily')) return json({ data: day })
    if (init?.method === 'DELETE') {
      return deleteFailure
        ? json({ error: { code: 'INVALID_LABOR', message: 'La OT ya está cerrada.' } }, 409)
        : json({ data: { id: 501 } })
    }
    throw new Error(`fetch inesperado: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { created, fetchMock }
}

type Actor = ReturnType<typeof userEvent.setup>

/** Abre el buscador, escribe lo justo y elige. Es el gesto real en planta. */
async function pick(actor: Actor, field: RegExp, query: string, option: RegExp) {
  await actor.click(screen.getByRole('button', { name: field }))
  await actor.type(screen.getByRole('searchbox'), query)
  await actor.click(screen.getByRole('option', { name: option }))
}

/** Lo que el botón del buscador muestra hoy: su elección o el marcador. */
function chosen(field: RegExp): string {
  return screen.getByRole('button', { name: field }).textContent || ''
}

function renderPage(user: CurrentUser = coordinator) {
  return render(
    <SessionProvider user={user}><LaborPage /></SessionProvider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date('2026-09-21T15:00:00-05:00'))
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  vi.unstubAllGlobals()
})

async function choose(actor: ReturnType<typeof userEvent.setup>, control: HTMLElement, value: string) {
  await actor.click(control)
  const option = screen.getAllByRole('option').find((item) => (item as HTMLButtonElement).value === value)
  if (!option) throw new Error(`Missing picker option ${value}`)
  await actor.click(option)
}

describe('Tareo diario', () => {
  it('oculta Fotografías de planta al coordinador y conserva el enlace para el administrador', async () => {
    mockApi(emptyDay, false, true)
    const plantPage = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar tareo' }))
    expect(screen.queryByRole('link', { name: 'Fotografías de planta' })).toBeNull()
    plantPage.unmount()
    renderPage({ ...coordinator, roles: ['administrador_sistema'], permissions: [...coordinator.permissions, 'photos.view'] })
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar tareo' }))
    expect(screen.getByRole('link', { name: 'Fotografías de planta' }).getAttribute('href')).toBe('/labor/photos')
  })
  it.each([['08:01', '1 min'], ['08:15', '15 min'], ['08:59', '59 min']])('muestra la duración hasta %s sin redondear a cero', async (until, label) => {
    mockApi(emptyDay, false, true)
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar tareo' }))
    await actor.click(screen.getByRole('button', { name: 'Detalles fila 1' }))
    await actor.click(screen.getByRole('button', { name: 'Desde y hasta' }))
    fireEvent.change(screen.getByLabelText('Desde fila 1'), { target: { value: '08:00' } })
    fireEvent.change(screen.getByLabelText('Hasta fila 1'), { target: { value: until } })
    expect(screen.getByText(`Total: ${label}`)).toBeTruthy()
  })

  it('calcula un tramo y conserva su identificador al repetir tras una respuesta perdida', async () => {
    const { created, fetchMock } = mockApi(emptyDay, false, true, true)
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar tareo' }))
    await choose(actor, screen.getByLabelText('Trabajador fila 1'), '11')
    await choose(actor, screen.getByLabelText('Destino fila 1'), '101')
    await choose(actor, screen.getByLabelText('Proceso fila 1'), '3')
    await actor.click(screen.getByRole('button', { name: 'Detalles fila 1' }))
    await actor.click(screen.getByRole('button', { name: 'Desde y hasta' }))
    const from = screen.getByLabelText('Desde fila 1')
    const until = screen.getByLabelText('Hasta fila 1')
    // Numeric clock fields also accept explicit HH:MM input.
    fireEvent.change(from, { target: { value: '08:15' } })
    fireEvent.change(until, { target: { value: '10:45' } })
    await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
    await screen.findByRole('alert')
    await actor.click(screen.getByRole('button', { name: 'Guardar tareo' }))
    await waitFor(() => expect(created).toHaveLength(2))
    expect(created[1]).toEqual(created[0])
    expect(created[0]).toMatchObject({
      filas: [{ hora_inicio: '08:15', hora_fin: '10:45', fin_dia_siguiente: false,
      personal_id: 11, ot_id: 101, proceso_id: 3 }], idempotency_key: expect.any(String),
    })
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/labor/batch'))).toBe(true)
  })

  it('muestra una sola vez las horas con tramo y quita sólo el saldo manual', async () => {
    const interval = {
      id: 71, personal_id: 11, fecha_trabajo: '2026-09-21', hora_inicio: '08:00', hora_fin: '10:00',
      fin_dia_siguiente: false, ot_id: 101, proceso_id: 3, centro_costo: null, horas: '2.000',
      tipo_hora: null, version: 1, imputaciones: [{ registro_id: 501, horas: '2.000' }],
    }
    const { created } = mockApi({ ...filledDay, tramos: [interval] }, false, true)
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()
    await actor.click(await screen.findByRole('button', { name: 'Ver jornada de Genaro Capcha' }))
    expect(screen.getByText(/08:00–10:00/)).toBeTruthy()
    await actor.click(screen.getAllByRole('button', { name: 'Quitar' })[1])
    await actor.click(await screen.findByRole('button', { name: 'Quitar horas' }))
    await waitFor(() => expect(created).toHaveLength(1))
    expect(created[0]).toMatchObject({ horas_totales: '6.000', horas_sin_tramo: '4.000', idempotency_key: expect.any(String) })
  })

  it('registra en cuatro pasos y deja lista a la persona para su siguiente OT', async () => {
    const { created } = mockApi()
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await pick(actor, /Orden de trabajo/, '0126', /2026-0126/)
    await actor.selectOptions(screen.getByLabelText(/Proceso/), '3')
    await actor.click(screen.getByRole('button', { name: '6 h' }))
    await actor.click(screen.getByRole('button', { name: 'Guardar horas' }))

    await waitFor(() => expect(created).toHaveLength(1))
    // El tipo de hora no viaja: lo decide el servidor con la jornada de 8 h.
    expect(created[0]).toEqual({
      personal_id: 11,
      ot_id: 101,
      proceso_id: 3,
      fecha_trabajo: '2026-09-21',
      horas_trabajadas: '6',
    })

    // El trabajador sigue elegido —casi siempre tiene otra OT el mismo día— y
    // la OT, el proceso y las horas quedan en blanco para la siguiente.
    expect(chosen(/Trabajador/)).toContain('Genaro')
    expect(chosen(/Orden de trabajo/)).toContain('Elige la OT')
    expect((screen.getByLabelText(/Proceso/) as HTMLSelectElement).value).toBe('')
    expect((screen.getByLabelText('4 · Horas') as HTMLInputElement).value).toBe('')
    expect((await screen.findByRole('status')).textContent).toContain('Se guardaron 6 h de Genaro Capcha')
  })

  it('anuncia el reparto entre jornal y horas extra antes de guardar', async () => {
    mockApi(filledDay)
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    // Genaro ya tiene 6 h de jornal ese día; 4 h más cruzan la jornada.
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await actor.click(screen.getByRole('button', { name: '4 h' }))

    expect(screen.getByText(/Se guardarán/).textContent)
      .toBe('Se guardarán 2 h de jornal y 2 h como horas extra.')
  })

  it('ofrece primero las OT en proceso', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getByRole('button', { name: /Orden de trabajo/ }))

    const list = screen.getByRole('listbox')
    expect(Array.from(list.querySelectorAll('p')).map((title) => title.textContent))
      .toEqual(['En proceso', 'Otras OT', 'Sin OT'])
    // La primera de la lista es la que la planta va a tocar hoy.
    expect(within(list).getAllByRole('option')[0].textContent).toContain('2026-0126')
  })

  it('el buscador deja la lista en un solo candidato', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getByRole('button', { name: /Trabajador/ }))
    // Se busca por el código del papel igual que por el nombre.
    await actor.type(screen.getByRole('searchbox'), '131')

    const options = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0].textContent).toContain('Genaro')
  })

  it('encuentra aunque se escriba sin tildes', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getByRole('button', { name: /Trabajador/ }))
    await actor.type(screen.getByRole('searchbox'), 'ruiz')

    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1)
  })

  it('avisa cuando no encuentra a nadie en vez de dejar la lista vacía', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getByRole('button', { name: /Trabajador/ }))
    await actor.type(screen.getByRole('searchbox'), 'zzzz')

    expect(screen.getByText(/Nadie con ese nombre/)).toBeTruthy()
  })

  it('suma y avisa antes de llamar al servidor cuando faltan datos', async () => {
    const { created } = mockApi()
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await actor.click(screen.getByRole('button', { name: 'Guardar horas' }))

    expect((await screen.findByRole('alert')).textContent)
      .toBe('Completa trabajador, OT, proceso y horas.')
    expect(created).toHaveLength(0)
  })

  it('muestra el total del día por persona y marca lo que falta valorizar', async () => {
    mockApi(filledDay)
    renderPage()

    expect(await screen.findByText('Genaro Capcha')).toBeTruthy()
    // El total de la persona y el del día coinciden con un solo trabajador.
    expect(screen.getAllByText('9 h')).toHaveLength(2)
    expect(screen.getByText(/1 persona · 2 registros/)).toBeTruthy()
    expect(screen.getByText(/1 sin valorizar/)).toBeTruthy()
    expect(screen.getByText('extra')).toBeTruthy()
  })

  it('imputa a un centro de costo las horas que no son de ninguna OT', async () => {
    const { created } = mockApi()
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await pick(actor, /Orden de trabajo/, 'generales', /Actividades generales/)

    // Limpiar la nave no es un proceso de fabricación: el paso desaparece.
    expect(screen.queryByLabelText(/Proceso/)).toBeNull()

    await actor.click(screen.getByRole('button', { name: '4 h' }))
    await actor.click(screen.getByRole('button', { name: 'Guardar horas' }))

    await waitFor(() => expect(created).toHaveLength(1))
    expect(created[0]).toEqual({
      personal_id: 11,
      centro_costo: 'CCO-002',
      fecha_trabajo: '2026-09-21',
      horas_trabajadas: '4',
    })
  })

  it('avisa cuántas personas faltan por registrar', async () => {
    mockApi(filledDay)
    renderPage()

    // El catálogo tiene dos personas y sólo una cargó horas.
    const pending = await screen.findByText(/por registrar/)
    expect(pending.textContent).toBe('Falta 1 persona por registrar.')
  })

  it('las diferencias son de gestión: planta no las ve', async () => {
    mockApi(filledDay)
    const { unmount } = renderPage()
    await screen.findByText('Genaro Capcha')
    expect(screen.queryByRole('heading', { name: 'Diferencias del día' })).toBeNull()
    unmount()

    mockApi(filledDay)
    renderPage(manager)
    expect(await screen.findByRole('heading', { name: 'Diferencias del día' })).toBeTruthy()
    expect(screen.getByText('Jose Lamper')).toBeTruthy()
    expect(screen.getByText(/no impiden registrar/)).toBeTruthy()
  })

  it('sin permiso de registrar sólo deja consultar', async () => {
    mockApi(filledDay)
    renderPage(viewer)

    await screen.findByText('Genaro Capcha')
    expect(screen.queryByRole('heading', { name: 'Agregar horas' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quitar' })).toBeNull()
  })
})

describe('horas extra fuera de la jornada', () => {
  it('manda el tipo elegido en vez de dejar que el servidor reparta', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { created } = mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await pick(actor, /Orden de trabajo/, '0126', /2026-0126/)
    await actor.selectOptions(screen.getByLabelText(/Proceso/), '3')
    await actor.click(screen.getByRole('button', { name: 'Horas extra (H.S.)' }))
    await actor.click(screen.getByRole('button', { name: '2 h' }))
    await actor.click(screen.getByRole('button', { name: 'Guardar horas' }))

    await waitFor(() => expect(created).toHaveLength(1))
    // Sin esto el reparto automático las contaría como jornada, porque la
    // persona todavía no llegó a sus ocho horas.
    expect(created[0]).toMatchObject({ tipo_hora: 'H.S.', horas_trabajadas: '2' })
  })

  it('por defecto el tipo lo sigue decidiendo el servidor', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { created } = mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    expect(
      screen.getByRole('button', { name: 'Jornada normal' })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await pick(actor, /Orden de trabajo/, '0126', /2026-0126/)
    await actor.selectOptions(screen.getByLabelText(/Proceso/), '3')
    await actor.click(screen.getByRole('button', { name: '4 h' }))
    await actor.click(screen.getByRole('button', { name: 'Guardar horas' }))

    await waitFor(() => expect(created).toHaveLength(1))
    expect(created[0]).not.toHaveProperty('tipo_hora')
  })

  it('anuncia que las horas irán como extra antes de guardarlas', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await pick(actor, /Trabajador/, 'genaro', /Genaro/)
    await actor.click(screen.getByRole('button', { name: 'Horas extra (H.S.)' }))
    await actor.click(screen.getByRole('button', { name: '2 h' }))

    expect(screen.getByText(/como\s+horas extra, sin tocar su jornada/)).toBeTruthy()
    // Y deja de ofrecer el reparto, que ya no aplica.
    expect(screen.queryByText(/de jornal\./)).toBeNull()
  })
})

describe('la lista de trabajadores separa las dos líneas', () => {
  it('pone Producción arriba y Grating abajo', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi()
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getByRole('button', { name: /Trabajador/ }))

    const list = screen.getByRole('listbox')
    expect(Array.from(list.querySelectorAll('p')).map((title) => title.textContent))
      .toEqual(['Producción', 'Grating'])
    // Genaro es de Telecom y Ana de Grating; cada quien bajo su título.
    const options = within(list).getAllByRole('option')
    expect(options[0].textContent).toContain('Genaro')
    expect(options[1].textContent).toContain('Ana')
  })
})

describe('quitar horas se confirma dentro de la aplicación', () => {
  it('nombra a quién y en qué OT antes de borrarlas', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { fetchMock } = mockApi(filledDay)
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getAllByRole('button', { name: 'Quitar' })[0])

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Genaro Capcha/)).toBeTruthy()
    expect(within(dialog).getByText(/2026-0126/)).toBeTruthy()
    // Nada se borra mientras el diálogo sigue abierto.
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
  })

  it('cancelar deja el registro intacto', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { fetchMock } = mockApi(filledDay)
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    const trigger = screen.getAllByRole('button', { name: 'Quitar' })[0]
    await actor.click(trigger)
    await actor.click(await screen.findByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it('confirmar llama al servidor una sola vez', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { fetchMock } = mockApi(filledDay)
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getAllByRole('button', { name: 'Quitar' })[0])
    await actor.click(await screen.findByRole('button', { name: 'Quitar horas' }))

    await waitFor(() => expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE'),
    ).toHaveLength(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('si el servidor rechaza el retiro, explica el problema dentro del diálogo', async () => {
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mockApi(filledDay, true)
    renderPage()

    await screen.findByRole('heading', { name: 'Agregar horas' })
    await actor.click(screen.getAllByRole('button', { name: 'Quitar' })[0])
    await actor.click(await screen.findByRole('button', { name: 'Quitar horas' }))

    const dialog = await screen.findByRole('dialog')
    expect((await within(dialog).findByRole('alert')).textContent).toContain('La OT ya está cerrada.')
    expect((screen.getByRole('button', { name: 'Quitar horas' }) as HTMLButtonElement).disabled)
      .toBe(false)
  })
})
