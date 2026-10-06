import { describe, it, expect } from 'vitest'
import { captureLabel, repeatedFilenameClock } from './photoCapture'
import type { InboxPhoto } from './photoApi'

describe('procedencia del reloj de las fotografías', () => {
  it('no presenta el nombre del archivo como una hora de cámara confirmada', () => {
    expect(captureLabel({ captura: '2026-10-05T17:46:27Z', origen_captura: 'timestamp' })).toBe('Hora del nombre del archivo')
    expect(captureLabel({ captura: '2026-10-05T13:15:30Z', origen_captura: 'exif_plant' })).toBe('Hora de la cámara')
    expect(captureLabel({ captura: null, origen_captura: 'unknown' })).toBe('Hora sin confirmar')
  })
  it('avisa de relojes de nombres repetidos sin sospechar de confirmaciones reales', () => {
    const photos = [10, 20, 30].map(second => ({ captura: `2026-10-05T17:46:${second}Z`, origen_captura: 'timestamp' } as InboxPhoto))
    expect(repeatedFilenameClock(photos)).toBe(true)
    expect(repeatedFilenameClock(photos.map(p => ({ ...p, origen_captura: 'manual' })))).toBe(false)
    expect(repeatedFilenameClock(photos.slice(0, 2))).toBe(false)
  })
})
