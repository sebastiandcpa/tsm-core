// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { ProgressPhotoEditor } from './WrittenContentEditors'
import { useWrittenReportDraft } from './useWrittenReportDraft'
import { newWrittenReport, writtenDraftKey, type WrittenReportKind } from './writtenReport'

const order = { id: 184, number: '2026-0184', client: 'Cliente Andino', description: 'Torres' }
const fullSource = '/reporte/api/fotos/184/drive/pieza?size=full'

function Editor({ kind }: { kind: WrittenReportKind }) {
  return <ProgressPhotoEditor draft={useWrittenReportDraft(order, kind)} />
}

function backend() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true, fotos: [
    { id: 'drive-a', nombre: 'pieza.jpg', thumbnail: '/miniatura.jpg', imagen: fullSource },
  ] }), { headers: { 'content-type': 'application/json' } })))
}

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it.each(['weekly', 'evidence', 'progress'] as const)('amplía la fotografía completa en %s y regresa sin modificar el borrador', async kind => {
  backend()
  const actor = userEvent.setup()
  const view = render(<Editor kind={kind} />)
  await actor.click(await screen.findByRole('button', { name: 'pieza.jpg' }))
  await actor.click(screen.getByRole('button', { name: 'Listo' }))
  fireEvent.change(screen.getByLabelText('Título de la foto 1'), { target: { value: 'Ángulos preparados' } })
  fireEvent.change(screen.getByLabelText('Descripción de la foto 1'), { target: { value: 'Perforación de las piezas.' } })
  const before = localStorage.getItem(writtenDraftKey(order.id, kind))
  const trigger = screen.getByRole('button', { name: 'Ampliar foto' })
  await actor.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Ángulos preparados' })
  expect(view.container.contains(dialog)).toBe(false)
  expect(document.body.style.overflow).toBe('hidden')
  const image = within(dialog).getByRole('img', { name: 'Ángulos preparados' })
  expect(image.getAttribute('src')).toBe(fullSource)
  fireEvent.load(image)
  expect(within(dialog).queryByRole('status')).toBeNull()
  await actor.tab()
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cerrar' }))
  await actor.tab()
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cerrar' }))
  await actor.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(document.body.style.overflow).toBe('')
  expect(localStorage.getItem(writtenDraftKey(order.id, kind))).toBe(before)
  expect((screen.getByLabelText('Descripción de la foto 1') as HTMLTextAreaElement).value).toBe('Perforación de las piezas.')
  await actor.click(screen.getByRole('button', { name: 'Ampliar pieza.jpg' }))
  await actor.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('muestra la copia editada y permite reintentar una carga fallida sin restaurar el original', async () => {
  backend()
  const actor = userEvent.setup()
  const editedSource = 'data:image/jpeg;base64,ZWRpdGFkYQ=='
  localStorage.setItem(writtenDraftKey(order.id, 'evidence'), JSON.stringify({ version: 1, report: {
    ...newWrittenReport(order), photos: [{ id: 'local_1', name: 'editada.jpg', title: 'Foto recortada', description: 'Detalle', dataUri: 'data:image/jpeg;base64,b3JpZ2luYWw=', editedDataUri: editedSource }],
  } }))
  render(<Editor kind="evidence" />)
  await actor.click(screen.getByRole('button', { name: 'Ampliar foto' }))
  const dialog = screen.getByRole('dialog', { name: 'Foto recortada' })
  expect(within(dialog).getByRole('img').getAttribute('src')).toBe(editedSource)
  fireEvent.error(within(dialog).getByRole('img'))
  expect(within(dialog).getByRole('alert').textContent).toContain('No se pudo cargar')
  await actor.click(within(dialog).getByRole('button', { name: 'Reintentar' }))
  const retryImage = within(dialog).getByRole('img')
  expect(retryImage.getAttribute('src')).toBe(editedSource)
  fireEvent.load(retryImage)
  await actor.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
  expect(JSON.parse(localStorage.getItem(writtenDraftKey(order.id, 'evidence'))!).report.photos[0].editedDataUri).toBe(editedSource)
})
