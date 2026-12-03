// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'


describe('login responsive contract', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/auth/login.css'), 'utf8')

  it('fills the document with the centered dark palette from the landing page', () => {
    expect(css).toContain('min-height: 100%')
    expect(css).not.toContain('100dvh')
    expect(css).toContain('place-items: center')
    expect(css).toContain('color-scheme: dark')
    expect(css).toContain('--login-navy: #061634')
  })

  it('adapts the single-column form on mobile', () => {
    const mobile = css.slice(css.indexOf('@media (max-width: 56.25rem)'), css.indexOf('@media (max-width: 40rem)'))
    expect(mobile).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(mobile).toContain('.login-scene { display: none; }')
  })

  it('leaves the form on the canvas instead of framing it', () => {
    const card = css.slice(css.indexOf('.login-card {'), css.indexOf('.login-header {'))
    expect(card).not.toContain('box-shadow')
    expect(card).not.toContain('border:')
    expect(card).not.toContain('border-radius')
  })

  it('applies the canvas color to the whole document while the login is mounted', () => {
    expect(css).toContain("html[data-surface='login']")
  })

  it('keeps fields at 16px and 44px targets on every pointer', () => {
    const field = css.slice(css.indexOf('.login-input-wrap input,'), css.indexOf('.login-input-wrap input:focus-visible'))
    expect(field).toContain('height: 3rem')
    expect(field).toContain('font-size: 1rem')
    const touch = css.slice(css.indexOf('@media (pointer: coarse)'))
    expect(touch).toContain('.login-modal__close { width: 2.75rem; height: 2.75rem; }')
  })

  it('keeps the login notice in a reserved space above the form', () => {
    const noticeSlot = css.slice(css.indexOf('.login-card > .login-feedback {'), css.indexOf('.login-notice {'))
    expect(noticeSlot).toContain('min-height: 4.75rem')
  })

  it('draws a visible focus ring around the rounded submit button', () => {
    const button = css.slice(css.indexOf('.login-submit {'), css.indexOf('.login-submit:focus-visible {'))
    expect(button).toContain('border-radius: 8px')
    expect(button).toContain('background: var(--tsm-brand-solid)')
    expect(css).toContain('--tsm-brand-solid: #ffffff')
    expect(button).not.toContain('clip-path')
    expect(css).toContain('outline-offset: 3px')
  })

  it('shows progress along the edge of the button while verifying', () => {
    expect(css).toContain('.login-submit__bar::after')
    expect(css).toContain('animation: login-progress')
  })
})
