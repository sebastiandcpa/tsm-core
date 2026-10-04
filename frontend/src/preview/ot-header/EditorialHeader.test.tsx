// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { OrderHeaderPresentation } from '../../features/orders/OrderWorkspacePage'
import { CoverEditor, DEFAULT_HEADER_COVER, EditorialHeader, readHeaderCover, useHeaderCover } from './EditorialHeader'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })
const data: OrderHeaderPresentation = { number: '2026-0138', status: 'En Proceso', client: 'Cliente de ejemplo', description: 'Estructuras metálicas para ampliación de subestación', delivery: 'Chilca · Cañete', documentQuantity: 20, progress: 62.5, completed: 5, total: 8, lots: 2, personnel: 2, productionStart: null, dates: [{ label: 'Inicio de fabricación', value: null, source: 'Programación de fabricación' }], actions: <button>Mensajería</button> }
function Demo({ admin = true }: { admin?: boolean }) { const cover = useHeaderCover(data.number); return <EditorialHeader data={data} cover={cover} canEditPhoto={admin} /> }
function seedPhoto() { localStorage.setItem(`tsm-preview-ot-cover:${data.number}`, JSON.stringify({ ...DEFAULT_HEADER_COVER, src: 'data:image/png;base64,aW1hZ2U=', name: 'Foto de ejemplo.png' })) }

it('only the administrator gets the photo editor; existing data and actions remain readable', () => {
  render(<Demo admin={false} />)
  expect(screen.queryByRole('button', { name: 'Cambiar foto' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Mensajería' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Ver datos de la OT' })).toBeNull()
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.getByRole('heading', { name: new RegExp(data.description) })).toBeTruthy()
  expect(screen.getByText('Chilca · Cañete', { selector: '.editorial-header__destination' })).toBeTruthy()
})

it('cancels a draft without changing the header, then saves and restores the framing locally without API writes', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  seedPhoto()
  const view = render(<Demo />)
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar foto' }))
  fireEvent.change(screen.getByRole('slider', { name: 'Acercamiento' }), { target: { value: '140' } })
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(readHeaderCover(data.number).zoom).toBe(100)
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cambiar foto' }))
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar foto' }))
  fireEvent.change(screen.getByRole('slider', { name: 'Posición horizontal' }), { target: { value: '70' } })
  fireEvent.change(screen.getByRole('slider', { name: 'Acercamiento' }), { target: { value: '125' } })
  await userEvent.click(screen.getByRole('button', { name: 'Guardar foto en demo' }))
  expect(readHeaderCover(data.number)).toMatchObject({ x: 70, zoom: 125 })
  expect(readHeaderCover('otra-OT')).toEqual(DEFAULT_HEADER_COVER)
  expect(screen.getByRole('status').textContent).toContain('guardados para esta OT')
  view.unmount(); render(<Demo admin={false} />)
  expect(screen.getByRole('img').getAttribute('style')).toContain('scale(1.25)')
  expect(fetch).not.toHaveBeenCalled()
})

it('removes the photo without making the order or date data disappear, and supports Escape', async () => {
  seedPhoto()
  render(<Demo />)
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar foto' }))
  await userEvent.click(screen.getByRole('button', { name: 'Quitar foto' }))
  expect(screen.getByRole('slider', { name: 'Acercamiento' }).closest('fieldset')?.disabled).toBe(true)
  await userEvent.click(screen.getByRole('button', { name: 'Guardar foto en demo' }))
  expect(screen.queryByRole('img')).toBeNull()
  expect(readHeaderCover(data.number).src).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Elegir foto de referencia' }))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Elegir foto de referencia' }))
})

it('rejects invalid or oversized uploads with recovery instructions', async () => {
  const onSave = vi.fn()
  render(<CoverEditor photo={DEFAULT_HEADER_COVER} number={data.number} onClose={vi.fn()} onSave={onSave} />)
  const input = screen.getByLabelText('Elegir imagen de mi equipo')
  fireEvent.change(input, { target: { files: [new File(['texto'], 'nota.txt', { type: 'text/plain' })] } })
  expect(screen.getByRole('alert').textContent).toContain('JPG, PNG o WebP')
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'grande.jpg', { type: 'image/jpeg' })] } })
  expect(screen.getByRole('alert').textContent).toContain('supera 2 MB')
  expect(onSave).not.toHaveBeenCalled()
})

it('does not falsely claim persistence when storage is unavailable and safely ignores malformed preferences', async () => {
  localStorage.setItem('tsm-preview-ot-cover:2026-0138', JSON.stringify({ src: 'https://unexpected.example/photo', x: -12, zoom: 800 }))
  expect(readHeaderCover(data.number)).toEqual(DEFAULT_HEADER_COVER)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded') })
  render(<Demo />)
  await userEvent.click(screen.getByRole('button', { name: 'Elegir foto de referencia' }))
  await userEvent.click(screen.getByRole('button', { name: 'Guardar foto en demo' }))
  expect(screen.getByRole('status').textContent).toContain('se perderá al recargar')
})
