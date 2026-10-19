// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { DataMemoryRouter } from '../../test/DataMemoryRouter'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrderFormPage } from './OrderFormPage'
import { OrderOriginSection } from './components/OrderOriginSection'
import type { OriginDocumentAnalysis, OriginDocumentData } from './types'


const features = {
  tratamiento: true, accesorios: false, perneria: false, plantilla: false,
  pintura: false, sistema: false, montaje: false, transporte: true,
}

const proposal: OriginDocumentData = {
  doc_tipo: 'ORDEN DE TRABAJO',
  doc_numero: '2026-0133',
  doc_fecha_emision: '2026-09-11',
  cliente_documental: 'MORA HOUSE CONSTRUCTOR S.A.C.',
  ruc_cliente: null,
  doc_presupuesto: null,
  doc_orden_compra: null,
  cantidad: 1,
  suministro: 'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV. (OT 26-0092)',
  lugar_entrega: 'TOP SOLUTION',
  area_responsable: 'PRODUCCION',
  doc_fecha_inicio: '2026-09-11',
  doc_fecha_termino: '2026-09-13',
  peso_acero_kg: null,
  peso_perneria_kg: null,
  caracteristicas: { ...features },
  sub_ot: [{ numero: '2026-0133-1', descripcion: 'ADECUACION EN POSTES', cantidad: 1 }],
}

function analysis(overrides: Partial<OriginDocumentAnalysis> = {}): OriginDocumentAnalysis {
  return {
    id: 'analisis-1',
    archivo: { nombre: '2026-0133.pdf', tamano: 51234 },
    estado: 'ANALIZADO',
    aviso: null,
    analizador_version: '1',
    paginas: 1,
    propuesta: proposal,
    revisar: ['cliente_documental'],
    order_id: null,
    expira_en: '2026-09-13T20:00:00Z',
    actual: null,
    comparacion: null,
    ...overrides,
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const createdOrder = {
  id: 9, number: '2026-0133', client: 'MORA HOUSE CONSTRUCTOR S.A.C.', description: '',
  dates: { start: '2026-09-11', end: '2026-09-13' }, status: 'No Empezado', version: 1,
}

function stubFetch(analyzed: OriginDocumentAnalysis, order: Record<string, unknown> = createdOrder) {
  const sent: Array<{ method: string; url: string; body: unknown }> = []
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => { release = resolve })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method || 'GET'
    if (url.endsWith('/api/v1/orders/origin-document/analyses')) {
      const body = init?.body as FormData
      sent.push({ method, url, body: { order_id: body.get('order_id'), name: (body.get('file') as File).name } })
      await gate
      return json({ data: analyzed }, 201)
    }
    if (method === 'POST' || method === 'PATCH') {
      sent.push({ method, url, body: JSON.parse(String(init?.body)) })
      return json({ data: order }, method === 'POST' ? 201 : 200)
    }
    return json({ data: order })
  }))
  return { sent, release: () => release() }
}

const pdf = () => new File(['%PDF-1.4'], '2026-0133.pdf', { type: 'application/pdf' })
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('creates a simple OT with a deliverable and continues directly to production', async () => {
  const { sent } = stubFetch(analysis())
  const user = userEvent.setup()
  render(<DataMemoryRouter initialEntries={['/orders/new']}><Routes><Route path="/orders/new" element={<OrderFormPage mode="create" />} /><Route path="/production/orders/:reference" element={<p>Trabajo simple creado</p>} /></Routes></DataMemoryRouter>)
  await user.selectOptions(screen.getByLabelText('Nivel de seguimiento'), 'SIMPLE')
  await user.type(screen.getByLabelText('Trabajo a realizar'), 'Paneles según plano')
  await user.clear(screen.getByLabelText('Cantidad prevista'))
  await user.type(screen.getByLabelText('Cantidad prevista'), '8')
  await user.type(screen.getByLabelText('Código OT'), '2026-0133')
  await user.type(screen.getByLabelText('Cliente', { exact: true }), 'Cliente de prueba')
  expect(screen.queryByLabelText('Estado', { exact: true })).toBeNull()
  expect(screen.queryByLabelText('Inicio de fabricación')).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Crear OT$/ }))
  await screen.findByText('Trabajo simple creado')
  expect(sent.find((row) => row.url === '/api/v1/orders')?.body).toMatchObject({ production_mode: 'SIMPLE', simple_initial: { description: 'Paneles según plano', planned: '8', unit: 'UND' }, descripcion: 'Paneles según plano' })
})

function renderCreate() {
  render(
    <DataMemoryRouter initialEntries={['/orders/new']}>
      <Routes>
        <Route path="/orders/new" element={<OrderFormPage mode="create" />} />
        <Route path="/orders/:orderId" element={<p>Detalle</p>} />
      </Routes>
    </DataMemoryRouter>,
  )
  return userEvent.setup({ delay: null })
}

describe('Nueva OT con documento de origen', () => {
  it('ofrece subir el PDF o crear la OT sin documento', () => {
    stubFetch(analysis())
    renderCreate()

    expect(screen.getByText('Sube el documento que originó la OT. El sistema extraerá la información y podrás revisarla antes de guardar.')).toBeTruthy()
    expect(screen.getByLabelText('Seleccionar PDF')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Crear OT sin documento' })).toBeTruthy()
    expect(screen.queryByLabelText('Tipo')).toBeNull()
  })

  it('analiza, muestra lo detectado para revisar y envía lo corregido al confirmar', async () => {
    const { sent, release } = stubFetch(analysis())
    const actor = renderCreate()

    await actor.upload(field('Seleccionar PDF'), pdf())
    expect(await screen.findByText('Analizando documento...')).toBeTruthy()
    release()
    expect(await screen.findByText(/Documento analizado/)).toBeTruthy()
    for (const name of ['Ver PDF', 'Volver a analizar']) expect(screen.getByRole('button', { name: new RegExp(name) })).toBeTruthy()
    expect(screen.getByLabelText('Reemplazar')).toBeTruthy()

    const review = screen.getByRole('region', { name: 'Información detectada' })
    expect((within(review).getByLabelText('Número OT') as HTMLInputElement).value).toBe('2026-0133')
    expect((within(review).getByLabelText('Lugar de entrega') as HTMLInputElement).value).toBe('TOP SOLUTION')
    expect(within(review).getAllByText('Revisar este dato')[0]).toBeTruthy()
    expect((within(review).getByLabelText('Peso acero kg') as HTMLInputElement).value).toBe('')
    expect((within(review).getByLabelText('Accesorios') as HTMLSelectElement).value).toBe('no')
    expect(screen.queryByLabelText('Código OT')).toBeNull()
    expect(screen.queryByLabelText('Cliente')).toBeNull()
    expect(screen.queryByLabelText('Estructura / descripción')).toBeNull()
    expect(field('Inicio de fabricación').value).toBe('')
    await actor.type(field('Inicio de fabricación'), '2026-09-14')
    await actor.type(field('Término de fabricación'), '2026-09-18')

    const delivery = within(review).getByLabelText('Lugar de entrega')
    await actor.clear(delivery)
    await actor.type(delivery, 'ALMACEN LURIN')
    await actor.selectOptions(within(review).getByLabelText('Pintura'), '')
    await actor.type(within(review).getByLabelText('Peso acero kg'), '850.5')
    await actor.click(screen.getByRole('button', { name: 'Confirmar documento y crear OT' }))

    await waitFor(() => expect(sent.some((call) => call.method === 'POST' && call.url.endsWith('/api/v1/orders'))).toBe(true))
    const body = sent.find((call) => call.url.endsWith('/api/v1/orders'))?.body as Record<string, unknown>
    const documento = body.documento_origen as { analisis_id: string; datos: OriginDocumentData }
    expect(documento.analisis_id).toBe('analisis-1')
    expect(documento.datos.lugar_entrega).toBe('ALMACEN LURIN')
    expect(documento.datos.caracteristicas.pintura).toBeNull()
    expect(documento.datos.caracteristicas.accesorios).toBe(false)
    expect(documento.datos.peso_acero_kg).toBe('850.5')
    expect(documento.datos.peso_perneria_kg).toBeNull()
    expect(body.doc_tipo).toBeUndefined()
    expect(body.ot).toBe('2026-0133')
    expect(body.cliente).toBe('MORA HOUSE CONSTRUCTOR S.A.C.')
    expect(body.descripcion).toBe(proposal.suministro)
    expect(body.fecha_iniciado).toBe('2026-09-14')
    expect(body.fecha_termino).toBe('2026-09-18')
    expect(await screen.findByText('Detalle')).toBeTruthy()
  })

  it('un PDF sin texto pide completar a mano y deja los campos vacíos para hacerlo', async () => {
    const { release } = stubFetch(analysis({
      estado: 'SIN_TEXTO',
      aviso: 'No se pudo extraer automáticamente la información. Completa los datos manualmente.',
      revisar: [],
      propuesta: {
        ...proposal, doc_tipo: null, doc_numero: null, doc_fecha_emision: null, cliente_documental: null,
        cantidad: null, suministro: null, lugar_entrega: null, area_responsable: null,
        doc_fecha_inicio: null, doc_fecha_termino: null,
        caracteristicas: { tratamiento: null, accesorios: null, perneria: null, plantilla: null, pintura: null, sistema: null, montaje: null, transporte: null },
        sub_ot: [],
      },
    }))
    const actor = renderCreate()

    await actor.upload(field('Seleccionar PDF'), pdf())
    release()

    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo extraer automáticamente la información. Completa los datos manualmente.')
    const review = screen.getByRole('region', { name: 'Información detectada' })
    expect((within(review).getByLabelText('Número OT') as HTMLInputElement).value).toBe('')
    expect((within(review).getByLabelText('Montaje') as HTMLSelectElement).value).toBe('')
  })

  it('sin documento se crea como hasta ahora, sin documento_origen', async () => {
    const { sent } = stubFetch(analysis())
    const actor = renderCreate()

    await actor.click(screen.getByRole('button', { name: 'Crear OT sin documento' }))
    await actor.type(field('Código OT'), '2026-0140')
    await actor.type(field('Cliente'), 'CENS')
    await actor.type(field('Inicio de fabricación'), '2026-09-14')
    await actor.type(field('Término de fabricación'), '2026-09-20')
    await actor.type(field('Número'), 'OT-0140')
    await actor.click(screen.getByRole('button', { name: 'Crear OT' }))

    await waitFor(() => expect(sent.length).toBe(1))
    const body = sent[0].body as Record<string, unknown>
    expect(body.doc_numero).toBe('OT-0140')
    expect(body.documento_origen).toBeUndefined()
  })
})

describe('Editar OT con un PDF cargado después', () => {
  it('compara con la OT, conserva lo existente y sólo cambia lo que se elige', async () => {
    const existing = {
      ...createdOrder,
      origin: {
        ot_id: 9, fecha_creacion_ot: null, fecha_creacion_estimada: false,
        doc_tipo: null, doc_numero: null, doc_fecha_emision: null,
        comp_termino_original: '2026-09-20', comp_termino_incierto: false,
        area_responsable: 'LOGISTICA', lugar_entrega: 'TOP SOLUTION', documento_id: null,
      },
    }
    const actual: OriginDocumentData = {
      ...proposal, doc_tipo: null, doc_numero: null, doc_fecha_emision: null, cliente_documental: null,
      cantidad: null, suministro: null, area_responsable: 'LOGISTICA', doc_fecha_inicio: null,
      doc_fecha_termino: '2026-09-20',
      caracteristicas: { tratamiento: null, accesorios: null, perneria: null, plantilla: null, pintura: null, sistema: null, montaje: null, transporte: null },
      sub_ot: [],
    }
    const { sent, release } = stubFetch(analysis({
      order_id: 9,
      actual,
      comparacion: [
        { campo: 'area_responsable', etiqueta: 'Área responsable', actual: 'LOGISTICA', detectado: 'PRODUCCION', estado: 'DIFERENTE' },
        { campo: 'doc_fecha_termino', etiqueta: 'Término documental', actual: '2026-09-20', detectado: '2026-09-13', estado: 'DIFERENTE' },
        { campo: 'doc_numero', etiqueta: 'Número', actual: null, detectado: '2026-0133', estado: 'NUEVO' },
      ],
    }), existing)
    render(
      <DataMemoryRouter initialEntries={['/orders/9/edit']}>
        <Routes>
          <Route path="/orders/:orderId/edit" element={<OrderFormPage mode="edit" />} />
          <Route path="/orders/:orderId" element={<p>Detalle</p>} />
        </Routes>
      </DataMemoryRouter>,
    )
    const actor = userEvent.setup({ delay: null })
    await waitFor(() => expect(field('Término de fabricación').value).toBe('2026-09-13'))

    await actor.upload(field('Seleccionar PDF'), pdf())
    release()
    const review = await screen.findByRole('region', { name: 'Información detectada' })

    expect(within(review).getByText(/Hay 2 diferencias con la OT/)).toBeTruthy()
    const area = within(review).getByLabelText('Área responsable') as HTMLInputElement
    expect(area.value).toBe('LOGISTICA')
    expect((within(review).getByLabelText('Número OT') as HTMLInputElement).value).toBe('2026-0133')
    expect((within(review).getByLabelText('Fecha término documental') as HTMLInputElement).disabled).toBe(true)
    expect(within(review).getByText(/El término original de la OT no se modifica/)).toBeTruthy()

    await actor.click(within(review).getByRole('button', { name: 'Usar documento' }))
    expect(area.value).toBe('PRODUCCION')
    await actor.click(within(review).getByRole('button', { name: 'Mantener valor de la OT' }))
    expect(area.value).toBe('LOGISTICA')

    await actor.click(screen.getByRole('button', { name: 'Confirmar documento y guardar' }))
    await waitFor(() => expect(sent.some((call) => call.method === 'PATCH')).toBe(true))
    const upload = sent.find((call) => call.url.endsWith('/analyses'))?.body as Record<string, unknown>
    expect(upload.order_id).toBe('9')
    const body = sent.find((call) => call.method === 'PATCH')?.body as Record<string, unknown>
    const datos = (body.documento_origen as { datos: OriginDocumentData }).datos
    expect(datos.area_responsable).toBe('LOGISTICA')
    expect(datos.doc_numero).toBe('2026-0133')
  })
})

describe('Documento de origen en el detalle de la OT', () => {
  it('muestra lo confirmado y distingue «sin informar» de NO, sin rastro del PDF que ya no se conserva', () => {
    render(<OrderOriginSection
      origin={{
        ot_id: 9, fecha_creacion_ot: null, fecha_creacion_estimada: false,
        doc_tipo: 'ORDEN DE TRABAJO', doc_numero: '2026-0133', doc_fecha_emision: '2026-09-11',
        comp_termino_original: '2026-09-13', comp_termino_incierto: false,
        area_responsable: 'PRODUCCION', lugar_entrega: 'TOP SOLUTION', documento_id: null,
        cliente_documental: 'MORA HOUSE CONSTRUCTOR S.A.C.', suministro: 'ADECUACION EN POSTES',
        doc_fecha_inicio: '2026-09-11', doc_fecha_termino: '2026-09-13',
        caracteristicas: { ...features, pintura: null },
        peso_acero_kg: 850.5, peso_perneria_kg: null,
        sub_ot: [{ numero: '2026-0133-1', descripcion: 'POSTES', cantidad: 1 }, { numero: '2026-0133-2', descripcion: 'BASES', cantidad: 4 }],
        documento: null,
        documento_cargado_por: 'Producción Oficina',
        documento_cargado_en: '2026-09-13T15:00:00Z',
      }}
    />)

    const section = screen.getByRole('region', { name: 'Documento de origen' })
    for (const text of ['ORDEN DE TRABAJO', '11/09/2026', 'MORA HOUSE CONSTRUCTOR S.A.C.', 'TOP SOLUTION', 'PRODUCCION', '2026-0133-2']) {
      expect(section.textContent).toContain(text)
    }
    const pintura = within(section).getByText('Pintura').closest('li') as HTMLElement
    const accesorios = within(section).getByText('Accesorios').closest('li') as HTMLElement
    expect(pintura.textContent).toContain('Sin informar')
    expect(accesorios.textContent).toContain('No')
    expect(section.textContent).toMatch(/Peso acero850[,.]5 kg/)
    expect(section.textContent).toContain('Peso pernería—')

    expect(within(section).queryByRole('button', { name: 'Ver PDF' })).toBeNull()
    expect(section.textContent).not.toContain('Sin archivo cargado')
    expect(section.textContent).not.toContain('No se ha cargado el documento que originó la OT.')
  })
})
