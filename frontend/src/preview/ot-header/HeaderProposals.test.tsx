// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { HeaderProposalSelector } from './HeaderProposals'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

it('saves the selected prototype locally, restores it, and makes no network write', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  const props = { onChange: vi.fn(), onReplay: vi.fn() }
  const view = render(<HeaderProposalSelector value="C" {...props} />)
  await userEvent.click(screen.getByRole('button', { name: 'Elegir esta cabecera' }))
  expect(localStorage.getItem('tsm-preview-ot-header-choice')).toBe('C')
  expect(screen.getByRole('status').textContent).toContain('Guardado solo en este navegador')
  expect(fetch).not.toHaveBeenCalled()
  view.unmount()
  render(<HeaderProposalSelector value="C" {...props} />)
  expect(screen.getByRole('button', { name: 'Elegida C' })).toBeTruthy()
})

it('keeps the templates usable when browser storage is unavailable', async () => {
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Storage denied') }, setItem: () => { throw new Error('Storage denied') } })
  render(<HeaderProposalSelector value="A" onChange={vi.fn()} onReplay={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Elegir esta cabecera' }))
  expect(screen.getByRole('status').textContent).toContain('No se pudo guardar')
  expect(screen.getByRole('button', { name: /A\s*Franja/ }).getAttribute('aria-pressed')).toBe('true')
})
