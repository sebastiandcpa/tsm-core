// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LaborSheets } from './LaborSheets'
import { listSheets, saveSheet, sheetRevisions, uploadSheet, type LaborSheet } from './sheetApi'
import type { LaborRoster } from './api'

vi.mock('./sheetApi', () => ({ listSheets: vi.fn(), saveSheet: vi.fn(), sheetRevisions: vi.fn(),
  uploadSheet: vi.fn(), originalSheetUrl: () => '/original.png' }))
const roster: LaborRoster = {
  personal: [{ id: 7, nombre: 'Persona de prueba', codigo_trabajador: '007', linea: 'TELECOM',
    puesto_principal: { id: 2, nombre: 'Soldador' }, puestos_secundarios: [] }],
  procesos: [{ id: 3, codigo: 'SOL', nombre: 'Soldadura' }],
  ots: [{ id: 1, ot: '2026-0132', cliente: null, descripcion: null, en_proceso: true }],
  centros_costo: [],
}
const sheet: LaborSheet = { id: 1, nombre: 'hoja.png', fecha_trabajo: '2026-10-09', origen: 'MES',
  remitente_id: 99, estado: 'RECIBIDA', version: 1, borrador: {},
  observaciones: ['Identifica al trabajador de la hoja.'], original_url: '/original.png' }

beforeEach(() => {
  vi.mocked(listSheets).mockResolvedValue({ hojas: [sheet], total: 1, next_offset: null })
  vi.mocked(saveSheet).mockImplementation(async (_, draft) => ({ ...sheet, borrador: draft, version: 2, estado: 'CON_OBSERVACIONES' }))
  vi.mocked(sheetRevisions).mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('comunica al módulo los cambios y el guardado de una hoja y limpia la protección al guardarla', async () => {
  const pending = vi.fn()
  let complete!: (value: LaborSheet) => void
  vi.mocked(saveSheet).mockReturnValue(new Promise(resolve => { complete = resolve }))
  const actor = userEvent.setup()
  render(<LaborSheets date="2026-10-09" roster={roster} canManage onClose={() => undefined} returnFocus={null} onPendingChange={pending} />)
  await actor.click(await screen.findByRole('button', { name: 'Revisar hoja.png' }))
  expect(pending).toHaveBeenLastCalledWith(false, false)
  await actor.type(screen.getByLabelText('Código escrito'), '007')
  expect(pending).toHaveBeenLastCalledWith(true, false)
  await actor.type(screen.getByLabelText('Motivo de esta revisión'), 'Transcripción revisada')
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  expect(pending).toHaveBeenLastCalledWith(true, true)
  await act(async () => complete({ ...sheet, borrador: { codigo_trabajador: '007' }, version: 2 }))
  expect(pending).toHaveBeenLastCalledWith(false, false)
})

async function open(canManage = true) {
  const actor = userEvent.setup()
  const close = vi.fn()
  render(<LaborSheets date="2026-10-09" roster={roster} canManage={canManage} onClose={close} returnFocus={null} />)
  await actor.click(await screen.findByRole('button', { name: /^(Revisar|Ver hoja) hoja.png$/ }))
  return { actor, close }
}

it('conserva código, incógnitas y fecha elegida; el puesto no completa el proceso', async () => {
  const { actor } = await open()
  await actor.selectOptions(screen.getByLabelText('Trabajador de la hoja'), '7')
  await actor.type(screen.getByLabelText('Código escrito'), '007')
  await actor.click(screen.getByRole('button', { name: 'Agregar tramo' }))
  await actor.selectOptions(screen.getByLabelText('OT o centro de costo'), '1')
  expect((screen.getByLabelText('Proceso declarado') as HTMLSelectElement).value).toBe('')
  expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('HH anotadas (si constan)') as HTMLInputElement).value).toBe('')
  await actor.type(screen.getByLabelText('Motivo de esta revisión'), 'Hay una casilla ilegible')
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  await waitFor(() => expect(saveSheet).toHaveBeenCalledTimes(1))
  const [original, draft] = vi.mocked(saveSheet).mock.calls[0]
  expect(original.fecha_trabajo).toBe('2026-10-09')
  expect(draft.codigo_trabajador).toBe('007')
  expect(draft.personal_id).toBe(7)
  expect(draft.fecha_escrita).toBeNull()
  expect(draft.filas[0]).toMatchObject({ proceso_id: null, horas_trabajadas: null, hora_inicio: null, hora_fin: null })
  expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Borrador guardado. Las horas oficiales no han cambiado.')
})

it('repetir una fotografía abre el borrador existente y muestra su versión', async () => {
  const actor = userEvent.setup()
  vi.mocked(uploadSheet).mockResolvedValue({ data: { ...sheet, version: 4 }, duplicada: true })
  render(<LaborSheets date="2026-10-09" roster={roster} canManage onClose={() => undefined} returnFocus={null} />)
  await screen.findByRole('button', { name: 'Revisar hoja.png' })
  const file = new File(['photo'], 'hoja.png', { type: 'image/png' })
  await actor.upload(screen.getByLabelText('Fotografía de la hoja'), file)
  await actor.click(screen.getByRole('button', { name: 'Recibir hoja' }))
  await waitFor(() => expect(uploadSheet).toHaveBeenCalledWith(file, '2026-10-09'))
  expect(await screen.findByText('Recibida · Versión 4')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('ya estaba recibida')
})

it('mantiene la edición al fallar y pide confirmar antes de descartarla', async () => {
  vi.mocked(saveSheet).mockRejectedValue(new Error('Otra persona cambió esta hoja.'))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const { actor, close } = await open()
  await actor.type(screen.getByLabelText('Código escrito'), '007')
  await actor.type(screen.getByLabelText('Motivo de esta revisión'), 'Corrección manual')
  await actor.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  expect((await screen.findByRole('alert')).textContent?.trim()).toBe('Otra persona cambió esta hoja.')
  expect((screen.getByLabelText('Código escrito') as HTMLInputElement).value).toBe('007')
  await actor.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(close).not.toHaveBeenCalled()
  confirm.mockRestore()
})

it('el permiso de consulta permite ver el original y bloquea edición y carga', async () => {
  const { actor } = await open(false)
  expect(screen.getByRole('link', { name: 'Abrir original en otra pestaña' }).getAttribute('href')).toBe('/original.png')
  expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull()
  expect(screen.queryByLabelText('Fotografía de la hoja')).toBeNull()
  expect((screen.getByLabelText('Código escrito').closest('fieldset') as HTMLFieldSetElement).disabled).toBe(true)
  expect(saveSheet).not.toHaveBeenCalled()
  screen.getByRole('button', { name: 'Cerrar' }).focus()
  await actor.tab({ shift: true })
  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Abrir original en otra pestaña' }))
  await actor.tab()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cerrar' }))
})

it('no permite imágenes mayores de 8 MB y mantiene el archivo para corregir', async () => {
  render(<LaborSheets date="2026-10-09" roster={roster} canManage onClose={() => undefined} returnFocus={null} />)
  await screen.findByRole('button', { name: 'Recibir hoja' })
  const file = new File(['photo'], 'hoja.png', { type: 'image/png' })
  Object.defineProperty(file, 'size', { value: 9 * 1024 * 1024 })
  fireEvent.change(screen.getByLabelText('Fotografía de la hoja'), { target: { files: [file] } })
  fireEvent.submit(screen.getByRole('button', { name: 'Recibir hoja' }).closest('form')!)
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('8 MB'))
  expect(uploadSheet).not.toHaveBeenCalled()
})
