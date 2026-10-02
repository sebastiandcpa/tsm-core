import { describe, expect, it } from 'vitest'
import type { CurrentUser } from '../../shared/types'
import { buildTourSteps } from './tour'

function user(permissions: string[], name = 'Ana Torres'): CurrentUser {
  return { id: 1, display_name: name, roles: [], permissions }
}

const ids = (steps: ReturnType<typeof buildTourSteps>) => steps.map((step) => step.id)

describe('recorrido de bienvenida', () => {
  it('Recursos Humanos ve sólo su módulo, dentro del menú Personal', () => {
    const steps = buildTourSteps(user(['attendance.view', 'attendance.manage', 'attendance.justify']), 'Recursos Humanos')
    expect(ids(steps)).toEqual(['welcome', 'group:personal', 'bell', 'help', 'profile'])
    expect(steps[0]!.title).toBe('Te damos la bienvenida, Ana')
    expect(steps[0]!.body).toContain('Tu rol es Recursos Humanos. Tienes 1 módulo disponible.')
    expect(steps[1]!.modules).toEqual([{
      label: 'Control de asistencia',
      description: 'Quién está en planta, marcaciones y alertas del día',
      can: 'Puedes justificar jornadas y administrar el padrón.',
    }])
  })

  it('Producción Planta: Órdenes y Tareo, dicho según lo que puede hacer', () => {
    const steps = buildTourSteps(user(['ot.view', 'production.labor.view', 'production.labor.manage']), 'Producción Planta')
    expect(ids(steps)).toEqual(['welcome', 'module:/orders', 'group:personal', 'bell', 'help', 'profile'])
    expect(steps[1]!.can).toBe('Puedes consultar las OT y su información.')
    expect(steps[1]!.targets).toEqual(['.appbar__menu a.nav-toplevel[href="/orders"]'])
    // En tablet el menú está en ☰ arriba; en celular, en el botón «Menú» de abajo.
    expect(steps[1]!.fallbackTargets).toEqual(['.appbar__apps', '.mobile-dock__menu'])
    // Producción Planta solo tiene Órdenes y Tareo; las fotografías requieren
    // el permiso independiente que la administración concede a otros roles.
    expect(steps[2]!.modules?.map((module) => [module.label, module.can])).toEqual([
      ['Tareo de producción', 'Puedes registrar las horas del turno.'],
    ])
    expect(steps[0]!.body).toContain('Tienes 2 módulos disponibles.')
    expect(JSON.stringify(steps)).not.toContain('Fotografías de planta')
  })

  it('un módulo sin permiso no aparece, y un grupo vacío tampoco', () => {
    const steps = buildTourSteps(user(['dashboard.view', 'ot.view']), 'Calidad')
    expect(ids(steps)).toEqual(['welcome', 'module:/dashboard', 'module:/orders', 'bell', 'help', 'profile'])
    expect(JSON.stringify(steps)).not.toContain('Almacén')
  })

  it('el administrador recorre sus 13 módulos en 11 pasos', () => {
    const all = [
      'dashboard.view', 'ot.view', 'ot.create', 'production.tracking.view', 'planning.view', 'users.manage',
      'attendance.view', 'production.labor.view', 'photos.view', 'attendance.labor.compare', 'warehouse.view',
      'requirements.view', 'reports.view', 'support.manage',
    ]
    const steps = buildTourSteps(user(all), 'Administrador del sistema')
    expect(steps).toHaveLength(11)
    expect(steps[0]!.body).toContain('Tienes 13 módulos disponibles.')
    const gestion = steps.find((step) => step.id === 'group:gestion')!
    expect(gestion.modules?.find((module) => module.label === 'Administración')?.can)
      .toBe('Aquí creas usuarios, asignas roles y atiendes los reportes de soporte.')
  })

  it('sin módulos igual explica la barra', () => {
    const steps = buildTourSteps(user([]), '')
    expect(ids(steps)).toEqual(['welcome', 'bell', 'help', 'profile'])
    expect(steps[0]!.body).toBe('Todavía no tienes módulos asignados. Te mostramos lo básico de la barra.')
  })
})
