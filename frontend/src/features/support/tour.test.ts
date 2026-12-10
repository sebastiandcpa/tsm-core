import { describe, expect, it } from 'vitest'
import type { CurrentUser } from '../../shared/types'
import { buildTourSteps } from './tour'

function user(permissions: string[], name = 'Ana Torres'): CurrentUser {
  return { id: 1, display_name: name, roles: [], permissions }
}

const ids = (steps: ReturnType<typeof buildTourSteps>) => steps.map((step) => step.id)

describe('recorrido de bienvenida', () => {
  it('Recursos Humanos no recorre Asistencia: pasa al ERP y ya no está en la barra', () => {
    const steps = buildTourSteps(user(['attendance.view', 'attendance.manage', 'attendance.justify']), 'Recursos Humanos')
    expect(ids(steps)).toEqual(['welcome', 'bell', 'help', 'profile'])
    expect(steps[0]!.title).toBe('Te damos la bienvenida, Ana')
    expect(JSON.stringify(steps)).not.toContain('Control de asistencia')
  })

  it('Producción Planta: Órdenes y Tareo, dicho según lo que puede hacer', () => {
    const steps = buildTourSteps(user(['ot.view', 'production.labor.view', 'production.labor.manage']), 'Producción Planta')
    expect(ids(steps)).toEqual(['welcome', 'module:/orders', 'module:/labor', 'bell', 'help', 'profile'])
    expect(steps[1]!.can).toBe('Puedes consultar las OT y su información.')
    expect(steps[1]!.targets).toEqual(['.appbar__menu a.nav-toplevel[href="/orders"]'])
    expect(steps[1]!.fallbackTargets).toEqual(['.appbar__apps', '.mobile-dock__menu'])
    expect(steps[2]!.title).toBe('Tareo de producción')
    expect(steps[2]!.can).toBe('Puedes registrar las horas del turno.')
    expect(steps[0]!.body).toContain('Tienes 2 módulos disponibles.')
    expect(JSON.stringify(steps)).not.toContain('Fotografías de planta')
  })

  it('un módulo sin permiso no aparece, y un grupo vacío tampoco', () => {
    const steps = buildTourSteps(user(['dashboard.view', 'ot.view']), 'Calidad')
    expect(ids(steps)).toEqual(['welcome', 'module:/dashboard', 'module:/orders', 'bell', 'help', 'profile'])
    expect(JSON.stringify(steps)).not.toContain('Almacén')
  })

  it('el administrador recorre sus 8 módulos del MES en 12 pasos', () => {
    const all = [
      'dashboard.view', 'ot.view', 'ot.create', 'production.tracking.view', 'planning.view', 'users.manage',
      'attendance.view', 'production.labor.view', 'photos.view', 'attendance.labor.compare', 'warehouse.view',
      'requirements.view', 'reports.view', 'support.manage',
    ]
    const steps = buildTourSteps(user(all), 'Administrador del sistema')
    expect(steps).toHaveLength(12)
    expect(steps[0]!.body).toContain('Tienes 8 módulos disponibles.')
    const admin = steps.find((step) => step.id === 'module:/settings')!
    expect(admin.can)
      .toBe('Aquí creas usuarios, asignas roles y atiendes los reportes de soporte.')
  })

  it('sin módulos igual explica la barra', () => {
    const steps = buildTourSteps(user([]), '')
    expect(ids(steps)).toEqual(['welcome', 'bell', 'help', 'profile'])
    expect(steps[0]!.body).toBe('Todavía no tienes módulos asignados. Te mostramos lo básico de la barra.')
  })
})
