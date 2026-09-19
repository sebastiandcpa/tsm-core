// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'


describe('login responsive contract', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/auth/login.css'), 'utf8')

  it('uses a centered, light-only viewport', () => {
    expect(css).toContain('min-height: 100dvh')
    expect(css).toContain('place-items: center')
    expect(css).toContain('color-scheme: light')
    expect(css).toContain('--tsm-bg-surface: #ffffff')
  })

  it('adapts the single-column form on mobile', () => {
    expect(css).toContain('@media (max-width: 32rem)')
    expect(css).toContain('.login-page { padding: 0; }')
    expect(css).toContain('.login-card { padding: 1.5rem; box-shadow: none; }')
  })

  it('respects reduced-motion preferences', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('.login-submit__label { animation: none; }')
  })
})
