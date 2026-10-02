import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Política de movimiento de TSM Core.
 *
 * Decisión del dueño del producto (2026-10-02): las animaciones se ven
 * siempre, también cuando el sistema operativo pide reducir el movimiento
 * (en Windows, «Efectos de animación» apagado). Antes cada pantalla las
 * apagaba con `prefers-reduced-motion` y la aplicación se leía quieta.
 *
 * Esta prueba evita que la preferencia vuelva a colarse en una hoja de estilo
 * o en el código. Si algún día se quiere volver a respetarla, el camino es una
 * preferencia propia de la app (por ejemplo en Perfil), no reactivar la del
 * sistema pantalla por pantalla.
 */
const ROOT = join(process.cwd(), 'src')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return sources(path)
    if (!/\.(css|ts|tsx)$/.test(entry) || /\.test\.tsx?$/.test(entry)) return []
    return [path]
  })
}

describe('política de movimiento', () => {
  it('no apaga animaciones por la preferencia del sistema en ninguna pantalla', () => {
    const offenders = sources(ROOT)
      .filter((path) => readFileSync(path, 'utf8').includes('prefers-reduced-motion'))
      .map((path) => relative(ROOT, path).replace(/\\/g, '/'))
    expect(offenders).toEqual([])
  })
})
