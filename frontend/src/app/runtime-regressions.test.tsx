// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppMenu } from './layouts/AppSidebar'
import { AppShell } from './layouts/AppShell'
import { OrdersPage } from '../features/orders/OrdersPage'
import { ProductionRouteRibbon } from '../features/production/components/ProductionRouteStrip'
import { PackingListRail } from '../features/production/components/PackingListRail'
import { SessionProvider, hasCapability } from '../shared/session'
import type { CurrentUser } from '../shared/types'

const adminPermissions = [
  'dashboard.view',
  'ot.view', 'ot.create', 'ot.edit', 'ot.archive', 'users.manage',
  'production.personnel.rate.manage',
]
const officePermissions = [
  'dashboard.view',
  'ot.view', 'production.view', 'production.tracking.view', 'production.edit', 'production.process.edit',
]

function user(roles: string[], permissions: string[]): CurrentUser {
  return { id: 1, display_name: 'Usuario de prueba', roles, permissions }
}

function menuText(currentUser: CurrentUser) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={['/orders']}><AppMenu user={currentUser} onNavigate={() => undefined} /></MemoryRouter>)
}

function packingRail(currentUser: CurrentUser) {
  return renderToStaticMarkup(<PackingListRail items={[]} activeId={null} onSelect={() => undefined}
    canManage={hasCapability(currentUser, 'production.edit')} onManage={() => undefined} />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('capability union regression', () => {
  it('keeps administrator-only and production-office-only surfaces separate', () => {
    const admin = user(['administrador_sistema'], adminPermissions)
    const office = user(['produccion_oficina'], officePermissions)
    const adminMenu = menuText(admin)
    const officeMenu = menuText(office)

    expect(hasCapability(admin, 'ot.create')).toBe(true)
    expect(hasCapability(admin, 'ot.edit')).toBe(true)
    expect(hasCapability(admin, 'production.personnel.rate.manage')).toBe(true)
    expect(hasCapability(admin, 'production.labor_cost.view')).toBe(false)
    expect(adminMenu).toContain('Personal de Producción')
    expect(adminMenu).toContain('Administración')
    // El menú agrupado sólo dibuja los grupos que tienen algún módulo
    // permitido: sin Almacén ni Requerimientos, Materiales no se dibuja;
    // Producción no aparece como enlace directo porque este admin de prueba
    // no tiene production.tracking.view.
    expect(adminMenu).toContain('Personal')
    expect(adminMenu).toContain('Gestión')
    expect(adminMenu).not.toContain('Materiales')
    expect(adminMenu).not.toContain('href="/production"')
    expect(packingRail(admin)).not.toContain('Gestionar')
    expect(hasCapability(admin, 'production.edit')).toBe(false)
    expect(hasCapability(admin, 'warehouse.view')).toBe(false)
    expect(hasCapability(admin, 'reports.generate')).toBe(false)
    expect(adminMenu).not.toContain('Almacén')
    expect(adminMenu).not.toContain('Reportes')

    expect(officeMenu).toContain('href="/production"')
    expect(packingRail(office)).toContain('Gestionar')
    expect(hasCapability(office, 'ot.create')).toBe(false)
    expect(hasCapability(office, 'ot.edit')).toBe(false)
    expect(hasCapability(office, 'warehouse.view')).toBe(false)
    expect(hasCapability(office, 'reports.generate')).toBe(false)
    expect(officeMenu).not.toContain('Personal de Producción')
    expect(officeMenu).not.toContain('Administración')
  })

  it('uses the union for administrator plus production office', () => {
    const combined = user(
      ['administrador_sistema', 'produccion_oficina'],
      [...new Set([...adminPermissions, ...officePermissions])],
    )
    const menu = menuText(combined)
    expect(hasCapability(combined, 'ot.create')).toBe(true)
    expect(hasCapability(combined, 'ot.edit')).toBe(true)
    expect(menu).toContain('Personal de Producción')
    expect(menu).toContain('Administración')
    expect(menu).toContain('href="/production"')
    expect(packingRail(combined)).toContain('Gestionar')
    expect(hasCapability(combined, 'warehouse.view')).toBe(false)
    expect(hasCapability(combined, 'reports.generate')).toBe(false)
    expect(hasCapability(combined, 'production.labor_cost.view')).toBe(false)
    expect(menu).not.toContain('Almacén')
    expect(menu).not.toContain('Reportes')
  })
})

describe('React OT navigation regression', () => {
  it('clicks Nueva OT into the internal React route with no legacy request', async () => {
    const admin = user(['administrador_sistema'], adminPermissions)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ data: [], meta: { page: 1, page_size: 25, total: 0, total_pages: 0 }, summary: null }),
    })
    vi.stubGlobal('fetch', fetchMock)
    function CurrentPath() { return <output aria-label="ruta actual">{useLocation().pathname}</output> }

    render(<MemoryRouter initialEntries={['/orders']}><SessionProvider user={admin}><OrdersPage /><CurrentPath /></SessionProvider></MemoryRouter>)
    const createLink = screen.getByRole('link', { name: '+ Nueva OT' })
    expect(createLink.getAttribute('href')).toBe('/orders/new')
    await userEvent.click(createLink)
    expect(screen.getByLabelText('ruta actual').textContent).toBe('/orders/new')
    expect(fetchMock.mock.calls.every(([url]) => !String(url).includes('/catalogo-ot'))).toBe(true)
  })

  it('links a catalog row to the canonical OT URL, not to its database id', async () => {
    const admin = user(['administrador_sistema'], adminPermissions)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        data: [{
          id: 90, number: '2026-0010', client: 'TELRAD', description: 'Estructuras',
          status: 'Terminado', dates: { start: '2026-02-06', end: null },
          progress: { production: 0, warehouse: 0 },
        }],
        meta: { page: 1, page_size: 25, total: 1, total_pages: 1 },
        summary: null,
      }),
    }))

    render(<MemoryRouter initialEntries={['/orders']}><SessionProvider user={admin}><OrdersPage /></SessionProvider></MemoryRouter>)

    const link = await screen.findByRole('link', { name: /2026-0010/ })
    expect(link.getAttribute('href')).toBe('/orders/2026-0010')
    // El id interno (90) no debe aparecer en ninguna URL de la tabla.
    expect(link.getAttribute('href')).not.toContain('90')
  })

  it('leads the production OT header with the title and no icon', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/features/orders/OrderDomainPage.tsx'), 'utf8')
    const production = source.slice(source.indexOf('production: {'), source.indexOf('warehouse: {'))
    const warehouse = source.slice(source.indexOf('warehouse: {'))

    expect(production).toContain("title: 'Edición de fabricación'")
    expect(production).not.toContain('icon:')
    // Almacén keeps its glyph, so the header has to render one conditionally.
    expect(warehouse).toContain("icon: 'warehouse'")
    expect(source).toContain('{config.icon && <Icon name={config.icon} />}')
  })

  it('keeps edit inside the React route and REST mutation', () => {
    const workspaceSource = readFileSync(resolve(process.cwd(), 'src/features/orders/OrderWorkspacePage.tsx'), 'utf8')
    const apiSource = readFileSync(resolve(process.cwd(), 'src/features/orders/api.ts'), 'utf8')
    // La URL pública de una OT es su número, no la clave interna.
    expect(workspaceSource).toContain('to={orderEditPath(order.number)}')
    expect(workspaceSource).not.toContain('`/orders/${order.id}')
    expect(workspaceSource).not.toContain('/catalogo-ot')
    expect(apiSource).toContain('patchJson')
    expect(apiSource).toContain('`/api/v1/orders/${orderId}`')
  })
})

describe('production route ribbon honesty', () => {
  it('prints a configured total but never the empty one of a migrated OT', () => {
    const legacy = renderToStaticMarkup(<ProductionRouteRibbon
      routeLabel="Fabricación pintada" state="LEGACY" totalWeight={0}
      steps={[{ code: 'hab', name: 'Habilitado', weight: null }]} />)
    const manual = renderToStaticMarkup(<ProductionRouteRibbon
      routeLabel="Ruta manual" state="ACTIVE" totalWeight={100}
      steps={[{ code: 'hab', name: 'Habilitado', weight: 100 }]} />)

    expect(legacy).toContain('Heredada')
    expect(legacy).not.toContain('0.00%')
    expect(manual).toContain('100.00%')
  })
})

describe('AppShell brand header', () => {
  it('renders light and dark logo assets without duplicate branding', () => {
    const admin = user(['administrador_sistema'], adminPermissions)
    const { container } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppShell user={admin}><div>content</div></AppShell>
      </MemoryRouter>
    )

    // La marca dejó de ser un rótulo y pasó a ser el enlace al inicio, así que
    // ya no lleva role="img": su nombre accesible describe el destino.
    const brand = container.querySelector('.appbar__brand')
    expect(brand).not.toBeNull()
    expect(brand?.tagName).toBe('A')
    expect(brand?.getAttribute('href')).toBe('/dashboard')
    expect(brand?.getAttribute('aria-label')).toBe('TSM Core · Ir a Dashboard')
    expect(brand?.textContent).toBe('')

    // Antes había dos <img>, una oculta por CSS, y el navegador descargaba las
    // dos variantes en cada carga para mostrar una. Ahora AppShell elige el
    // origen según el tema y sólo una marca llega al DOM.
    const logos = container.querySelectorAll('img.appbar__logo')
    expect(logos).toHaveLength(1)

    const logo = logos[0] as HTMLImageElement
    expect(logo.getAttribute('src')).toContain('tsm-core-logo-light')
    expect(logo.className).toContain('appbar__logo--light')
    expect(logo.getAttribute('alt')).toBe('')
    expect(container.querySelector('.appbar__logo--dark')).toBeNull()
    expect(container.querySelector('.appbar__brand-desc')).toBeNull()
  })
})
