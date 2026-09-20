// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { suggestedProcessIds } from './processSuggestion'

/** El catálogo real de la planta, con sus abreviaturas. */
const processes = [
  { id: 1, codigo: 'HAB-AUT', nombre: 'Hab. automt.' },
  { id: 2, codigo: 'HAB-MAN', nombre: 'Hab. manual' },
  { id: 3, codigo: 'ARM', nombre: 'Armado' },
  { id: 4, codigo: 'SOL', nombre: 'Soldado' },
  { id: 5, codigo: 'LIMP', nombre: 'Limp mecánica' },
  { id: 6, codigo: 'PIN', nombre: 'Pintura' },
  { id: 7, codigo: 'DES', nombre: 'Despacho' },
  { id: 8, codigo: 'TRZ', nombre: 'Trazado' },
]

function person(principal: string | null, secundarios: string[] = []) {
  return {
    puesto_principal: principal ? { id: 1, nombre: principal } : null,
    puestos_secundarios: secundarios.map((nombre, index) => ({ id: index + 2, nombre })),
  }
}

describe('procesos sugeridos por el puesto', () => {
  it('relaciona el oficio con su proceso aunque cambie la terminación', () => {
    expect(suggestedProcessIds(person('Armador'), processes)).toEqual([3])
    expect(suggestedProcessIds(person('Soldador'), processes)).toEqual([4])
    expect(suggestedProcessIds(person('Pintor'), processes)).toEqual([6])
  })

  it('reconoce las abreviaturas del catálogo', () => {
    // «Habilitador» y «Hab.» son el mismo trabajo escrito distinto.
    expect(suggestedProcessIds(person('Habilitador'), processes)).toEqual([1, 2])
  })

  it('suma los puestos secundarios', () => {
    expect(suggestedProcessIds(person('Armador', ['Soldador']), processes)).toEqual([3, 4])
  })

  it('no inventa relación cuando el puesto no nombra un proceso', () => {
    // Un ayudante trabaja en cualquier proceso: sugerir uno sería adivinar.
    expect(suggestedProcessIds(person('Ayudante'), processes)).toEqual([])
    expect(suggestedProcessIds(person('Oficial'), processes)).toEqual([])
    expect(suggestedProcessIds(person('Superv. planta'), processes)).toEqual([])
    expect(suggestedProcessIds(person(null), processes)).toEqual([])
  })

  it('ignora acentos y mayúsculas', () => {
    expect(suggestedProcessIds(person('SOLDADOR'), processes)).toEqual([4])
    expect(suggestedProcessIds(person('Trazadór'), processes)).toEqual([8])
  })
})
