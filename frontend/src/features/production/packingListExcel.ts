import type { CellValue } from 'exceljs'

export interface PackingListPreview {
  sourceBase64?: string
  fileName: string
  sheetName: string
  components: Array<Record<string, unknown>>
  fabricationCount: number
  supplyCount: number
  totalWeightKg: number
  detectedOrderCodes: string[]
  mismatchedOrderCodes: string[]
  canConfirmStaleHeader: boolean
  warnings: string[]
}

type Row = unknown[]
type Section = {
  type: string
  category: 'FABRICACION' | 'PERNERIA' | 'SUMINISTRO'
  subcategory: string | null
}

interface Columns {
  marca: number
  cantidad: number
  unidad: number
  descripcion: number
  ubicacion: number
  perfil: number
  material: number
  longitud: number
  areaUnit: number
  areaTotal: number
  pesoUnit: number
  pesoTotal: number
  fecha: number
}

function cellValue(value: CellValue): unknown {
  if (value === null || value === undefined) return ''
  if (value instanceof Date || typeof value !== 'object') return value
  if ('result' in value) return value.result ?? ''
  if ('richText' in value) return value.richText.map((part) => part.text).join('')
  if ('text' in value) return value.text
  return String(value)
}

function normalize(value: unknown) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toUpperCase().replace(/\s+/g, ' ')
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  let text = String(value ?? '').trim().replace(/\s/g, '').replace(/[^0-9,.-]/g, '')
  if (!text || text === '-' || text === '.' || text === ',') return null
  const comma = text.lastIndexOf(',')
  const dot = text.lastIndexOf('.')
  if (comma !== -1 && dot !== -1) {
    const decimal = comma > dot ? ',' : '.'
    text = text.replace(decimal === ',' ? /\./g : /,/g, '')
    if (decimal === ',') text = text.replace(',', '.')
  } else if (comma !== -1) text = text.replace(',', '.')
  const parsed = Number.parseFloat(text)
  return Number.isFinite(parsed) ? parsed : null
}

export function canonicalOrderCode(value: unknown, requireLabel = false): string | null {
  const expression = requireLabel
    ? /(?:\bOT\b|N[º°O.]?\s*O\.?\s*T\.?)\s*[:#-]?\s*(20\d{2}|\d{2})\s*[-_/]\s*(\d{1,4})\b/
    : /(?:\bOT\b|N[º°O.]?\s*O\.?\s*T\.?)?\s*(20\d{2}|\d{2})\s*[-_/]\s*(\d{1,4})\b/
  const match = normalize(value).match(expression)
  if (!match) return null
  const year = match[1].length === 2 ? `20${match[1]}` : match[1]
  return `${year}-${String(Number.parseInt(match[2], 10)).padStart(4, '0')}`
}

function columnIndex(headers: string[], tests: Array<string | RegExp>) {
  return headers.findIndex((header) => tests.some((test) => typeof test === 'string'
    ? header.includes(test)
    : test.test(header)))
}

function columnsFor(row: Row, supply = false): Columns | null {
  const headers = row.map(normalize)
  const columns: Columns = {
    marca: columnIndex(headers, ['MARCA', 'CODIGO', /^X3$/]),
    cantidad: columnIndex(headers, ['CANTIDAD', /^CANT\b/, 'CANT T']),
    unidad: columnIndex(headers, [/^UND\b/, 'UNIDAD']),
    descripcion: columnIndex(headers, ['DESCRIP']),
    ubicacion: columnIndex(headers, ['UBICACION', 'ZONA', 'LOCALIZACION']),
    perfil: columnIndex(headers, ['PERFIL', 'SECCION']),
    material: columnIndex(headers, ['MATERIAL', 'CALIDAD']),
    longitud: columnIndex(headers, ['LONGITUD', /^LONG\b/, /^L\s*\[?MM/]),
    areaUnit: columnIndex(headers, [/AREA.*\b(?:U|UNIT\w*)\b/]),
    areaTotal: columnIndex(headers, [/AREA.*\b(?:T|TOTAL)\b/]),
    pesoUnit: columnIndex(headers, [/PESO.*\b(?:U|UNIT\w*)\b/]),
    pesoTotal: columnIndex(headers, [/PESO.*\b(?:T|TOTAL)\b/]),
    fecha: columnIndex(headers, [/^FECHA$/, /FECHA.*(FABRIC|REALIZ|TERMIN|FINAL)/]),
  }
  const valid = columns.cantidad !== -1 && (supply ? columns.descripcion !== -1 : columns.marca !== -1)
  return valid ? columns : null
}

function sectionFor(value: unknown): Section | null {
  const text = normalize(value)
  if (/^MASTIL(?:ES)?$/.test(text)) return { type: 'fab', category: 'FABRICACION', subcategory: 'MASTILES' }
  if (/^(?:EEMM(?: Y CERCO)?|CERCO Y EEMM)$/.test(text)) return { type: 'fab', category: 'FABRICACION', subcategory: 'EEMM_CERCO' }
  if (text.includes('PERNERIA TEMPLATE')) return { type: 'p_template', category: 'PERNERIA', subcategory: 'TEMPLATE' }
  if (text.includes('PERNERIA TORRE')) return { type: 'p_torre', category: 'PERNERIA', subcategory: 'TORRE' }
  if (text.includes('PERNERIA')) return { type: 'perneria', category: 'PERNERIA', subcategory: 'OTROS' }
  if (/CABLES? DE VIDA/.test(text)) return { type: 'c_vida', category: 'SUMINISTRO', subcategory: 'CABLE_DE_VIDA' }
  if (text.includes('SISTEMA DE VIENTOS')) return { type: 'vientos', category: 'SUMINISTRO', subcategory: 'SISTEMA_DE_VIENTOS' }
  if (text.includes('OTROS SUMINISTROS') || /^SUMINISTROS?$/.test(text)) return { type: 'suministro', category: 'SUMINISTRO', subcategory: 'OTROS' }
  if (text.includes('MATERIALES DE FABRICACION') || text.includes('MATERIALES PARA FABRICACION') || text === 'FABRICACION') {
    return { type: 'fab', category: 'FABRICACION', subcategory: null }
  }
  return null
}

function supplyPrefix(section: Section) {
  const prefixes: Record<string, string> = {
    'PERNERIA:TEMPLATE': 'P-TEMP', 'PERNERIA:TORRE': 'P-TOR',
    'PERNERIA:OTROS': 'PERN',
    'SUMINISTRO:CABLE_DE_VIDA': 'CV', 'SUMINISTRO:SISTEMA_DE_VIENTOS': 'SV',
    'SUMINISTRO:OTROS': 'SUM',
  }
  return prefixes[`${section.category}:${section.subcategory || ''}`] || 'SUM'
}

function column(row: Row, index: number) {
  return index >= 0 && index < row.length ? row[index] : ''
}

function quantityUnit(quantity: unknown, explicit: unknown) {
  const unit = String(explicit || '').trim().toUpperCase()
  if (unit) return unit
  return String(quantity ?? '').trim().toUpperCase().match(/[A-ZÁÉÍÓÚÑ]+/)?.[0] || 'UND'
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86_400_000)
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
  }
  const text = String(value ?? '').trim()
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  const local = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/)
  return local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : null
}

export async function parsePackingListExcel(
  file: File,
  expectedOrder: string,
  routeCode = '',
): Promise<PackingListPreview> {
  const excel = await import('exceljs')
  const { Workbook } = excel.default ?? excel
  const workbook = new Workbook()
  if (file.size > 10_000_000) throw new Error('El archivo Excel supera el máximo de 10 MB.')
  const original = await file.arrayBuffer()
  await workbook.xlsx.load(original)
  const worksheet = workbook.worksheets[0]
  if (!worksheet) throw new Error('El archivo no contiene hojas de cálculo.')

  const rows: Row[] = []
  worksheet.eachRow({ includeEmpty: true }, (row) => {
    rows.push(Array.from({ length: Math.max(row.cellCount, row.actualCellCount) }, (_, index) => cellValue(row.getCell(index + 1).value)))
  })

  let currentColumns: Columns | null = null
  let firstHeader = -1
  for (let index = 0; index < Math.min(rows.length, 40); index += 1) {
    const detected = columnsFor(rows[index])
    if (detected) { currentColumns = detected; firstHeader = index; break }
  }
  if (!currentColumns) throw new Error('No se detectó el formato del Packing List (Marca y Cantidad).')

  const expectedCode = canonicalOrderCode(expectedOrder)
  const fileCode = canonicalOrderCode(file.name)
  const detectedOrderCodes = [...new Set(rows.slice(0, 40)
    .map((row) => canonicalOrderCode(row.join(' '), true)).filter((code): code is string => Boolean(code)))]
  const mismatchedOrderCodes = detectedOrderCodes.filter((code) => expectedCode && code !== expectedCode)
  const canConfirmStaleHeader = Boolean(expectedCode && fileCode === expectedCode && mismatchedOrderCodes.length === 1 && detectedOrderCodes.length === 1)
  if (mismatchedOrderCodes.length && !canConfirmStaleHeader) {
    throw new Error(`Importación bloqueada: la OT activa es ${expectedCode || expectedOrder}, pero el Excel contiene ${mismatchedOrderCodes.join(', ')}.`)
  }
  if (fileCode && expectedCode && fileCode !== expectedCode && !detectedOrderCodes.includes(expectedCode)) {
    throw new Error(`Importación bloqueada: el nombre del archivo indica ${fileCode}, no ${expectedCode}.`)
  }

  const components: Array<Record<string, unknown>> = []
  const warnings: string[] = []
  let section: Section = { type: 'fab', category: 'FABRICACION', subcategory: null }
  for (const row of rows.slice(0, firstHeader)) {
    const heading = sectionFor(row.join(' '))
    if (heading?.category === 'FABRICACION' && heading.subcategory) section = heading
  }
  const counters = new Map<string, number>()

  for (let index = firstHeader + 1; index < rows.length; index += 1) {
    const row = rows[index]
    const candidateQuantity = numberValue(column(row, currentColumns.cantidad))
    const candidateMark = String(column(row, currentColumns.marca) || '').trim()
    const candidateDescription = String(column(row, currentColumns.descripcion) || '').trim()
    const structured = candidateQuantity !== null && candidateQuantity > 0
      && (Boolean(candidateMark) || (section.category !== 'FABRICACION' && Boolean(candidateDescription)))
    const detectedSection = structured ? null : sectionFor(row.join(' '))
    if (detectedSection) { section = detectedSection; continue }

    const repeatedHeader = section.category === 'FABRICACION'
      ? columnsFor(row)
      : columnsFor(row, true) || columnsFor(row)
    if (repeatedHeader) { currentColumns = repeatedHeader; continue }

    const rawQuantity = column(row, currentColumns.cantidad)
    const quantity = numberValue(rawQuantity)
    const isSupply = section.category !== 'FABRICACION'
    let mark = String(column(row, currentColumns.marca) || '').trim()
    if ((!mark && !isSupply) || quantity === null || quantity <= 0) continue
    if (!Number.isInteger(quantity)) {
      warnings.push(`Fila ${index + 1}: la cantidad de ${mark || 'abastecimiento'} no es entera y no se importó.`)
      continue
    }
    if (!mark) {
      const key = `${section.category}:${section.subcategory || ''}`
      const count = (counters.get(key) || 0) + 1
      counters.set(key, count)
      mark = `${supplyPrefix(section)}-${String(count).padStart(3, '0')}`
    }

    const areaUnit = numberValue(column(row, currentColumns.areaUnit))
    const weightUnit = numberValue(column(row, currentColumns.pesoUnit))
    const areaTotal = numberValue(column(row, currentColumns.areaTotal)) ?? (areaUnit === null ? null : areaUnit * quantity)
    const weightTotal = numberValue(column(row, currentColumns.pesoTotal))
    const length = numberValue(column(row, currentColumns.longitud))
    const finished = isoDate(column(row, currentColumns.fecha))

    components.push({
      marca: mark, cantidad: quantity,
      descripcion: String(column(row, currentColumns.descripcion) || '').toUpperCase().trim(),
      longitud: length === null ? '0.0' : length.toFixed(1), longitud_mm: length,
      unidad: quantityUnit(rawQuantity, column(row, currentColumns.unidad)),
      ubicacion: String(column(row, currentColumns.ubicacion) || '').trim(),
      perfil: String(column(row, currentColumns.perfil) || '').trim(),
      material: String(column(row, currentColumns.material) || '').trim(),
      area_unitaria_m2: areaUnit, area_total_m2: areaTotal,
      peso_unitario_kg: weightUnit, peso_total_kg: weightTotal, fila_origen: index + 1,
      tipo: section.type, categoria: section.category, subcategoria: section.subcategory,
      ruta_codigo: section.category === 'FABRICACION' ? routeCode : null,
      estado_suministro: section.category === 'FABRICACION' ? 'No requerido' : 'Pendiente',
      operario: '', fecha_realizacion: finished, fecha_inicio_real: null, fecha_termino_real: finished,
      hab: null, arm: null, sol: null, lim: null, lib: null, gal: null, are: null, pin: null, des: 0,
    })
  }

  if (!components.length) throw new Error('El Excel no contiene elementos válidos para importar.')
  const fabrication = components.filter((component) => component.categoria === 'FABRICACION')
  const supply = components.length - fabrication.length
  if (!detectedOrderCodes.length) warnings.push('No se encontró un código OT dentro del archivo ni en su nombre.')
  const withoutWeight = fabrication.filter((component) => !(Number(component.peso_total_kg) > 0)).length
  if (withoutWeight) warnings.push(`${withoutWeight} elementos de fabricación no contienen peso total.`)

  return {
    sourceBase64: btoa(Array.from(new Uint8Array(original), (value) => String.fromCharCode(value)).join('')),
    fileName: file.name, sheetName: worksheet.name, components,
    fabricationCount: fabrication.length, supplyCount: supply,
    totalWeightKg: fabrication.reduce((sum, component) => sum + (Number(component.peso_total_kg) || 0), 0),
    detectedOrderCodes, mismatchedOrderCodes, canConfirmStaleHeader, warnings,
  }
}
