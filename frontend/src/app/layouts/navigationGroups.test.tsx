// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { ALL_MODULES, AppMenu, ERP_PENDING_ITEMS, NAV_GROUPS, NAV_ITEMS, TOP_LEVEL_ITEMS, canAccessModule, moduleDescription, navTrail, visibleGroups, visibleTopLevel } from './AppSidebar'
import type { CurrentUser } from '../../shared/types'

const VER = {
  dashboard: 'dashboard.view',
  orders: 'ot.view',
  seguimiento: 'production.tracking.view',
  produccionPorOt: 'production.order.view',
  planeamiento: 'planning.view',
  personal: 'users.manage',
  asistencia: 'attendance.view',
  tareo: 'production.labor.view',
  fotografias: 'photos.view',
  comparacion: 'attendance.labor.compare',
  almacen: 'warehouse.view',
  requerimientos: 'requirements.view',
  reportes: 'reports.view',
  administracion: 'users.manage',
}

const MATRIZ: Record<string, string[]> = {
  administrador_sistema: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt, VER.planeamiento,
    VER.personal, VER.asistencia, VER.tareo, VER.fotografias, VER.comparacion, VER.almacen, VER.reportes,
    VER.requerimientos,
  ],
  gerencia: [VER.dashboard, VER.orders, VER.asistencia, VER.tareo, VER.fotografias],
  comercial: [VER.dashboard, VER.orders, VER.reportes],
  costos_presupuestos: [VER.dashboard, VER.orders, VER.reportes],
  logistica: [VER.dashboard, VER.orders, VER.requerimientos],
  produccion_oficina: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt,
    VER.requerimientos, VER.reportes,
  ],
  produccion_planta: [VER.seguimiento, VER.produccionPorOt],
  recursos_humanos: [VER.asistencia],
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
  it('expone los ocho módulos de planta como enlaces directos, uno al lado del otro', () => {
    expect(TOP_LEVEL_ITEMS.map((item) => item.label)).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Planeamiento', 'Tareo de producción', 'Fotografías de planta', 'Reportes', 'Administración',
    ])
  })

  it('mantiene el primer nivel textual y reserva iconos para destinos internos', () => {
    const { container } = renderMenu('administrador_sistema')
    expect(TOP_LEVEL_ITEMS.find((item) => item.label === 'Producción')?.icon).toBe('production')
    expect(container.querySelectorAll('.nav-toplevel svg')).toHaveLength(0)
    expect(container.querySelectorAll('.nav-group__trigger')).toHaveLength(0)
  })

  it('no tiene grupos desplegables', () => {
    expect(NAV_GROUPS).toEqual([])
  })

  it('saca de la barra los módulos que pasan al ERP, pero el MES los sigue sirviendo', () => {
    const pending = ERP_PENDING_ITEMS.map((item) => item.label)
    expect(pending).toEqual([
      'Personal de producción', 'Control de asistencia', 'Comparación de horas', 'Almacén', 'Requerimientos',
    ])
    const menu = NAV_ITEMS.map((item) => item.label)
    for (const label of pending) expect(menu).not.toContain(label)
    expect(ALL_MODULES.map((item) => item.label)).toEqual([...menu, ...pending])
    expect(navTrail('/attendance')).toEqual({ area: 'Pasa al ERP', module: 'Control de asistencia', to: '/attendance' })
    expect(navTrail('/warehouse/requests/7')?.module).toBe('Almacén')
    expect(moduleDescription('/requirements')).toBe('Compras y servicios pendientes por OT, con su estado')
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
  it('Administrador del sistema ve los ocho módulos', () => {
    expect(topLevelOf('administrador_sistema')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Planeamiento', 'Tareo de producción', 'Fotografías de planta', 'Reportes', 'Administración',
    ])
    expect(groupsOf('administrador_sistema')).toEqual([])
  })

  it('no ofrece Producción por OT como módulo propio del menú', () => {
    expect(topLevelOf('administrador_sistema')).not.toContain('Producción por OT')
    expect(modulesOf('administrador_sistema').filter((label) => /^Producción/.test(label))).toEqual([])
  })

  it('Comercial ve Reportes, sin Tareo de producción', () => {
    expect(topLevelOf('comercial')).toEqual(['Dashboard', 'Órdenes de trabajo', 'Reportes'])
    expect(groupsOf('comercial')).toEqual([])
  })

  it('Gerencia ve Tareo y Fotografías como enlaces directos', () => {
    expect(topLevelOf('gerencia')).toContain('Tareo de producción')
    expect(topLevelOf('gerencia')).toContain('Fotografías de planta')
    expect(modulesOf('gerencia')).toEqual([])
  })

  it('Logística se queda con OT en la barra; Requerimientos ya no está en el menú', () => {
    expect(topLevelOf('logistica')).toEqual(['Dashboard', 'Órdenes de trabajo'])
    expect(groupsOf('logistica')).toEqual([])
    expect(modulesOf('logistica')).toEqual([])
  })

  it('Producción Oficina ve Producción y Reportes', () => {
    expect(topLevelOf('produccion_oficina')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Reportes',
    ])
    expect(groupsOf('produccion_oficina')).toEqual([])
  })

  it('Producción Planta sólo llega a Producción: sin órdenes de trabajo ni tareo', () => {
    expect(topLevelOf('produccion_planta')).toEqual(['Producción'])
    expect(groupsOf('produccion_planta')).toEqual([])
    expect(modulesOf('produccion_planta')).toEqual([])
  })

  it('RR. HH. no tiene módulos de planta en la barra: su asistencia pasa al ERP', () => {
    expect(topLevelOf('recursos_humanos')).toEqual([])
    expect(groupsOf('recursos_humanos')).toEqual([])
    expect(ALL_MODULES.find((item) => canAccessModule(user('recursos_humanos'), item))?.to).toBe('/attendance')
  })

  it('no dibuja el grupo vacío en el marcado, no sólo en los datos', () => {
    renderMenu('produccion_planta')
    expect(screen.getByRole('link', { name: 'Producción' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Órdenes de trabajo' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Personal/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Materiales/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Gestión/ })).toBeNull()
  })
})


describe('Comportamiento del menú', () => {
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

describe('textos de módulos (docs/TIPOGRAFIA_MODULOS_AUDITORIA.md)', () => {
  it('cada descripción es una frase corta, sin punto final y sin repetir el nombre', () => {
    for (const item of ALL_MODULES) {
      expect(item.description.length, item.label).toBeLessThanOrEqual(60)
      expect(item.description.endsWith('.'), item.label).toBe(false)
      expect(item.description.toLowerCase().includes(item.label.toLowerCase()), item.label).toBe(false)
    }
  })

  it('los nombres llevan mayúscula sólo al inicio, salvo siglas', () => {
    for (const item of NAV_ITEMS) {
      const rest = item.label.split(' ').slice(1).filter((word) => word !== 'OT')
      expect(rest.every((word) => word === word.toLowerCase()), item.label).toBe(true)
    }
  })

  it('el subtítulo de cada página es la misma descripción del menú', () => {
    for (const item of NAV_ITEMS) expect(moduleDescription(item.to)).toBe(item.description)
  })
})
