// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { AppMenu, NAV_GROUPS, TOP_LEVEL_ITEMS, visibleGroups, visibleTopLevel } from './AppSidebar'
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
  asistencia: 'attendance.view',
  almacen: 'warehouse.view',
  requerimientos: 'requirements.view',
  reportes: 'reports.view',
  administracion: 'users.manage',
}

/** Los módulos que la matriz concede a cada rol. */
const MATRIZ: Record<string, string[]> = {
  administrador_sistema: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt, VER.planeamiento,
    VER.personal, VER.asistencia, VER.almacen, VER.reportes, VER.requerimientos,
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

function topLevelOf(role: string): string[] {
  return visibleTopLevel(user(role)).map((item) => item.label)
}

function modulesOf(role: string): string[] {
  return visibleGroups(user(role)).flatMap((group) => group.items.map((item) => item.label))
}

function groupsOf(role: string): string[] {
  return visibleGroups(user(role)).map((group) => group.label)
}

afterEach(cleanup)


describe('Estructura del menú', () => {
  it('expone Dashboard, Órdenes de trabajo, Producción y Planeamiento como enlaces directos', () => {
    expect(TOP_LEVEL_ITEMS.map((item) => item.label)).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Planeamiento',
    ])
  })

  it('mantiene el primer nivel textual y reserva iconos para destinos internos', () => {
    const { container } = renderMenu('administrador_sistema')
    expect(TOP_LEVEL_ITEMS.find((item) => item.label === 'Producción')?.icon).toBe('production')
    expect(container.querySelectorAll('.nav-toplevel svg')).toHaveLength(0)
    expect(container.querySelectorAll('.nav-group__trigger svg')).toHaveLength(2)
    expect(container.querySelectorAll('.nav-group__trigger .nav-group__chevron')).toHaveLength(2)
  })

  it('agrupa el resto de módulos en Recursos y Gestión', () => {
    expect(NAV_GROUPS.map((group) => group.label)).toEqual(['Recursos', 'Gestión'])
    expect(NAV_GROUPS.flatMap((group) => group.items.map((item) => item.label))).toEqual([
      'Personal de Producción', 'Control de asistencia', 'Tareo de producción',
      'Almacén', 'Requerimientos', 'Reportes', 'Administración',
    ])
  })

  it('cada módulo declara el permiso que lo hace visible', () => {
    for (const item of TOP_LEVEL_ITEMS) {
      expect(item.permission).toMatch(/^[a-z_]+(\.[a-z_]+)+$/)
      expect(item.description.length).toBeGreaterThan(10)
    }
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        expect(item.permission).toMatch(/^[a-z_]+(\.[a-z_]+)+$/)
        expect(item.description.length).toBeGreaterThan(10)
      }
    }
  })
})


describe('Visibilidad por rol', () => {
  it('Administrador del sistema ve los cuatro enlaces directos, los dos grupos y los seis módulos agrupados', () => {
    expect(topLevelOf('administrador_sistema')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Planeamiento',
    ])
    expect(groupsOf('administrador_sistema')).toEqual(['Recursos', 'Gestión'])
    expect(modulesOf('administrador_sistema')).toHaveLength(6)
  })

  it('no ofrece Producción por OT como módulo propio del menú', () => {
    // Producción por OT es el nivel interno de Seguimiento, no un módulo: el
    // menú global no puede mostrar dos entradas de producción.
    expect(topLevelOf('administrador_sistema')).not.toContain('Producción por OT')
    expect(modulesOf('administrador_sistema').filter((label) => /Producción/.test(label)))
      .toEqual(['Personal de Producción'])
  })

  it('Comercial ve Dashboard y Órdenes de trabajo directos y Reportes en Gestión, sin Recursos', () => {
    expect(topLevelOf('comercial')).toEqual(['Dashboard', 'Órdenes de trabajo'])
    expect(groupsOf('comercial')).toEqual(['Gestión'])
    expect(modulesOf('comercial')).toEqual(['Reportes'])
  })

  it('Logística ve Requerimientos dentro de Recursos, sin Almacén ni Reportes', () => {
    expect(topLevelOf('logistica')).toEqual(['Dashboard', 'Órdenes de trabajo'])
    expect(groupsOf('logistica')).toEqual(['Recursos'])
    expect(modulesOf('logistica')).toEqual(['Requerimientos'])
  })

  it('Producción Oficina ve Producción como enlace directo y Requerimientos en Recursos', () => {
    expect(topLevelOf('produccion_oficina')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción',
    ])
    expect(groupsOf('produccion_oficina')).toEqual(['Recursos'])
    expect(modulesOf('produccion_oficina')).toEqual(['Requerimientos'])
  })

  it('Producción Planta sólo ve Órdenes de trabajo, sin grupos', () => {
    // Un grupo sin ningún módulo permitido no se dibuja.
    expect(topLevelOf('produccion_planta')).toEqual(['Órdenes de trabajo'])
    expect(groupsOf('produccion_planta')).toEqual([])
  })

  it('no dibuja el grupo vacío en el marcado, no sólo en los datos', () => {
    renderMenu('produccion_planta')
    expect(screen.getByRole('link', { name: 'Órdenes de trabajo' })).toBeTruthy()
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

  it('marca el enlace directo de Producción como activo dentro de sus rutas', () => {
    render(
      <MemoryRouter initialEntries={['/production/orders/2026-0010']}>
        <AppMenu user={user('produccion_oficina')} onNavigate={() => undefined} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Producción' }).className).toContain('is-active')
    expect(screen.queryByRole('button', { name: /Recursos/ })?.className || '').not.toContain('is-active')
  })
})
