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
    expect(css).toContain('.login-card { padding: 1.5rem; }')
  })

  // El contenedor y su fondo compartían el mismo token, así que la tarjeta la
  // sostenían una hairline y una sombra de 36 px en vez del tono. El
  // formulario se apoya en el lienzo y el marco ya no existe en ningún ancho.
  it('leaves the form on the canvas instead of framing it', () => {
    const card = css.slice(css.indexOf('.login-card {'), css.indexOf('.login-header {'))
    expect(card).not.toContain('box-shadow')
    expect(card).not.toContain('border:')
    expect(card).not.toContain('border-radius')
  })

  // El login se queda en claro a propósito, pero el pin vivía sólo en el
  // contenedor y el documento de alrededor seguía oscuro con data-theme=dark.
  it('pins the whole document to light while the login is mounted', () => {
    expect(css).toContain("html[data-surface='login']")
  })

  // Por debajo de 16 px Safari en iOS hace zoom al enfocar un campo.
  it('keeps touch fields at 16px and 44px targets', () => {
    expect(css).toContain('@media (pointer: coarse)')
    const touch = css.slice(css.indexOf('@media (pointer: coarse)'))
    expect(touch).toContain('font-size: 1rem')
    expect(touch).toContain('2.75rem')
  })

  it('respects reduced-motion preferences', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('.login-submit__label { animation: none; }')
  })
})
