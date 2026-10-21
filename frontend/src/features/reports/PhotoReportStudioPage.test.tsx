// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PhotoReportStudioPage } from './PhotoReportStudio'
import { draftKey } from './usePhotoReportDraft'

function ReturnDestination() {
  const location = useLocation()
  return <output aria-label="Destino de retorno">{location.pathname}{location.search}</output>
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('integra el cambio de tipo en la selección y en la edición, conservando el borrador', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    const body = url.endsWith('/identity')
      ? { data: { id: 126, number: '2026-0126' } }
      : url.endsWith('/api/v1/orders/126')
        ? { data: { id: 126, number: '2026-0126', client: 'CORFAMET', description: 'Monopolo galvanizado', site: null } }
        : url.includes('/reporte/api/fotos/126') ? { success: true, fotos: [] } : { data: { items: [] } }
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
  }))
  const actor = userEvent.setup()
  render(<MemoryRouter initialEntries={['/orders/2026-0126/reporte-fotografico']}>
    <Routes>
      <Route path="/orders/:orderId/reporte-fotografico" element={<PhotoReportStudioPage />} />
      <Route path="/orders/:orderId/informes" element={<ReturnDestination />} />
    </Routes>
  </MemoryRouter>)

  const chooseType = await screen.findByRole('link', { name: 'Cambiar tipo de informe' })
  expect(chooseType.closest('section')?.getAttribute('aria-labelledby')).toBe('tg-title')
  await actor.click(screen.getByRole('button', { name: /Reporte fotográfico por proceso/ }))
  const structure = screen.getByLabelText('Estructura')
  await actor.clear(structure)
  await actor.paste('Estructura del borrador')
  await actor.click(screen.getByRole('link', { name: 'Cambiar tipo de informe' }))
  expect(screen.getByLabelText('Destino de retorno').textContent).toBe('/orders/2026-0126/informes')
  expect(JSON.parse(localStorage.getItem(draftKey(126))!).structure).toBe('Estructura del borrador')
})

it.each(['2026-0126', '126'])('vuelve a Fotografías de la OT desde el reporte abierto con %s', async reference => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    const body = url.endsWith('/identity')
      ? { data: { id: 126, number: '2026-0126' } }
      : url.endsWith('/api/v1/orders/126')
        ? { data: { id: 126, number: '2026-0126', client: 'CORFAMET', description: 'Monopolo galvanizado', site: null } }
        : url.includes('/reporte/api/fotos/126')
          ? { success: true, fotos: [] }
          : { data: { items: [] } }
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
  }))
  const actor = userEvent.setup()
  render(<MemoryRouter initialEntries={[`/orders/${reference}/reporte-fotografico`]}>
    <Routes>
      <Route path="/orders/:orderId/reporte-fotografico" element={<PhotoReportStudioPage />} />
      <Route path="/orders/:orderId" element={<ReturnDestination />} />
    </Routes>
  </MemoryRouter>)

  const back = await screen.findByRole('link', { name: 'Volver a la OT' })
  expect(back.getAttribute('href')).toBe('/orders/2026-0126?section=photos')
  expect(screen.queryByRole('navigation', { name: 'Ruta' })).toBeNull()
  expect(screen.queryByRole('list', { name: 'Pasos del reporte' })).toBeNull()
  await actor.click(back)
  expect(screen.getByLabelText('Destino de retorno').textContent).toBe('/orders/2026-0126?section=photos')
})
