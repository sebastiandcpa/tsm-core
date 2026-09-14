// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { OrderHistoryList } from './components/OrderHistoryList'
import type { WorkspaceEvent } from './types'

function event(id: number, mensaje: string): WorkspaceEvent {
  return {
    id,
    mensaje,
    usuario_nombre: 'Sebastian',
    fecha_creacion: '2026-09-13T20:01:00Z',
  }
}

afterEach(cleanup)

describe('OrderHistoryList', () => {
  it('condenses repeated photo publications without dropping important events', () => {
    render(<OrderHistoryList events={[
      event(3, 'Publicó 1 fotografía(s) en Seguimiento.'),
      event(2, 'Publicó 1 fotografía(s) en Seguimiento.'),
      event(1, 'Creó la packing list ESTRUCTURA PRINCIPAL.'),
    ]} />)

    expect(screen.getByText('Actualizó las fotografías de Seguimiento · 2 publicaciones.')).toBeTruthy()
    expect(screen.getByText('Creó la packing list ESTRUCTURA PRINCIPAL.')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows the essential activity first and keeps older events available', async () => {
    const actor = userEvent.setup()
    render(<OrderHistoryList events={Array.from({ length: 10 }, (_, index) => event(index + 1, `Evento ${index + 1}`))} />)

    expect(screen.getAllByRole('listitem')).toHaveLength(8)
    await actor.click(screen.getByRole('button', { name: 'Ver 2 actualizaciones más' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
  })
})
