// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { AppMenu, NAV_GROUPS, visibleGroups } from './AppSidebar'
import type { CurrentUser } from '../../shared/types'

/**
 * Permisos de visibilidad por módulo, tal como los define la matriz de acceso
 * del proyecto y `utils/rbac_catalog.MODULE_CATALOG` en el backend.
 */
const VER = {
  dashboard: 'dashboard.view',
  orders: 'ot.view',
  seguimiento: 'production.tracking.view',
  produccionPorOt: 'production.order.view',
  planeamiento: 'planning.view',
  personal: 'users.manage',
  almacen: 'warehouse.view',
  requerimientos: 'requirements.view',
  reportes: 'reports.view',
  administracion: 'users.manage',
}

/** Los módulos que la matriz concede a cada rol. */
const MATRIZ: Record<string, string[]> = {
  administrador_sistema: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt, VER.planeamiento,
    VER.personal, VER.almacen, VER.reportes, VER.requerimientos,
  ],
  comercial: [VER.dashboard, VER.orders, VER.reportes],
  logistica: [VER.dashboard, VER.orders, VER.requerimientos],
  produccion_oficina: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt,
    VER.requerimientos,
  ],
  produccion_planta: [VER.orders],
}

function user(role: string): CurrentUser {
  return {
    id: 1,
    display_name: 'Usuario de prueba',
    roles: [role],
    permissions: MATRIZ[role],
  }
}

function renderMenu(role: string) {
  return render(
    <MemoryRouter initialEntries={['/orders']}>
      <AppMenu user={user(role)} onNavigate={() => undefined} />
    </MemoryRouter>,
  )
}

function modulesOf(role: string): string[] {
  return visibleGroups(user(role)).flatMap((group) => group.items.map((item) => item.label))
}

function groupsOf(role: string): string[] {
  return visibleGroups(user(role)).map((group) => group.label)
}

afterEach(cleanup)


describe('Estructura del menú', () => {
  it('agrupa los nueve módulos en Operaciones, Recursos y Gestión', () => {
    expect(NAV_GROUPS.map((group) => group.label))
      .toEqual(['Operaciones', 'Recursos', 'Gestión'])
    expect(NAV_GROUPS.flatMap((group) => group.items.map((item) => item.label))).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Seguimiento / Producción',
      'Planeamiento',
      'Personal de Producción', 'Almacén', 'Requerimientos',
      'Reportes', 'Administración',
    ])
  })

  it('cada módulo declara el permiso que lo hace visible', () => {
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        expect(item.permission).toMatch(/^[a-z_]+(\.[a-z_]+)+$/)
        expect(item.description.length).toBeGreaterThan(10)
      }
    }
  })
})


describe('Visibilidad por rol', () => {
  it('Administrador del sistema ve los tres grupos y los nueve módulos', () => {
    expect(groupsOf('administrador_sistema')).toEqual(['Operaciones', 'Recursos', 'Gestión'])
    expect(modulesOf('administrador_sistema')).toHaveLength(9)
  })

  it('no ofrece Producción por OT como módulo propio del menú', () => {
    // Producción por OT es el nivel interno de Seguimiento, no un módulo: el
    // menú global no puede mostrar dos entradas de producción.
    expect(modulesOf('administrador_sistema')).not.toContain('Producción por OT')
    expect(modulesOf('administrador_sistema').filter((label) => /Producción/.test(label)))
      .toEqual(['Seguimiento / Producción', 'Personal de Producción'])
  })

  it('Comercial ve Operaciones y Reportes, sin Recursos', () => {
    expect(groupsOf('comercial')).toEqual(['Operaciones', 'Gestión'])
    expect(modulesOf('comercial')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Reportes',
    ])
  })

  it('Logística ve Requerimientos dentro de Recursos, sin Almacén ni Reportes', () => {
    expect(groupsOf('logistica')).toEqual(['Operaciones', 'Recursos'])
    expect(modulesOf('logistica')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Requerimientos',
    ])
  })

  it('Producción Oficina ve Seguimiento / Producción y Requerimientos', () => {
    expect(groupsOf('produccion_oficina')).toEqual(['Operaciones', 'Recursos'])
    expect(modulesOf('produccion_oficina')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Seguimiento / Producción',
      'Requerimientos',
    ])
  })

  it('Producción Planta sólo ve Órdenes de trabajo', () => {
    // Un grupo sin ningún módulo permitido no se dibuja.
    expect(groupsOf('produccion_planta')).toEqual(['Operaciones'])
    expect(modulesOf('produccion_planta')).toEqual(['Órdenes de trabajo'])
  })

  it('no dibuja el grupo vacío en el marcado, no sólo en los datos', () => {
    renderMenu('produccion_planta')
    expect(screen.getByRole('button', { name: /Operaciones/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Recursos/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Gestión/ })).toBeNull()
  })
})


describe('Comportamiento del desplegable', () => {
  it('abre el grupo al pulsarlo y muestra sus módulos', async () => {
    const actor = userEvent.setup()
    renderMenu('produccion_oficina')

    const trigger = screen.getByRole('button', { name: /Recursos/ })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    await actor.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    const panel = screen.getByRole('group', { name: 'Recursos' })
    expect(within(panel).getByRole('link', { name: /Requerimientos/ }).getAttribute('href'))
      .toBe('/requirements')
    // Producción Oficina no tiene Personal ni Almacén: el grupo existe, pero
    // sólo con lo permitido.
    expect(within(panel).queryByRole('link', { name: /Personal/ })).toBeNull()
    expect(within(panel).queryByRole('link', { name: /Almacén/ })).toBeNull()
  })

  it('Escape cierra el desplegable', async () => {
    const actor = userEvent.setup()
    renderMenu('administrador_sistema')

    const trigger = screen.getByRole('button', { name: /Gestión/ })
    await actor.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    await actor.keyboard('{Escape}')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('marca el grupo que contiene la ruta actual', () => {
    render(
      <MemoryRouter initialEntries={['/production/orders/2026-0010']}>
        <AppMenu user={user('produccion_oficina')} onNavigate={() => undefined} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: /Operaciones/ }).className).toContain('is-active')
    expect(screen.getByRole('button', { name: /Recursos/ }).className).not.toContain('is-active')
  })
})


describe('Item activo dentro de Producción', () => {
  function renderAt(path: string) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AppMenu user={user('administrador_sistema')} onNavigate={() => undefined} />
      </MemoryRouter>,
    )
  }

  async function activeModules(path: string): Promise<string[]> {
    const actor = userEvent.setup()
    renderAt(path)
    await actor.click(screen.getByRole('button', { name: /Operaciones/ }))
    return Array.from(document.querySelectorAll('.nav-module.is-active'))
      .map((node) => node.querySelector('strong')?.textContent || '')
  }

  it('marca sólo Seguimiento / Producción en el listado', async () => {
    expect(await activeModules('/production')).toEqual(['Seguimiento / Producción'])
  })

  it('marca sólo Seguimiento / Producción dentro de una OT de producción', async () => {
    expect(await activeModules('/production/orders/2026-0098'))
      .toEqual(['Seguimiento / Producción'])
  })
})
