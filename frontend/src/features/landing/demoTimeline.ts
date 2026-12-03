/**
 * Demostración de la portada: una OT de ejemplo que avanza sola.
 *
 * Todo es ilustrativo y la interfaz lo rotula como «Datos de ejemplo». La
 * tabla, el avance por proceso y los registros en vivo salen de la misma
 * secuencia de pasos, para que lo que se ve en las tres ventanas sea
 * coherente: si se registra soldadura en M-01, sube esa celda, sube el
 * proceso Soldadura y aparece el registro.
 */

export const DEMO_TICK_MS = 3400
export const DEMO_COUNT_DELAY_MS = 500
export const DEMO_COUNT_MS = 1700
export const DEMO_MIX_MS = 900

const NAMES = ['Montante M-01', 'Diagonal D-07', 'Placa base PB-01', 'Brida BR-03', 'Arriostre A-12']
const BASE = [[100, 60, 0], [100, 0, 0], [100, 100, 50], [100, 100, 100], [50, 0, 0]]
const PROCESSES: [string, number, string][] = [
  ['Corte', 92, '#16a36a'], ['Perforado', 80, '#16a36a'], ['Plegado', 70, '#1e4fa3'],
  ['Armado', 55, '#1e4fa3'], ['Soldadura', 45, '#2b7fe0'], ['Galvanizado', 15, '#3aa8f0'],
]

type DemoStep = { row: number; col: number; delta: number; processes: [number, number][]; title: string; detail: string }

const STEPS: DemoStep[] = [
  { row: 4, col: 0, delta: 25, processes: [[0, 2], [1, 3]], title: 'Corte registrado', detail: 'Arriostre A-12 · 4 und' },
  { row: 0, col: 1, delta: 20, processes: [[4, 5], [3, 4]], title: 'Soldadura registrada', detail: 'Montante M-01 · 6 und' },
  { row: 1, col: 1, delta: 40, processes: [[4, 4], [2, 3]], title: 'Soldadura registrada', detail: 'Diagonal D-07 · 8 und' },
  { row: 2, col: 2, delta: 50, processes: [[5, 6]], title: 'Galvanizado completado', detail: 'Placa base PB-01' },
  { row: 4, col: 0, delta: 25, processes: [[0, 3], [1, 4]], title: 'Corte completado', detail: 'Arriostre A-12' },
  { row: 0, col: 1, delta: 20, processes: [[4, 5], [3, 5]], title: 'Soldadura completada', detail: 'Montante M-01' },
  { row: 1, col: 1, delta: 30, processes: [[4, 3], [2, 4]], title: 'Soldadura registrada', detail: 'Diagonal D-07 · 5 und' },
  { row: 0, col: 2, delta: 40, processes: [[5, 5]], title: 'Galvanizado registrado', detail: 'Montante M-01 · 3 und' },
]

/** Un ciclo: la OT en su estado inicial y los ocho registros. */
export const DEMO_CYCLE = STEPS.length + 1

export type DemoTone = 'ok' | 'run' | 'mute'
export type DemoCell = { value: string; tone: DemoTone; hot: boolean }
export type DemoRow = { name: string; cells: DemoCell[]; total: string; width: string; hot: boolean }
export type DemoProcess = { name: string; color: string; value: string; width: string; hot: boolean }
export type DemoEvent = { title: string; detail: string; kind: 'check' | 'box' | 'photo' }
export type DemoFrame = { rows: DemoRow[]; processes: DemoProcess[]; today: number; current: DemoEvent; previous: DemoEvent }

const OPENING_EVENTS: DemoEvent[] = [
  { title: 'Requerimiento atendido', detail: 'Pernos y arandelas', kind: 'box' },
  { title: 'Foto de planta', detail: 'Plegado del cuerpo C-3', kind: 'photo' },
]

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)

function apply(count: number) {
  const grid = BASE.map((row) => row.slice())
  const processes = PROCESSES.map(([, value]) => value)
  for (let i = 0; i < count; i++) {
    const step = STEPS[i]
    grid[step.row][step.col] = Math.min(100, grid[step.row][step.col] + step.delta)
    for (const [index, delta] of step.processes) processes[index] = Math.min(100, processes[index] + delta)
  }
  return { grid, processes }
}

const asEvent = (step: DemoStep): DemoEvent => ({ title: step.title, detail: step.detail, kind: 'check' })

/**
 * @param tick número de registros mostrados desde que empezó la animación.
 * @param count avance del conteo inicial del ciclo, de 0 a 1.
 * @param mix avance de la transición del último registro, de 0 a 1.
 */
export function demoFrame(tick: number, count: number, mix: number): DemoFrame {
  const shown = tick % DEMO_CYCLE
  const up = (value: number) => Math.round(value * easeOut(count))
  const blend = (from: number, to: number) => from + (to - from) * easeOut(mix)
  const current = apply(shown)
  const before = apply(Math.max(0, shown - 1))
  const hot = shown > 0 ? STEPS[shown - 1] : null

  const rows = NAMES.map((name, i): DemoRow => {
    const target = Math.round(current.grid[i].reduce((sum, v) => sum + v, 0) / 3)
    const from = before.grid[i].reduce((sum, v) => sum + v, 0) / 3
    return {
      name,
      cells: current.grid[i].map((value, j) => ({
        value: value === 0 ? '—' : `${up(blend(before.grid[i][j], value))}%`,
        tone: value === 100 ? 'ok' : value === 0 ? 'mute' : 'run',
        hot: !!hot && hot.row === i && hot.col === j,
      })),
      total: `${up(blend(from, target))}%`,
      width: `${target}%`,
      hot: !!hot && hot.row === i,
    }
  })

  const processes = PROCESSES.map(([name, , color], j): DemoProcess => ({
    name,
    color,
    value: `${up(blend(before.processes[j], current.processes[j]))}%`,
    width: `${current.processes[j]}%`,
    hot: !!hot && hot.processes.some(([index]) => index === j),
  }))

  return {
    rows,
    processes,
    today: up(24) + tick,
    current: shown > 0 ? asEvent(STEPS[shown - 1]) : OPENING_EVENTS[1],
    previous: shown > 1 ? asEvent(STEPS[shown - 2]) : shown === 1 ? OPENING_EVENTS[1] : OPENING_EVENTS[0],
  }
}
