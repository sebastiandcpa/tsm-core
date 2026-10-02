// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { SessionProvider } from '../../shared/session'
import { AppShell } from '../../app/layouts/AppShell'
import { RequirementDetailPage } from './RequirementDetailPage'
import { RequirementsPage } from './RequirementsPage'
import type { Requirement } from './types'

/**
 * La cadena de la que depende el alto de la pantalla.
 *
 * El tope que evita el desplazamiento sobrante se aplica con
 * `.app-main:has(> .requirement-detail-page)`: si alguien envuelve la página en
 * otro elemento, el selector deja de coincidir y la página vuelve a crecer sin
 * que ninguna prueba de comportamiento se entere. Esto lo fija.
 *
 * Con `DOM_SNAPSHOT_OUT` vuelca además el DOM real a un archivo, que es como se
 * mide el alto en un navegador de verdad en lugar de sobre una maqueta escrita
 * a mano.
 */

const OUT = process.env.DOM_SNAPSHOT_OUT || ''

function detail(count: number): Requirement {
  return {
    id: 1, numero: '2609111558', fecha: '2026-09-11', tipo: 'COMPRA',
    ot_id: null, ot_numero: null, centro_costo: 'CCO-002', centro_costo_area: 'PRODUCCIÓN',
    referencia_tipo: 'CENTRO_COSTO', referencia_codigo: 'CCO-002',
    solicitante_id: 7, solicitante_nombre: 'Sebastian DC',
    observaciones: null, estado: 'PENDIENTE', total_detalles: count, version: null,
    resumen: '', detalles: Array.from({ length: count }, (_, index) => ({
      id: index + 1, nombre: `PRODUCTO ${index + 1}`, descripcion: null,
      cantidad: 12, unidad: 'UND', estatus: 'PENDIENTE' as const,
    })),
  }
}

function json(body: unknown): Response {
  return {
    ok: true, status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

describe('Alto de la pantalla de requerimientos', () => {
  it('sólo la tabla cede altura: la cabecera y la franja no se comprimen', () => {
    // jsdom no calcula alturas, así que lo que se fija aquí es la regla: en una
    // columna flexible todos los hijos se encogen por omisión, y eso aplastaba
    // la cabecera y la franja de datos al acotar el alto de la página.
    const css = readFileSync('src/features/requirements/requirements.css', 'utf8')
    const guard = css.slice(css.indexOf('.requirements-page > *'), css.indexOf('.requirements-page > *') + 200)
    for (const selector of [
      '.requirements-page > *',
      '.requirement-detail-page > *',
      '.requirement-form-page > form.page-stack > *',
    ]) {
      expect(guard).toContain(selector)
    }
    expect(guard).toContain('flex-shrink: 0;')
    // Y el panel de la tabla es la excepción declarada.
    expect(css).toContain('.requirement-detail-page > .requirement-detail-list,')
    expect(css).toMatch(/\.data-table-scroll \{[^}]*flex-shrink: 1;/s)
  })

  it('el listado también cuelga directamente del área principal', async () => {
    const rows = Array.from({ length: 25 }, (_, index) => ({
      id: index + 1, numero: `26091115${index}`, fecha: '2026-09-11', tipo: 'COMPRA' as const,
      ot_id: null, ot_numero: null, centro_costo: 'CCO-002', centro_costo_area: 'PRODUCCIÓN',
      referencia_tipo: 'CENTRO_COSTO' as const, referencia_codigo: 'CCO-002',
      solicitante_id: 7, solicitante_nombre: 'Sebastian DC', observaciones: null,
      estado: 'PENDIENTE', total_detalles: 13, resumen: 'Alicate de presión (+12)', version: null,
    }))
    vi.stubGlobal('fetch', vi.fn(async () => json({
      data: rows, meta: { page: 1, page_size: 25, total: 60, total_pages: 3 },
    })))
    const user = {
      id: 7, display_name: 'Sebastian DC', roles: ['administrador_sistema'],
      permissions: ['requirements.view', 'requirements.create'],
    }

    render(
      <SessionProvider user={user}>
        <MemoryRouter initialEntries={['/requirements']}>
          <AppShell user={user}>
            <Routes>
              <Route path="/requirements" element={<RequirementsPage />} />
            </Routes>
          </AppShell>
        </MemoryRouter>
      </SessionProvider>,
    )

    await screen.findByRole('heading', { name: 'Requerimientos' })
    expect(document.querySelector('.app-main > .requirements-page')).toBeTruthy()
    const out = process.env.DOM_SNAPSHOT_LIST_OUT
    if (out) writeFileSync(out, document.querySelector('.app-shell')!.outerHTML, 'utf8')
  })

  it('la página es hija directa del área principal', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: detail(13) })))
    const user = {
      id: 7, display_name: 'Sebastian DC', roles: ['administrador_sistema'],
      permissions: ['requirements.view', 'requirements.edit', 'requirements.export'],
    }

    render(
      <SessionProvider user={user}>
        <MemoryRouter initialEntries={['/requirements/1']}>
          <AppShell user={user}>
            <Routes>
              <Route path="/requirements/:requirementId" element={<RequirementDetailPage />} />
            </Routes>
          </AppShell>
        </MemoryRouter>
      </SessionProvider>,
    )

    await screen.findByRole('heading', { name: '2609111558' })
    const shell = document.querySelector('.app-shell')
    expect(shell).toBeTruthy()
    // La cadena de la que depende el alto: main > página.
    expect(document.querySelector('.app-main > .requirement-detail-page')).toBeTruthy()
    if (OUT) writeFileSync(OUT, shell!.outerHTML, 'utf8')
  })
})
