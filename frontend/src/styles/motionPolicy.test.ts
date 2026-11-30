import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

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
  it('limita la preferencia de movimiento al trazado decorativo de iconos de OT', () => {
    const offenders = sources(ROOT)
      .filter((path) => readFileSync(path, 'utf8').includes('prefers-reduced-motion'))
      .map((path) => relative(ROOT, path).replace(/\\/g, '/'))
    expect(offenders).toEqual(['features/orders/components/orderMotionIcon.css'])
  })
})
