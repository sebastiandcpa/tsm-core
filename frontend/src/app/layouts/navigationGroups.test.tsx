// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { AppMenu, NAV_GROUPS, NAV_ITEMS, TOP_LEVEL_ITEMS, moduleDescription, visibleGroups, visibleTopLevel } from './AppSidebar'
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
  tareo: 'production.labor.view',
  fotografias: 'photos.view',
  comparacion: 'attendance.labor.compare',
  almacen: 'warehouse.view',
  requerimientos: 'requirements.view',
  reportes: 'reports.view',
  administracion: 'users.manage',
}

/** Los módulos que la matriz concede a cada rol. */
const MATRIZ: Record<string, string[]> = {
  administrador_sistema: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt, VER.planeamiento,
    VER.personal, VER.asistencia, VER.tareo, VER.fotografias, VER.comparacion, VER.almacen, VER.reportes,
    VER.requerimientos,
  ],
  gerencia: [VER.dashboard, VER.orders, VER.asistencia, VER.tareo, VER.fotografias],
  // Las horas de Comercial se consultan dentro de la OT, sin tareo global.
  comercial: [VER.dashboard, VER.orders, VER.reportes],
  logistica: [VER.dashboard, VER.orders, VER.requerimientos],
  produccion_oficina: [
    VER.dashboard, VER.orders, VER.seguimiento, VER.produccionPorOt,
    VER.requerimientos,
  ],
  produccion_planta: [VER.orders, VER.tareo],
  // RR. HH. existe para una sola pantalla.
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
  it('expone Dashboard, Órdenes de trabajo, Producción y Planeamiento como enlaces directos', () => {
    expect(TOP_LEVEL_ITEMS.map((item) => item.label)).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Planeamiento',
    ])
  })

  it('mantiene el primer nivel textual y reserva iconos para destinos internos', () => {
    const { container } = renderMenu('administrador_sistema')
    expect(TOP_LEVEL_ITEMS.find((item) => item.label === 'Producción')?.icon).toBe('production')
    expect(container.querySelectorAll('.nav-toplevel svg')).toHaveLength(0)
    expect(container.querySelectorAll('.nav-group__trigger svg')).toHaveLength(3)
    expect(container.querySelectorAll('.nav-group__trigger .nav-group__chevron')).toHaveLength(3)
  })

  it('separa gente de material en vez de una sola gaveta', () => {
    // "Recursos" mezclaba personal, asistencia, tareo, almacén y
    // requerimientos: quien busca las horas de un trabajador y quien busca un
    // insumo no están haciendo el mismo trabajo.
    expect(NAV_GROUPS.map((group) => group.label))
      .toEqual(['Personal', 'Materiales', 'Gestión'])
    expect(NAV_GROUPS.map((group) => group.items.map((item) => item.label))).toEqual([
      ['Personal de producción', 'Control de asistencia', 'Tareo de producción', 'Fotografías de planta', 'Comparación de horas'],
      ['Almacén', 'Requerimientos'],
      ['Reportes', 'Administración'],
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
  it('Administrador del sistema ve los cuatro enlaces directos y los tres grupos', () => {
    expect(topLevelOf('administrador_sistema')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción', 'Planeamiento',
    ])
    expect(groupsOf('administrador_sistema'))
      .toEqual(['Personal', 'Materiales', 'Gestión'])
    expect(modulesOf('administrador_sistema')).toHaveLength(9)
  })

  it('no ofrece Producción por OT como módulo propio del menú', () => {
    // Producción por OT es el nivel interno de Seguimiento, no un módulo: el
    // menú global no puede mostrar dos entradas de producción.
    expect(topLevelOf('administrador_sistema')).not.toContain('Producción por OT')
    // Ningún módulo de los desplegables se llama «Producción…».
    expect(modulesOf('administrador_sistema').filter((label) => /^Producción/.test(label))).toEqual([])
  })

  it('Comercial ve Reportes en Gestión, sin Tareo de producción', () => {
    expect(topLevelOf('comercial')).toEqual(['Dashboard', 'Órdenes de trabajo'])
    expect(groupsOf('comercial')).toEqual(['Gestión'])
    expect(modulesOf('comercial')).toEqual(['Reportes'])
  })

  it('la comparación de horas es, por ahora, sólo del administrador del sistema', () => {
    expect(modulesOf('administrador_sistema')).toContain('Comparación de horas')
    // Gerencia ve asistencia y tareo por separado, pero no la comparación.
    expect(modulesOf('gerencia')).toEqual(['Control de asistencia', 'Tareo de producción', 'Fotografías de planta'])
    expect(modulesOf('recursos_humanos')).not.toContain('Comparación de horas')
    expect(modulesOf('comercial')).not.toContain('Comparación de horas')
  })

  it('Logística ve Requerimientos en Materiales, sin Almacén ni Reportes', () => {
    expect(topLevelOf('logistica')).toEqual(['Dashboard', 'Órdenes de trabajo'])
    expect(groupsOf('logistica')).toEqual(['Materiales'])
    expect(modulesOf('logistica')).toEqual(['Requerimientos'])
  })

  it('Producción Oficina ve Producción directo y Requerimientos en Materiales', () => {
    expect(topLevelOf('produccion_oficina')).toEqual([
      'Dashboard', 'Órdenes de trabajo', 'Producción',
    ])
    // Sin Personal: el tareo no le pertenece.
    expect(groupsOf('produccion_oficina')).toEqual(['Materiales'])
    expect(modulesOf('produccion_oficina')).toEqual(['Requerimientos'])
  })

  it('Producción Planta llega a órdenes y tareo, sin fotografías de planta', () => {
    // Es quien lo llena al cierre del turno; sin esta entrada la pantalla no
    // existiría para él.
    expect(topLevelOf('produccion_planta')).toEqual(['Órdenes de trabajo'])
    expect(groupsOf('produccion_planta')).toEqual(['Personal'])
    expect(modulesOf('produccion_planta')).toEqual(['Tareo de producción'])
  })

  it('RR. HH. entra a Control de asistencia y a nada más', () => {
    // El menú completo de RR. HH. es una entrada. Si alguna vez aparece otra,
    // es que un permiso se coló en el rol: la operación del taller no es
    // asunto suyo.
    expect(topLevelOf('recursos_humanos')).toEqual([])
    expect(groupsOf('recursos_humanos')).toEqual(['Personal'])
    expect(modulesOf('recursos_humanos')).toEqual(['Control de asistencia'])
  })

  it('no dibuja el grupo vacío en el marcado, no sólo en los datos', () => {
    // Un grupo sin ningún módulo permitido no se dibuja.
    renderMenu('produccion_planta')
    expect(screen.getByRole('link', { name: 'Órdenes de trabajo' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Materiales/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Gestión/ })).toBeNull()
  })
})


describe('Comportamiento del desplegable', () => {
  it('abre el grupo al pulsarlo y muestra sus módulos', async () => {
    const actor = userEvent.setup()
    renderMenu('produccion_oficina')

    const trigger = screen.getByRole('button', { name: /Materiales/ })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    await actor.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    const panel = screen.getByRole('group', { name: 'Materiales' })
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

describe('textos de módulos (docs/TIPOGRAFIA_MODULOS_AUDITORIA.md)', () => {
  it('cada descripción es una frase corta, sin punto final y sin repetir el nombre', () => {
    for (const item of NAV_ITEMS) {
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
