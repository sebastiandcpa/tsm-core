import type { LaborPerson } from './api'

export function workersByCode(people: LaborPerson[]): LaborPerson[] {
  return [...people].sort((left, right) => {
    const lineOrder = Number(left.linea === 'GRATING') - Number(right.linea === 'GRATING')
    if (lineOrder) return lineOrder
    const leftCode = left.codigo_trabajador?.trim() || ''
    const rightCode = right.codigo_trabajador?.trim() || ''
    if (!leftCode || !rightCode) return Number(!leftCode) - Number(!rightCode) || left.nombre.localeCompare(right.nombre, 'es')
    return leftCode.localeCompare(rightCode, 'es', { numeric: true }) || left.nombre.localeCompare(right.nombre, 'es')
  })
}
