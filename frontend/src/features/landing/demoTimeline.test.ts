import { describe, expect, it } from 'vitest'
import { DEMO_CYCLE, demoFrame } from './demoTimeline'

describe('demostración de la portada', () => {
  it('arranca con la OT de ejemplo y los dos registros iniciales', () => {
    const frame = demoFrame(0, 1, 1)
    expect(frame.rows.map((row) => row.name)).toEqual(['Montante M-01', 'Diagonal D-07', 'Placa base PB-01', 'Brida BR-03', 'Arriostre A-12'])
    expect(frame.rows[0].cells.map((cell) => cell.value)).toEqual(['100%', '60%', '—'])
    expect(frame.rows[0].total).toBe('53%')
    expect(frame.current.title).toBe('Foto de planta')
    expect(frame.previous.title).toBe('Requerimiento atendido')
    expect(frame.rows.some((row) => row.hot)).toBe(false)
  })

  it('un registro sube a la vez la celda, el proceso y aparece en vivo', () => {
    const frame = demoFrame(2, 1, 1)
    expect(frame.current).toMatchObject({ title: 'Soldadura registrada', detail: 'Montante M-01 · 6 und' })
    expect(frame.previous).toMatchObject({ title: 'Corte registrado' })
    expect(frame.rows[0].cells[1]).toEqual({ value: '80%', tone: 'run', hot: true })
    expect(frame.rows[0].hot).toBe(true)
    const soldadura = frame.processes.find((process) => process.name === 'Soldadura')
    expect(soldadura).toMatchObject({ value: '50%', hot: true })
  })

  it('interpola desde el valor anterior y cuenta desde cero al empezar el ciclo', () => {
    expect(demoFrame(2, 1, 0).rows[0].cells[1].value).toBe('60%')
    expect(demoFrame(0, 0, 1).rows[0].cells[0].value).toBe('0%')
    expect(demoFrame(0, 0, 1).today).toBe(0)
    expect(demoFrame(5, 1, 1).today).toBe(29)
  })

  it('nunca pasa de 100% y vuelve a empezar al cerrar el ciclo', () => {
    for (let tick = 0; tick < DEMO_CYCLE; tick++) {
      const frame = demoFrame(tick, 1, 1)
      for (const row of frame.rows) for (const cell of row.cells) if (cell.value !== '—') expect(parseInt(cell.value, 10)).toBeLessThanOrEqual(100)
      for (const process of frame.processes) expect(parseInt(process.value, 10)).toBeLessThanOrEqual(100)
    }
    expect(demoFrame(DEMO_CYCLE, 1, 1).rows).toEqual(demoFrame(0, 1, 1).rows)
  })
})
