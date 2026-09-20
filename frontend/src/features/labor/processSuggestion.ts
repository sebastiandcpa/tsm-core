import type { LaborPerson, LaborProcess } from './api'

/**
 * Procesos sugeridos por el puesto de la persona.
 *
 * En planta el puesto y el proceso casi siempre se llaman igual: un armador
 * hace armado y un soldador, soldado. Eso es una ayuda para ordenar la lista,
 * nunca una regla: un armador puede pasar el día en pintura, y la lista
 * completa sigue disponible debajo. Si el puesto no se parece a ningún
 * proceso —ayudante, oficial, coordinador— no se sugiere nada en lugar de
 * inventar una relación.
 */

/** Sufijos de oficio en español: armador → arm, soldador → sold. */
const OFFICE_SUFFIXES = ['adores', 'edores', 'idores', 'ador', 'edor', 'idor', 'dor', 'ista', 'eros', 'ero', 'era', 'or']

const MIN_STEM = 3

export function normalizeLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function stem(word: string): string {
  for (const suffix of OFFICE_SUFFIXES) {
    if (word.endsWith(suffix) && word.length - suffix.length >= MIN_STEM) {
      return word.slice(0, word.length - suffix.length)
    }
  }
  return word
}

/** Raíces significativas del nombre de un puesto. */
function stemsOf(label: string): string[] {
  return normalizeLabel(label)
    .split(' ')
    .filter((word) => word.length >= 4)
    .map(stem)
    .filter((word) => word.length >= MIN_STEM)
}

function matches(processLabel: string, roots: string[]): boolean {
  const tokens = normalizeLabel(processLabel).split(' ').filter((token) => token.length >= MIN_STEM)
  return tokens.some((token) => roots.some(
    (root) => token.startsWith(root) || root.startsWith(token),
  ))
}

/**
 * Ids de los procesos que el puesto principal o los secundarios sugieren,
 * en el mismo orden del catálogo.
 */
export function suggestedProcessIds(
  person: Pick<LaborPerson, 'puesto_principal' | 'puestos_secundarios'> | null | undefined,
  processes: LaborProcess[],
): number[] {
  const labels = [
    ...(person?.puesto_principal ? [person.puesto_principal.nombre] : []),
    ...(person?.puestos_secundarios || []).map((puesto) => puesto.nombre),
  ]
  if (labels.length === 0) return []
  const roots = labels.flatMap(stemsOf)
  if (roots.length === 0) return []
  return processes
    .filter((process) => matches(process.nombre, roots) || matches(process.codigo, roots))
    .map((process) => process.id)
}
