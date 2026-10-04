import { expect, it } from 'vitest'
import { shiftAxis } from './AttendanceVisuals'

it('usa 06:00–18:00 sin recortar horarios de oficina ni turnos de madrugada', () => {
  expect(shiftAxis(10 * 60)).toEqual({ from: 360, to: 1080 })
  expect(shiftAxis(10 * 60, [{ bands: [], window: { from: 510, to: 1110 }, open: false }]).to).toBeGreaterThanOrEqual(1110)
  expect(shiftAxis(19 * 60).to).toBeGreaterThan(19 * 60)
  const night = shiftAxis(4 * 60, [{ bands: [{ from: 22 * 60, to: 28 * 60, kind: 'JORNAL' }], window: { from: 22 * 60, to: 30 * 60 }, open: false }])
  expect(night.to).toBeGreaterThanOrEqual(30 * 60)
})
