// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../../shared/session'
import type { CurrentUser } from '../../../shared/types'
import { OrderScopeTab } from './OrderScopeTab'
import type { OrderScope, ScopeItem, ScopeStructure, ScopeType } from './types'

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

const office: CurrentUser = {
  id: 2, display_name: 'Oficina', roles: ['produccion_oficina'],
  permissions: ['ot.view', 'ot.scope.edit', 'ot.scope.confirm', 'production.order.view'],
}
const norte = { id: 5, nombre: 'Site Norte', codigo: 'N-01', cliente: 'Cliente Andino', referencia: 'Chilca', activo: true }

function structure(id: number, codigo: string, tipo: number | null, extra: Partial<ScopeStructure> = {}): ScopeStructure {
  return {
    id, alcance_id: 11, codigo, codigo_cliente: null, tipo_diseno: 'TAC 21 m', site: null,
    estado: 'ACTIVA', motivo_retiro: null, fecha_retiro: null, version: 1, tipo_id: tipo, ...extra,
  }
}

function type(id: number, codigo: string, extra: Partial<ScopeType> = {}): ScopeType {
  return {
    id, codigo, nombre: `Torre ${codigo}`, pl_id: 40, version: 2, estructuras_activas: 2,
    plantilla: { pl_id: 40, nombre: 'PL TORRES', n: 4, cubre: ['T01', 'T02', 'T03', 'T04'], congelada: false },
    desfase: false, ...extra,
  }
}

function item(extra: Partial<ScopeItem> = {}): ScopeItem {
  return {
    id: 11, ot_id: 7, sub_ot_id: 3, granularidad: 'ESTRUCTURAS', descripcion: null, unidad: 'TORRE',
    cantidad_confirmada: 4, estado: 'CONFIRMADO', version: 2, creado_por: 'Oficina', fecha_creacion: null,
    confirmado_por: 'Oficina', fecha_confirmacion: '2026-09-28T15:00:00Z', motivo_retiro: null, fecha_retiro: null,
    sub_ot: { id: 3, numero: '2026-0138-1', estado: 'VIGENTE' },
    documental: { cantidad: 8, texto: '4 TAC 21 MTS' },
    estructuras: { activas: 4, retiradas: 0, sin_site: 3 },
    alertas: [{ code: 'DOCUMENT_DIFFERS', level: 'info', message: 'El documento indica 8 (sin unidad declarada); el alcance confirmado es 4 TORRE. Ver aclaraciones.' }],
    aclaraciones: [{
      id: 1, alcance_id: 11, confirma: true, cantidad_documental: 8, texto_documental: '2026-0138-1 · 4 TAC 21 MTS',
      cantidad_confirmada: 4, unidad: 'TORRE', motivo: '8 = 4 torres × 2 tratamientos.', referencia: 'Correo 25/09',
      registrada_por: 'Oficina', fecha: '2026-09-28T15:00:00Z',
    }],
    ...extra,
  }
}

function scopeFor(permisos: Partial<OrderScope['permisos']> = {}, extra: Partial<OrderScope> = {}): OrderScope {
  return {
    tipos: [type(1, 'A'), type(2, 'B')],
    packing_lists: [{ id: 40, nombre: 'PL TORRES' }, { id: 41, nombre: 'PL PERNERIA' }],
    orden: { id: 7, numero: '2026-0138', cliente: 'Cliente Andino', estado_operacional: 'EN_EJECUCION', archivada: false },
    documental: { cantidad: 8, texto: 'SUMINISTRO DE TORRES' },
    sub_ots: [{ id: 3, orden: 1, numero: '2026-0138-1', descripcion: '4 TAC 21 MTS', cantidad: 8, estado: 'VIGENTE' }],
    alcances: [item()],
    estructuras: [
      structure(21, 'T01', 1, { site: norte, version: 2 }), structure(22, 'T02', 1),
      structure(23, 'T03', 2), structure(24, 'T04', 2),
    ],
    sites_heredados: [{ packing_list_id: 4, packing_list: 'PL TORRES', site: 'SE CHILCA' }],
    alertas: [],
    permisos: { editar: true, ampliar: true, aclarar: true, confirmar: true, ...permisos },
    ...extra,
  }
}

function renderTab(fetchMock: ReturnType<typeof vi.fn>, user: CurrentUser = office, presentation: 'table' | 'reader' = 'table') {
  vi.stubGlobal('fetch', fetchMock)
  render(<MemoryRouter><SessionProvider user={user}><OrderScopeTab orderId={7} presentation={presentation} /></SessionProvider></MemoryRouter>)
  return fetchMock
}

function posted(mock: ReturnType<typeof vi.fn>, path: string) {
  const call = mock.mock.calls.find(([url, init]) => String(url).includes(path) && init?.method === 'POST' && !String(url).includes('dry_run'))
  return call ? JSON.parse(String(call[1].body)) : null
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Pestaña Alcance', () => {
  it('navega sus apartados y conserva filtro, estructura y selección al volver', async () => {
    const fetchMock = renderTab(vi.fn().mockResolvedValue(json({ data: scopeFor() })), office, 'reader')
    const actor = userEvent.setup()
    const menu = await screen.findByRole('navigation', { name: 'Apartados del alcance' })
    await actor.click(screen.getByRole('radio', { name: 'Tipo B (2)' }))
    await actor.click(within(screen.getByRole('navigation', { name: 'Seleccionar estructura' })).getByRole('button', { name: /T04/ }))
    await actor.click(screen.getByRole('checkbox', { name: 'Seleccionar T04' }))
    await actor.click(within(menu).getByRole('button', { name: /Cantidades y aclaraciones/ }))
    expect(screen.queryByRole('region', { name: 'Estructuras' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Alcance confirmado' })).toBeTruthy()
    await actor.click(within(menu).getByRole('button', { name: /Tipos y plantillas/ }))
    await actor.click(screen.getByRole('button', { name: 'Nuevo tipo' }))
    const dialog = screen.getByRole('dialog', { name: 'Nuevo tipo de estructura' })
    await actor.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nuevo tipo' })))
    await actor.click(within(menu).getByRole('button', { name: /Sites en Packing Lists/ }))
    expect(within(screen.getByRole('region', { name: 'Sites escritos en Packing Lists' })).getByText('SE CHILCA')).toBeTruthy()
    await actor.click(within(menu).getByRole('button', { name: /Preparar el alcance/ }))
    expect(screen.getByRole('heading', { name: 'Antes de fabricar, define qué vas a entregar' })).toBeTruthy()
    await actor.click(within(menu).getByRole('button', { name: /Estructuras/ }))
    expect(screen.getByRole('radio', { name: 'Tipo B (2)' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('heading', { name: 'T04' })).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: 'Seleccionar T04' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByRole('region', { name: 'Acciones sobre la selección' }).textContent).toContain('1 seleccionada')
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0)
  })

  it('los apartados vacíos respetan permisos y ocultan opciones sin datos compatibles', async () => {
    const scope = scopeFor({ editar: false, ampliar: false, aclarar: false, confirmar: false }, { alcances: [], sub_ots: [], estructuras: [], tipos: null, sites_heredados: [] })
    renderTab(vi.fn().mockResolvedValue(json({ data: scope })), { ...office, permissions: ['ot.view'] }, 'reader')
    const actor = userEvent.setup()
    const menu = await screen.findByRole('navigation', { name: 'Apartados del alcance' })
    expect(within(menu).queryByRole('button', { name: /Tipos y plantillas|Sites en Packing Lists/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Crear estructuras' })).toBeNull()
    await actor.click(within(menu).getByRole('button', { name: /Cantidades y aclaraciones/ }))
    expect(within(screen.getByRole('region', { name: 'Alcance confirmado' })).getByText(/Sin alcance preparado/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Preparar alcance' })).toBeNull()
    await actor.click(within(menu).getByRole('button', { name: /Preparar el alcance/ }))
    expect(screen.queryByRole('button', { name: 'Preparar alcance' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Registrar tareo/ })).toBeNull()
  })

  it('el lector conserva selección múltiple y cambia el detalle al filtrar por tipo', async () => {
    renderTab(vi.fn().mockResolvedValue(json({ data: scopeFor() })), office, 'reader')
    const index = await screen.findByRole('navigation', { name: 'Seleccionar estructura' })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar T01' }))
    await userEvent.click(within(index).getByRole('button', { name: /T04/ }))
    expect(screen.getByRole('heading', { name: 'T04' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Acciones sobre la selección' }).textContent).toContain('1 seleccionada')
    await userEvent.click(screen.getByRole('radio', { name: /Tipo A/ }))
    expect(within(index).queryByRole('button', { name: /T04/ })).toBeNull()
    expect(screen.getByRole('heading', { name: 'T01' })).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: 'Seleccionar T01' }) as HTMLInputElement).checked).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Quitar selección' }))
    expect(screen.queryByRole('region', { name: 'Acciones sobre la selección' })).toBeNull()
  })

  it('el lector sin permiso no expone edición ni selección múltiple', async () => {
    renderTab(vi.fn().mockResolvedValue(json({ data: scopeFor({ editar: false, ampliar: false, aclarar: false, confirmar: false }) })), office, 'reader')
    await screen.findByRole('navigation', { name: 'Seleccionar estructura' })
    expect(screen.queryByRole('checkbox', { name: 'Seleccionar T01' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Asignar site' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'T01' })).toBeTruthy()
  })
  it('resume documento frente a confirmado, estructuras por tipo y sites', async () => {
    renderTab(vi.fn().mockResolvedValue(json({ data: scopeFor() })))

    const summary = await screen.findByRole('region', { name: 'Resumen del alcance' })
    expect(within(summary).getByText('4 TORRE')).toBeTruthy()
    expect(within(summary).getByText('Documento: 8 sin unidad declarada')).toBeTruthy()
    expect(within(summary).getByText('A 2 · B 2')).toBeTruthy()
    expect(within(summary).getByText('1/4')).toBeTruthy()
    expect(within(summary).getByText('3 con site pendiente')).toBeTruthy()
    const items = screen.getByRole('region', { name: 'Alcance confirmado' })
    const row = within(items).getByRole('row', { name: /2026-0138-1/ })
    expect(within(row).getByText('8')).toBeTruthy()
    expect(within(row).getByText('4 TORRE')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Sites escritos en Packing Lists' })).getByText('SE CHILCA')).toBeTruthy()
  })

  it('agrupa las estructuras por tipo y selecciona un grupo completo', async () => {
    renderTab(vi.fn().mockResolvedValue(json({ data: scopeFor() })))
    const actor = userEvent.setup()

    const panel = await screen.findByRole('region', { name: 'Estructuras' })
    await actor.click(within(panel).getByRole('checkbox', { name: 'Seleccionar Tipo A' }))

    const bulk = within(panel).getByRole('region', { name: 'Acciones sobre la selección' })
    expect(within(bulk).getByText('2 seleccionadas')).toBeTruthy()
    expect((within(panel).getByRole('checkbox', { name: 'Seleccionar T02' }) as HTMLInputElement).checked).toBe(true)
    expect((within(panel).getByRole('checkbox', { name: 'Seleccionar T03' }) as HTMLInputElement).checked).toBe(false)
    await actor.click(within(panel).getByRole('radio', { name: 'Tipo B (2)' }))
    expect(within(panel).queryByRole('checkbox', { name: 'Seleccionar T01' })).toBeNull()
    expect(within(panel).getByRole('checkbox', { name: 'Seleccionar T03' })).toBeTruthy()
  })

  it('sin permisos no ofrece acciones', async () => {
    renderTab(vi.fn().mockResolvedValue(json({
      data: scopeFor({ editar: false, ampliar: false, aclarar: false, confirmar: false }),
    })), { ...office, permissions: ['ot.view'] })

    await screen.findByRole('region', { name: 'Estructuras' })
    expect(screen.queryByRole('button', { name: /Acciones de/ })).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /Crear estructuras|Nuevo tipo/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /Registrar avance/ })).toBeNull()
  })

  it('confirmar exige motivo y referencia y envía la versión esperada', async () => {
    const draft = scopeFor({}, {
      alcances: [item({ estado: 'BORRADOR', cantidad_confirmada: null, version: 1, aclaraciones: [], alertas: [] })],
    })
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => json({ data: init?.method === 'POST' ? scopeFor() : draft }))
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Acciones de alcance 2026-0138-1' }))
    await actor.click(screen.getByRole('button', { name: 'Confirmar alcance' }))
    const dialog = screen.getByRole('dialog', { name: 'Confirmar alcance operativo' })
    const submit = within(dialog).getByRole('button', { name: 'Confirmar alcance' })
    await actor.type(within(dialog).getByLabelText('Cantidad confirmada'), '4')
    await actor.type(within(dialog).getByLabelText('Motivo'), 'El cliente aclaró: 4 torres.')
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText('Referencia que lo respalda'), 'Correo 25/09')
    await actor.click(submit)

    await screen.findByText('Alcance confirmado. El valor del documento se conserva.')
    expect(posted(fetchMock, '/scope/items/11/clarifications')).toEqual({
      confirmar: true, motivo: 'El cliente aclaró: 4 torres.', referencia: 'Correo 25/09',
      cantidad_confirmada: '4', unidad: 'TORRE', expected_version: 1,
    })
  })

  it('crea estructuras en serie con su tipo, tras la vista previa', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('dry_run=1')) {
        return json({ data: {
          codigos: ['T05', 'T06'], total: 2, activas_antes: 4, activas_despues: 6,
          cantidad_confirmada: null, tipo_diseno: null, site: null, tipo: { id: 2, codigo: 'B', nombre: 'Torre B' },
        } })
      }
      return json({ data: scopeFor({}, { alcances: [item({ estado: 'BORRADOR', cantidad_confirmada: null })] }) })
    })
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Crear estructuras' }))
    const dialog = screen.getByRole('dialog', { name: 'Crear estructuras' })
    const count = within(dialog).getByLabelText('Cantidad')
    await actor.clear(count)
    await actor.type(count, '2')
    await actor.selectOptions(within(dialog).getByLabelText('Tipo'), '2')
    await actor.click(within(dialog).getByRole('button', { name: 'Revisar vista previa' }))
    expect(await within(dialog).findByText(/de tipo B: T05, T06/)).toBeTruthy()
    await actor.click(within(dialog).getByRole('button', { name: 'Crear 2 estructuras' }))

    await screen.findByText(/2 estructuras creadas/)
    expect(posted(fetchMock, '/scope/items/11/structures')).toEqual({
      prefijo: 'T', inicio: 5, cantidad: 2, digitos: 2, tipo_diseno: null, tipo_id: 2,
    })
  })

  it('vincular una plantilla muestra cuántas estructuras cubre y qué marcas no se reparten', async () => {
    const scope = scopeFor({}, { tipos: [type(1, 'A', { pl_id: null, plantilla: null, version: 1 })] })
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/template?dry_run=1')) {
        return json({ data: { plantilla: {
          pl_id: 40, pl_nombre: 'PL TORRES', n: 2, estructuras: [{ id: 21, codigo: 'T01' }, { id: 22, codigo: 'T02' }],
          marcas: 12, no_divisibles: [{ componente_id: 9, marca: 'M9', cantidad: 3 }], total_no_divisibles: 1,
        } } })
      }
      return json({ data: scope })
    })
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('button', { name: 'Acciones de tipo A' }))
    await actor.click(screen.getByRole('button', { name: 'Vincular plantilla' }))
    const dialog = screen.getByRole('dialog', { name: 'Plantilla del tipo A' })
    await actor.selectOptions(within(dialog).getByLabelText('Packing List'), '40')

    expect(await within(dialog).findByText(/: T01, T02\./)).toBeTruthy()
    expect(within(dialog).getByText(/M9 \(3\)/)).toBeTruthy()
    await actor.click(within(dialog).getByRole('button', { name: 'Vincular plantilla' }))
    await waitFor(() => expect(posted(fetchMock, '/scope/types/1/template')).toEqual({ pl_id: 40, expected_version: 1 }))
  })

  it('cambiar un site ya asignado pide motivo', async () => {
    const sur = { ...norte, id: 6, nombre: 'Site Sur', codigo: null }
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).startsWith('/api/v1/sites')) return json({ data: [norte, sur] })
      return json({ data: scopeFor() })
    })
    renderTab(fetchMock)
    const actor = userEvent.setup()

    await actor.click(await screen.findByRole('checkbox', { name: 'Seleccionar T01' }))
    await actor.click(within(screen.getByRole('region', { name: 'Acciones sobre la selección' })).getByRole('button', { name: 'Asignar site' }))
    const dialog = screen.getByRole('dialog', { name: 'Asignar site · 1 estructura' })
    await actor.click(await within(dialog).findByRole('radio', { name: /Site Sur/ }))
    const submit = within(dialog).getByRole('button', { name: 'Asignar site' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    await actor.type(within(dialog).getByLabelText('Motivo del cambio de destino'), 'Reasignación del cliente.')
    await actor.click(submit)

    await waitFor(() => expect(posted(fetchMock, '/structures/site')).toEqual({
      site_id: 6, motivo: 'Reasignación del cliente.', estructuras: [{ id: 21, version: 2 }],
    }))
  })
})
