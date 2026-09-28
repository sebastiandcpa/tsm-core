// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { StatusBadge, resolveStatusTone } from './StatusBadge'

describe('resolveStatusTone', () => {
  it.each([
    // Estado legado de la OT y estado operacional V5.
    ['No Empezado', 'idle'],
    ['BORRADOR', 'idle'],
    ['PREPARACION', 'idle'],
    ['En Proceso', 'progress'],
    ['EN_EJECUCION', 'progress'],
    ['EN_FINALIZACION', 'progress'],
    ['Terminado', 'positive'],
    ['COMPLETADA', 'positive'],
    ['CERRADA', 'closed'],
    ['CANCELADA', 'cancelled'],
    // Escalera Pendiente → En proceso → Completado de procesos y almacén.
    ['Pendiente', 'idle'],
    ['En proceso', 'progress'],
    ['Completado', 'positive'],
    ['No comprado', 'idle'],
    ['En compra', 'progress'],
    ['Comprado', 'progress'],
    ['En almacén', 'progress'],
    ['Despachado', 'positive'],
    // Personas y sesiones.
    ['Asignado', 'idle'],
    ['En ejecución', 'progress'],
    ['Pausado', 'paused'],
    ['Standby', 'paused'],
    ['Activo', 'positive'],
    ['Inactivo', 'cancelled'],
    ['Sin sesión activa', 'neutral'],
    // Atención y anomalías.
    ['Fuera de fecha', 'danger'],
    ['Vencido', 'danger'],
    ['Rechazado', 'danger'],
    ['Anulado', 'cancelled'],
    ['Observado', 'warning'],
    ['Incompleto', 'warning'],
    ['Por vencer', 'warning'],
    ['No aplica', 'neutral'],
    ['', 'neutral'],
  ])('%s → %s', (status, tone) => {
    expect(resolveStatusTone(status)).toBe(tone)
  })

  it('treats a missing state as neutral', () => {
    expect(resolveStatusTone(null)).toBe('neutral')
  })
})

describe('StatusBadge', () => {
  afterEach(cleanup)

  it('renders the state text with its tone class', () => {
    render(<StatusBadge status="En Proceso" />)
    expect(screen.getByText('En Proceso').className).toBe('status-badge status-badge--progress')
  })

  it('labels a missing state', () => {
    render(<StatusBadge status={null} />)
    expect(screen.getByText('Sin estado').className).toContain('status-badge--neutral')
  })
})
