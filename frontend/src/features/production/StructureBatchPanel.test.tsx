// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StructureBatchPanel } from './components/StructureBatchPanel'
import { formatCodes, type BatchPreview, type StructureProgress } from './structureProgress'

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const HAB = 1
const ARM = 2

function cell(estado: 'COMPLETO' | 'PARCIAL' | 'PENDIENTE', hecho: number) {
  return { estado, hecho, requerido: 3 }
}

function progress(): StructureProgress {
  const tipo = (id: number, codigo: string) => ({ id, codigo })
  return {
    procesos: [{ id: HAB, codigo: 'hab', nombre: 'Habilitado' }, { id: ARM, codigo: 'arm', nombre: 'Armado' }],
    tipos: [{ id: 10, codigo: 'A', nombre: null, pl_id: 40 }, { id: 11, codigo: 'B', nombre: null, pl_id: 40 }],
    estructuras: [
      { id: 21, codigo: 'T01', estado: 'ACTIVA', tipo: tipo(10, 'A'), con_plantilla: true, procesos: { [HAB]: cell('COMPLETO', 3), [ARM]: cell('COMPLETO', 3) } },
      { id: 22, codigo: 'T02', estado: 'ACTIVA', tipo: tipo(10, 'A'), con_plantilla: true, procesos: { [HAB]: cell('COMPLETO', 3), [ARM]: cell('COMPLETO', 3) } },
      { id: 23, codigo: 'T03', estado: 'ACTIVA', tipo: tipo(11, 'B'), con_plantilla: true, procesos: { [HAB]: cell('COMPLETO', 3), [ARM]: cell('PENDIENTE', 0) } },
      { id: 24, codigo: 'T04', estado: 'ACTIVA', tipo: tipo(11, 'B'), con_plantilla: true, procesos: { [HAB]: cell('COMPLETO', 3), [ARM]: cell('PARCIAL', 1) } },
    ],
    resumen: [
      { proceso_id: HAB, completas: 4, total: 4, pendientes: [], sin_asignar: 0 },
      { proceso_id: ARM, completas: 2, total: 4, pendientes: ['T03', 'T04'], sin_asignar: 0 },
    ],
    plantillas: [{
      pl_id: 40, nombre: 'PL TORRES', n: 4, estructuras: ['T01', 'T02', 'T03', 'T04'],
      marcas: [
        { componente_id: 1, marca: 'M1', descripcion: 'Montante', cantidad: 8, por_estructura: 2, procesos: [HAB, ARM] },
        { componente_id: 2, marca: 'M2', descripcion: 'Diagonal', cantidad: 4, por_estructura: 1, procesos: [HAB, ARM] },
      ],
    }],
    lotes: [{
      id: 7, proceso_id: HAB, estructuras: ['T01', 'T02', 'T03', 'T04'], alcance: 'ESTRUCTURA',
      nuevo: 12, atribuido: 0, registrado_por: 'Oficina', fecha: '2026-09-28T15:00:00Z', anulado: false,
    }],
  }
}

function preview(extra: Partial<BatchPreview> = {}): BatchPreview {
  return {
    proceso: { id: ARM, codigo: 'arm', nombre: 'Armado' },
    estructuras: ['T03', 'T04'],
    por_tipo: [{ tipo: 'B', estructuras: ['T03', 'T04'] }],
    marcas: [
      { componente_id: 1, marca: 'M1', por_estructura: 2, estructuras: 2, atribuir: 0, nuevo: 4, antes: 4, despues: 8, requerido: 8 },
      { componente_id: 2, marca: 'M2', por_estructura: 1, estructuras: 2, atribuir: 0, nuevo: 1, antes: 3, despues: 4, requerido: 4 },
    ],
    totales: { marcas: 2, nuevo: 5, atribuir: 0 },
    bloqueos: [],
    excluidas: [],
    ...extra,
  }
}

function renderPanel(fetchMock: ReturnType<typeof vi.fn>, canEdit = true) {
  vi.stubGlobal('fetch', fetchMock)
  const onChanged = vi.fn()
  render(<StructureBatchPanel orderId={7} canEdit={canEdit} refreshKey={0} onChanged={onChanged} />)
  return onChanged
}

function lastPost(mock: ReturnType<typeof vi.fn>, fragment: string) {
  const call = [...mock.mock.calls].reverse().find(([url, init]) => String(url).includes(fragment) && init?.method === 'POST')
  return call ? JSON.parse(String(call[1].body)) : null
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Avance por estructuras', () => {
  it('muestra cuántas estructuras están completas en cada proceso y cuáles faltan', async () => {
    renderPanel(vi.fn().mockResolvedValue(json({ data: progress() })))

    const summary = await screen.findByRole('list', { name: 'Estructuras completas por proceso' })
    const armado = within(summary).getByText('Armado').closest('li') as HTMLElement
    expect(within(armado).getByText('2/4')).toBeTruthy()
    expect(within(armado).getByText('falta T03–T04')).toBeTruthy()
    const table = screen.getByRole('table', { name: 'Estado por estructura y proceso' })
    const t04 = within(table).getByRole('row', { name: /T04/ })
    expect(within(t04).getByText('1/3')).toBeTruthy()
  })

  it('registra «Armado ×2» sobre las pendientes en un solo paso', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('dry_run=1')) return json({ data: preview() })
      if (init?.method === 'POST') return json({ data: progress() })
      return json({ data: progress() })
    })
    const onChanged = renderPanel(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Registrar avance por lote' }))
    const dialog = screen.getByRole('dialog', { name: 'Registrar avance por lote' })
    await actor.click(within(dialog).getByRole('radio', { name: 'Armado' }))
    await actor.click(within(dialog).getByRole('button', { name: 'Pendientes de Armado' }))
    expect(within(dialog).getByRole('button', { name: 'T03' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(dialog).getByRole('button', { name: /T01/ }).getAttribute('aria-pressed')).toBe('false')

    const submit = await within(dialog).findByRole('button', { name: 'Registrar Armado ×2' })
    expect(within(dialog).getByText(/B: T03–T04/)).toBeTruthy()
    await actor.click(submit)

    await screen.findByText(/Armado ×2 registrado \(T03–T04\)/)
    const body = lastPost(fetchMock, '/structure-progress/batches')
    expect(body).toMatchObject({ proceso_id: ARM, estructura_ids: [23, 24], observacion: null })
    expect(typeof body.idempotency_key).toBe('string')
    expect(body.componente_ids).toBeUndefined()
    expect(onChanged).toHaveBeenCalled()
  })

  it('con marcas bloqueadas no registra y ofrece excluirlas', async () => {
    const blocked = preview({ bloqueos: [{ componente_id: 2, marca: 'M2', motivo: 'HAB de T03 registra 0; no alcanza para 1' }] })
    const fetchMock = vi.fn(async (url: string) => json({ data: String(url).includes('dry_run=1') ? blocked : progress() }))
    renderPanel(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Registrar avance por lote' }))
    const dialog = screen.getByRole('dialog', { name: 'Registrar avance por lote' })
    await actor.click(within(dialog).getByRole('radio', { name: 'Armado' }))
    await actor.click(within(dialog).getByRole('button', { name: 'Tipo B' }))

    const alert = await within(dialog).findByRole('alert')
    expect(within(alert).getByText(/M2: HAB de T03/)).toBeTruthy()
    expect((within(dialog).getByRole('button', { name: /^Registrar/ }) as HTMLButtonElement).disabled).toBe(true)
    await actor.click(within(alert).getByRole('button', { name: 'Excluir las marcas bloqueadas' }))

    expect((within(dialog).getByRole('checkbox', { name: /M1/ }) as HTMLInputElement).checked).toBe(true)
    expect((within(dialog).getByRole('checkbox', { name: /M2/ }) as HTMLInputElement).checked).toBe(false)
    await waitFor(() => expect(lastPost(fetchMock, 'dry_run=1')).toMatchObject({ componente_ids: [1] }))
  })

  it('anular un lote exige motivo', async () => {
    const fetchMock = vi.fn(async () => json({ data: progress() }))
    renderPanel(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByText('Lotes registrados (1)'))
    await actor.click(screen.getByRole('button', { name: 'Anular' }))
    const dialog = screen.getByRole('dialog', { name: 'Anular lote' })
    const submit = within(dialog).getByRole('button', { name: 'Anular lote' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText('Motivo'), 'Se cargó en la OT equivocada.')
    await actor.click(submit)

    await waitFor(() => expect(lastPost(fetchMock, '/batches/7/annul')).toMatchObject({ motivo: 'Se cargó en la OT equivocada.' }))
  })

  it('sin permiso de edición sólo muestra el estado', async () => {
    renderPanel(vi.fn().mockResolvedValue(json({ data: progress() })), false)

    await screen.findByRole('table', { name: 'Estado por estructura y proceso' })
    expect(screen.queryByRole('button', { name: 'Registrar avance por lote' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Anular' })).toBeNull()
  })

  it('una OT sin plantillas no muestra el panel', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { ...progress(), plantillas: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(<StructureBatchPanel orderId={7} canEdit refreshKey={0} onChanged={() => {}} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(container.querySelector('.batch-panel')).toBeNull()
  })
})

describe('formatCodes', () => {
  it('une códigos consecutivos en rangos', () => {
    expect(formatCodes(['T01', 'T02', 'T03', 'T05', 'P1', 'X'])).toBe('T01–T03, T05, P1, X')
    expect(formatCodes(['T09', 'T10'])).toBe('T09–T10')
    expect(formatCodes(['T9', 'T10'])).toBe('T9, T10')
    expect(formatCodes([])).toBe('')
  })
})
