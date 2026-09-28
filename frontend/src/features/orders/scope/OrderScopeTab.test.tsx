// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrderScopeTab } from './OrderScopeTab'
import type { OrderScope, ScopeItem, ScopeStructure } from './types'

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const norte = { id: 5, nombre: 'Site Norte', codigo: 'N-01', cliente: 'Cliente Andino', referencia: 'Chilca', activo: true }

function structure(id: number, codigo: string, extra: Partial<ScopeStructure> = {}): ScopeStructure {
  return {
    id, alcance_id: 11, codigo, codigo_cliente: null, tipo_diseno: 'TAC 21 m', site: null,
    estado: 'ACTIVA', motivo_retiro: null, fecha_retiro: null, version: 1, ...extra,
  }
}

function item(extra: Partial<ScopeItem> = {}): ScopeItem {
  return {
    id: 11, ot_id: 7, sub_ot_id: 3, granularidad: 'ESTRUCTURAS', descripcion: null, unidad: 'TORRE',
    cantidad_confirmada: 20, estado: 'CONFIRMADO', version: 2, creado_por: 'Oficina', fecha_creacion: null,
    confirmado_por: 'Oficina', fecha_confirmacion: '2026-09-28T15:00:00Z', motivo_retiro: null, fecha_retiro: null,
    sub_ot: { id: 3, numero: '2026-0138-1', estado: 'VIGENTE' },
    documental: { cantidad: 40, texto: '20 TAC 21 MTS' },
    estructuras: { activas: 2, retiradas: 0, sin_site: 1 },
    alertas: [
      { code: 'DOCUMENT_DIFFERS', level: 'info', message: 'El documento indica 40 (sin unidad declarada); el alcance confirmado es 20 TORRE. Ver aclaraciones.' },
      { code: 'STRUCTURES_MISSING', level: 'warning', message: 'Faltan identificar 18 de 20 estructuras confirmadas.' },
    ],
    aclaraciones: [{
      id: 1, alcance_id: 11, confirma: true, cantidad_documental: 40, texto_documental: '2026-0138-1 · 20 TAC 21 MTS',
      cantidad_confirmada: 20, unidad: 'TORRE', motivo: '40 = 20 torres × 2 tratamientos.', referencia: 'Correo 25/09',
      registrada_por: 'Oficina', fecha: '2026-09-28T15:00:00Z',
    }],
    ...extra,
  }
}

function scopeFor(permisos: Partial<OrderScope['permisos']> = {}, extra: Partial<OrderScope> = {}): OrderScope {
  return {
    orden: { id: 7, numero: '2026-0138', cliente: 'Cliente Andino', estado_operacional: 'EN_EJECUCION', archivada: false },
    documental: { cantidad: 40, texto: 'SUMINISTRO DE TORRES' },
    sub_ots: [{ id: 3, orden: 1, numero: '2026-0138-1', descripcion: '20 TAC 21 MTS', cantidad: 40, estado: 'VIGENTE' }],
    alcances: [item()],
    estructuras: [structure(21, 'T01', { site: norte, version: 2 }), structure(22, 'T02')],
    sites_heredados: [{ packing_list_id: 4, packing_list: 'PL TORRES', site: 'SE CHILCA' }],
    alertas: [],
    permisos: { editar: true, ampliar: true, aclarar: true, confirmar: true, ...permisos },
    ...extra,
  }
}

function renderTab(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock)
  render(<OrderScopeTab orderId={7} />)
  return fetchMock
}

function requestBody(mock: ReturnType<typeof vi.fn>, path: string) {
  const call = mock.mock.calls.find(([url, init]) => String(url).includes(path) && init?.method === 'POST')
  return call ? JSON.parse(String(call[1].body)) : null
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Alcance operativo de la OT', () => {
  it('muestra la cantidad del documento junto a la confirmada, sin reemplazarla', async () => {
    renderTab(vi.fn().mockResolvedValue(json({ data: scopeFor() })))

    const group = await screen.findByRole('region', { name: 'Sub-OT 2026-0138-1' })
    expect(within(group).getByText('Documento: 40 (sin unidad declarada)', { exact: false })).toBeTruthy()
    expect(within(group).getByText('20 TORRE')).toBeTruthy()
    expect(within(group).getByText(/\(sin unidad declarada\); el alcance confirmado es 20 TORRE/)).toBeTruthy()
    expect(within(group).getByText('Site pendiente')).toBeTruthy()
    expect(within(group).getByText('Site Norte (N-01 · Cliente Andino)')).toBeTruthy()
    // El site de texto libre del Packing List es referencia, no un site registrado.
    const legacy = screen.getByRole('region', { name: 'Sites escritos en Packing Lists' })
    expect(within(legacy).getByText('SE CHILCA')).toBeTruthy()
  })

  it('sin permisos no ofrece acciones', async () => {
    renderTab(vi.fn().mockResolvedValue(json({
      data: scopeFor({ editar: false, ampliar: false, aclarar: false, confirmar: false }),
    })))

    await screen.findByRole('region', { name: 'Sub-OT 2026-0138-1' })
    for (const name of ['Registrar aclaración', 'Reconfirmar cantidad', 'Crear estructuras', 'Asignar site', 'Preparar fabricación']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('confirmar exige motivo y referencia y envía la versión esperada', async () => {
    const draft = scopeFor({}, {
      alcances: [item({ estado: 'BORRADOR', cantidad_confirmada: null, version: 1, aclaraciones: [], alertas: [] })],
      estructuras: [],
    })
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return json({ data: scopeFor(), aclaracion_id: 2 })
      return json({ data: draft })
    })
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Confirmar alcance' }))
    const dialog = screen.getByRole('dialog', { name: 'Confirmar alcance operativo' })
    expect(within(dialog).getByText('40')).toBeTruthy()
    const submit = within(dialog).getByRole('button', { name: 'Confirmar alcance' })
    await actor.type(within(dialog).getByLabelText('Cantidad confirmada'), '20')
    await actor.type(within(dialog).getByLabelText('Motivo'), 'El cliente aclaró: 20 torres.')
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText('Referencia que lo respalda'), 'Correo 25/09')
    await actor.click(submit)

    await screen.findByText('Alcance confirmado. El valor del documento se conserva.')
    expect(requestBody(fetchMock, '/scope/items/11/clarifications')).toEqual({
      confirmar: true,
      motivo: 'El cliente aclaró: 20 torres.',
      referencia: 'Correo 25/09',
      cantidad_confirmada: '20',
      unidad: 'TORRE',
      expected_version: 1,
    })
  })

  it('crear estructuras pasa por una vista previa antes de escribir', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('dry_run=1')) {
        return json({ data: {
          codigos: ['T03', 'T04', 'T05'], total: 3, activas_antes: 2, activas_despues: 5,
          cantidad_confirmada: 20, tipo_diseno: null, site: null,
        } })
      }
      if (init?.method === 'POST') return json({ data: scopeFor(), creadas: { ids: [23, 24, 25] } })
      return json({ data: scopeFor() })
    })
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Crear estructuras' }))
    const dialog = screen.getByRole('dialog', { name: 'Crear estructuras' })
    const count = within(dialog).getByLabelText('Cantidad')
    await actor.clear(count)
    await actor.type(count, '3')
    await actor.click(within(dialog).getByRole('button', { name: 'Revisar vista previa' }))
    expect(await within(dialog).findByText(/T03, T04, T05/)).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)

    await actor.click(within(dialog).getByRole('button', { name: 'Crear 3 estructuras' }))

    await screen.findByText('3 estructuras creadas. El site queda pendiente hasta asignarlo.')
    const created = fetchMock.mock.calls.find(([url, init]) => init?.method === 'POST' && !String(url).includes('dry_run'))
    expect(JSON.parse(String(created?.[1]?.body))).toEqual({
      prefijo: 'T', inicio: 3, cantidad: 3, digitos: 2, tipo_diseno: null,
    })
  })

  it('cambiar un site ya asignado pide motivo', async () => {
    const sur = { ...norte, id: 6, nombre: 'Site Sur', codigo: null }
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/v1/sites')) return json({ data: [norte, sur] })
      if (init?.method === 'POST') return json({ data: scopeFor(), resultado: { actualizadas: 1, sin_cambio: 0 } })
      return json({ data: scopeFor() })
    })
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('checkbox', { name: 'Seleccionar T01' }))
    await actor.click(screen.getByRole('button', { name: 'Asignar site' }))
    const dialog = screen.getByRole('dialog', { name: 'Asignar site · 1 estructura' })
    await actor.click(await within(dialog).findByRole('radio', { name: /Site Sur/ }))
    const submit = within(dialog).getByRole('button', { name: 'Asignar site' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText('Motivo del cambio de destino'), 'Reasignación del cliente.')
    await actor.click(submit)

    await waitFor(() => expect(requestBody(fetchMock, '/structures/site')).toEqual({
      site_id: 6,
      motivo: 'Reasignación del cliente.',
      estructuras: [{ id: 21, version: 2 }],
    }))
  })
})
