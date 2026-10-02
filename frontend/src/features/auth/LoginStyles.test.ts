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

  // Por debajo de 16 px Safari en iOS hace zoom al enfocar un campo. Los
  // campos grandes (plantilla A/A/C/C/E) valen para todo puntero: en planta
  // se entra con guantes y desde la tablet.
  it('keeps fields at 16px and 44px targets on every pointer', () => {
    const field = css.slice(css.indexOf('.login-input-wrap input {'), css.indexOf('.login-input-wrap input:focus-visible'))
    expect(field).toContain('height: 3rem')
    expect(field).toContain('font-size: 1rem')
    const touch = css.slice(css.indexOf('@media (pointer: coarse)'))
    expect(touch).toContain('.login-modal__close { width: 2.75rem; height: 2.75rem; }')
  })

  // La plancha troquelada recorta cualquier anillo exterior: el foco tiene
  // que dibujarse por dentro para seguir viéndose.
  it('draws the chamfered submit focus inside the clip', () => {
    expect(css).toContain('clip-path: polygon(12px 0')
    const focus = css.slice(css.indexOf('.login-submit:focus-visible {'))
    expect(focus).toContain('outline-offset: -5px')
  })

  // Decisión de producto: el acceso se anima aunque el sistema pida menos
  // movimiento (ver src/styles/motionPolicy.test.ts).
  it('keeps the submit animation even when the system asks for less motion', () => {
    expect(css).not.toContain('prefers-reduced-motion')
    expect(css).not.toContain('.login-submit__label { animation: none; }')
  })
})
