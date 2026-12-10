// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'


describe('login de la familia TSM Core', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/auth/login.css'), 'utf8')

  it('pinta todo el documento mientras el ingreso está montado', () => {
    expect(css).toContain("html[data-surface='login']")
    expect(css).toContain('color-scheme: light')
  })

  it('deja el formulario solo, al centro, sin ilustración', () => {
    const page = css.slice(css.indexOf('.login-page.acceso {'), css.indexOf('.acceso__caja'))
    expect(page).toContain('place-items: center')
    expect(css).toContain('.acceso__caja { display: grid; gap: 20px; width: 100%; max-width: 420px;')
    expect(css).not.toContain('grid-template-columns')
    expect(css).not.toContain('login-scene')
  })

  it('mantiene campos de 16px y objetivos de 44px', () => {
    const field = css.slice(css.indexOf('.login-input-wrap input,'), css.indexOf('.login-input-wrap input:focus-visible'))
    expect(field).toContain('font-size: 16px')
    expect(field).toContain('min-height: 44px')
    expect(css.slice(css.indexOf('.login-submit {'))).toContain('min-height: 44px')
  })

  it('dibuja un foco visible y no condiciona el movimiento a la preferencia del sistema', () => {
    expect(css).toContain('.login-submit:focus-visible')
    expect(css).not.toContain('prefers-reduced-motion')
  })
})
