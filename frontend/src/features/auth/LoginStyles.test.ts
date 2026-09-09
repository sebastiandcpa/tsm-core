// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'


describe('login responsive contract', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/auth/login.css'), 'utf8')

  it('uses the dynamic viewport and desktop split layout', () => {
    expect(css).toContain('min-height: 100dvh')
    expect(css).toContain('grid-template-areas: "brand auth"')
  })

  it('puts authentication first and removes overflow on mobile', () => {
    expect(css).toContain('@media (max-width: 44rem)')
    expect(css).toContain('grid-template-areas: "auth" "brand"')
    expect(css).toContain('grid-template-columns: 1fr')
  })

  it('respects reduced-motion preferences', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('.login-cascade i { animation: none; }')
  })
})
